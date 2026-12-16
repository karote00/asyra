import { workspaceStyleSources } from './sdk-workspace-styles.mjs'
import {
  editorDefines,
  prepareWorkspace,
  workspaceStyles
} from './sdk-workspace-build.mjs'
import { build } from 'vite'

import tailwindcss from '@tailwindcss/vite'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

export async function bundleWorkspace({
  root,
  styleSources,
  outDir,
  entry,
  runtime,
  packageName,
  validate
}) {
  const [result] = await build({
    root,
    envDir: false,
    configFile: false,
    publicDir: false,
    plugins: [workspaceStyleSources(root, styleSources), tailwindcss()],
    css: { postcss: { plugins: [workspaceStyles] } },
    oxc: { jsx: { runtime: 'automatic' } },
    define: editorDefines,
    experimental: {
      renderBuiltUrl(name, { hostType }) {
        return hostType === 'js'
          ? { runtime: 'workspaceAssets[' + JSON.stringify(name) + ']' }
          : { relative: true }
      }
    },
    build: {
      write: false,
      reportCompressedSize: false,
      target: 'es2022',
      lib: { entry, formats: ['iife'], name: runtime },
      rolldownOptions: {
        // Resolve workers first, then bind their URL base before IIFE lowering.
        transform: { define: { 'import.meta.url': 'workspaceModuleUrl' } },
        output: { codeSplitting: false, entryFileNames: 'workspace.js' }
      }
    }
  })
  const entryChunk = result.output.find(
    (asset) => asset.type === 'chunk' && asset.isEntry
  )

  if (!entryChunk) {
    throw new Error(packageName + ' workspace entry is unavailable')
  }

  await validate(entryChunk, result.output)
  const workspace = await prepareWorkspace(outDir, entryChunk.code, runtime)
  const urls = []

  for (const asset of result.output) {
    const filename = path.join(outDir, 'workspace', asset.fileName)

    let content = workspace

    if (asset.type === 'asset') {
      content = asset.source
    } else if (!asset.isEntry) {
      content = asset.code
    }

    await mkdir(path.dirname(filename), { recursive: true })
    await writeFile(filename, content)
    urls.push(
      JSON.stringify(asset.fileName) +
        ': new URL(' +
        JSON.stringify('./workspace/' + asset.fileName) +
        ', import.meta.url).href'
    )
  }

  await writeFile(
    path.join(outDir, 'workspace-production.js'),
    'const assets = {\n' +
      urls.join(',\n') +
      '\n}\nexport function getAssets() { return assets }\n'
  )

  // The dev optimizer relocates JS modules. Its stylesheet URL still points
  // into the installed package, alongside the original script and worker.
  const stylesheet = result.output.find((asset) =>
    asset.fileName.endsWith('.css')
  )

  if (!stylesheet) {
    throw new Error(packageName + ' workspace stylesheet is unavailable')
  }

  const names = result.output.map((asset) => asset.fileName)

  await writeFile(
    path.join(outDir, 'workspace-development.js'),
    `import stylesheet from ${JSON.stringify('./workspace/' + stylesheet.fileName + '?url')}
export function getAssets(baseURI) {
  const base = new URL(stylesheet, baseURI)
  return Object.fromEntries(${JSON.stringify(names)}.map(name => [name, new URL(name, base).href]))
}
`
  )
  await writeFile(
    path.join(outDir, 'workspace-assets.js'),
    "export { getAssets } from '" +
      packageName +
      "/internal/workspace-assets'\n"
  )
  await writeFile(
    path.join(outDir, 'workspace-assets.d.ts'),
    'export declare function getAssets(baseURI: string): Readonly<Record<string, string>>\n'
  )
}

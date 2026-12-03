import {
  prepareWorkspace,
  workspaceStyles
} from '../../scripts/sdk-workspace-build.mjs'
import process from 'node:process'
import { build } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { mkdir, writeFile, readFile, readdir, stat } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import path from 'node:path'
import { URL, fileURLToPath } from 'node:url'
import { buildPublicTypes } from './sdk-types.mjs'

export async function buildWorkspace(outDir, entry, canvasEntry) {
  const root = fileURLToPath(new URL('.', import.meta.url))

  await buildPublicTypes(outDir)
  const [result] = await build({
    root,
    envFile: false,
    configFile: false,
    publicDir: false,
    plugins: [tailwindcss()],
    css: { postcss: { plugins: [workspaceStyles] } },
    esbuild: { jsx: 'automatic' },
    define: { 'process.env.NODE_ENV': '"production"' },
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
      lib: { entry, formats: ['iife'], name: 'BoardWorkspaceRuntime' },
      rollupOptions: {
        output: { inlineDynamicImports: true, entryFileNames: 'workspace.js' }
      }
    }
  })
  const script = result.output.find(
    (asset) => asset.type === 'chunk' && asset.isEntry
  )

  if (!script || gzipSync(script.code).length > 8 * 1024 * 1024) {
    throw new Error('Whiteboard runtime exceeds the 8 MiB gzip budget')
  }

  if (!script.modules[canvasEntry.split(path.sep).join('/')]?.renderedLength) {
    throw new Error('The embedded workspace must use @asyra/canvas')
  }

  for (const [id, module] of Object.entries(script.modules)) {
    if (
      module.renderedLength &&
      (id.includes('/server/') || id.includes('/ai-agent-runtime/'))
    ) {
      throw new Error('Server or AI runtime entered the embedded board: ' + id)
    }
  }

  const dependencies = new Map()

  for (const [id, module] of Object.entries(script.modules)) {
    if (
      !module.renderedLength ||
      id.startsWith('\0') ||
      !id.includes('/node_modules/')
    ) {
      continue
    }

    let folder = path.dirname(id.split('?')[0])

    while (folder.includes('/node_modules')) {
      try {
        const manifest = JSON.parse(
          await readFile(path.join(folder, 'package.json'), 'utf8')
        )

        if (
          manifest.name &&
          !manifest.name.startsWith('@asyra/') &&
          !dependencies.has(manifest.name)
        ) {
          const files = (await readdir(folder)).filter((name) =>
            /^(licen[sc]e|notice)(\.|$)/i.test(name)
          )
          const texts = []

          for (const file of files) {
            const source = path.join(folder, file)

            if ((await stat(source)).isFile()) {
              texts.push(await readFile(source, 'utf8'))
            }
          }

          if (!texts.length) {
            const supplied = path.join(
              path.dirname(entry),
              'licenses',
              manifest.name.replace('/', '-') + '.txt'
            )

            texts.push(await readFile(supplied, 'utf8'))
          }

          dependencies.set(
            manifest.name,
            manifest.name + ' ' + manifest.version + '\n' + texts.join('\n')
          )
        }

        if (manifest.name) {
          break
        }
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error
        }
      }

      folder = path.dirname(folder)
    }
  }

  await writeFile(
    path.join(outDir, 'THIRD_PARTY_NOTICES.txt'),
    [...dependencies.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, text]) => text)
      .join('\n\n----------------------------------------\n\n')
  )
  await prepareWorkspace(outDir, result, 'BoardWorkspaceRuntime')
  const urls = []

  for (const asset of result.output) {
    const file = path.join(outDir, 'workspace', asset.fileName)

    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, asset.type === 'chunk' ? asset.code : asset.source)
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
  const stylesheet = result.output.find((asset) =>
    asset.fileName.endsWith('.css')
  )

  if (!stylesheet) {
    throw new Error('Whiteboard workspace stylesheet is unavailable')
  }

  await writeFile(
    path.join(outDir, 'workspace-development.js'),
    `import stylesheet from ${JSON.stringify('./workspace/' + stylesheet.fileName + '?url')}
export function getAssets(baseURI) {
  const base = new URL(stylesheet, baseURI)
  return Object.fromEntries(${JSON.stringify(result.output.map((asset) => asset.fileName))}.map(name => [name, new URL(name, base).href]))
}
`
  )
  await writeFile(
    path.join(outDir, 'workspace-assets.d.ts'),
    'export declare function getAssets(baseURI: string): Readonly<Record<string, string>>\n'
  )
  await writeFile(
    path.join(outDir, 'workspace-assets.js'),
    "export { getAssets } from '@asyra/whiteboard/internal/workspace-assets'\n"
  )
  process.stdout.write(
    JSON.stringify({
      runtimeGzipBytes: gzipSync(script.code).length,
      assets: result.output.length
    }) + '\n'
  )
}

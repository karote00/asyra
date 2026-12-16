import { validateWorkspace } from './sdk-workspace-contract.mjs'
import { generateApi } from './sdk-generate.mjs'
import { bundleWorkspace } from './sdk-workspace-bundle.mjs'
import { emitWorkspaceTypes } from './sdk-workspace-types.mjs'
import { execFileSync } from 'node:child_process'
import {
  copyFile,
  readdir,
  readFile,
  mkdir,
  mkdtemp,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

// Stage only regular inputs. Directory copies must not follow links or
// probe ancestors outside the package workspace.
export async function copyEditorFiles(source, destination) {
  await mkdir(destination, { recursive: true })
  for (const item of await readdir(source, { withFileTypes: true })) {
    const from = path.join(source, item.name)
    const to = path.join(destination, item.name)

    if (item.isDirectory()) {
      await copyEditorFiles(from, to)
    } else if (item.isFile()) {
      await copyFile(from, to)
    } else {
      throw new Error('Unsupported editor input - ' + from)
    }
  }
}

export async function buildEditorPackage(
  url,
  { workspace, finish, includeInputs = false }
) {
  const root = path.dirname(fileURLToPath(url))
  const manifest = JSON.parse(
    await readFile(path.join(root, 'package.json'), 'utf8')
  )

  validateWorkspace(workspace, manifest.name)
  const inputs = path.join(root, 'build-inputs')

  const tsc = createRequire(url).resolve('typescript/bin/tsc')
  const scratch = path.resolve(root, '../../tmp/sdk-build')
  const dist = path.join(root, 'dist')

  function compile(project) {
    execFileSync(process.execPath, [tsc, '-p', project], {
      cwd: root,
      stdio: 'inherit'
    })
  }

  await mkdir(scratch, { recursive: true })
  const staging = await mkdtemp(path.join(scratch, 'sdk-'))
  const output = path.join(staging, 'dist')

  try {
    const src = path.join(staging, 'src')

    await copyEditorFiles(path.join(root, 'src'), src)
    await generateApi(src, workspace.api)
    const projectedInputs = path.join(staging, 'build-inputs')

    if (includeInputs) {
      await copyEditorFiles(inputs, projectedInputs)
    }

    const entry = path.join(inputs, workspace.entry)
    const workspaceProject = path.join(staging, 'workspace.json')

    await writeFile(
      workspaceProject,
      JSON.stringify({
        extends: path.join(workspace.root, 'tsconfig.json'),
        compilerOptions: { noEmit: true },
        include: [
          entry,
          ...(workspace.ambientTypes ?? []).map((file) =>
            path.join(workspace.root, file)
          )
        ]
      })
    )
    const styleSources = execFileSync(
      process.execPath,
      [tsc, '-p', workspaceProject, '--listFiles'],
      {
        cwd: root,
        stdio: ['ignore', 'pipe', 'inherit'],
        encoding: 'utf8'
      }
    )
      .trim()
      .split(/\r?\n/)
    const components = path.dirname(
      createRequire(url).resolve('@asyra/sdk-components')
    )

    await copyEditorFiles(
      path.join(components, 'shared'),
      path.join(output, 'shared')
    )

    await emitWorkspaceTypes({
      ...workspace.types,
      app: workspace.root,
      outDir: output
    })
    await bundleWorkspace({
      ...workspace,
      styleSources,
      entry,
      outDir: output,

      validate: (chunk, assets) =>
        workspace.validate(chunk, assets, {
          outDir: output,
          entry,
          resolve: createRequire(url).resolve
        })
    })
    const compiled = includeInputs ? path.join(staging, 'compiled') : output
    const project = path.join(staging, 'tsconfig.json')

    await writeFile(
      project,
      JSON.stringify({
        extends: path.join(root, 'tsconfig.json'),
        compilerOptions: {
          rootDir: includeInputs ? staging : src,
          rootDirs: includeInputs
            ? [src, projectedInputs, output]
            : [src, output],
          outDir: compiled
        },
        include: [path.join(src, '**/*.ts')]
      })
    )
    compile(project)
    await finish({ root, inputs, compiled, output })
    await rm(dist, { recursive: true, force: true })
    await rename(output, dist)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

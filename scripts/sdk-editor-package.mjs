import { generateApi } from './sdk-generate.mjs'
import { bundleWorkspace } from './sdk-workspace-bundle.mjs'
import { emitWorkspaceTypes } from './sdk-workspace-types.mjs'
import { execFileSync } from 'node:child_process'
import {
  cp,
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
import { URL, fileURLToPath } from 'node:url'

export function validateWorkspace(workspace, packageName) {
  if (
    !workspace ||
    !path.isAbsolute(workspace.root ?? '') ||
    workspace.packageName !== packageName ||
    !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(workspace.runtime ?? '') ||
    !/^[-a-z0-9]+\.tsx?$/.test(workspace.entry ?? '') ||
    !Array.isArray(workspace.types?.files) ||
    !workspace.types.files.length ||
    workspace.types.files.some(
      (file) =>
        typeof file !== 'string' ||
        path.isAbsolute(file) ||
        file.split(/[\\/]/).includes('..') ||
        !/\.tsx?$/.test(file)
    ) ||
    !/^[-a-z0-9]+\.d\.ts$/.test(workspace.types.filename ?? '') ||
    typeof workspace.types.prepare !== 'function' ||
    typeof workspace.validate !== 'function'
  ) {
    throw new Error('Invalid workspace configuration for ' + packageName)
  }
}

export async function buildEditorPackage(
  url,
  { workspace, finish, includeInputs = false }
) {
  const root = fileURLToPath(new URL('.', url))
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

    await cp(path.join(root, 'src'), src, { recursive: true })
    await generateApi(src, workspace.api)
    const projectedInputs = path.join(staging, 'build-inputs')

    if (includeInputs) {
      await cp(inputs, projectedInputs, { recursive: true })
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
    compile(workspaceProject)
    const components = path.dirname(
      createRequire(url).resolve('@asyra/sdk-components')
    )

    await cp(path.join(components, 'shared'), path.join(output, 'shared'), {
      recursive: true
    })

    await emitWorkspaceTypes({
      ...workspace.types,
      app: workspace.root,
      outDir: output
    })
    await bundleWorkspace({
      ...workspace,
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

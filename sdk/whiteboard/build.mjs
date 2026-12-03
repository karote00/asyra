import { transformWithEsbuild } from 'vite'
import { buildWorkspace } from '@asyra/asyra-whiteboard/sdk-build'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const require = createRequire(import.meta.url)

const tsc = require.resolve('typescript/bin/tsc')
const scratch = path.resolve(root, '../../tmp/whiteboard')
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
  compile('tsconfig.workspace.json')
  execFileSync(
    process.execPath,
    [tsc, '-p', path.resolve(root, '../shared'), '--outDir', output],
    { stdio: 'inherit' }
  )
  await buildWorkspace(
    output,
    path.join(root, 'build-inputs/workspace.ts'),
    require.resolve('@asyra/canvas')
  )
  const project = path.join(staging, 'tsconfig.json')

  await writeFile(
    project,
    JSON.stringify({
      extends: path.join(root, 'tsconfig.json'),
      compilerOptions: {
        rootDirs: [path.join(root, 'src'), output],
        outDir: output
      }
    })
  )
  compile(project)
  const loader = [
    'index.js',
    'workspace.js',
    'workspace-host.js',
    'commands.js',
    'command-button.js',
    'customization.js',
    'node-views.js'
  ]

  for (const file of loader) {
    const destination = path.join(output, file)
    const { code } = await transformWithEsbuild(
      await readFile(destination, 'utf8'),
      file,
      { minify: true, target: 'es2022' }
    )

    await writeFile(destination, code)
  }

  for (const files of [
    loader,
    ['react.js', 'react-scope.js', 'react-composition.js', 'react-controls.js']
  ]) {
    const bytes = (
      await Promise.all(
        files.map(async (file) => (await stat(path.join(output, file))).size)
      )
    ).reduce((sum, size) => sum + size, 0)

    if (bytes > 30 * 1024) {
      throw new Error(files.join(', ') + ' exceeds the 30 KiB loader budget')
    }
  }

  const declaration = await readFile(path.join(output, 'runtime.d.ts'), 'utf8')

  if (/from ['"]@asyra\/|import\(['"]@asyra\//.test(declaration)) {
    throw new Error('Packed declarations must be standalone')
  }

  await rm(dist, { recursive: true, force: true })
  await rename(output, dist)
} finally {
  await rm(staging, { recursive: true, force: true })
}

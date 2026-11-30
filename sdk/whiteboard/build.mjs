import { buildWorkspace } from '@asyra/asyra-whiteboard/sdk-build'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const require = createRequire(import.meta.url)

await buildWorkspace(
  path.join(root, 'dist'),
  path.join(root, 'build-inputs/workspace.ts')
)
execFileSync(
  process.execPath,
  [
    require.resolve('typescript/bin/tsc'),
    '-p',
    path.join(root, 'tsconfig.json')
  ],
  { stdio: 'inherit' }
)
for (const files of [['index.js', 'frame.js'], ['react.js']]) {
  const bytes = (
    await Promise.all(
      files.map(
        async (file) => (await stat(path.join(root, 'dist', file))).size
      )
    )
  ).reduce((sum, size) => sum + size, 0)

  if (bytes > 30 * 1024) {
    throw new Error(files.join(', ') + ' exceeds the 30 KiB loader budget')
  }
}

const declaration = await readFile(path.join(root, 'dist/runtime.d.ts'), 'utf8')

if (/from ['"]@asyra\/|import\(['"]@asyra\//.test(declaration)) {
  throw new Error('Packed declarations must be standalone')
}

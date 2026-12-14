import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const temp = path.join(root, 'tmp/canvas')

mkdirSync(temp, { recursive: true })
const options = {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TMPDIR: temp, TURBO_TELEMETRY_DISABLED: '1' }
}

execFileSync(
  'yarn',
  [
    'turbo',
    'run',
    'build:design',
    'build:simulation',
    'build:whiteboard',
    '--concurrency=1',
    '--output-logs=errors-only'
  ],
  options
)
execFileSync(
  process.execPath,
  [
    '--test',
    '--test-concurrency=1',
    'fixtures/canvas/__tests__/consumer.test.mjs',
    'fixtures/canvas/__tests__/mixed-workspaces.test.mjs',
    'fixtures/canvas/__tests__/customization.test.mjs'
  ],
  options
)

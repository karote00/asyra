import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
  cwd: root,
  encoding: 'utf8'
}).trim()
const output = path.join(
  path.dirname(path.resolve(root, common)),
  'tmp/bim-implementation'
)

fs.mkdirSync(output, { recursive: true })
const reportPath = path.join(output, 'geometry-report.json')

fs.rmSync(reportPath, { force: true })

const fingerprint = () => {
  const sourceRoot = path.join(root, 'apps/asyra-bim/src/geometry')
  const paths = fs
    .readdirSync(sourceRoot, { recursive: true })
    .filter((name) => name.endsWith('.ts'))
    .sort()
  const digest = createHash('sha256')

  for (const name of paths) {
    digest.update(name).update(fs.readFileSync(path.join(sourceRoot, name)))
  }

  for (const name of [
    'apps/asyra-bim/vitest.config.ts',
    'apps/asyra-bim/src/domain/member.ts',
    'apps/asyra-bim/scripts/verify-geometry.mjs',
    'docs/ai/apps/asyra-bim/specs/modeling.md',
    'packages/preset/src/spatial/spatial-contract.ts',
    'packages/preset/src/spatial/surface-contract.ts'
  ]) {
    digest.update(name).update(fs.readFileSync(path.join(root, name)))
  }

  return digest.digest('hex')
}

const revision = fingerprint()
const execution = spawnSync(
  process.execPath,
  [
    'node_modules/vitest/vitest.mjs',
    'run',
    '--root',
    'apps/asyra-bim',
    '--config',
    'vitest.config.ts',
    'src/geometry/__tests__',
    '--reporter=json',
    '--outputFile',
    reportPath
  ],
  { cwd: root, encoding: 'utf8', timeout: 60000, maxBuffer: 2 * 1024 * 1024 }
)

fs.writeFileSync(
  path.join(output, 'geometry-runner.log'),
  (execution.stdout ?? '') + (execution.stderr ?? '')
)
let report

try {
  report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
} catch {
  /* Missing reports cannot pass. */
}

const assertions =
  report?.testResults?.flatMap((file) => file.assertionResults) ?? []
const passed =
  execution.status === 0 &&
  revision === fingerprint() &&
  report?.success === true &&
  assertions.length >= 14 &&
  report.numTotalTests === assertions.length &&
  report.numPassedTests === assertions.length &&
  assertions.every((test) => test.status === 'passed')

console.log(
  `Geometry: ${passed ? 'passed' : 'failed'} - ${assertions.length} tests - PID ${execution.pid} - ${reportPath}`
)
process.exitCode = passed ? 0 : 1

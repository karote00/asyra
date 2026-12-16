import { existsSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { execFileSync } from 'node:child_process'
import {
  browserTests,
  discoveryRunners,
  discoveryRunner
} from './browser-inputs.mjs'

const requested = process.argv.slice(2)
const files =
  requested.length === 1 && requested[0] === '--all'
    ? [...browserTests]
    : requested

if (
  process.env.GITHUB_EVENT_NAME === 'pull_request' ||
  !files.length ||
  files.length !== new Set(files).size ||
  !files.every((file) => browserTests.has(file) && existsSync(file))
) {
  throw new Error('Browser discovery requires an explicit nonempty browser run')
}

const node = files.filter(
  (file) => discoveryRunner(file) === discoveryRunners.node
)
const vitest = files.filter(
  (file) => discoveryRunner(file) === discoveryRunners.vitest
)

if (node.length + vitest.length !== files.length) {
  throw new Error('Unknown browser contract runner')
}

if (node.length) {
  execFileSync(
    process.execPath,
    [
      '--test',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=./' + discoveryRunners.node.input,
      '--test-reporter-destination=stderr',
      ...node
    ],
    { stdio: 'inherit' }
  )
}

if (vitest.length) {
  const report = JSON.parse(
    execFileSync(
      process.execPath,
      [
        'node_modules/vitest/vitest.mjs',
        'run',
        '--config',
        discoveryRunners.vitest.input,
        '--reporter=json',
        ...vitest
      ],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
        maxBuffer: 16 * 1024 * 1024
      }
    )
  )
  const passed = report.testResults
    .filter(
      (file) =>
        file.status === 'passed' &&
        file.assertionResults.length &&
        file.assertionResults.every((t) => t.status === 'passed')
    )
    .map((file) => path.relative(process.cwd(), file.name))
    .sort()

  if (
    !report.success ||
    !isDeepStrictEqual(passed, vitest.sort()) ||
    report.testResults.length !== vitest.length
  ) {
    throw new Error('Missing, skipped or unexpected browser contract results')
  }

  console.log('Browser contracts passed', passed, report.numPassedTests)
}

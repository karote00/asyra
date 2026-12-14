import { execFileSync } from 'node:child_process'
import { browserTests } from './ci/pull-request-policy.cjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import selection from './ci/ci-script-selection.cjs'
import { reporterOptions } from './ci/node-test-reporter.mjs'

const policy = JSON.parse(
  fs.readFileSync(new URL('./ci-relationships.json', import.meta.url), 'utf8')
)
const registered = new Set(policy.registeredScriptTests)
export const nodeTestArgs = Object.freeze(['--test', ...reporterOptions('.')])

export function repositoryTests(mode) {
  switch (mode) {
    case 'all':
      return [...policy.registeredScriptTests]
    case 'hosted':
      return [...selection.hostedTests]
    case 'daily':
      return [...selection.dailyTests]
    case 'builds':
      return [...selection.serialBuildTests]
    default:
      throw new Error('Unknown repository test selection')
  }
}

export function runTestFiles(files, execute = execFileSync) {
  if (
    !Array.isArray(files) ||
    !files.length ||
    new Set(files).size !== files.length ||
    !files.every((file) => registered.has(file) && fs.existsSync(file))
  ) {
    throw new Error('Empty, missing, duplicate or unregistered repository test')
  }

  const parallel = files.filter((file) => !selection.serialBuildTests.has(file))
  const serial = files.filter((file) => selection.serialBuildTests.has(file))

  if (parallel.length) {
    execute(process.execPath, [...nodeTestArgs, ...parallel], {
      stdio: 'inherit'
    })
  }

  if (serial.length) {
    execute(
      process.execPath,
      [...nodeTestArgs, '--test-concurrency=1', ...serial],
      {
        stdio: 'inherit'
      }
    )
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 3) {
    throw new Error('Expected exactly one repository test selection')
  }

  const files = repositoryTests(process.argv[2])

  if (
    process.env.GITHUB_EVENT_NAME === 'pull_request' &&
    files.some((file) => browserTests.has(file))
  ) {
    throw new Error('PR cannot execute browser discovery')
  }

  runTestFiles(files)
}

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import {
  requireRoutingFiles,
  routingFiles,
  verifyRoutingCases
} from './ci/routing-contract.cjs'
import selection from './ci/ci-script-selection.cjs'
import { reporterOptions } from './ci/node-test-reporter.mjs'

const policy = JSON.parse(
  fs.readFileSync(new URL('./ci-relationships.json', import.meta.url), 'utf8')
)
const registered = new Set(policy.registeredScriptTests)
const entry = ['--require', './scripts/ci/source-test-guard.cjs', '--test']
export const nodeTestArgs = Object.freeze([...entry, ...reporterOptions('.')])

export function repositoryTests(mode) {
  switch (mode) {
    case 'all':
      return [...policy.registeredScriptTests]
    case 'hosted':
      return [...selection.hostedTests]
    case 'daily':
      return [...selection.dailyTests]
    case 'routing':
      return requireRoutingFiles()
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

  let routingCases

  if (parallel.includes(routingFiles[0])) {
    const output = execute(
      process.execPath,
      [
        ...entry,
        '--test-reporter=spec',
        '--test-reporter-destination=stderr',
        '--test-reporter=./scripts/ci/node-test-reporter.mjs',
        '--test-reporter-destination=stdout',
        ...parallel
      ],
      { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }
    )

    if (!output) {
      throw new Error('Missing routing receipt')
    }

    routingCases = JSON.parse(output)
    verifyRoutingCases(routingCases)
  } else if (parallel.length) {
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

  return routingCases
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 3) {
    throw new Error('Expected exactly one repository test selection')
  }

  const files = repositoryTests(process.argv[2])

  const receipt = runTestFiles(files)

  if (receipt) {
    const counts = verifyRoutingCases(receipt)

    console.log('Routing dimensions 1-10 passed - ' + counts.join(', '))
  }
}

import policy from '../ci-relationships.json' with { type: 'json' }
import { routingFiles, verifyRoutingCases } from './routing-contract.cjs'
import path from 'node:path'

export const reporterOptions = (prefix) => [
  '--test-reporter=spec',
  '--test-reporter-destination=stdout',
  '--test-reporter=' + prefix + '/scripts/ci/node-test-reporter.mjs',
  '--test-reporter-destination=stderr'
]

// Node can emit a synthetic passing file event after a filter matched no cases.
// Read each file summary before the combined summary can obscure that outcome.
export default async function* verifyNodeTests(events) {
  const seen = new Set()
  const failures = []
  const cases = []
  const requested = new Set(
    process.argv.slice(1).map((file) => path.relative(process.cwd(), file))
  )

  for await (const { type, data } of events) {
    if (
      type === 'test:pass' &&
      data.file &&
      !data.skip &&
      !data.todo &&
      [
        routingFiles[0],
        'scripts/__tests__/routing-proof.mjs',
        'scripts/__tests__/cross-push.cases.mjs',
        'scripts/__tests__/revision-impact.cases.mjs',
        'scripts/__tests__/revision-groups.cases.mjs',
        'scripts/__tests__/revision-tests.cases.mjs',
        'scripts/__tests__/revision-inputs.cases.mjs',
        'scripts/__tests__/checkout-reuse.cases.mjs'
      ].includes(path.relative(process.cwd(), data.file))
    ) {
      cases.push(data.name)
    }

    if (type !== 'test:summary' || !data.file) {
      continue
    }

    const file = path.relative(process.cwd(), data.file)
    const { passed, failed, cancelled, skipped, todo } = data.counts

    if (seen.has(file)) {
      failures.push('Duplicate test execution - ' + file)
    }

    seen.add(file)
    if (!Number.isInteger(passed) || passed < 1) {
      failures.push('No executed tests - ' + file)
    } else if (!data.success || failed || cancelled || skipped || todo) {
      failures.push('Incomplete Node test results - ' + file)
    }
  }

  // The repository runner always passes literal registered files. Other
  // Node entry points may pass a directory or a pattern instead.
  if (
    [...requested].some((file) => policy.registeredScriptTests.includes(file))
  ) {
    for (const file of requested) {
      if (!seen.has(file)) {
        failures.push('Missing repository test - ' + file)
      }
    }

    for (const file of seen) {
      if (!requested.has(file)) {
        failures.push('Unexpected repository test - ' + file)
      }
    }
  }

  if (seen.has(routingFiles[0])) {
    try {
      verifyRoutingCases(cases)
      yield JSON.stringify(cases.sort()) + '\n'
    } catch (error) {
      failures.push(error.message)
    }
  }

  if (!seen.size) {
    failures.push('Missing Node test file summaries')
  }

  if (failures.length) {
    process.exitCode = 1
    yield failures.join('\n') + '\n'
  }
}

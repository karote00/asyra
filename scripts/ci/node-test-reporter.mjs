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

  for (const file of routingFiles) {
    if (requested.has(file) && !seen.has(file)) {
      failures.push('Missing routing file - ' + file)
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

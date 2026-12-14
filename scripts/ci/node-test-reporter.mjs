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

  for await (const { type, data } of events) {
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

  if (!seen.size) {
    failures.push('Missing Node test file summaries')
  }

  if (failures.length) {
    process.exitCode = 1
    yield failures.join('\n') + '\n'
  }
}

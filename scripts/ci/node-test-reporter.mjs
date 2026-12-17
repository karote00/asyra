import path from 'node:path'

// Node can emit a synthetic passing file event after a filter matched no cases.
// Read each file summary before the combined summary can obscure that outcome.
export default async function* verifyNodeTests(events) {
  const seen = new Set()
  const failures = []
  const requested = new Set(
    process.argv.slice(1).map((file) => path.relative(process.cwd(), file))
  )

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
    if (
      !Number.isInteger(passed) ||
      passed < 1 ||
      passed !== data.counts.tests
    ) {
      failures.push('No executed tests - ' + file)
    } else if (!data.success || failed || cancelled || skipped || todo) {
      failures.push('Incomplete Node test results - ' + file)
    }
  }

  if (requested.size !== process.argv.length - 1) {
    failures.push('Duplicate consumer input')
  }

  for (const file of requested) {
    if (!seen.has(file)) {
      failures.push('Missing consumer test - ' + file)
    }
  }

  for (const file of seen) {
    if (!requested.has(file)) {
      failures.push('Unexpected consumer test - ' + file)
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

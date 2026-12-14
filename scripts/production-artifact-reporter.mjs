import assert from 'node:assert/strict'
import { expectedArtifactCases } from './production-artifact-verification.mjs'

// Node exits successfully when a name filter matches nothing. Count completed
// test events per selected owner alongside the normal human-readable reporter.
export async function verifyArtifactCases(events, ids) {
  const remaining = expectedArtifactCases(ids)
  const seen = new Set()
  const invalid = []

  for await (const { type, data } of events) {
    if (type !== 'test:pass' && type !== 'test:fail') {
      continue
    }

    const { name, skip, todo } = data

    if (type !== 'test:pass' || skip || todo) {
      invalid.push(name)
      continue
    }

    const owner = [...remaining.keys()].find((title) =>
      name.startsWith(title + ' production ')
    )

    if (!owner || seen.has(name)) {
      invalid.push(name)
      continue
    }

    seen.add(name)
    remaining.set(owner, remaining.get(owner) - 1)
  }

  for (const [owner, count] of remaining) {
    assert.equal(count, 0, 'Missing production artifact evidence for ' + owner)
  }

  assert.deepEqual(
    invalid,
    [],
    'Unexpected or incomplete production artifact cases'
  )
}

export default async function* report(events) {
  try {
    await verifyArtifactCases(events, JSON.parse(process.env.ARTIFACT_APPS))
    yield 'Verified selected production artifact cases\n'
  } catch (error) {
    process.exitCode = 1
    yield error.message + '\n'
  }
}

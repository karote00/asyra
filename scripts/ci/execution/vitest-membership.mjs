import assert from 'node:assert/strict'
import { requireCases } from '../operations/vitest-registration.mjs'

export function verifyRegistration(
  cases,
  { domains, collected, started, finished }
) {
  requireCases('selection', cases)
  const measurements = new Map()

  for (const { key, size } of domains) {
    assert.ok(Number.isSafeInteger(size) && size > 0)
    if (!measurements.has(key)) {
      measurements.set(key, [])
    }

    measurements.get(key).push(size)
  }

  const required = new Set()
  const expected = new Map()

  for (const site of cases) {
    let occurrences = site.size

    for (const domain of site.domains) {
      if (domain.size === null) {
        required.add(domain.key)
        const actual = measurements.get(domain.key)

        assert.equal(
          actual?.length,
          occurrences,
          'Missing or repeated parameter source at ' + site.line
        )
        occurrences = actual.reduce((n, v) => n + v, 0)
      } else {
        occurrences *= domain.size
      }
    }

    assert.ok(Number.isSafeInteger(occurrences) && occurrences > 0)
    expected.set(site, occurrences)
  }

  assert.deepEqual(new Set(measurements.keys()), required)
  const identities = new Map()

  for (const entry of collected) {
    const { id, name, line } = entry
    const site = cases.find((s) => s.line <= line && line <= s.last)

    assert.ok(
      site && expected.get(site) > 0,
      'Unplanned registration - ' + line + ' - ' + name
    )
    assert.ok(
      typeof name === 'string' && name.length > 0 && Number.isSafeInteger(line)
    )
    if (site.title !== null) {
      assert.equal(name, site.title)
    }

    assert.ok(typeof id === 'string' && id && !identities.has(id))
    identities.set(id, entry)
    expected.set(site, expected.get(site) - 1)
  }

  for (const [site, count] of expected) {
    assert.equal(count, 0, 'Registration omitted at ' + site.line)
  }

  assert.deepEqual([...started].sort(), [...identities.keys()].sort())
  for (const item of finished) {
    assert.ok(identities.has(item.id))
    assert.deepEqual(item, { ...identities.get(item.id), status: 'passed' })
    identities.delete(item.id)
  }

  assert.equal(identities.size, 0)
}

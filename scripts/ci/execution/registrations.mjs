import assert from 'node:assert/strict'

export function verifyRegistrations(sites, started) {
  assert.ok(sites.length, 'No required cases')
  const remaining = new Map(started)

  for (const site of sites) {
    const matches = [...remaining.values()].filter(
      (item) =>
        item.file === site.file &&
        item.line === site.line &&
        item.column === site.column
    )

    assert.equal(
      matches.length,
      site.count,
      'Registration - ' + site.file + ' line ' + site.line
    )
    assert.equal(
      new Set(matches.map((item) => item.name)).size,
      matches.length,
      'Duplicate title'
    )
    for (const match of matches) {
      assert.ok(typeof match.name === 'string' && match.name.trim())
      if (site.title) {
        assert.equal(match.name, site.title)
      }

      remaining.delete(match.testId)
    }

    for (const name of site.members ?? []) {
      assert.equal(
        matches.filter((item) => item.name.includes(name)).length,
        1,
        'Missing member - ' + name
      )
    }
  }

  assert.equal(remaining.size, 0, 'Unexpected case')
}

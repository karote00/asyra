/* eslint-disable @typescript-eslint/no-require-imports */
const {
  assert,
  test,
  main,
  localizationFixture
} = require('./localization-runtime-fixtures.cjs')

test('ordinary App and Factory tests locate real source faults and recover without rewriting assertions', async (t) => {
  const fixture = localizationFixture()

  t.after(() => fixture.restore())
  t.diagnostic('Retained evidence: ' + fixture.directory)
  for (const kind of ['app', 'factory']) {
    const baseline = await fixture.run(kind)

    assert.equal(baseline.result.code, 0, baseline.result.output)
    fixture.mutate(kind)
    const fault = await fixture.run(kind)

    assert.equal(fault.result.code, 1, fault.result.output)
    const failed = fault.record.cases.filter((item) => item.status === 'failed')

    assert.ok(failed.length > 0, fault.result.output)
    assert.ok(
      failed.every((item) => item.resolution === 'mapped'),
      JSON.stringify(fault.record.issues)
    )
    assert.ok(failed.every((item) => item.failures.length > 0))
    if (kind === 'app') {
      assert.equal(failed.length, 2)
      assert.ok(
        failed.every(
          (item) => item.locations[0].stepId === 'select-history-replay'
        )
      )
    } else {
      assert.ok(
        new Set(failed.map((item) => item.locations[0].stepId)).size >= 2
      )
    }

    const output = []

    assert.equal(
      await main(['test-results', fault.record.id], {
        repositoryRoot: fixture.repository,

        write: (line) => output.push(line)
      }),
      0
    )
    assert.deepEqual(JSON.parse(output.join('')), fault.record)
    assert.notEqual(baseline.record.source.digest, fault.record.source.digest)
    fixture.restore()
    const recovered = await fixture.run(kind)

    assert.equal(recovered.result.code, 0, recovered.result.output)
    assert.equal(recovered.record.source.digest, baseline.record.source.digest)
    assert.equal(
      fixture.reader
        .get(fault.record.id)
        .cases.filter((item) => item.status === 'failed').length,
      failed.length
    )
  }
})

/* eslint-disable @typescript-eslint/no-require-imports */
const {
  assert,
  test,
  main,
  localizationFixture
} = require('./localization-runtime-fixtures.cjs')

test('ordinary Render viewport fault locates its owner and preserves recovery history', async (t) => {
  const fixture = localizationFixture()

  t.after(() => fixture.restore())
  const baseline = await fixture.run('viewport')

  assert.equal(baseline.result.code, 0, baseline.result.output)
  assert.equal(baseline.record.cases.length, 6)
  assert.ok(
    baseline.record.cases.every((item) => item.resolution === 'mapped'),
    JSON.stringify(baseline.record.issues)
  )
  assert.deepEqual(baseline.record.issues, [])
  fixture.mutateViewport()
  const fault = await fixture.run('viewport')

  assert.equal(fault.result.code, 1, fault.result.output)
  const failed = fault.record.cases.filter((item) => item.status === 'failed')

  assert.equal(failed.length, 1)
  const location = failed[0].locations[0]

  assert.equal(location.targetId, 'render-engine-boundary')
  assert.equal(location.stepId, 'orchestrate-render-adapter')
  assert.equal(location.caseId, 'navigation.camera')
  assert.equal(
    location.specPath,
    'docs/ai/framework/plans/completed/render-engine-boundary-plan.md'
  )
  assert.ok(location.specRefs.includes('#state-to-render-surface'))
  assert.deepEqual(location.implementationPaths, [
    'packages/render/src/layers/viewport/viewport-layer.ts',
    'packages/render/src/types/render-object.ts'
  ])
  assert.ok(
    failed[0].failureDetails.some(
      (error) => error.message && error.stack && error.expected && error.actual
    )
  )
  const output = []

  assert.equal(
    await main(['test-results', fault.record.id], {
      repositoryRoot: fixture.repository,

      write: (line) => output.push(line)
    }),
    0
  )
  assert.deepEqual(JSON.parse(output.join('')), fault.record)
  fixture.restore()
  const recovery = await fixture.run('viewport')

  assert.equal(recovery.result.code, 0, recovery.result.output)
  assert.equal(recovery.record.source.digest, baseline.record.source.digest)
  assert.ok(
    fixture.reader.list().currentCases.every((item) => item.status === 'passed')
  )
  assert.deepEqual(fixture.reader.get(fault.record.id), fault.record)
  t.diagnostic('Viewport evidence: ' + fixture.directory)
})

test('Render viewport uses captured source and retains setup failure without a guessed node', async (t) => {
  const fixture = localizationFixture()

  t.after(() => fixture.restore())
  fixture.failViewportSourceEntry()
  const fault = await fixture.run('viewport')

  assert.equal(fault.result.code, 1, fault.result.output)
  assert.match(
    fault.record.issues.join(' '),
    /Captured render engine entry failed/
  )
  assert.equal(fault.record.cases.flatMap((item) => item.locations).length, 0)
  fixture.restore()
  const recovery = await fixture.run('viewport')

  assert.equal(recovery.result.code, 0, recovery.result.output)
  assert.equal(
    recovery.record.cases.filter((item) => item.resolution === 'mapped').length,
    6
  )
  assert.deepEqual(fixture.reader.get(fault.record.id), fault.record)
})

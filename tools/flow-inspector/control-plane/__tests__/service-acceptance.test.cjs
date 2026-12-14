/* eslint-disable @typescript-eslint/no-require-imports */
const {
  assert,
  fs,
  path,
  test,
  LOCAL_ACTOR,
  assessmentFixture,
  fullRuntimeServiceEvidence
} = require('./service-fixtures.cjs')

test(
  'full runtime service retains one-source multi-owner evidence through acceptance and restart',
  fullRuntimeServiceEvidence
)

test('updated current contract verifies after its historical private test dependency is removed', async () => {
  const f = await assessmentFixture('retired-private-module')

  try {
    const historical = f.service.get(f.acceptedProofId)
    const original = JSON.stringify(historical)

    assert.equal(fs.existsSync(f.privateModule), false)
    const oldTest = path.join(
      f.runs,
      historical.id,
      'source',
      f.contract.testFile
    )

    assert.match(fs.readFileSync(oldTest, 'utf8'), /retired-proof-helper/)
    const result = await f.service.waitTargetAssessment(
      f.service.startTargetAssessment(f.request, LOCAL_ACTOR)
    )

    assert.equal(result.projection.eligible, true)
    assert.equal(result.result.targetContract.status, 'passed')
    assert.deepEqual(
      result.slots.map((slot) => slot.role),
      ['target']
    )
    assert.equal(JSON.stringify(f.service.get(f.acceptedProofId)), original)
  } finally {
    await f.service.close()
    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})

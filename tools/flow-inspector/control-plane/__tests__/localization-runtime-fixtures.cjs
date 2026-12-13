/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict')
const test = require('node:test')
const { main } = require('../cli.cjs')
const { localizationFixture } = require('./localization-runtime-fixture.cjs')
const pixiCaseIds =
  require('../../../../packages/render-engine-pixi/navigation-flow-contracts.json')
    .flows.flatMap((flow) => flow.cases.map((item) => item.id))
    .sort()
const executionCaseIds =
  require('../../../../apps/asyra-design/flow-contracts.json')
    .flows.flatMap((flow) => flow.cases.map((item) => item.id))
    .sort()

const executionFaultScenarios = [
  'omit-registered-tools',
  'misclassify-combined-tool',
  'ignore-canonical-evidence'
]

async function proveExecutionRecovery(t, scenarioIndex) {
  const fixture = localizationFixture()

  t.after(() => fixture.restore())
  t.diagnostic('Execution evidence: ' + fixture.directory)
  const baseline = await fixture.run('execution')

  assert.equal(baseline.result.code, 0, baseline.result.output)
  assert.deepEqual(
    baseline.record.cases
      .flatMap((item) => item.locations.map((location) => location.caseId))
      .sort(),
    executionCaseIds
  )
  assert.ok(
    baseline.record.cases.every((item) => item.resolution === 'mapped'),
    JSON.stringify(baseline.record.issues)
  )
  assert.deepEqual(
    [
      ...new Set(baseline.record.cases.map((item) => item.locations[0].stepId))
    ].sort(),
    ['apply', 'compose', 'inspect', 'observe', 'prepare', 'request', 'settle']
  )
  const scenarios = executionFaultScenarios.slice(0, scenarioIndex + 1)

  for (const scenario of scenarios) {
    fixture.mutateExecution(scenario)
  }

  const fault = await fixture.run('execution')

  assert.equal(fault.result.code, 1, fault.result.output)
  const failed = fault.record.cases.filter((item) => item.status === 'failed')

  assert.deepEqual(
    failed.map((item) => item.locations[0].caseId).sort(),
    scenarios
      .flatMap(
        (id) =>
          require('../../../../apps/asyra-design/flow-contracts.json').scenarios.find(
            (entry) => entry.id === id
          ).expectedFailedCaseIds
      )
      .sort()
  )
  for (const item of failed) {
    assert.equal(item.resolution, 'mapped')
    assert.equal(item.locations[0].targetId, 'ai-execution-flow')
    assert.ok(item.locations[0].implementationPaths.length)
    assert.ok(item.failureDetails.some((error) => error.message && error.stack))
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
  const failedRecord = fixture.reader.get(fault.record.id)

  fixture.restore()
  const recovery = await fixture.run('execution')

  assert.equal(recovery.result.code, 0, recovery.result.output)
  assert.equal(recovery.record.source.digest, baseline.record.source.digest)
  assert.ok(
    fixture.reader.list().currentCases.every((item) => item.status === 'passed')
  )
  assert.deepEqual(fixture.reader.get(failedRecord.id), failedRecord)
}

module.exports = {
  assert,
  test,
  main,
  localizationFixture,
  pixiCaseIds,
  executionCaseIds,
  executionFaultScenarios,
  proveExecutionRecovery
}

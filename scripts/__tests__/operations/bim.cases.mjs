import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { inspectFramework } from '../../../apps/asyra-bim/scripts/framework-cases.mjs'
import { evidenceDirectory } from '../../../apps/asyra-bim/scripts/verification-files.mjs'
import fs from 'node:fs'

test('each verification attempt starts with a new empty evidence directory', (t) => {
  const first = evidenceDirectory('verification-attempt')

  t.after(() => fs.rmSync(first, { recursive: true, force: true }))
  fs.writeFileSync(path.join(first, 'unit.json'), 'stale')
  const second = evidenceDirectory('verification-attempt')

  t.after(() => fs.rmSync(second, { recursive: true, force: true }))
  assert.notEqual(first, second)
  assert.deepEqual(fs.readdirSync(second), [])
})

test('a summary cannot hide skipped, missing, duplicated or substituted assertions', () => {
  const group = {
    name: 'geometry',
    directory: 'app',
    files: ['a.ts', 'b.ts'],
    minimum: 2
  }
  const report = {
    success: true,
    numPassedTests: 2,
    numTotalTests: 2,
    testResults: group.files.map((name) => ({
      name: path.resolve('app', name),
      status: 'passed',
      assertionResults: [{ status: 'passed', fullName: 'opens' }]
    }))
  }

  const accepted = (result, status = 0) =>
    inspectFramework(group, result, status, '.').passed

  assert.equal(accepted(report), true)
  assert.equal(accepted(report, 1), false)
  assert.equal(accepted({ ...report, numPassedTests: 1 }), false)
  const dirty = structuredClone(report)

  dirty.testResults[1].assertionResults[0].status = 'pending'
  assert.equal(accepted(dirty), false)
  const duplicate = structuredClone(report)

  duplicate.testResults[1].assertionResults.push(
    duplicate.testResults[1].assertionResults[0]
  )
  duplicate.numPassedTests = duplicate.numTotalTests = 3
  assert.equal(accepted(duplicate), false)
  assert.equal(
    accepted({
      ...report,
      testResults: [report.testResults[0], report.testResults[0]]
    }),
    false
  )
})

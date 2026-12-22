import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { testFolder } from './worker-fixture.mjs'
import { compareSamples, prepareManager } from '../../ci/acceptance/measure.mjs'

test('each sample provisions only the locked offline manager in a private home before timing', (t) => {
  const folder = testFolder(t)
  const manifest = path.join(folder, 'package.json')
  const calls = []
  let active

  const invoke = (tool, args, options) => {
    const { cwd, env } = options

    assert.equal(cwd, folder)
    assert.equal(env.COREPACK_ENABLE_NETWORK, '0')
    assert.equal(env.TMPDIR, folder)
    if (calls.length) {
      assert.equal(path.dirname(env.HOME), folder)
      active = env.HOME
      assert.equal(env.COREPACK_HOME, undefined)
    }

    calls.push([tool, ...args])

    return '1.2.3\n'
  }

  const set = (packageManager) =>
    fs.writeFileSync(
      manifest,
      JSON.stringify({ packageManager, type: 'module' })
    )

  set('yarn@latest')
  assert.throws(() => prepareManager(folder, invoke))
  set('yarn@1.2.3')
  const home = prepareManager(folder, invoke)

  assert.equal(home, active)
  const entry = path.join(home, 'manager.js')

  fs.writeFileSync(entry, 'require("node:assert/strict").ok(module.exports)')
  execFileSync(process.execPath, [entry], { cwd: folder })
  const archive = path.join(folder, 'manager.tgz')

  assert.deepEqual(calls, [
    ['corepack', 'pack', 'yarn@1.2.3', '--output', archive],
    ['corepack', 'install', '--global', '--cache-only', archive],
    ['yarn', '--version']
  ])
  set('yarn@1.2.4')
  calls.length = 0
  assert.throws(() => prepareManager(folder, invoke), /manager version/)
})

test('paired measurement rejects missing work, mixed policies, lock drift and incomplete sequences', () => {
  const side = (revision) => ({
    revision,
    implementation: revision,
    source: { oid: 'a'.repeat(40), mode: '100644' },
    lock: 'lock',
    file: 'src/sample.ts',
    scenarios: ['cold', 'cross', 'changed', 'identical'].map((name, index) => ({
      name,
      patch: String(Math.min(3, index + 1)).repeat(40),
      required: ['a', 'b'],
      outcomes: ['a', 'b'].map((id) => ({ id, status: 'passed' })),
      commands: index === 3 ? 0 : 2,
      reports: index === 3 ? 0 : 2,
      reusedResults: index === 3 ? 2 : 0,
      preparation: [],
      groups: index === 3 ? 0 : 1,
      workerReads: index === 3 ? [] : [{ calls: 2, objects: 3, bytes: 100 }],
      plannerReads: { calls: 2, objects: 3, bytes: 100 },
      transferredBytes: 90,
      timings: {
        planning: 1,
        worker: 4,
        setup: 2,
        tools: 1,
        validation: 2,
        total: 7
      }
    }))
  })

  const sample = { baseline: side('old'), candidate: side('new') }
  const result = compareSamples([
    sample,
    structuredClone(sample),
    structuredClone(sample)
  ])

  assert.equal(result.cold.candidate.total.median, 7)
  assert.throws(() => compareSamples([]))
  for (const change of [
    (value) => (value.source.oid = 'b'.repeat(40)),
    (value) => (value.source.mode = '100755'),
    (value) => (value.scenarios[1].patch = 'e'.repeat(40)),
    (value) => value.scenarios.pop(),
    (value) => value.scenarios[0].required.pop(),
    (value) => value.scenarios[1].outcomes.pop(),
    (value) => (value.scenarios[1].outcomes[0].status = 'failed'),
    (value) => (value.scenarios[2].outcomes[0].id = 'b'),
    (value) => (value.lock = 'different'),
    (value) => (value.implementation = 'old'),
    (value) => (value.file = 'other.ts'),
    (value) => (value.scenarios[0].timings.worker = NaN),
    (value) => value.scenarios[0].commands++,
    (value) => value.scenarios[0].transferredBytes++
  ]) {
    const altered = structuredClone(sample)

    change(altered.candidate)
    assert.throws(() => compareSamples([sample, altered]))
  }

  const different = structuredClone(sample)

  different.candidate.source.oid = 'b'.repeat(40)
  assert.throws(() => compareSamples([different], { sameSource: true }))
  assert.equal(compareSamples([different]).cold.baseline.total.median, 7)
  for (const change of [
    (row) => row.reports--,
    (row) => (row.commands = 0),
    (row) => row.commands++,
    (row) => row.workerReads.pop(),
    (row) => (row.plannerReads.bytes = -1),
    (row) => row.reusedResults++,
    (row) => row.preparation.push('unknown')
  ]) {
    const single = structuredClone(sample)

    change(single.candidate.scenarios[0])
    assert.throws(() => compareSamples([single]))
  }
})

test('measurement keeps immutable Git objects within a single scenario or worker and batches only requested inputs', async () => {
  const { sampleInputs } = await import('../../ci/acceptance/sample-inputs.mjs')
  const trees = await import('../../ci/planning/trees.mjs')
  const names = [
    'scripts/ci/planning/trees.mjs',
    'scripts/ci/planning/plan.mjs',
    'scripts/ci/planning/identity.mjs',
    'scripts/ci/hosted/receipts.mjs'
  ]
  const entries = trees.parseTree(
    trees.gitBytes(['ls-tree', '-rz', 'HEAD', '--', ...names])
  )
  const edit = names[0]
  const source = sampleInputs(trees, entries, edit)
  const changes = source.change(2)
  const first = source.scenario(1, changes)
  const second = source.scenario(1, changes)
  const requested = names.slice(0, 3)

  for (const attempt of [first, second]) {
    assert.deepEqual(attempt.counts, { calls: 0, objects: 0, bytes: 0 })
    attempt.base.prefetch(requested)
    attempt.current.prefetch(requested)
    assert.equal(attempt.counts.calls, 2)
    assert.equal(attempt.counts.objects, 2)
    assert.notDeepEqual(attempt.base.bytes(edit), attempt.current.bytes(edit))
    assert.deepEqual(attempt.current.bytes(edit), changes.bytes)
  }

  const selected = Object.fromEntries(
    requested.map((f) => [f, first.current.entries.get(f)])
  )

  for (let i = 0; i < 2; i++) {
    const worker = source.worker(selected, changes)

    assert.equal(worker.counts.calls, 0)
    worker.prefetch(new Set(requested))
    for (const f of requested) {
      assert.deepEqual(worker.source(f), first.current.bytes(f))
    }

    worker.prefetch(requested)
    assert.equal(worker.counts.calls, 2)
    assert.equal(worker.counts.objects, 2)
    assert.throws(() => worker.source(names[3]))
    assert.throws(() => source.worker(selected, source.change(3)))
  }

  const unchanged = source.worker({ [names[1]]: selected[names[1]] }, changes)

  assert.throws(() => unchanged.source(edit))
  assert.equal(source.change(3).patch, source.change(3).patch)
  assert.notEqual(source.change(3).patch, changes.patch)
})

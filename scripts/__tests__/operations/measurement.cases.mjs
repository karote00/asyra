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
    lock: 'lock',
    file: 'src/sample.ts',
    scenarios: ['cold', 'cross', 'changed', 'identical'].map((name, index) => ({
      name,
      required: ['a', 'b'],
      outcomes: ['a', 'b'].map((id) => ({ id, status: 'passed' })),
      commands: index === 3 ? 0 : 2,
      transferredBytes: 90,
      timings: { planning: 1, worker: 4, validation: 2, total: 7 }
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
})

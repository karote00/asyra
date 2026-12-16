import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import test from 'node:test'

test('CI builds checkout-local dependencies before invoking the repo and portable supervisor oracles', () => {
  const workflow = readFileSync(
    new URL('../../../../.github/workflows/main.yml', import.meta.url),
    'utf8'
  )
  const markers = [
    'Record original test job deadline',
    'Initialize test execution envelope',
    'run: node scripts/validation-checks.mjs --check "$VALIDATION_WORKSPACE"'
  ]

  function checkOrdering(source) {
    for (const marker of markers) {
      assert.equal(source.split(marker).length - 1, 1, marker)
      assert.ok(source.indexOf(marker) >= 0, marker)
    }

    for (let index = 1; index < markers.length; index++) {
      assert.ok(
        source.indexOf(markers[index - 1]) < source.indexOf(markers[index])
      )
    }
  }

  const workspaceJob = workflow.match(
    /\n {2}workspace-validation:\n([\s\S]*?)(?=\n {2}[a-zA-Z][\w-]*:\n|$)/
  )?.[1]

  assert.ok(workspaceJob)
  checkOrdering(workspaceJob)
  for (const marker of markers) {
    assert.throws(
      () => checkOrdering(workspaceJob.replace(marker, 'removed')),
      marker
    )
    assert.throws(() => checkOrdering(workspaceJob + '\n' + marker), marker)
  }

  const manifest = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
  )

  assert.equal(manifest.scripts['test:local'], manifest.scripts['test:ci'])

  function checkEntry(script) {
    const [command, runner, ...files] = script.split(/\s+/)

    assert.deepEqual([command, runner], ['node', '--test'])
    assert.deepEqual(files.sort(), [
      'scripts/__tests__/supervise-tests-ci.test.mjs',
      'scripts/__tests__/supervise-tests.test.mjs'
    ])
  }

  const supervisor = manifest.scripts['test:supervisor']

  checkEntry(supervisor)
  for (const nested of [
    supervisor + ' && npm run test:ci',
    supervisor + ' scripts/__tests__/another.test.mjs',
    supervisor.replace('node --test', 'node --test --import ./setup.mjs')
  ]) {
    assert.throws(() => checkEntry(nested), nested)
  }

  for (const hook of [
    'pretest:supervisor',
    'posttest:supervisor',
    'pretest:ci',
    'posttest:ci'
  ]) {
    assert.equal(manifest.scripts[hook], undefined, hook)
  }

  assert.equal(
    manifest.scripts['test:ci'],
    'python3 scripts/supervise-tests.py --'
  )
  assert.throws(() =>
    checkEntry(
      manifest.scripts['test:supervisor'] +
        ' scripts/__tests__/supervise-tests.test.mjs'
    )
  )
})

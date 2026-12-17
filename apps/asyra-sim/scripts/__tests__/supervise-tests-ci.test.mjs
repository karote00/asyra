import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import test from 'node:test'

test('CI stages the immutable worker plan before running the portable supervisor oracles', () => {
  const workflow = readFileSync(
    new URL('../../../../.github/workflows/main.yml', import.meta.url),
    'utf8'
  )
  const markers = [
    'name: source-plan-${{ github.run_attempt }}',
    'run: corepack enable && corepack install',
    'run: node scripts/ci/hosted/request.mjs worker'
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
    /\n {2}worker:\n([\s\S]*?)(?=\n {2}[a-zA-Z][\w-]*:\n|$)/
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

  function checkEntry(script) {
    const [command, runner, ...files] = script.split(/\s+/)

    assert.deepEqual([command, runner], ['node', '--test'])
    assert.deepEqual(files.sort(), [
      'scripts/__tests__/supervise-tests-ci.test.mjs',
      'scripts/__tests__/supervise-tests.test.mjs'
    ])
  }

  function checkCommands(scripts) {
    for (const name of ['test:local', 'test:ci', 'test:supervisor']) {
      for (const prefix of ['pre', 'post']) {
        assert.ok(!Object.hasOwn(scripts, prefix + name), prefix + name)
      }
    }

    for (const name of ['test:local', 'test:ci']) {
      assert.equal(scripts[name], 'python3 scripts/supervise-tests.py --', name)
    }

    checkEntry(scripts['test:supervisor'])
  }

  const { scripts } = manifest
  const supervisor = scripts['test:supervisor']

  checkCommands(scripts)
  for (const nested of [
    supervisor + ' && npm run test:ci',
    supervisor + ' scripts/__tests__/another.test.mjs',
    supervisor + ' scripts/__tests__/supervise-tests.test.mjs',
    supervisor.replace('node --test', 'node --test --import ./setup.mjs')
  ]) {
    assert.throws(
      () => checkCommands({ ...scripts, 'test:supervisor': nested }),
      nested
    )
  }

  for (const name of ['test:local', 'test:ci', 'test:supervisor']) {
    for (const prefix of ['pre', 'post']) {
      const hook = prefix + name

      assert.throws(
        () => checkCommands({ ...scripts, [hook]: 'npm run test:ci' }),
        { message: hook }
      )
    }
  }

  for (const name of ['test:local', 'test:ci']) {
    const expanded = scripts[name] + ' && npm run test:supervisor'

    assert.throws(() => checkCommands({ ...scripts, [name]: expanded }), {
      name: 'AssertionError'
    })
  }
})

/* global URL */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runVerification } from '../production-artifact-verification.mjs'

const identities = ['asyra-bim', 'asyra-sim', 'asyra-design', 'asyra-framework']
const tasks = [
  '@asyra/asyra-bim#build:asyra-bim',
  '@asyra/asyra-sim#react:build',
  '@asyra/asyra-design#react:build',
  '@asyra/asyra-framework-site#build:asyra-framework-site'
]
const browserSource = readFileSync(
  new URL('./production-artifacts.browser.test.mjs', import.meta.url),
  'utf8'
)
const titles = [...browserSource.matchAll(/test\(\s*'([^']+)'/g)].map(
  (match) => match[1]
)

test('production artifact browser tests use runner Chrome in every environment', () => {
  assert.match(browserSource, /channel:\s*'chrome'/)
  assert.doesNotMatch(browserSource, /process\.env\.CI\s*\?/)
})

function capture(mode, apps) {
  const calls = []

  runVerification(mode, apps, (command, args) => {
    calls.push([command, ...args])

    return { status: 0 }
  })

  return calls
}

for (let mask = 1; mask < 16; mask++) {
  const selected = identities.filter((_, index) => mask & (1 << index))

  test(`verification scopes build and browser work to ${selected.join(', ')}`, () => {
    const input = JSON.stringify(selected)
    const builds = capture('build', input)

    assert.deepEqual(builds[0], [
      'yarn',
      'turbo',
      'run',
      ...tasks.filter((_, index) => mask & (1 << index)),
      '--concurrency=2'
    ])
    assert.equal(builds.length, selected.includes('asyra-design') ? 2 : 1)
    if (selected.includes('asyra-design')) {
      assert.deepEqual(builds[1], [
        'yarn',
        'workspace',
        '@asyra/asyra-design',
        'typecheck'
      ])
    }

    const checks = capture('test', input)

    assert.equal(checks.length, 1)
    assert.equal(checks[0][0], process.execPath)
    const pattern = new RegExp(
      checks[0]
        .find((arg) => arg.startsWith('--test-name-pattern='))
        .split('=')[1]
    )
    const owners = {
      BIM: 'asyra-bim',
      Sim: 'asyra-sim',
      Design: 'asyra-design',
      Website: 'asyra-framework',
      'Asyra FieldScope': 'asyra-fieldscope'
    }

    const coveredOwners = new Set()

    for (const title of titles) {
      const owner = Object.entries(owners).find(([label]) =>
        title.startsWith(`${label} production `)
      )?.[1]

      assert.ok(
        owner,
        'Every browser case must have an explicit selection owner'
      )
      coveredOwners.add(owner)
      assert.equal(pattern.test(title), selected.includes(owner), title)
    }

    assert.deepEqual([...coveredOwners].sort(), Object.values(owners).sort())
  })
}

test('empty artifact input never selects every build or browser suite', () => {
  for (const mode of ['build', 'test']) {
    for (const missing of [undefined, '', '[]']) {
      assert.throws(() => capture(mode, missing), /selected Apps/)
    }
  }
})

test('a standalone graph check applies only to an explicit artifact selection', () => {
  const calls = []

  const execute = (command, args) => {
    calls.push([command, ...args])

    return { status: 0 }
  }

  assert.throws(() =>
    runVerification('build', '', execute, { checkGraph: true })
  )
  assert.equal(calls.length, 0)
  runVerification('build', '["asyra-sim"]', execute, { checkGraph: true })
  assert.deepEqual(calls, [
    ['yarn', 'gen:turbo:check'],
    ...capture('build', '["asyra-sim"]')
  ])
})

test('invalid selections and modes fail before any work starts', () => {
  let calls = 0

  const execute = () => {
    calls++

    return { status: 0 }
  }

  for (const input of [
    '[]',
    'null',
    '{}',
    '"asyra-framework"',
    'broken',
    '["unknown"]',
    '["asyra-sim","asyra-sim"]'
  ]) {
    assert.throws(() => runVerification('build', input, execute))
  }

  assert.throws(() => runVerification('deploy', '', execute))
  assert.equal(calls, 0)
})

test('a failed build stops typecheck and any later command', () => {
  let calls = 0

  assert.throws(
    () =>
      runVerification('build', '["asyra-design"]', () => ({
        status: ++calls === 1 ? 1 : 0
      })),
    /Verification failed/
  )
  assert.equal(calls, 1)
  assert.throws(
    () =>
      runVerification('test', '["asyra-bim"]', () => ({
        status: null,
        signal: 'SIGTERM'
      })),
    /Verification failed/
  )
})

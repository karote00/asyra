import { mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { deploymentApps } from '../cloudflare-targets.mjs'
import { runDeploymentVerification } from '../app-cloudflare.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { runVerification } from '../production-artifact-verification.mjs'

const identities = ['asyra-bim', 'asyra-sim', 'asyra-design', 'asyra-framework']
const tasks = [
  '@asyra/asyra-bim#build:asyra-bim',
  '@asyra/asyra-sim#react:build',
  '@asyra/asyra-design#react:build',
  '@asyra/asyra-framework-site#build:asyra-framework-site'
]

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

    for (const [label, owner] of Object.entries(owners)) {
      assert.equal(
        pattern.test(label + ' production probe'),
        selected.includes(owner)
      )
    }

    assert.equal(pattern.test('Unknown production probe'), false)
  })
}

test('artifact evidence requires each selected owner and rejects failed, skipped and duplicate cases', async () => {
  const { verifyArtifactCases } =
    await import('../production-artifact-reporter.mjs')

  const pass = (name) => ({ type: 'test:pass', data: { name } })

  const design = pass('Design production editing')
  const field = pass('Asyra FieldScope production editing')
  const selected = ['asyra-design', 'asyra-fieldscope']

  await verifyArtifactCases([design, field], selected)
  for (const events of [
    [],
    [design],
    [design, design, field],
    [design, field, pass('BIM production unexpected')],
    [design, { ...field, type: 'test:fail' }],
    [design, { ...field, data: { ...field.data, skip: true } }],
    [design, { ...field, data: { ...field.data, todo: true } }]
  ]) {
    await assert.rejects(verifyArtifactCases(events, selected))
  }
})

test('Design production verification selects the direct application build', () => {
  assert.equal(
    capture('build', '["asyra-design"]')[0][3],
    '@asyra/asyra-design#react:build'
  )
})

test('the artifact runner requires actual passing cases and rejects an empty match', () => {
  const run = (file) =>
    runVerification('test', '["asyra-design"]', (command, args, options) => {
      const env = { ...process.env, ...options.env }

      delete env.NODE_TEST_CONTEXT
      assert.equal(
        args.at(-1),
        'scripts/__tests__/production-artifacts.browser.test.mjs'
      )
      // Formal non-browser tests exercise both real Node reporter paths.
      const execution = spawnSync(command, [...args.slice(0, -1), file], {
        env,
        encoding: 'utf8',
        timeout: 30000
      })

      if (execution.status !== 0) {
        assert.match(
          execution.stderr,
          /Missing production artifact evidence for Design/
        )
      }

      return execution
    })

  assert.throws(
    () => run('scripts/__tests__/fixtures/sibling-probe.mjs'),
    /Verification failed/
  )
  run('scripts/__tests__/fixtures/artifact-probe.mjs')
})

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

test('each Pages target dispatches its exact build and browser cases', (t) => {
  const expected = [
    ['asyra-design', 'Design'],
    ['asyra-fieldscope', 'Asyra FieldScope'],
    ['asyra-sim', 'Sim'],
    ['asyra-bim', 'BIM']
  ]

  const temp = path.resolve(import.meta.dirname, '../../tmp')

  mkdirSync(temp, { recursive: true })
  const root = mkdtempSync(path.join(temp, 'matrix-'))

  t.after(() => rmSync(root, { force: true, recursive: true }))
  for (const target of [...expected.map(([id]) => id), 'all']) {
    const apps = deploymentApps(target)
    const selected = expected.filter(
      ([id]) => target === 'all' || id === target
    )

    assert.deepEqual(
      apps.map(({ id }) => id),
      selected.map(([id]) => id)
    )
    const calls = []

    for (const mode of ['build', 'test']) {
      runDeploymentVerification(mode, target, (command, args) => {
        calls.push([command, ...args])

        return { status: 0 }
      })
    }

    assert.deepEqual(calls[0], ['yarn', 'gen:turbo:check'])
    assert.deepEqual(calls[1], [
      'yarn',
      'turbo',
      'run',
      ...apps.map(({ id }) =>
        id === 'asyra-bim'
          ? '@asyra/asyra-bim#build:asyra-bim'
          : '@asyra/' + id + '#react:build'
      ),
      '--concurrency=2'
    ])
    assert.equal(
      calls.some((call) => call.includes('typecheck')),
      apps.some(({ id }) => id === 'asyra-design')
    )
    const pattern = calls
      .at(-1)
      .find((arg) => arg.startsWith('--test-name-pattern='))
      .split('=')[1]

    assert.equal(
      pattern,
      '^(' + selected.map(([, title]) => title).join('|') + ') production '
    )

    const output = path.join(root, target)
    const run = spawnSync(
      process.execPath,
      [
        path.resolve(import.meta.dirname, '../app-cloudflare.mjs'),
        'matrix',
        target
      ],
      { env: { GITHUB_OUTPUT: output }, encoding: 'utf8' }
    )

    assert.equal(run.status, 0, run.stderr)
    const include = apps.map(({ id, project, origin }) => ({
      app: id,
      project,
      origin
    }))

    assert.equal(
      readFileSync(output, 'utf8'),
      'matrix=' + JSON.stringify({ include }) + '\n'
    )
  }
})

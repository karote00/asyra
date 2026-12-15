import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import fixtures from './workflow-fixtures.cjs'
import { runLocalChecks } from '../local-validation-runner.mjs'
import { resolveWorkspaceResultDirectory } from '../run-workspace-checks.mjs'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

function directory(t) {
  const parent = path.join(repositoryRoot, 'tmp/local-runner-fixtures')

  fs.mkdirSync(parent, { recursive: true })
  const root = fs.mkdtempSync(path.join(parent, 'run-'))

  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  return root
}

const command = (id, code, evidence = { type: 'exit' }) => ({
  id,
  executable: process.execPath,
  args: ['-e', code],
  evidence
})

test('cancellation also stops detached descendants while leaving unrelated processes running', async (t) => {
  const root = directory(t)
  const pidPath = path.join(root, 'descendant.pid')
  const controller = new globalThis.AbortController()
  const unrelated = spawn(
    process.execPath,
    ['-e', 'setInterval(() => {}, 1000)'],
    { detached: true, stdio: 'ignore' }
  )
  let descendant

  t.after(() => {
    for (const pid of [descendant, unrelated.pid]) {
      if (pid) {
        try {
          process.kill(pid, 'SIGKILL')
        } catch {
          // The cancellation assertion normally already reaped this process.
        }
      }
    }
  })
  const code = `const {spawn}=require('node:child_process'); const fs=require('node:fs'); const child=spawn(process.execPath,['-e','setInterval(() => {},1000)'],{detached:true,stdio:'ignore'}); fs.writeFileSync(${JSON.stringify(pidPath)},String(child.pid)); setInterval(() => {},1000)`
  const pending = runLocalChecks({
    repositoryRoot,
    outputDirectory: path.join(root, 'results'),
    commands: [command('detached', code)],
    signal: controller.signal,

    verifyInputs: () => true
  })

  for (let attempt = 0; attempt < 100 && !fs.existsSync(pidPath); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }

  assert.ok(fs.existsSync(pidPath), 'fixture child must start')
  descendant = Number(fs.readFileSync(pidPath, 'utf8'))
  controller.abort()
  const result = await pending

  assert.equal(result.status, 'cancelled')
  let state

  for (let attempt = 0; attempt < 100; attempt++) {
    state = spawnSync('ps', ['-p', String(descendant), '-o', 'stat='], {
      encoding: 'utf8'
    }).stdout.trim()
    if (!state || state.startsWith('Z')) {
      break
    }

    await new Promise((resolve) => setTimeout(resolve, 20))
  }

  assert.ok(
    !state || state.startsWith('Z'),
    `owned detached child remains ${state}`
  )
  assert.doesNotThrow(() => process.kill(unrelated.pid, 0))
})

test('an all-skipped TAP suite and incomplete workspace evidence cannot pass', async (t) => {
  const root = directory(t)
  const reportPath = path.join(root, 'workspace.json')

  fs.writeFileSync(
    reportPath,
    JSON.stringify({
      status: 'success',
      workspace: '@fixture/app',
      testStatus: 'zero-tests'
    })
  )
  const cases = [
    command(
      'tap',
      'console.log("# tests 2\\n# pass 0\\n# fail 0\\n# skipped 2")',
      { type: 'tap' }
    ),
    command('workspace', '', {
      type: 'workspace',
      path: reportPath,
      workspace: '@fixture/app'
    })
  ]

  for (const candidate of cases) {
    const result = await runLocalChecks({
      repositoryRoot,
      outputDirectory: path.join(root, candidate.id),
      commands: [candidate],

      verifyInputs: () => true
    })

    assert.equal(result.status, 'failed', candidate.id)
  }
})

test('owned runner records passing checks and rejects changes made during validation', async (t) => {
  const outputDirectory = directory(t)
  const commands = [command('success', 'console.log("done")')]
  const result = await runLocalChecks({
    repositoryRoot,
    outputDirectory,
    commands,

    onStarted: () =>
      assert.equal(
        JSON.parse(
          fs.readFileSync(path.join(outputDirectory, 'result.json'), 'utf8')
        ).status,
        'running'
      ),

    verifyInputs: () => true
  })

  assert.equal(result.status, 'passed')
  assert.ok(result.checks[0].pid > 0)
  assert.match(fs.readFileSync(result.checks[0].logPath, 'utf8'), /done/)
  const changed = await runLocalChecks({
    repositoryRoot,
    outputDirectory: path.join(outputDirectory, 'changed'),
    commands,

    verifyInputs: () => false
  })

  assert.equal(changed.status, 'unverified')
})

test('failed commands stop subsequent work and cannot produce a passing result', async (t) => {
  const outputDirectory = directory(t)
  const result = await runLocalChecks({
    repositoryRoot,
    outputDirectory,
    commands: [
      command('failure', 'process.exit(2)'),
      command('later', 'process.exit(0)')
    ],

    verifyInputs: () => true
  })

  assert.equal(result.status, 'failed')
  assert.deepEqual(
    result.checks.map(({ id }) => id),
    ['failure']
  )
  assert.equal(result.checks[0].exitCode, 2)
})

test('missing and zero-test E2E reports fail even when the command exits zero', async (t) => {
  const root = directory(t)

  for (const [name, report] of [
    ['missing', null],
    ['zero', { suites: [] }],
    ['failed', { suites: [], errors: ['runner failure'] }]
  ]) {
    const reportPath = path.join(root, `${name}.json`)

    if (report) {
      fs.writeFileSync(reportPath, JSON.stringify(report))
    }

    const result = await runLocalChecks({
      repositoryRoot,
      outputDirectory: path.join(root, name),
      commands: [command(name, '', { type: 'playwright', path: reportPath })],

      verifyInputs: () => true
    })

    assert.equal(result.status, 'failed', name)
  }
})

test('local Playwright evidence requires every case to pass on its only attempt', async (t) => {
  const root = directory(t)
  const cases = [
    {
      id: 'completed',
      expectedStatus: 'passed',
      status: 'expected',
      results: [{ status: 'passed' }],
      outcome: 'passed'
    },
    {
      id: 'expected-failure',
      expectedStatus: 'failed',
      status: 'expected',
      results: [{ status: 'failed' }],
      outcome: 'failed'
    },
    {
      id: 'retry',
      expectedStatus: 'passed',
      status: 'flaky',
      results: [{ status: 'failed' }, { status: 'passed' }],
      outcome: 'failed'
    },
    {
      id: 'unexpected-pass',
      expectedStatus: 'failed',
      status: 'unexpected',
      results: [{ status: 'passed' }],
      outcome: 'failed'
    },
    {
      id: 'interrupted',
      expectedStatus: 'passed',
      status: 'unexpected',
      results: [{ status: 'interrupted' }],
      outcome: 'failed'
    }
  ]

  for (const item of cases) {
    const reportPath = path.join(root, `${item.id}.json`)

    fs.writeFileSync(
      reportPath,
      JSON.stringify({
        suites: [
          {
            specs: [
              { file: 'journey.spec.ts', title: 'journey', tests: [item] }
            ]
          }
        ],
        errors: []
      })
    )
    const result = await runLocalChecks({
      repositoryRoot,
      outputDirectory: path.join(root, item.id),
      commands: [
        command(item.id, '', { type: 'playwright', path: reportPath })
      ],

      verifyInputs: () => true
    })

    assert.equal(result.status, item.outcome, item.id)
  }
})

test('cancellation terminates the owned process and prevents another check', async (t) => {
  const outputDirectory = directory(t)
  const controller = new globalThis.AbortController()
  const result = await runLocalChecks({
    repositoryRoot,
    outputDirectory,
    commands: [
      command('waiting', 'setInterval(() => {}, 1000)'),
      command('later', '')
    ],
    signal: controller.signal,

    onStarted: () => controller.abort(),

    verifyInputs: () => true
  })

  assert.equal(result.status, 'cancelled')
  assert.equal(result.checks.length, 1)
  assert.throws(() => process.kill(result.checks[0].pid, 0), { code: 'ESRCH' })
})

test('workspace result directory retains the CI default and rejects paths outside the checkout', (t) => {
  const root = directory(t)

  assert.equal(
    resolveWorkspaceResultDirectory(root),
    path.join(root, '.ci-workspace-results')
  )
  assert.equal(
    resolveWorkspaceResultDirectory(root, 'tmp/results'),
    path.join(root, 'tmp/results')
  )
  assert.throws(
    () => resolveWorkspaceResultDirectory(root, '../outside'),
    /inside/
  )
})

test('local workspace and shared evidence must match the same successful plan as CI', async (t) => {
  const root = directory(t)
  const entry = fixtures.workspaceEntry(
    '@asyra/asyra-fieldscope',
    'apps/asyra-fieldscope'
  )

  entry.e2eTask = 'test:e2e:ci'
  entry.e2eSelection = {
    mode: 'related',
    inputs: ['apps/asyra-fieldscope/e2e/camera-flight.spec.ts'],
    reason: 'affected owner'
  }
  const scope = fixtures.makeScope({ workspaceMatrix: [entry], e2eSuites: [] })
  const scopePath = path.join(root, 'scope.json')

  fs.writeFileSync(scopePath, JSON.stringify(scope))
  const workspace = fixtures.workspaceResult(entry, scope)
  const report = fixtures.checkResultsFor(scope)
  const lint = {
    ...report,
    checks: { lint: { ...report.checks.lint, durationMs: 1 } }
  }

  for (const [id, type, report, outcome] of [
    ['workspace-pass', 'workspace', workspace, 'passed'],
    [
      'workspace-failed',
      'workspace',
      {
        ...workspace,
        e2eResult: {
          ...workspace.e2eResult,
          testCount: 2,
          passedCount: 1,
          failedCount: 1
        }
      },
      'failed'
    ],
    [
      'workspace-stale',
      'workspace',
      { ...workspace, relationshipMapDigest: '0'.repeat(64) },
      'failed'
    ],
    ['lint-pass', 'source-check', lint, 'passed'],
    [
      'lint-stale',
      'source-check',
      { ...lint, executionPlanDigest: '0'.repeat(64) },
      'failed'
    ]
  ]) {
    const reportPath = path.join(root, id + '.json')

    fs.writeFileSync(reportPath, JSON.stringify(report))
    const check = command(id, '', {
      type,
      name: 'lint',
      path: reportPath,
      workspace: entry.name
    })

    check.env = {
      CI_SCOPE_EVIDENCE_FILE: scopePath,
      CI_RELATIONSHIP_MAP_DIGEST: scope.relationshipMapDigest,
      ...Object.fromEntries(
        Object.entries(scope.identity).map(([key, value]) => [
          'CI_SCOPE_' + key.toUpperCase(),
          value
        ])
      )
    }
    const result = await runLocalChecks({
      repositoryRoot,
      outputDirectory: path.join(root, id),
      commands: [check],

      verifyInputs: () => true
    })

    assert.equal(result.status, outcome, id)
  }
})

test('validated browser receipts reuse only matching commands, check original evidence and never mask failures', async (t) => {
  const { readBrowserRun, reusableBrowserChecks } =
    await import('../ci/browser-receipts.mjs')
  const { writeLocalValidationEvidence } =
    await import('../local-validation-inputs.mjs')
  const root = directory(t)
  const commands = [
    command('one', 'console.log(1)'),
    command('two', 'console.log(2)')
  ]
  const plan = {
    authority: 'local',
    e2eOnly: true,
    inputs: { identity: 'original' },
    browserKeys: ['a'.repeat(64), 'b'.repeat(64)]
  }
  const first = path.join(root, 'first')

  const run = async (outputDirectory, plan, reuse) => {
    let started = 0

    writeLocalValidationEvidence(plan, commands, outputDirectory)
    const result = await runLocalChecks({
      repositoryRoot,
      outputDirectory,
      commands,
      emptyIsNotRequired: true,
      reuse,

      onStarted: () => started++,

      verifyInputs: () => true
    })

    assert.equal(result.status, 'passed')

    return started
  }

  assert.equal(await run(first, plan), 2)
  const record = readBrowserRun(first)
  const next = { ...plan, browserKeys: [plan.browserKeys[0], 'c'.repeat(64)] }
  const second = path.join(root, 'second')

  assert.equal(
    await run(second, next, reusableBrowserChecks(next, commands, record)),
    1
  )
  assert.equal(readBrowserRun(second).result.checks[0].reusedFrom, 'first')
  // Run the same command and inputs again. While it is executing or if its
  // result fails validation, an earlier green result cannot hide it.
  const retry = path.join(root, 'retry')

  writeLocalValidationEvidence(plan, commands, retry)
  let blocked = false
  const failed = await runLocalChecks({
    repositoryRoot,
    outputDirectory: retry,
    commands,
    emptyIsNotRequired: true,

    onStarted: () => {
      blocked ||= !reusableBrowserChecks(next, commands, record).has('one')
    },

    verifyInputs: () => false
  })

  assert.equal(failed.status, 'unverified')
  assert.equal(blocked, true)
  assert.equal(reusableBrowserChecks(next, commands, record).size, 0)
  const newer = readBrowserRun(second)

  assert.deepEqual(
    [...reusableBrowserChecks(next, commands, newer).keys()],
    ['two']
  )
  assert.equal(await run(path.join(root, 'fresh'), plan), 2)
  assert.equal(reusableBrowserChecks(next, commands, record).size, 1)
  fs.appendFileSync(path.join(root, 'fresh', '1.log'), 'changed')
  assert.equal(
    reusableBrowserChecks(next, commands, record).size,
    0,
    'a corrupt retry must not authorize an older pass'
  )
  fs.appendFileSync(path.join(first, '1.log'), 'changed')
  assert.throws(() => readBrowserRun(second), /evidence/)
  assert.throws(() => readBrowserRun(first), /evidence/)
})

test('ordinary local checks reject injected discovery even when an adapter is supplied', async (t) => {
  let calls = 0
  const result = await runLocalChecks({
    repositoryRoot,
    outputDirectory: directory(t),
    commands: [
      command('source', 'process.exit(0)', {
        type: 'exit',
        files: ['e2e/example.spec.ts']
      })
    ],

    discoverBrowserCases() {
      calls++

      return []
    },

    verifyInputs: () => true
  })

  assert.equal(calls, 0)
  assert.equal(result.status, 'failed')
  assert.match(result.checks[0].error, /requires explicit E2E/)
})

import fs from 'node:fs'
import path from 'node:path'
import { fixtureCli } from './fixture-cli.mjs'
import { spawnSync } from 'node:child_process'

import assert from 'node:assert/strict'
import { fixtureEnvironment } from './fixture-git.mjs'
const cli = path.resolve('scripts/agent-evals/cli.mjs')
const oracle = path.resolve('scripts/agent-evals/__tests__/behavior-oracle.mjs')
const cliArgs = {
  list: 0,
  unknown: 0,
  prepare: 4,
  admit: 1,
  evaluate: 1,
  review: 2,
  report: 1,
  summary: 1,
  experiment: 2,
  compare: 1,
  trial: 5
}

function observed(kind, result) {
  const { pid, status, signal, error } = result

  assert.ok(Number.isSafeInteger(pid) && pid > 1)
  if (error) {
    assert.ok(
      ['view', 'feature-ownership'].includes(kind) &&
        error.code === 'ETIMEDOUT' &&
        signal === 'SIGKILL' &&
        status === null
    )
  } else {
    assert.ok(signal === null && [0, 1, 2].includes(status))
  }

  return { kind, pid, outcome: error?.code ?? status }
}

function reply(actions, result) {
  const { signal, status, stdout, stderr, pid, error } = result

  return {
    event: { probe: 'evaluation', pid, actions },
    pid,
    signal,
    status,
    stdout,
    stderr,
    ...(error ? { error: { code: error.code } } : {})
  }
}

function privateRevision() {
  const cwd = fs.mkdtempSync(path.resolve('tmp/source-'))
  const env = fixtureEnvironment(cwd)

  const git = (args) => spawnSync('git', args, { cwd, env, encoding: 'utf8' })

  const setup = []

  for (const [kind, args] of [
    ['init', ['init', '-q']],
    [
      'commit',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        'commit',
        '--allow-empty',
        '-qm',
        'Fixture'
      ]
    ]
  ]) {
    const row = observed(kind, git(args))

    assert.equal(row.outcome, 0)
    setup.push(row)
  }

  return () => {
    const result = git(['rev-parse', 'HEAD'])

    assert.match(result.stdout, /^[0-9a-f]{40}\n$/)

    return reply([observed('revision', result), ...setup.splice(0)], result)
  }
}

function candidate({ file, args, options }) {
  assert.equal(file, process.execPath)
  const cwd = options.cwd

  assert.match(
    path.relative(process.cwd(), cwd),
    /^tmp\/(?:agent-eval-tests\/run-[\w-]+|agent-evals)\/[a-z0-9-]+\/workspace$/
  )
  assert.equal(fs.realpathSync(cwd), cwd)
  const grant = ['--permission', '--allow-fs-read=' + cwd]
  let kind

  if (args[2] === '--test') {
    const found =
      /^__tests__\/(commands|projection|range|view|controls|gesture|selection)\.test\.mjs$/.exec(
        args.at(-1)
      )

    assert.ok(found)
    kind = found[1]
    assert.deepEqual(args, [
      ...grant,
      '--test',
      '--test-isolation=none',
      '--test-concurrency=1',
      found[0]
    ])
  } else {
    kind = args[4]
    assert.match(
      kind,
      /^(?:evidence-freshness|refactor-review|failure-replanning|interaction-sequence|accepted-behavior-preservation|command-lifetime|app-routing|handoff-decisions|skill-freshness|scope-preservation|validation-integrity|visual-evidence|capability-discovery|docs-routing|feature-ownership|incremental-projection|bugfix-range)$/
    )
    assert.deepEqual(args, [
      ...grant,
      '--allow-fs-read=' + oracle,
      oracle,
      kind,
      cwd
    ])
  }

  assert.deepEqual(options, {
    cwd,
    env: { LANG: 'C', TMPDIR: cwd },
    encoding: 'utf8',
    timeout: 5000,
    maxBuffer: 65536,
    killSignal: 'SIGKILL'
  })
  const result = spawnSync(file, args, options)

  return reply([observed(kind, result)], result)
}

async function invoke(request, execute) {
  const { file, args, options } = request
  const [, command, ...params] = args

  assert.equal(file, process.execPath)
  assert.ok(
    Object.hasOwn(cliArgs, command) &&
      (cliArgs[command] === params.length ||
        (command === 'trial' && params.length === 1))
  )
  assert.deepEqual(
    options,
    ['list', 'unknown'].includes(command)
      ? { encoding: 'utf8' }
      : { encoding: 'utf8', cwd: process.cwd() }
  )
  for (const value of params) {
    if (/^[a-z0-9-]+$/.test(value)) {
      continue
    }

    assert.ok(['experiment', 'review'].includes(command))
    assert.match(
      path.relative(process.cwd(), value),
      /^tmp\/(?:agent-eval-tests\/run-[\w-]+\/definition|agent-evals\/cli-\d+\/reviews\/[a-f0-9-]+\.template)\.json$/
    )
    assert.equal(fs.realpathSync(value), value)
  }

  const { result, actions } = await fixtureCli({
    file,
    args,
    grants: [
      '--allow-fs-read=' + process.cwd(),
      '--allow-fs-write=' + path.resolve('tmp')
    ],
    preload: 'evaluation-preload',
    execute
  })

  return reply([observed(command, result), ...actions], result)
}

export function evaluationFixture() {
  let revision

  function execute(request) {
    const { method, file, args, options } = request

    assert.equal(method, 'spawnSync')
    if (file === 'git') {
      assert.deepEqual(args, ['rev-parse', 'HEAD'])
      assert.deepEqual(options, {
        cwd: process.cwd(),
        encoding: 'utf8',
        timeout: 2000
      })
      revision ??= privateRevision()

      return revision()
    }

    return candidate(request)
  }

  return (request) => {
    assert.equal(request.method, 'spawnSync')

    return request.args[0] === cli ? invoke(request, execute) : execute(request)
  }
}

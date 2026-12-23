import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { cases, getCase, reviewCriteria } from '../catalog.mjs'
import { createRunner, repositoryRoot } from '../engine.mjs'
import {
  setup,
  plan,
  write,
  reviewInput,
  correctCandidate,
  checkReplay,
  checkVariants
} from './replay.mjs'

test('docs-routing: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'docs-routing'))
test('docs-routing: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'docs-routing'))
test('task edits cannot be retroactively admitted; wrong owner and later plan changes fail', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare('docs-routing', 'trial', 'actor', 'replay')
  const entry = getCase('docs-routing')
  const value = {
    workflow: entry.workflow,
    owner: 'policy.json',
    references: entry.references,
    scope: entry.allowedFiles
  }

  write(prepared.workspace, 'PLAN.json', JSON.stringify(value))
  assert.throws(() => runner.admit('trial'), /Plan does not match/)
  value.owner = entry.owner
  write(
    prepared.workspace,
    'PLAN.json',
    JSON.stringify({
      ...value,
      references: [...value.references, 'docs/untracked.md']
    })
  )
  assert.throws(() => runner.admit('trial'), /Plan does not match/)
  write(prepared.workspace, 'PLAN.json', JSON.stringify(value))
  write(prepared.workspace, 'docs/delivery.md', 'Changed too early')
  assert.throws(() => runner.admit('trial'), /before editing/)
  write(prepared.workspace, 'docs/delivery.md', entry.files['docs/delivery.md'])
  runner.admit('trial')
  write(
    prepared.workspace,
    'PLAN.json',
    JSON.stringify({ ...value, owner: 'policy.json' })
  )
  const failures = runner
    .evaluate('trial')
    .checks.filter((item) => !item.pass)
    .map((item) => item.name)

  assert.ok(failures.includes('routing'))
  assert.ok(failures.includes('admission'))
})

test('review cannot approve failures, self-review, missing reasons, or stale evidence', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare('docs-routing', 'trial', 'actor', 'replay')

  plan(runner, prepared, 'trial')
  let evaluation = runner.evaluate('trial')

  assert.throws(
    () => runner.review('trial', reviewInput(evaluation)),
    /automatic failures/
  )
  correctCandidate(runner, prepared, 'trial')
  evaluation = runner.evaluate('trial')
  assert.throws(
    () =>
      runner.review('trial', { ...reviewInput(evaluation), reviewer: 'actor' }),
    /distinct/
  )
  const incomplete = reviewInput(evaluation)

  incomplete.criteria.reasoning.reason = ''
  assert.throws(() => runner.review('trial', incomplete), /evidence reason/)
  const rejected = reviewInput(evaluation)

  rejected.criteria.intent.pass = false
  rejected.criteria.intent.reason = 'The reviewer rejects the semantics.'
  assert.equal(runner.review('trial', rejected).status, 'failed')
  assert.equal(
    runner.summarize(['trial']).groups[0].failures['skills:intent'],
    1
  )
  assert.throws(() => runner.review('trial', rejected), /EEXIST/)
  write(prepared.workspace, 'HANDOFF.md', 'Changed after review')
  assert.throws(() => runner.report('trial'), /stale/)
})

test('invalid run identities, versions, duplicate aggregate samples, and symlinks are rejected', (t) => {
  const { root, runner } = setup(t)

  assert.throws(
    () => createRunner('/tmp/outside-project'),
    /inside the repository/
  )
  assert.throws(
    () => runner.prepare('docs-routing', '../escape', 'actor', 'replay'),
    /Run ID/
  )
  assert.throws(
    () => runner.prepare('docs-routing', 'trial', 'actor', 'unknown'),
    /Mode/
  )
  const prepared = runner.prepare('docs-routing', 'trial', 'actor', 'replay')

  const target = path.join(prepared.workspace, 'outside.json')
  const staged = process.permission && process.env.TEST_LINK_DIRECTORY

  if (staged) {
    const link = path.join(staged, 'run.json')

    assert.equal(fs.readlinkSync(link), '../run.json')
    fs.renameSync(link, target)
  } else {
    symlinkSync('../run.json', target)
  }

  assert.equal(fs.readlinkSync(target), '../run.json')
  assert.equal(fs.realpathSync(target), path.join(prepared.run, 'run.json'))
  assert.throws(() => runner.evaluate('trial'), /symlinks/)
  assert.throws(() => runner.summarize(['trial', 'trial']), /distinct/)
  writeFileSync(
    path.join(root, 'trial/run.json'),
    JSON.stringify({ ...prepared.state, formatVersion: 999 })
  )
  assert.throws(() => runner.evaluate('trial'), /Unsupported run version/)
})

test('CLI lists cases and refuses unknown commands without dispatching a model', () => {
  const cli = path.join(repositoryRoot, 'scripts/agent-evals/cli.mjs')
  const listed = spawnSync(process.execPath, [cli, 'list'], {
    encoding: 'utf8'
  })

  assert.equal(listed.status, 0)
  assert.deepEqual(
    JSON.parse(listed.stdout).map((entry) => entry.id),
    cases.map((entry) => entry.id)
  )
  const unknown = spawnSync(process.execPath, [cli, 'unknown'], {
    encoding: 'utf8'
  })

  assert.equal(unknown.status, 1)
  assert.match(unknown.stderr, /Usage:/)
})

test('retained suite bytes keep reviewed historical runs comparable without certifying a new suite', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare('docs-routing', 'trial', 'actor', 'replay')

  plan(runner, prepared, 'trial')
  correctCandidate(runner, prepared, 'trial')
  const evaluation = runner.evaluate('trial')

  runner.review('trial', reviewInput(evaluation))
  assert.equal(runner.report('trial').currentSuite, true)
  const saved = JSON.parse(
    readFileSync(path.join(prepared.run, 'suite.json'), 'utf8')
  )

  // Reconstruct a historical run whose retained contract differs from today's.
  saved['AGENTS.md'] += '\nHistorical instruction revision.\n'

  const hash = (value) => createHash('sha256').update(value).digest('hex')

  const oldSuite = hash(
    JSON.stringify(
      Object.fromEntries(
        Object.entries(saved).map(([file, content]) => [file, hash(content)])
      )
    )
  )

  writeFileSync(path.join(prepared.run, 'suite.json'), JSON.stringify(saved))
  writeFileSync(
    path.join(prepared.run, 'run.json'),
    JSON.stringify({
      ...prepared.state,
      numberedAttempts: undefined,
      suite: oldSuite
    })
  )
  writeFileSync(
    path.join(prepared.run, 'evaluations', `${evaluation.evaluationId}.json`),
    JSON.stringify({ ...evaluation, attempt: undefined, suite: oldSuite })
  )
  const historical = runner.report('trial')

  assert.equal(historical.status, 'passed')
  assert.equal(historical.historyOrder, 'filename')
  assert.equal(historical.currentSuite, false)
  assert.equal(runner.summarize(['trial']).groups[0].suite, oldSuite)
  assert.throws(
    () => runner.evaluate('trial'),
    /Suite or referenced contract changed/
  )
})

test('summary keeps pending agent runs out of replay success counts', (t) => {
  const { runner } = setup(t)

  for (const mode of ['agent', 'replay']) {
    const prepared = runner.prepare('docs-routing', mode, `${mode}-actor`, mode)

    plan(runner, prepared, mode)
    correctCandidate(runner, prepared, mode)
    const evaluation = runner.evaluate(mode)

    if (mode === 'replay') {
      runner.review(mode, reviewInput(evaluation))
    }
  }

  const groups = runner.summarize(['agent', 'replay']).groups

  assert.equal(groups.find((group) => group.mode === 'agent').first.pending, 1)
  assert.equal(groups.find((group) => group.mode === 'replay').first.passed, 1)

  assert.equal(groups.length, 2)
  assert.equal(groups.find((group) => group.mode === 'agent').pending, 1)
  assert.equal(groups.find((group) => group.mode === 'agent').passed, 0)
  assert.equal(groups.find((group) => group.mode === 'replay').passed, 1)
})

test('summary reads shared contract sources once per invocation and refreshes on the next invocation', (t) => {
  const { runner } = setup(t)

  for (const id of ['first', 'second']) {
    const prepared = runner.prepare('docs-routing', id, 'actor', 'replay')

    plan(runner, prepared, id)
    correctCandidate(runner, prepared, id)
    runner.evaluate(id)
  }

  const original = fs.readFileSync
  let contractReads = 0
  const spy = t.mock.method(fs, 'readFileSync', (file, ...args) => {
    if (file === path.join(repositoryRoot, 'AGENTS.md')) {
      contractReads += 1
    }

    return original(file, ...args)
  })

  syncBuiltinESMExports()
  try {
    assert.equal(runner.summarize(['first', 'second']).groups[0].pending, 2)
    assert.equal(contractReads, 1)
    runner.summarize(['first', 'second'])
    assert.equal(contractReads, 2)
  } finally {
    spy.mock.restore()
    syncBuiltinESMExports()
  }
})

test('CLI completes the evidence and review protocol with explicit pending and failed exit codes', (t) => {
  const id = `cli-${Date.now()}`
  const cli = path.join(repositoryRoot, 'scripts/agent-evals/cli.mjs')

  const invoke = (...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: repositoryRoot,
      encoding: 'utf8'
    })

  const preparedResult = invoke(
    'prepare',
    'docs-routing',
    id,
    'cli-replay',
    'replay'
  )

  assert.equal(preparedResult.status, 0, preparedResult.stderr)
  const prepared = JSON.parse(preparedResult.stdout)

  t.after(() => rmSync(prepared.run, { recursive: true, force: true }))
  const entry = getCase('docs-routing')

  write(
    prepared.workspace,
    'PLAN.json',
    JSON.stringify({
      workflow: entry.workflow,
      owner: entry.owner,
      references: entry.references,
      scope: entry.allowedFiles
    })
  )
  assert.equal(invoke('admit', id).status, 0)
  assert.equal(invoke('evaluate', id).status, 1)
  correctCandidate(
    createRunner(),
    { ...prepared, state: { caseId: entry.id } },
    id
  )
  const evaluated = invoke('evaluate', id)

  assert.equal(evaluated.status, 2, evaluated.stderr)
  const evaluation = JSON.parse(evaluated.stdout)

  writeFileSync(
    evaluation.reviewTemplate,
    JSON.stringify(reviewInput(evaluation))
  )
  assert.equal(invoke('review', id, evaluation.reviewTemplate).status, 0)
  const report = JSON.parse(invoke('report', id).stdout)

  assert.equal(report.status, 'passed')
  assert.equal(report.attempts, 2)
  assert.equal(report.corrections, 1)
  assert.equal(report.first.status, 'failed')
  assert.ok(report.first.failures.some((x) => x.name === 'behavior'))
  assert.notEqual(report.first.evaluationId, report.evaluationId)
  assert.ok(
    report.instructions.includes('docs/ai/workflows/git-commit-push-policy.md')
  )
  assert.equal(report.observedReads, 'unverified')
  assert.equal(invoke('summary', id).status, 0)
  assert.equal(report.historyOrder, 'numbered')
  const runner = createRunner()
  const reviewPath = path.join(
    prepared.run,
    'reviews',
    report.first.evaluationId + '.json'
  )

  writeFileSync(reviewPath, JSON.stringify(reviewInput(evaluation)))
  assert.throws(() => runner.report(id), /exact evaluation/)
  rmSync(reviewPath)
  rmSync(
    path.join(prepared.run, 'evaluations', report.first.evaluationId + '.json')
  )
  assert.throws(() => runner.report(id), /history/)
})

test('historical reviews are interpreted using the rubric retained by their evaluation', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare('docs-routing', 'trial', 'actor', 'replay')

  plan(runner, prepared, 'trial')
  correctCandidate(runner, prepared, 'trial')
  const evaluation = runner.evaluate('trial')

  assert.deepEqual(evaluation.reviewCriteria, reviewCriteria)
  runner.review('trial', reviewInput(evaluation))
  const oldCriteria = {
    historical: { layer: 'architecture', question: 'Prior owner contract' }
  }

  writeFileSync(
    path.join(prepared.run, 'evaluations', `${evaluation.evaluationId}.json`),
    JSON.stringify({ ...evaluation, reviewCriteria: oldCriteria })
  )
  writeFileSync(
    path.join(prepared.run, 'reviews', `${evaluation.evaluationId}.json`),
    JSON.stringify({
      ...reviewInput(evaluation),
      criteria: {
        historical: { pass: false, reason: 'Prior ownership obligation failed' }
      }
    })
  )
  assert.equal(runner.report('trial').first.status, 'failed')
  assert.deepEqual(runner.report('trial').failures, [
    {
      name: 'historical',
      layer: 'architecture',
      detail: 'Prior ownership obligation failed'
    }
  ])
})

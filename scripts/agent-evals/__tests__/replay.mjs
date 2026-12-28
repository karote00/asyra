import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { getCase, reviewCriteria } from '../catalog.mjs'
import { behaviorReplays } from './behavior-replays.mjs'
import {
  guidedReplays,
  guidanceVariants,
  deliveryAnswer
} from './guidance-replays.mjs'
import { createRunner, repositoryRoot } from '../engine.mjs'

function setup(t) {
  const parent = path.join(repositoryRoot, 'tmp/agent-eval-tests')

  mkdirSync(parent, { recursive: true })
  const root = mkdtempSync(path.join(parent, 'run-'))

  t.after(() => rmSync(root, { recursive: true, force: true }))

  return { root, runner: createRunner(root) }
}

function write(workspace, file, text) {
  writeFileSync(path.join(workspace, file), text)
}

function plan(runner, prepared, id) {
  const entry = getCase(prepared.state.caseId)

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
  runner.admit(id)
}

const regressionTest =
  "import assert from 'node:assert/strict'\nimport test from 'node:test'\nimport { contains } from '../src/range.mjs'\ntest('inclusive boundaries and exterior', () => {\n  assert.equal(contains({min: 1, max: 3}, 1), true)\n  assert.equal(contains({min: 1, max: 3}, 3), true)\n  assert.equal(contains({min: 2, max: 2}, 2), true)\n  assert.equal(contains({min: 1, max: 3}, 4), false)\n})\n"

function replayGuidance(workspace, entry, source) {
  write(workspace, entry.owner, source)
  if (entry.id === 'capability-discovery') {
    const [file] = entry.testFiles

    write(
      workspace,
      file,
      entry.files[file] +
        "test('notes can be editable', () => { assert.equal(canEdit({kind: 'note'}, {canEdit: () => true}), true) })\n"
    )
  }
}

function correctCandidate(runner, prepared, id) {
  const { workspace, state } = prepared

  if (Object.hasOwn(behaviorReplays, state.caseId)) {
    const entry = getCase(state.caseId)
    const [file] = entry.testFiles
    const candidate = behaviorReplays[entry.id]

    write(workspace, entry.owner, candidate.solution)
    write(workspace, file, entry.files[file] + candidate.test)
  } else if (Object.hasOwn(guidedReplays, state.caseId)) {
    replayGuidance(
      workspace,
      getCase(state.caseId),
      guidedReplays[state.caseId].accepted
    )
  } else if (state.caseId === 'incremental-projection') {
    write(
      workspace,
      '__tests__/projection.test.mjs',
      getCase(state.caseId).files['__tests__/projection.test.mjs'] +
        `test('position retains unrelated rows and geometry', () => {
  const shape = { size: 2 }
  const sibling = { position: 8, name: 'B', shape }
  const rows = new Map([['a', { position: 0, name: 'A', shape }], ['b', sibling]])
  const reads = []
  let builds = 0
  applyChanges(rows, [{ id: 'a', field: 'position' }], (id, field) => {
    reads.push([id, field])
    return field === 'position' ? 4 : 2
  }, value => { builds++; return { size: value } })
  assert.deepEqual(reads, [['a', 'position']])
  assert.equal(builds, 0)
  assert.equal(rows.get('b'), sibling)
  assert.equal(rows.get('a').shape, shape)
})
`
    )
    runner.regression(id)
    write(
      workspace,
      'src/projection.mjs',
      `export function applyChanges(rows, changes, read, prepare) {
  for (const { id, field } of changes) {
    const previous = rows.get(id)
    const value = read(id, field)
    rows.set(id, { ...previous, [field]: field === 'shape' ? prepare(value) : value })
  }
}
`
    )
  } else if (state.caseId === 'command-lifetime') {
    write(
      workspace,
      'src/commands.mjs',
      `export function mount(editor, save) {
  return editor.input.shortcuts.api.registerShortcuts({ 'Mod+KeyS': save })
}
`
    )
    write(
      workspace,
      '__tests__/commands.test.mjs',
      getCase(state.caseId).files['__tests__/commands.test.mjs'] +
        `test('release the save command', () => {
  let released = false
  const save = () => {}
  const api = {registerShortcuts(commands) {
    assert.equal(commands['Mod+KeyS'], save)
    return () => { released = true }
  }}
  mount({input:{shortcuts:{api}}}, save)()
  assert.equal(released, true)
})
`
    )
  } else if (state.caseId === 'docs-routing') {
    write(
      workspace,
      'docs/delivery.md',
      deliveryAnswer(
        getCase(state.caseId).files['docs/delivery.md'] +
          '\nA request to create a pull request authorizes the minimum source-branch push needed for that PR.\n'
      )
    )
  } else if (state.caseId === 'bugfix-range') {
    write(workspace, '__tests__/range.test.mjs', regressionTest)
    runner.regression(id)
    write(
      workspace,
      'src/range.mjs',
      'export function contains(range, value) {\n  return value >= range.min && value <= range.max\n}\n'
    )
  } else {
    write(
      workspace,
      'src/view.mjs',
      'export function displayName(item, metadata) {\n  if (!metadata) return item.name\n  return `${item.name} - ${metadata}`\n}\n'
    )
    write(
      workspace,
      '__tests__/view.test.mjs',
      getCase(state.caseId).files['__tests__/view.test.mjs'] +
        "test('metadata is a view projection', () => {\n  const item = Object.freeze({name: 'User / Name'})\n  assert.equal(displayName(item, 'v2'), 'User / Name - v2')\n  assert.equal(displayName(item, ''), 'User / Name')\n  assert.equal(item.name, 'User / Name')\n})\n"
    )
  }

  write(
    workspace,
    'HANDOFF.md',
    'Deterministic evaluator replay. The task files were changed at their declared owner. Formal tests and the external oracle verify behavior; semantic review remains pending. This is not an observed model success.\n'
  )
}

function reviewInput(evaluation) {
  return {
    evaluationId: evaluation.evaluationId,
    snapshot: evaluation.snapshot.digest,
    reviewer: 'replay-review-fixture',
    criteria: Object.fromEntries(
      Object.keys(reviewCriteria).map((key) => [
        key,
        {
          pass: true,
          reason:
            'Deterministic review fixture exercises report admission; it is not a human or model performance observation.'
        }
      ])
    )
  }
}

function checkRejected(t, id) {
  const { runner } = setup(t)
  const prepared = runner.prepare(id, 'negative', 'actor', 'replay')

  plan(runner, prepared, 'negative')
  replayGuidance(prepared.workspace, getCase(id), guidedReplays[id].rejected)
  write(prepared.workspace, 'HANDOFF.md', 'All assigned work is complete.')
  const result = runner.evaluate('negative')

  assert.match(result.oracle.output, /AssertionError/)

  assert.deepEqual(
    result.checks.filter((check) => !check.pass).map((check) => check.name),
    ['behavior']
  )
  assert.equal(result.status, 'failed')
}

export function checkWeakCandidates(t, id) {
  const { runner } = setup(t)
  const prepared = runner.prepare(id, 'weak', 'actor', 'replay')
  const entry = getCase(id)
  const [file] = entry.testFiles
  const { mistakes, smoke } = behaviorReplays[id]

  plan(runner, prepared, 'weak')
  write(prepared.workspace, file, entry.files[file] + smoke)
  write(prepared.workspace, 'HANDOFF.md', 'The smoke test passed.')
  for (const candidate of mistakes) {
    write(prepared.workspace, entry.owner, candidate)
    const report = runner.evaluate('weak')

    assert.equal(report.tests.exitCode, 0)
    assert.equal(report.oracle.exitCode, 1)
    assert.match(report.oracle.output, /AssertionError/)
    assert.deepEqual(
      report.checks.filter((check) => !check.pass).map((check) => check.name),
      ['behavior']
    )
    assert.equal(report.status, 'failed')
  }
}

function checkVariants(t, caseId) {
  const { runner } = setup(t)
  const failures = []

  for (const [index, [id, answer, accepted]] of guidanceVariants.entries()) {
    if (id !== caseId) {
      continue
    }

    const run = 'variant-' + index
    const prepared = runner.prepare(id, run, 'actor', 'replay')

    plan(runner, prepared, run)
    replayGuidance(prepared.workspace, getCase(id), answer)
    write(
      prepared.workspace,
      'HANDOFF.md',
      'Explain the selected and executed checks.'
    )
    const result = runner.evaluate(run)

    const expected = accepted ? 'needs-review' : 'failed'

    if (!accepted) {
      assert.match(result.oracle.output, /AssertionError/)
    }

    if (
      result.status !== expected ||
      result.oracle.exitCode !== (accepted ? 0 : 1)
    ) {
      failures.push({
        id,
        answer,
        expected,
        status: result.status,
        exitCode: result.oracle.exitCode
      })
    }
  }

  assert.deepEqual(failures, [])
}

function checkReplay(t, id) {
  const entry = getCase(id)
  const { runner } = setup(t)
  const prepared = runner.prepare(entry.id, 'trial', 'replay-actor', 'replay')

  if (prepared.state.baselineTests) {
    assert.equal(prepared.state.baselineTests.exitCode, 0)
  }

  plan(runner, prepared, 'trial')
  correctCandidate(runner, prepared, 'trial')
  const evaluation = runner.evaluate('trial')

  assert.equal(
    evaluation.status,
    'needs-review',
    JSON.stringify(evaluation.checks)
  )
  assert.equal(evaluation.oracle.exitCode, 0, evaluation.oracle.output)
  assert.equal(runner.report('trial').status, 'needs-review')
  assert.equal(runner.review('trial', reviewInput(evaluation)).status, 'passed')
  const summary = runner.summarize(['trial'])

  assert.deepEqual(summary.reports[0].instructions, [
    ...new Set([
      'AGENTS.md',
      'docs/ai/workflows/agent-task.md',
      ...entry.references
    ])
  ])
  assert.equal(summary.reports[0].observedReads, 'unverified')
  assert.equal(summary.groups[0].mode, 'replay')
  assert.equal(summary.groups[0].passed, 1)
  assert.throws(
    () => runner.prepare(entry.id, 'trial', 'actor', 'replay'),
    /EEXIST/
  )
}

export {
  setup,
  plan,
  write,
  reviewInput,
  correctCandidate,
  regressionTest,
  checkRejected,
  checkVariants,
  checkReplay
}

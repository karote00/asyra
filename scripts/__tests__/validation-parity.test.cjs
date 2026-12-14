/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

function directory(t) {
  const root = fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'validation-source-')
  )

  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  return root
}

const history = require('./validation-history.json')

test('parser and planner classify identical integration and squash trees including resolutions and deletions', async (t) => {
  const { loadChangedPaths, classifyChanges, readWorkspaceManifests } =
    await import('../ci-scope.mjs')
  const root = directory(t)

  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        ...args
      ],
      { cwd: root, encoding: 'utf8' }
    ).trim()

  function commit(name, parents) {
    git('add', '.')

    return git(
      'commit-tree',
      git('write-tree'),
      '-m',
      name,
      ...parents.flatMap((p) => ['-p', p])
    )
  }

  git('init', '-q')
  const prior = path.join(root, 'prior.md')

  fs.writeFileSync(prior, 'old')
  const base = commit('base', [])

  fs.writeFileSync(path.join(root, 'plan.md'), 'new')
  const head = commit('branch', [base])

  fs.unlinkSync(prior)
  const resolution = 'packages/core/src/index.ts'

  fs.mkdirSync(path.dirname(path.join(root, resolution)), { recursive: true })
  fs.writeFileSync(path.join(root, resolution), 'export {}')
  const merge = commit('merge', [base, head])
  const squash = commit('squash', [base])

  assert.notEqual(merge, squash)
  const pr = loadChangedPaths(base, merge, root)

  assert.deepEqual(pr, [resolution, 'plan.md', 'prior.md'])
  assert.deepEqual(pr, loadChangedPaths(base, squash, root))
  assert.notDeepEqual(pr, loadChangedPaths(base, head, root))
  const manifests = readWorkspaceManifests(process.cwd())
  const consumers = classifyChanges([resolution], manifests).workspaceMatrix

  assert.ok(consumers.length > 1)
  const scope = fs.readFileSync(path.join(__dirname, '../ci-scope.mjs'), 'utf8')

  assert.match(scope, /loadChangedPaths\(diffBase, integration\)/)
})

test('historical Actions evidence preserves the observed source and distinct failure boundaries', () => {
  const { compareValidation } = require('../ci/validation-parity.cjs')
  const reports = history.map((record) => {
    const make = (run, result, cadence = 'change') => ({
      run: String(run),
      base: record.base,
      tree: record.tree,
      cadence,
      selection: result === 'skipped' ? {} : { [record.job]: record.title },
      failures: result === 'failure' ? [record.job] : [],
      environment: { node: '24' }
    })

    const pr = make(record.prRun, record.prev)
    const main = make(record.pushRun, record.next)
    const report = compareValidation(pr, main)

    if (record.daily) {
      for (const cadence of ['daily', 'weekly']) {
        const broad = make(record[cadence], 'failure', cadence)

        assert.equal(compareValidation(main, broad).reason, 'broader-coverage')
      }
    }

    return report.reason
  })

  assert.deepEqual(reports, [
    'selection-drift',
    'execution-difference',
    'equivalent'
  ])
})

test('prior lookup matches the merged commit, head and successful Actions attempt only', () => {
  const { findRun } = require('../ci/validation-history.cjs')
  const repository = 'example/project'
  const { head, commit, num: number, prRun: id } = history[0]
  const pull = {
    number,
    merge_commit_sha: commit,
    merged_at: '2026-12-12',
    head: { sha: head },
    base: { ref: 'main', repo: { full_name: repository } }
  }
  const run = {
    head_sha: head,
    repository: { full_name: repository },
    pull_requests: [{ number }],
    event: 'pull_request',
    id: Number(id),
    status: 'completed',
    run_attempt: 2,
    conclusion: 'success'
  }

  const select = (prs, runs) =>
    findRun({ repository, commit }, (url) =>
      url.startsWith('commits/') ? prs : { workflow_runs: runs }
    )

  assert.deepEqual(select([pull], [run]), {
    head,
    number,
    run: String(id),
    attempt: '2'
  })
  assert.equal(select([pull, pull], [run]), undefined)
  for (const conclusion of ['failure', 'cancelled', null]) {
    assert.equal(
      select([pull], [run, { ...run, id: run.id + 1, conclusion }]),
      undefined
    )
  }

  for (const update of [
    { conclusion: 'failure' },
    { head_sha: commit },
    { event: 'push' },
    { pull_requests: [{ number: number + 1 }] },
    { id: '2\nhead=forged' }
  ]) {
    assert.equal(select([pull], [{ ...run, ...update }]), undefined)
  }
})

test('validation records retain current failures and expose selection drift', () => {
  const {
    validationRecord,
    compareValidation
  } = require('../ci/validation-parity.cjs')
  const { tree, base } = history[1]
  const scope = {
    identity: { run: '2' },
    source: {
      base,
      tree
    },
    relationshipMap: {
      executionPlan: {
        checks: { lint: { mode: 'full' } },
        cadence: 'change',
        changedPaths: ['index.ts']
      },
      workspaceMatrix: []
    }
  }

  const green = () => ({ status: 'passed', blockers: [] })

  const source = validationRecord(scope, green())
  const prior = { ...source, run: '1' }

  assert.equal(
    compareValidation({ ...prior, selection: {} }, source).reason,
    'selection-drift'
  )
  const failed = { status: 'failed', blockers: ['lint failed'] }

  failed.validation = validationRecord(scope, failed)
  assert.equal(failed.validation.outcome, 'failed')
  assert.equal(compareValidation(null, source).reason, 'unavailable')
  assert.equal(
    compareValidation({ ...prior, base: tree }, source).reason,
    'changed-base'
  )
  assert.equal(
    compareValidation({ ...prior, tree: base }, source).reason,
    'changed-tree'
  )
  assert.equal(
    compareValidation({ ...prior, environment: {} }, failed.validation).reason,
    'environment-difference'
  )
})

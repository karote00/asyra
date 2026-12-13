/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const yaml = require('js-yaml')
const { execFileSync } = require('node:child_process')
const { assessCurrentFlows } = require('../current-flows.cjs')
const { checkoutInputs } = require('../../flow-files/source-inputs.cjs')
const { deliveryOutcome } = require('../flow-review.cjs')
const root = path.resolve(__dirname, '../../../..')

test('every workflow has an entry, resolves its called workflows and keeps deployments explicit', () => {
  const folder = path.join(root, '.github/workflows')
  const names = fs.readdirSync(folder).filter((n) => /\.ya?ml$/.test(n))
  const routes = new Map(
    names.map((n) => [
      n,
      yaml.load(fs.readFileSync(path.join(folder, n), 'utf8'))
    ])
  )

  for (const [name, w] of routes) {
    assert.ok(Object.keys(w.on).length, name)
    if (name.includes('cloudflare')) {
      assert.ok(!('pull_request' in w.on) && !('push' in w.on), name)
    }

    for (const job of Object.values(w.jobs)) {
      if (job.uses?.startsWith('./.github/workflows/')) {
        const target = routes.get(path.basename(job.uses))

        assert.ok(target && Object.hasOwn(target.on, 'workflow_call'), name)
      }
    }
  }

  const main = routes.get('main.yml')

  for (const cadence of ['daily', 'weekly']) {
    const { jobs } = routes.get(cadence + '.yml')

    assert.equal(jobs.validate.with.cadence, cadence)
    assert.equal(jobs.validate.uses, './.github/workflows/main.yml')
  }

  assert.ok(main.on.push.branches.includes('main'))
  assert.ok(main.on.pull_request.types.includes('synchronize'))
  assert.ok(
    main.on.workflow_dispatch.inputs.cadence.options.includes('release')
  )
  assert.equal(main.jobs.validate.permissions.actions, 'read')
  assert.match(
    main.jobs.scope.outputs.review_digest,
    /current_flows.outputs.review_digest/
  )
  const collect = main.jobs.validate.steps.find(
    (step) => step.env?.FLOW_REVIEW_DIGEST
  )

  assert.match(
    collect.env.FLOW_REVIEW_DIGEST,
    /needs.scope.outputs.review_digest/
  )
  assert.match(collect.env.FLOW_DIFF_BASE, /github.event.before/)
})

test('daily owners, full consumers and release cover all admitted current Flow documents with strict verdicts', async () => {
  const { classifyChanges, readWorkspaceManifests } =
    await import('../../../../scripts/ci-scope.mjs')
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  }).trim()
  const manifests = readWorkspaceManifests(root)
  const inventory = checkoutInputs(root, { trackedOnly: true })
  const all = new Set()

  for (const [dir] of inventory.projects) {
    for (const file of fs.readdirSync(path.join(root, dir))) {
      if (file.endsWith('.flow.json')) {
        all.add(path.join(dir, file))
      }
    }
  }

  assert.ok(all.size > 0)
  for (const cadence of ['daily', 'weekly', 'full', 'release']) {
    const scope = classifyChanges(
      [],
      manifests,
      manifests,
      new Map(),
      new Map(),
      undefined,
      undefined,
      { cadence, repositoryRoot: root }
    )
    const plan = scope.executionPlan

    assert.equal(plan.cadence, cadence)
    const checked = assessCurrentFlows(
      root,
      { ...scope, identity: { integration: head } },
      head
    )

    assert.deepEqual(checked.deferred, [])
    const selected = new Set([
      ...checked.checked.map((f) => f.file),
      ...checked.planned
    ])

    if (cadence === 'daily') {
      assert.ok(selected.size > 0)
      for (const file of selected) {
        assert.ok(all.has(file))
      }
    } else {
      assert.deepEqual(selected, all)
      for (const m of manifests.values()) {
        if (m.buildTask && m.testTask) {
          assert.ok(
            scope.workspaceMatrix.some((w) => w.name === m.name),
            m.name
          )
        }
      }
    }

    assert.equal(
      deliveryOutcome(checked, plan),
      checked.blockers.length ? 'failure' : 'success'
    )
  }
})

test('actual plan selections are repeatable across an integration and a push, with transitive consumers', async () => {
  const { classifyChanges, readWorkspaceManifests } =
    await import('../../../../scripts/ci-scope.mjs')
  const {
    validationRecord,
    compareValidation
  } = require('../validation-parity.cjs')
  const manifests = readWorkspaceManifests(root)

  const record = (paths, run) => {
    const scope = classifyChanges(paths, manifests)

    assert.deepEqual(scope.unknownPaths, [])

    return validationRecord(
      {
        ...scope,
        identity: { run },
        flowReview: {
          base: 'a',
          tree: 'b',
          result: { checked: [], planned: [], deferred: [], blockers: [] }
        }
      },
      { status: 'passed', blockers: [] }
    )
  }

  const paths = ['packages/core/src/index.ts', '.github/workflows/main.yml']
  const pr = record(paths, '1')

  assert.equal(compareValidation(pr, record(paths, '2')).reason, 'equivalent')
  assert.ok(Object.keys(pr.selection).some((n) => n.startsWith('apps/')))
  assert.equal(
    compareValidation(pr, record(['.github/workflows/main.yml'], '3')).reason,
    'selection-drift'
  )
})

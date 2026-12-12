/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const {
  document,
  directory
} = require('../../flow-files/__tests__/fixtures.cjs')
const { admitProject, criterionBinding } = require('../../flow-files/api.cjs')
const { assessCurrentFlows } = require('../current-flows.cjs')

const cli = path.resolve(__dirname, '../current-flows.cjs')
const workflow = fs.readFileSync(
  path.resolve(__dirname, '../../../../.github/workflows/main.yml'),
  'utf8'
)
const file = 'apps/shop/flows/checkout.flow.json'

function record(doc, run, nodeId = 'review', documents = [doc]) {
  const node = doc.definition.nodes.find((n) => n.id === nodeId)

  const observation = (criterion) => ({
    criterionId: criterion.id,
    nodeId,
    kind: criterion.kind,
    status: criterion.kind === 'manual' ? 'accepted' : 'passed',
    binding: criterionBinding(
      admitProject(documents),
      doc.flowId,
      nodeId,
      criterion.id
    ),
    actor: 'reviewer',
    summary: 'Confirmed checkout',
    at: '2026-10-17T00:00:0' + run + 'Z',
    ...(criterion.kind === 'manual'
      ? {}
      : { executionId: 'run-' + run, caseId: criterion.id })
  })

  doc.current.observations = doc.current.observations.filter(
    (o) => o.nodeId !== nodeId
  )
  for (const criterion of node.criteria) {
    doc.current.observations.push(observation(criterion))
  }

  doc.revision++
}

function checkout(t, prepare) {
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

  const write = (name, value) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), JSON.stringify(value))
  }

  const doc = document()
  const node = doc.definition.nodes[0]

  node.implementationRefs = ['src/cart/**']
  node.specRefs = ['order.md#checkout']
  node.criteria.unshift({ id: 'proof', title: 'Cart proof', kind: 'automated' })
  record(doc, 1)
  write(file, doc)
  write('apps/shop/flow-inspector.config.json', {
    schemaVersion: 1,
    projectId: 'example',
    flows: 'flows'
  })
  write('apps/shop/src/cart/price.ts', 1)
  write('apps/shop/order.md', 1)
  prepare?.(write)
  git('init', '-q')
  git('add', '.')
  const base = git(
    'commit-tree',
    git('write-tree'),
    '-m',
    'Before checkout changes'
  )

  git('update-ref', 'HEAD', base)

  function run(inspect, plan = {}) {
    git('add', 'apps')
    const integration = git(
      'commit-tree',
      git('write-tree'),
      '-p',
      base,
      '-m',
      'Candidate'
    )

    git('update-ref', 'HEAD', integration)
    const changedPaths = git('diff', '--name-only', base, integration)
      .split('\n')
      .filter(Boolean)

    const scope = {
      identity: { integration },
      relationshipMap: {
        executionPlan: {
          cadence: 'change',
          mode: 'incremental',
          changedPaths,
          ...plan
        },
        workspaceMatrix: [{ directory: 'apps/shop' }]
      }
    }

    write('ci-scope-evidence.json', scope)
    if (inspect) {
      return inspect(root, scope, base)
    }

    return spawnSync(process.execPath, [cli], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CI_SCOPE_DIFF_BASE: base }
    })
  }

  return { doc, node, run, write }
}

test('every classified CI scope must verify current flow evidence before publication to validate', () => {
  const scope = workflow.split('  shared-validation:')[0]

  assert.match(
    scope,
    /run: node scripts\/ci-scope.mjs\s+[\s\S]*?run: node tools\/flow-inspector\/control-plane\/current-flows.cjs --collect\s+- name: Upload CI scope evidence/
  )
  assert.match(
    scope,
    /current_flows_result: .*steps\.current_flows\.outputs\.result/
  )
  assert.match(scope, /steps\.current_flows\.outcome == 'success'/)
  assert.match(
    workflow.slice(workflow.indexOf('\n  validate:')),
    /FLOW_CURRENT_FLOWS_RESULT: .*needs\.scope\.outputs\.current_flows_result/
  )
})

test('unchanged scheduled inputs select evidence without invalidating the current run identity', (t) => {
  const { run } = checkout(t)

  assert.deepEqual(run(assessCurrentFlows).checked, [])
  for (const cadence of ['daily', 'weekly', 'release', 'full']) {
    const result = run(assessCurrentFlows, {
      cadence,
      mode: cadence === 'daily' ? 'incremental' : 'full'
    })

    assert.deepEqual(
      result.checked,
      [{ file, id: 'checkout', status: 'done' }],
      cadence
    )
    assert.deepEqual(result.blockers, [], cadence)
  }
})

test('daily uses selected workspace references while full includes unselected owners with stale evidence', (t) => {
  const feature = document()
  const external = document()

  external.flowId = 'shop-proof'
  external.definition.nodes[0].implementationRefs = [
    'apps/shop/src/cart/price.ts'
  ]
  record(external, 1)
  feature.flowId = 'outside'
  feature.definition.nodes[0].implementationRefs = ['packages/store/src']
  record(feature, 1)
  feature.definition.nodes[0].objective = 'Changed contract'
  const { run } = checkout(t, (write) => {
    write('packages/store/src/index.ts', 1)
    write('contracts/proof.flow.json', feature)
    write('contracts/shop.flow.json', external)
  })

  function scheduled(root, scope) {
    // The scheduled comparison is the checkout itself, including the stale document.
    assert.deepEqual(scope.relationshipMap.executionPlan.changedPaths, [])

    return assessCurrentFlows(root, scope, scope.identity.integration)
  }

  const daily = run(scheduled, { cadence: 'daily' })
  const weekly = run(scheduled, { cadence: 'weekly', mode: 'full' })

  assert.deepEqual(daily.checked.map((f) => f.id).sort(), [
    'checkout',
    'shop-proof'
  ])
  assert.deepEqual(daily.blockers, [])
  assert.ok(
    weekly.blockers.some((b) => b.includes('outside/review/accepted - stale'))
  )
})

test('collect reports stale evidence to validate without preventing other regression producers', (t) => {
  const { run, doc, node, write } = checkout(t)

  function collect(root, scope, base) {
    const output = path.join(root, scope.identity.integration + '.out')
    const collected = spawnSync(process.execPath, [cli, '--collect'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CI_SCOPE_DIFF_BASE: base, GITHUB_OUTPUT: output }
    })

    assert.equal(collected.status, 0, collected.stdout + collected.stderr)

    return fs.readFileSync(output, 'utf8').trim()
  }

  assert.equal(run(collect, { cadence: 'daily' }), 'result=success')
  node.objective = 'Changed contract'
  write(file, doc)
  assert.equal(run(collect), 'result=failure')
})

test('a changed implementation boundary cannot keep the previous successful evidence', (t) => {
  const { doc, node, write, run } = checkout(t)

  node.implementationRefs.push('src/components')
  write(file, doc)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/proof.*stale/)
  assert.match(result.stdout, /checkout\/review\/accepted.*stale/)
})

test('a changed source needs new execution and manual evidence even when the contract is unchanged', (t) => {
  const { doc, write, run } = checkout(t)

  write('apps/shop/src/cart/price.ts', 2)
  const unchanged = run()

  assert.equal(unchanged.status, 1)
  assert.match(unchanged.stdout, /checkout\/review\/proof.*reused/)
  const full = run(assessCurrentFlows, { cadence: 'full', mode: 'full' })

  assert.ok(
    full.blockers.some((b) => b.includes('checkout/review/proof - reused'))
  )
  doc.revision++
  write(file, doc)
  assert.equal(run().status, 1)
  record(doc, 2)
  write(file, doc)
  const fresh = run()

  assert.equal(fresh.status, 0, fresh.stderr + fresh.stdout)
  assert.deepEqual(JSON.parse(fresh.stdout).checked, [
    { file, id: 'checkout', status: 'done' }
  ])
})

test('a new test result invalidates its manual decision even without a definition edit', (t) => {
  const { doc, write, run } = checkout(t)

  doc.current.observations[0].executionId = 'run-2'
  doc.revision++
  write(file, doc)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/accepted.*stale/)
})

test('unrelated paths do not select a flow, but a matching spec and a missing proof block it', (t) => {
  const { doc, node, write, run } = checkout(t)

  write('apps/shop/src/cartoon/cost.ts', 2)
  const unrelated = run()

  assert.equal(unrelated.status, 0)
  assert.deepEqual(JSON.parse(unrelated.stdout).checked, [])
  node.objective = 'New obligation'
  doc.current.observations = []
  doc.revision++
  write(file, doc)
  write('apps/shop/order.md', 2)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/proof.*missing/)
})

test('a refreshed upstream observation expires its downstream decision while an independent plan stays pending', (t) => {
  const { doc, write, run } = checkout(t)
  const downstream = document()
  const planned = document()

  planned.flowId = 'later'
  downstream.flowId = 'ship'
  downstream.definition.nodes[0].dependsOn = [
    { flowId: 'checkout', nodeId: 'review' }
  ]
  record(downstream, 1, 'review', [doc, downstream])
  write('apps/shop/flows/later.flow.json', planned)
  write('apps/shop/flows/ship.flow.json', downstream)
  const initial = run()

  assert.equal(initial.status, 0, initial.stdout + initial.stderr)
  assert.deepEqual(JSON.parse(initial.stdout).planned, [
    'apps/shop/flows/later.flow.json'
  ])
  record(doc, 2)
  write(file, doc)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /ship\/review\/accepted.*stale/)
})

test('a re-signed old run cannot satisfy a changed contract', (t) => {
  const { doc, node, write, run } = checkout(t)

  node.objective = 'A changed order calculation'
  record(doc, 1)
  write(file, doc)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/proof.*reused/)
  assert.match(result.stdout, /checkout\/review\/accepted.*reused/)
})

test('the CI reader evaluates each project once per checkout and verifies the integration identity', (t) => {
  const { run, write, doc } = checkout(t)
  const work = []

  const inspect = (root, scope, base) =>
    assessCurrentFlows(root, scope, base, (name) => work.push(name))

  write('apps/shop/src/cart/price.ts', 2)
  assert.ok(run(inspect).blockers.length)
  assert.deepEqual(work, ['admit', 'evaluate'])
  record(doc, 2)
  write(file, doc)
  assert.deepEqual(run(inspect).blockers, [])
  assert.deepEqual(work, ['admit', 'evaluate', 'admit', 'evaluate'])
  assert.throws(
    () =>
      run((root, scope, base) =>
        inspect(root, { ...scope, identity: { integration: base } }, base)
      ),
    /checkout/
  )
})

test('current rejected, failed and missing integration evidence cannot pass CI', (t) => {
  const { doc, write, run } = checkout(t)

  doc.current.observations[0].status = 'failed'
  doc.definition.criteria = [
    { id: 'release', title: 'Integrated order', kind: 'manual' }
  ]
  write(file, doc)
  const failed = run()

  assert.equal(failed.status, 1)
  assert.match(failed.stdout, /checkout\/review\/proof.*failed/)
  assert.match(failed.stdout, /checkout\/integration\/release.*missing/)
  record(doc, 2)
  doc.current.observations[1].status = 'rejected'
  write(file, doc)
  assert.match(run().stdout, /checkout\/review\/accepted.*rejected/)
})

test('a fresh execution cannot certify a contract pointing at a removed implementation', (t) => {
  const { doc, node, write, run } = checkout(t)

  node.implementationRefs.push('src/retired.ts')
  record(doc, 2)
  write(file, doc)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(
    result.stdout,
    /checkout\/review.*missing input.*src\/retired.ts/
  )
})

test('a pending design cannot erase previous results or replace failed evidence with no evidence', (t) => {
  const { doc, write, run } = checkout(t)

  doc.current.observations = []
  doc.revision++
  write(file, doc)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/proof.*missing/)
})

test('a config-relative change cannot reuse prior manual acceptance for a fresh automated run', (t) => {
  const { doc, write, run } = checkout(t)

  const firstTime = doc.current.observations[1].at

  record(doc, 2)
  doc.current.observations[1].at = firstTime
  write(file, doc)
  write('apps/shop/src/cart/price.ts', 3)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/accepted.*reused/)
})

test('backdating a manual approval cannot replace the current decision after a source edit', (t) => {
  const { doc, write, run } = checkout(t)

  record(doc, 2)
  doc.current.observations[1].at = '2026-10-16T00:00:00Z'
  write(file, doc)
  write('apps/shop/src/cart/price.ts', 3)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/accepted.*reused/)
})

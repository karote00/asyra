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

function checkout(t, prepare, beforeCommit) {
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

  function record(
    doc,
    run,
    nodeId = 'review',
    documents = [doc],
    directory = path.dirname(file)
  ) {
    const { checkoutInputs } = require('../../flow-files/source-inputs.cjs')
    const inputs = checkoutInputs(root).inputs(directory, documents)
    const node = doc.definition.nodes.find((n) => n.id === nodeId)

    const observation = (criterion) => ({
      criterionId: criterion.id,
      nodeId,
      kind: criterion.kind,
      status: criterion.kind === 'manual' ? 'accepted' : 'passed',
      binding: criterionBinding(
        admitProject(documents, inputs),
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

  write(file, doc)
  write('apps/shop/flow-inspector.config.json', {
    schemaVersion: 1,
    projectId: 'example',
    flows: 'flows'
  })
  write('apps/shop/src/cart/price.ts', 1)
  write('apps/shop/order.md', 1)
  git('init', '-q')
  prepare?.(write, record)
  record(doc, 1)
  beforeCommit?.(doc, write)
  write(file, doc)
  git('add', '.')
  const base = git(
    'commit-tree',
    git('write-tree'),
    '-m',
    'Before checkout changes'
  )

  git('update-ref', 'HEAD', base)

  function run(inspect, plan = {}) {
    git(
      'add',
      'apps',
      ...['docs', 'tools', 'package.json'].filter((name) =>
        fs.existsSync(path.join(root, name))
      )
    )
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

  return { root, doc, node, run, write, record }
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
  feature.flowId = 'outside'
  feature.definition.nodes[0].implementationRefs = ['packages/store/src']
  const { run } = checkout(t, (write, record) => {
    write('packages/store/src/index.ts', 1)
    write('contracts/proof.flow.json', feature)
    write('contracts/shop.flow.json', external)
    record(external, 1, 'review', [external, feature], 'contracts')
    record(feature, 1, 'review', [external, feature], 'contracts')
    feature.definition.nodes[0].objective = 'Changed contract'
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

const repairPlan =
  'docs/ai/tools/flow-inspector/plans/flow-inspector-owner-repair-plan.md'
const collector = 'tools/flow-inspector/control-plane/current-flows.cjs'

function handoff(t, beforeCommit) {
  const fixture = checkout(t, undefined, (doc, write) => {
    if (beforeCommit) {
      beforeCommit(doc, write)
    } else {
      doc.definition.nodes[0].objective = 'Already stale on the base'
      doc.current.observations.pop()
    }
  })
  const { root, doc, write } = fixture

  write(collector, 1)
  write(repairPlan, '')
  fs.writeFileSync(
    path.join(root, repairPlan),
    '## Task 1 - Shop\n\n[checkout](../../../../../' + file + ')\n'
  )
  doc.revision++
  write(file, doc)

  return fixture
}

function collectHandoff(root, scope, base) {
  const output = path.join(root, 'out')

  fs.writeFileSync(output, '')
  const child = spawnSync(process.execPath, [cli, '--collect'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI_SCOPE_DIFF_BASE: base, GITHUB_OUTPUT: output }
  })

  assert.equal(child.status, 0, child.stderr)

  return fs.readFileSync(output, 'utf8').trim()
}

test('the initial owner handoff preserves stale and missing verdicts without granting acceptance', (t) => {
  const { run } = handoff(t)
  const strict = run()

  assert.equal(strict.status, 1)
  assert.match(strict.stdout, /checkout\/review\/proof - stale/)
  assert.match(strict.stdout, /checkout\/review\/accepted - missing/)
  assert.equal(run(collectHandoff), 'result=deferred')
  assert.equal(run(collectHandoff, { mode: 'full' }), 'result=failure')
  assert.equal(run(collectHandoff, { cadence: 'daily' }), 'result=failure')
})

test('the owner handoff cannot cover lost current acceptance or another update to the plan', (t) => {
  const current = handoff(t, (doc) =>
    assert.equal(doc.current.observations.length, 2)
  )

  current.node.objective = 'Invalidate previously current acceptance'
  current.write(file, current.doc)
  assert.equal(current.run(collectHandoff), 'result=failure')
  const later = handoff(t, (doc, write) => {
    doc.current.observations.pop()
    write(repairPlan, 'Existing')
  })

  assert.equal(later.run(collectHandoff), 'result=failure')
})

test('the handoff compares changed base inputs and shares unchanged file fingerprints', (t) => {
  const { run, record, doc, node, write } = handoff(t, (doc) => {
    doc.definition.nodes[0].specRefs.push('flows/checkout.flow.json')
  })

  node.objective = 'Review the current contract'
  write(file, doc)
  const work = []
  const result = run((root, scope, base) =>
    assessCurrentFlows(root, scope, base, (kind, file) =>
      work.push([kind, file])
    )
  )

  assert.equal(result.deferred.length, 1)
  assert.equal(
    work.filter(([, name]) => name === 'apps/shop/src/cart/price.ts').length,
    1
  )
  assert.deepEqual(
    work.filter(([kind]) => kind === 'base-fingerprint'),
    [['base-fingerprint', file]]
  )
  node.criteria.push({ id: 'extra', title: 'Extra check', kind: 'automated' })
  const previous = doc.current.observations

  write(file, doc)
  record(doc, 2)
  const fresh = doc.current.observations.find(
    (item) => item.criterionId === 'extra'
  )

  doc.current.observations = [...previous, fresh]
  write(file, doc)
  assert.equal(run(collectHandoff), 'result=deferred')
  fresh.executionId = previous[0].executionId
  write(file, doc)
  assert.equal(run(collectHandoff), 'result=failure')
})

test('the owner handoff rejects unassigned work, product edits, missing references and new evidence gaps', (t) => {
  for (const change of [
    ({ write }) => write(repairPlan, 'No assigned task'),
    ({ write }) => write('apps/shop/src/cart/price.ts', 2),
    ({ write }) => write('package.json', { dependencies: { other: '1' } }),
    ({ node }) => node.specRefs.push('unknown.md'),
    ({ node }) =>
      node.criteria.push({ id: 'new', title: 'New review', kind: 'manual' }),
    ({ doc }) => {
      doc.current.observations[0].status = 'failed'
    },
    ({ doc }) => {
      doc.current.observations[0].binding = 'c'.repeat(64)
    },
    ({ doc }) => {
      doc.current.observations = []
    }
  ]) {
    const fixture = handoff(t)

    change(fixture)
    fixture.write(file, fixture.doc)
    assert.equal(fixture.run(collectHandoff), 'result=failure', String(change))
  }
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
  const { doc, write, run, record } = checkout(t)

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
  const { doc, write, run, record } = checkout(t)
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
  const { doc, node, write, run, record } = checkout(t)

  node.objective = 'A changed order calculation'
  record(doc, 1)
  write(file, doc)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/proof.*reused/)
  assert.match(result.stdout, /checkout\/review\/accepted.*reused/)
})

test('the CI reader evaluates each project once per checkout and verifies the integration identity', (t) => {
  const { run, write, doc, record } = checkout(t)
  const work = []

  const inspect = (root, scope, base) =>
    assessCurrentFlows(root, scope, base, (name) => work.push(name))

  write('apps/shop/src/cart/price.ts', 2)
  assert.ok(run(inspect).blockers.length)
  assert.deepEqual(
    work.filter((name) => name !== 'fingerprint'),
    ['admit', 'evaluate']
  )
  assert.equal(work.filter((name) => name === 'fingerprint').length, 3)
  record(doc, 2)
  write(file, doc)
  assert.deepEqual(run(inspect).blockers, [])
  assert.deepEqual(
    work.filter((name) => name !== 'fingerprint'),
    ['admit', 'evaluate', 'admit', 'evaluate']
  )
  assert.equal(work.filter((name) => name === 'fingerprint').length, 6)
  assert.throws(
    () =>
      run((root, scope, base) =>
        inspect(root, { ...scope, identity: { integration: base } }, base)
      ),
    /checkout/
  )
})

test('current rejected, failed and missing integration evidence cannot pass CI', (t) => {
  const { doc, write, run, record } = checkout(t)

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
  const { doc, node, write, run, record } = checkout(t)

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
  const { doc, write, run, record } = checkout(t)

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
  const { doc, write, run, record } = checkout(t)

  record(doc, 2)
  doc.current.observations[1].at = '2026-10-16T00:00:00Z'
  write(file, doc)
  write('apps/shop/src/cart/price.ts', 3)
  const result = run()

  assert.equal(result.status, 1)
  assert.match(result.stdout, /checkout\/review\/accepted.*reused/)
})

test('weekly verification rejects drift outside the comparison even after an unrelated revision', (t) => {
  const { doc, write, run } = checkout(t)

  write('apps/shop/src/cart/price.ts', 2)
  doc.revision++
  write(file, doc)
  const result = run(
    (root, scope) =>
      assessCurrentFlows(root, scope, scope.identity.integration),
    {
      mode: 'full',
      cadence: 'weekly',
      changedPaths: []
    }
  )

  assert.equal(result.checked[0].status, 'stale')
  assert.ok(result.blockers.includes('checkout/review/proof - stale'))
  assert.ok(result.blockers.includes('checkout/review/accepted - stale'))
})

test('the same open checkout expires acceptance on a source edit and reuses the unchanged evaluation', (t) => {
  const { write, run } = checkout(t)
  const { openProject, gateSummary } = require('../../flow-files/api.cjs')

  run((root) => {
    const work = []
    const store = openProject(path.join(root, path.dirname(file)), {
      checkoutRoot: root,

      onWork: (item) => work.push(item)
    })
    const initial = store.snapshot()

    assert.equal(gateSummary(initial).exitCode, 0)
    write('apps/shop/src/cartoon/cost.ts', 2)
    assert.equal(store.snapshot(), initial)
    write('apps/shop/src/cart/price.ts', 2)
    const next = store.snapshot()

    assert.equal(next.evaluation.flows[0].status, 'stale')
    assert.equal(gateSummary(next).exitCode, 1)
    assert.equal(store.snapshot(), next)
    assert.equal(work.filter((name) => name === 'evaluate').length, 2)
    const old = initial.documents[0].current.observations[0]

    assert.throws(
      () =>
        store.update('checkout', {
          kind: 'observation',
          expectedRevision: initial.documents[0].revision,
          value: old
        }),
      /Stale/
    )
    fs.unlinkSync(path.join(root, 'apps/shop/src/cart/price.ts'))
    const removed = store.snapshot()

    assert.ok(
      removed.evaluation.flows[0].nodes[0].context.blockers.some((s) =>
        s.includes('src/cart')
      )
    )
  })
})

test('integration-only test and configuration edits select the flow even with no node selector', (t) => {
  const { doc, write, run } = checkout(t)
  const config = 'vitest.config.ts'
  const suite = 'order.test.ts'

  doc.definition.criteria = [
    {
      id: 'journey',
      title: 'Complete order',
      kind: 'automated',
      selector: {
        producer: 'vitest',
        identity: JSON.stringify({
          cwd: '.',
          project: '',
          config,
          file: suite,
          title: 'orders'
        })
      }
    }
  ]
  write(file, doc)
  for (const input of [config, suite]) {
    const result = run(assessCurrentFlows, {
      changedPaths: ['apps/shop/' + input]
    })

    assert.equal(result.checked[0]?.id, 'checkout')
    assert.ok(
      result.blockers.includes(
        'checkout/integration - missing input apps/shop/' + input
      )
    )
  }
})

test('a checkout cannot rebind the last successful execution to new source bytes', (t) => {
  const { write, run } = checkout(t)
  const { openProject } = require('../../flow-files/api.cjs')

  run((root) => {
    const store = openProject(path.join(root, path.dirname(file)), {
      checkoutRoot: root
    })
    const initial = store.snapshot()
    const old = initial.documents[0].current.observations[0]

    write('apps/shop/src/cart/price.ts', 2)
    const binding =
      store.snapshot().evaluation.flows[0].nodes[0].criteria[0].binding
    const request = {
      kind: 'observation',
      expectedRevision: initial.documents[0].revision,
      value: { ...old, binding }
    }

    assert.throws(() => store.update('checkout', request), /Reused/)
    const fresh = {
      ...request,
      value: { ...old, binding, executionId: 'new-run' }
    }

    store.update('checkout', fresh)
    const current = store.snapshot().evaluation.flows[0].nodes[0]

    assert.equal(current.criteria[0].satisfied, true)
    assert.equal(current.criteria[1].status, 'stale')
    const manual = {
      ...initial.documents[0].current.observations[1],
      binding: current.criteria[1].binding
    }
    const approve = {
      kind: 'observation',
      expectedRevision: store.snapshot().documents[0].revision,
      value: manual
    }

    assert.throws(() => store.update('checkout', approve), /Reused/)
    store.update('checkout', {
      ...approve,
      value: { ...manual, at: '2026-10-17T00:00:03Z' }
    })
    assert.equal(store.snapshot().evaluation.flows[0].status, 'done')
  })
})

test('a checkout hashes a shared file once and only recomputes changed content', (t) => {
  const { write, run, doc, node, record } = checkout(t)
  const { openProject } = require('../../flow-files/api.cjs')
  const name = 'apps/shop/src/cart/price.ts'

  node.implementationRefs.push('src/cart/price.ts')
  record(doc, 2)
  write(file, doc)
  run((root) => {
    const hashes = []
    const store = openProject(path.join(root, path.dirname(file)), {
      checkoutRoot: root,

      onWork: (event, ref) => {
        if (event === 'fingerprint') {
          hashes.push(ref)
        }
      }
    })

    store.snapshot()
    assert.equal(hashes.filter((ref) => ref === name).length, 1)
    hashes.length = 0
    store.snapshot()
    assert.deepEqual(hashes, [])
    write(name, 3)
    assert.equal(store.snapshot().evaluation.flows[0].status, 'stale')
    assert.deepEqual(hashes, [name])
  })
})

test('editing a note on a self-referenced flow does not count as a source change', (t) => {
  const { doc, node, write, run, record } = checkout(t)

  node.specRefs.push('flows/checkout.flow.json')
  write(file, doc)
  record(doc, 2)
  write(file, doc)
  const base = run((root, scope) => scope.identity.integration)

  doc.revision++
  doc.current.notes.push({
    nodeId: 'review',
    id: 'memo',
    text: 'Follow up',
    actor: 'reviewer'
  })
  write(file, doc)
  run((root, scope) => {
    const result = assessCurrentFlows(root, scope, base)

    assert.deepEqual(result.blockers, [])
    assert.equal(result.checked[0].status, 'done')
  })
})

test('a recorded failure cannot turn into a pass under the same execution identity', (t) => {
  const { doc, write, run } = checkout(t)

  doc.current.observations[0].status = 'failed'
  write(file, doc)
  const base = run((root, scope) => scope.identity.integration)

  doc.current.observations[0].status = 'passed'
  doc.revision++
  write(file, doc)
  const result = run((root, scope) => assessCurrentFlows(root, scope, base))

  assert.ok(
    result.blockers.some((msg) =>
      msg.includes('checkout/review/proof - reused')
    )
  )
  assert.notEqual(result.checked[0].status, 'done')
})

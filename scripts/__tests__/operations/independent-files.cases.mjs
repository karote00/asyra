import { verifyCrossFile } from './cross-file.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileKeys, auditWork } from '../../ci/planning/file-results.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { collectGroups, executeGroup } from '../../ci/execution/group.mjs'
import { collectPrior, makeReceipt } from '../../ci/hosted/receipts.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { identity, ref } from './plan-examples.mjs'

test('independent audits prove full membership on cold, partial and successive real source runs', async (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const prefix = 'apps/asyra-design/'
  const ids = ['app-local-naming', 'debug-global-boundary'].map(
    (name) => 'test:' + prefix + '__tests__/' + name + '.test.mjs'
  )
  const subject = prefix + '__tests__/framework-runtime-boundary.test.mjs'
  const fixture = prefix + 'samples/crdt-7076/action-batch.json'
  const required = [
    ...ids,
    ...['dependency', 'eslint', 'naming', 'test'].map(
      (kind) => kind + ':' + subject
    )
  ].sort()

  assert.deepEqual(
    graph
      .consumers(subject)
      .filter((id) => graph.operation(id).events.includes('pr'))
      .sort(),
    required
  )
  assert.deepEqual(graph.order(required).sort(), required)
  const inputs = [...new Set(ids.flatMap((id) => graph.operation(id).inputs))]
  const source = inventory.select({ inputs })
  const base = { entries: new Map(inputs.map((f) => [f, source.entries[f]])) }
  const parent = testFolder(t)
  const runs = []
  const docs = new Map()

  const compile = () => ({
    ids: () => ids,

    inputs: graph.inputs,
    operation: graph.operation,
    order: graph.order,
    consumers: graph.consumers
  })

  for (let run = 1; run <= 3; run++) {
    const current = { entries: new Map(base.entries) }
    const candidate = { ...identity(run), integration: ref('merge' + run) }
    const contents = Buffer.from(
      inventory.read(subject) + '\n// revision ' + run + '\n'
    )

    current.entries.set(subject, {
      mode: '100644',
      oid: blobId(contents),
      size: contents.length
    })
    const prior = collectPrior(candidate, runs, (r) => docs.get(r.id))
    const plan = planCandidate({
      identity: candidate,

      collect: () => ({ base, current }),

      compile,
      history: prior.history
    })

    assert.deepEqual(plan.required, ids)
    const groups = []
    const fetched = new Set()

    for (const group of plan.groups) {
      groups.push(
        await executeGroup(plan, group.id, {
          parent,

          source(file) {
            fetched.add(file)

            return file === subject ? contents : source.bytes(file)
          }
        })
      )
    }

    const record = collectGroups(plan, groups, {
      current: candidate,

      authenticate: (g) => groups.includes(g),

      originals: prior.originals
    })

    if (run === 1) {
      await verifyCrossFile({
        inventory,
        source,
        parent,
        ids,
        prefix,
        graph,
        base,
        compile,
        current,
        subject,
        contents
      })
    }

    if (run > 1) {
      const check = (originals) =>
        collectGroups(plan, groups, {
          current: candidate,

          authenticate: (g) => groups.includes(g),

          originals
        })

      assert.throws(() => check(undefined), /File origins changed/)
      assert.throws(
        () => check({ history: { ...prior.history, barrier: true } }),
        /File origins changed/
      )
      assert.throws(
        () =>
          check({
            history: {
              ...prior.history,

              authenticate: () => false
            }
          }),
        /File origins changed/
      )
      const observed = groups[0].reports[0].observed
      const removed = observed.checked.pop()

      assert.throws(() => check(prior.originals))
      observed.checked.push(removed)
      const file = plan.operations[ids[0]]

      assert.deepEqual(auditWork(file).pending, [subject])

      if (run === 2) {
        const local = JSON.parse(inventory.read(prefix + 'package.json'))
          .name.split('/')
          .at(-1)
        const identifier = local.replaceAll('-', '_') + 'InvalidIdentifier'
        const invalid = Buffer.from(JSON.stringify({ name: identifier }))
        const entries = new Map(current.entries).set(fixture, {
          mode: '100644',
          oid: blobId(invalid),
          size: invalid.length
        })
        const edited = planCandidate({
          identity: candidate,
          compile,
          history: prior.history,

          collect: () => ({ base, current: { entries } })
        })
        const changed = edited.operations[ids[0]]

        assert.deepEqual(auditWork(changed).pending, [subject, fixture].sort())
        const work = auditWork(changed)
        const result = isolatedNode(
          work,
          {
            entries: Object.fromEntries(entries),

            bytes(file) {
              if (file === fixture) {
                return invalid
              }

              return file === subject ? contents : source.bytes(file)
            }
          },
          parent
        )

        assert.ok(result.stderr.includes(identifier))
        assert.throws(() => verifyNode(work, result))
      }

      const cold = (change, history = prior.history) =>
        planCandidate({
          identity: { ...candidate, ...change },

          collect: () => ({ base, current }),

          compile,
          history
        }).operations[ids[0]]

      for (const change of [
        { fork: true },
        { attempt: 2 },
        { platform: 'other' },
        { policy: 'other' },
        { request: 99 }
      ]) {
        assert.deepEqual(cold(change).audit.origins, [])
      }

      if (run === 2) {
        const repeated = structuredClone(file)
        const [origin] = repeated.audit.origins

        origin.files.push(origin.files[0])
        assert.throws(() => auditWork(repeated), /Duplicate file result/)
      }

      const revoked = {
        ...prior.history,
        records: [
          {
            identity: { ...identity(run), run: run - 1 },
            conclusion: 'cancelled',
            outcomes: [{ id: ids[0] }]
          },
          ...prior.history.records
        ]
      }

      assert.deepEqual(cold({}, revoked).audit.origins, [])
    }

    const doc = makeReceipt(plan, record, groups, [])

    assert.equal(fetched.has(fixture), run === 1)
    assert.ok(fetched.has(subject))
    for (const report of doc.reports) {
      const op = plan.operations[report.id].operation
      const reads = new Set(
        report.observed.events
          .filter((e) => e.kind === 'read')
          .map((e) => e.file)
      )

      assert.equal(op.inputs.includes(fixture), report.id === ids[0])
      assert.equal(reads.has(fixture), report.id === ids[0] && run === 1)
      assert.ok(reads.has(subject))
      if (run > 1) {
        assert.ok(reads.size < 10)
      }
    }

    t.diagnostic(
      JSON.stringify({
        run,
        objects: fetched.size,
        bytes: groups
          .flatMap((g) => g.objects)
          .reduce((sum, o) => sum + o.bytes, 0),
        audits: doc.reports.map((r) => r.observed.checked.length)
      })
    )
    docs.set(run, doc)
    const repo = { full_name: candidate.repo }

    runs.push({
      id: run,
      run_started_at: new Date(Date.UTC(2026, 0, 1, 0, run)).toISOString(),
      updated_at: new Date(Date.UTC(2026, 0, 1, 0, run, 30)).toISOString(),
      run_attempt: 1,
      head_sha: candidate.head,
      event: 'pull_request',
      path: '.github/workflows/main.yml',
      status: 'completed',
      conclusion: 'success',
      repository: repo,
      head_repository: repo
    })

    if (run === 3) {
      const next = { ...identity(4), integration: ref('merge4') }
      const history = collectPrior(next, runs, (r) => docs.get(r.id))

      const repeat = (prior) =>
        planCandidate({
          identity: next,
          compile,

          collect: () => ({ base, current }),

          history: prior.history
        })

      const identical = repeat(history)

      assert.deepEqual(identical.reused, ids)
      assert.deepEqual(identical.groups, [])

      const verify = (originals) =>
        collectGroups(identical, [], {
          current: next,
          originals,

          authenticate: () => false
        })

      assert.equal(verify(history.originals).outcomes.length, ids.length)

      const missing = collectPrior(next, runs, (r) =>
        r.id === 1 ? undefined : docs.get(r.id)
      )

      assert.throws(() => verify(missing.originals), /File origins changed/)
      const cold = repeat(missing)

      assert.deepEqual(cold.execute, ids)
      assert.deepEqual(
        auditWork(cold.operations[ids[0]]).inputs,
        graph.operation(ids[0]).inputs
      )
    }
  }
})

test('path, mode, contents, controls and configuration bind each independent result', () => {
  const entries = new Map(
    ['entry', 'helper', 'settings', 'x.json', 'y.json'].map((name) => [
      name,
      { mode: '100644', oid: ref(name) }
    ])
  )
  const controls = ['entry', 'helper', 'settings']
  const operation = {
    id: 'audit',
    runner: 'node',
    args: ['--test', 'entry'],
    directories: [],
    cases: ['rule']
  }

  function keys(subjects = ['x.json', 'y.json'], change = {}, tree = entries) {
    return fileKeys(
      {
        ...operation,
        independent: subjects,
        inputs: [...controls, ...subjects],
        ...change
      },
      tree,
      identity()
    )
  }

  const [x, y] = keys()

  const modified = (name, patch) =>
    new Map(entries).set(name, { ...entries.get(name), ...patch })

  assert.deepEqual(keys(['y.json']), [y])
  const renamed = keys(
    ['x.json', 'new.json'],
    {},
    modified('new.json', entries.get('y.json'))
  )

  assert.equal(renamed[0], x)
  assert.notEqual(renamed[1], y)
  for (const patch of [{ mode: '100755' }, { oid: ref('bad data') }]) {
    const [changed, other] = keys(undefined, {}, modified('x.json', patch))

    assert.notEqual(changed, x)
    assert.equal(other, y)
  }

  for (const file of controls) {
    const changed = keys(
      undefined,
      {},
      modified(file, { oid: ref('new rule') })
    )

    assert.ok(changed.every((key) => ![x, y].includes(key)))
  }

  assert.notEqual(keys(undefined, { cases: ['new rule'] })[0], x)
  for (const option of [
    { tools: ['tool'] },
    { needs: ['build'] },
    { scratch: ['tmp'] }
  ]) {
    assert.throws(() => keys(undefined, option))
  }

  assert.throws(() => keys(['x.json', 'x.json']))
  assert.throws(() => keys(['entry']))
})

import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { fileChecks } from '../../ci/operations/file-checks.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { design, sim } from './expectations.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { snapshotReader } from '../../ci/execution/materialize.mjs'
import { identity } from './plan-examples.mjs'
import { fileBatch } from '../../ci/execution/file-batch.mjs'
import { acceptReports } from '../../ci/execution/accept.mjs'

const files = [design, sim]
const expected = ['eslint', 'naming', 'dependency']

function sample(t) {
  const inventory = workingSource()
  const checks = fileChecks(inventory)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const source = inventory.select({ inputs: [] })
  const parent = testFolder(t)
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })

  function batch(runner) {
    const selected = files.map((file) =>
      checks.find((op) => op.id === runner + ':' + file)
    )
    const [{ material } = {}] = registry.resources(selected[0])

    if (material) {
      inventory.select(material)
    }

    const tool = material && store.prepare(material)
    const items = selected.map((operation) => {
      inventory.select(operation)
      const oid = source.entries[operation.args[0]].oid
      const tools = material ? [material.key] : []

      return {
        operation,
        key: digest([operation, oid, tools]),
        subject: oid,
        tools,
        resources: tools,
        status: 'execute',
        proof: null
      }
    })

    return { items, source, parent, tool }
  }

  return { batch, store }
}

function plan(items, reused = false) {
  const list = items.map((row) => row.operation.id)

  return {
    identity: identity(reused ? 2 : 1),
    operations: Object.fromEntries(
      items.map((item) => [item.operation.id, item])
    ),
    required: list,
    execute: reused ? [] : list,
    reused: reused ? list : [],
    prepare: []
  }
}

function verdict(items, reports, reused) {
  if (!reused) {
    return acceptReports(plan(items), reports)
  }

  const prior = items.map((item, i) => ({
    ...item,
    status: 'reused',
    resources: [],
    proof: {
      run: 1,
      attempt: 1,
      head: identity().head,
      tree: identity().tree,
      digest: digest(reports[i] ?? null)
    }
  }))

  return acceptReports(plan(prior, true), [], {
    load: (proof) => reports.find((r) => digest(r) === proof.digest),

    authenticate: () => true
  })
}

test('2198 - exact lint, naming and dependency work cannot disappear through exclusions in fresh or original evidence', async (t) => {
  const { batch, store } = sample(t)

  for (const runner of expected) {
    const args = batch(runner)
    const { items } = args
    const reports = fileBatch(args)

    assert.equal(reports.length, 2)
    assert.equal(new Set(reports.map((r) => r.pid)).size, 1)
    for (const reused of [false, true]) {
      const ok = verdict(items, reports, reused)

      assert.equal(ok.outcomes.length, 2)
      assert.equal(ok.outcomes[0].original, !reused)
      for (const mutation of [
        (rows) => rows.pop(),
        (rows) => (rows[0] = rows[1]),
        (rows) => (rows[0].status = 'not-selected'),
        (rows) => (rows[0].excluded = [design]),
        (rows) => (rows[0].observed.excluded = [design]),
        (rows) => (rows[0].observed.files = []),
        (rows) => (rows[0].observed.files = [sim]),
        (rows) => rows[0].observed.files.push(design),
        (rows) => (rows[0].observed.oid = 'a'.repeat(40)),
        (rows) => (rows[0].observed.errors = 1),
        (rows) => (rows[0].observed.skipped = true),
        (rows) => (rows[0].observed.count = 0),
        (rows) => (rows[0].observed.runner = 'skipped'),
        (rows) => (rows[0].observed.tools = ['wrong']),
        (rows) => (rows[0].key = digest('other'))
      ]) {
        const rows = structuredClone(reports)

        mutation(rows)
        assert.throws(
          () => verdict(items, rows, reused),
          runner + ' ' + reused + ' ' + mutation.toString()
        )
      }
    }

    assert.throws(() => fileBatch({ ...args, items: [items[0], items[0]] }))
  }

  assert.equal(store.effects.length, 2)
})

test('an actual lint error, prohibited identifier or undeclared import fails the whole batch', (t) => {
  const { batch } = sample(t)

  for (const [runner, body] of Object.entries({
    eslint: 'const  x=1',
    naming: 'const ' + ['As', 'yra'].join('') + 'NewField = true',
    dependency: "import '@asyra/undeclared'"
  })) {
    const args = batch(runner)
    const data = Buffer.from(body)
    const oid = blobId(data)
    const file = files[0]
    const changed = snapshotReader(
      {
        ...args.source.entries,
        [file]: { oid, mode: '100644', size: data.length }
      },
      (name) => (name === file ? data : args.source.bytes(name))
    )
    const items = structuredClone(args.items)

    items[0].subject = oid
    if (runner === 'dependency') {
      items[0].operation.context.workspaceNames.push('@asyra/undeclared')
    }

    assert.throws(
      () => fileBatch({ ...args, items, source: changed }),
      /failed|error|violation|undeclared/i,
      runner
    )
  }
})

test('the engine cannot hide a required target behind an ignored path or recover it from another batch', (t) => {
  const { batch } = sample(t)
  const args = batch('eslint')
  const file = 'scripts/ci/lint-rules.mjs'
  const data = Buffer.from("export default [{ignores:['**/*.tsx']}]")
  const changed = snapshotReader(
    {
      ...args.source.entries,
      [file]: { oid: blobId(data), mode: '100644', size: data.length }
    },
    (name) => (name === file ? data : args.source.bytes(name))
  )

  assert.throws(() => fileBatch({ ...args, source: changed }), /Excluded file/)
})

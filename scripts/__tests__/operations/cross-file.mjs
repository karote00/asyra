import assert from 'node:assert/strict'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { executeGroup, collectGroups } from '../../ci/execution/group.mjs'
import { makeReceipt, collectPrior } from '../../ci/hosted/receipts.mjs'
import { auditWork } from '../../ci/planning/file-results.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { identity, ref } from './plan-examples.mjs'

// Adopt a cross-file assertion in a previously independent executable.
// The following push changes only data and must still see both labels.
export async function verifyCrossFile({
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
}) {
  const helper = prefix + '__tests__/source-audits.mjs'
  const [left, right] = graph
    .operation(ids[0])
    .independent.filter((file) => file.endsWith('.json'))
  const code = Buffer.from(
    inventory.read(helper).replace(
      'export function assertLocalNames(accept) {',
      `export function assertLocalNames(accept) {
      const labels=collectSourceFiles(appRoot).filter(f=>f.endsWith('.json'))
        .flatMap(f=>fs.readFileSync(f,'utf8').match(/review-label-[0-9]/g)??[])
      assert.equal(new Set(labels).size,labels.length,'duplicate labels')
    `
    )
  )
  const runs = []
  const docs = new Map()

  for (const run of [1, 2, 3, 4]) {
    const values = new Map([
      [helper, code],
      [subject, contents],
      [left, Buffer.from('"review-label-1"')],
      [right, Buffer.from(run === 1 ? '"review-label-2"' : '"review-label-1"')]
    ])

    if (run >= 3) {
      values.delete(helper)
    }

    const entries = new Map(current.entries)

    for (const [file, bytes] of values) {
      entries.set(file, {
        mode: '100644',
        oid: blobId(bytes),
        size: bytes.length
      })
    }

    const candidate = { ...identity(run), integration: ref('cross' + run) }
    const prior = collectPrior(candidate, runs, (r) => docs.get(r.id))
    const plan = planCandidate({
      identity: candidate,
      compile,
      history: prior.history,

      collect: () => ({ base, current: { entries } })
    })
    const item = plan.operations[ids[0]]

    assert.equal(
      Boolean(item.audit),
      run >= 3,
      'Reviewed predicate eligibility'
    )
    if (run === 4) {
      assert.deepEqual(plan.reused, ids)
      assert.deepEqual(plan.groups, [])
      assert.deepEqual(
        item.audit.origins.map((o) => o.source.run),
        [3]
      )
      const verified = collectGroups(plan, [], {
        current: candidate,
        originals: prior.originals,

        authenticate: () => false
      })

      assert.equal(verified.outcomes.length, ids.length)

      return
    }

    if (run === 3) {
      assert.deepEqual(item.audit.origins, [])
      assert.equal(item.status, 'execute')
    }

    assert.deepEqual(auditWork(item).inputs, graph.operation(ids[0]).inputs)

    const bytes = (file) => values.get(file) ?? source.bytes(file)

    if (run === 2) {
      const observed = isolatedNode(
        auditWork(item),
        { entries: Object.fromEntries(entries), bytes },
        parent
      )

      assert.match(observed.stderr, /duplicate labels/)
      assert.throws(() => verifyNode(item.operation, observed))

      // This counterexample is never submitted as a successful receipt.
      continue
    }

    const groups = []

    for (const group of plan.groups) {
      groups.push(await executeGroup(plan, group.id, { parent, source: bytes }))
    }

    const result = collectGroups(plan, groups, {
      current: candidate,

      authenticate: (g) => groups.includes(g),

      originals: prior.originals
    })

    const doc = makeReceipt(plan, result, groups, [])

    for (const report of doc.reports) {
      assert.equal(Object.hasOwn(report.observed, 'checked'), run === 3)
    }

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
  }
}

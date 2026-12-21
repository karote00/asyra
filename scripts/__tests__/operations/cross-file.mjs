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
  let first

  for (const run of [1, 2]) {
    const values = new Map([
      [helper, code],
      [subject, contents],
      [left, Buffer.from('"review-label-1"')],
      [right, Buffer.from(run === 1 ? '"review-label-2"' : '"review-label-1"')]
    ])
    const entries = new Map(current.entries)

    for (const [file, bytes] of values) {
      entries.set(file, {
        mode: '100644',
        oid: blobId(bytes),
        size: bytes.length
      })
    }

    const candidate = { ...identity(run), integration: ref('cross' + run) }
    const prior = collectPrior(candidate, runs, () => first)
    const plan = planCandidate({
      identity: candidate,
      compile,
      history: prior.history,

      collect: () => ({ base, current: { entries } })
    })
    const item = plan.operations[ids[0]]

    assert.equal(Boolean(item.audit), false, 'Unreviewed predicate enrolled')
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

      return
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

    first = makeReceipt(plan, result, groups, [])
    const repo = { full_name: candidate.repo }

    runs.push({
      id: run,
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

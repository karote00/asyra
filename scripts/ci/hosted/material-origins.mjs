import assert from 'node:assert/strict'
import { digest, isDigest } from '../planning/identity.mjs'
import { verifyReceipt } from './receipts.mjs'
import { payload } from './materials.mjs'

function materialIndex(doc) {
  const rows = new Map()

  for (const item of doc.materials) {
    rows.set(item.key, rows.has(item.key) ? null : item)
  }

  return {
    rows,
    proofs: new Map(
      doc.record.outcomes
        .filter((o) => o.original)
        .map((o) => [o.key, o.digest])
    )
  }
}

// Only the independent collector can bind an observed restoration to a
// same-request original. Neither unused offers nor main hits are forwarded.
export function restoredOrigins(groups, refs, documents, remote) {
  const sources = new Map(documents?.map((source) => [source.run.id, source]))
  const indexed = new Map()
  const result = []
  const seen = new Set()

  for (const group of groups) {
    for (const effect of [
      ...group.restored,
      ...group.effects.filter((e) => e.action === 'restore')
    ]) {
      const { key } = effect
      const ref = refs[key]

      if (!ref) {
        continue
      }

      assert.ok(!seen.has(key))
      seen.add(key)
      const source = sources.get(ref.run)

      assert.ok(source, 'Missing material producer')
      const { doc } = source
      const { run, attempt, head, tree } = doc.record.identity

      if (!indexed.has(run)) {
        indexed.set(run, materialIndex(doc))
      }

      const { rows, proofs } = indexed.get(run)
      const material = rows.get(key)

      assert.ok(material, 'Missing or ambiguous original material')
      const { kind, group: owner, digest: hash, bytes, members } = material
      const build = kind === 'build'

      assert.equal(kind, effect.action === 'restore' ? 'installation' : 'build')
      const proof = build ? proofs.get(key) : undefined

      if (build) {
        assert.ok(isDigest(proof))
      }

      assert.deepEqual(ref, {
        ...material,
        run,
        attempt,
        head,
        name: payload(attempt, owner, material),
        ...(build ? { proof } : {})
      })
      assert.deepEqual(effect, {
        key,
        digest: hash,
        bytes,
        members,
        ...(build ? { id: material.id } : { action: 'restore' })
      })
      // The validator already fetched this producer's inventory to reopen
      // the receipt. Check that the consumed archive is still admissible.
      remote.entry(source.run, ref.name)
      result.push({ run, attempt, head, tree, key, material: digest(material) })
    }
  }

  return result
}

function reopen(remote, plan, id) {
  const run = remote.api('actions/runs/' + id)

  assert.equal(run.id, id)
  const doc = remote.receipt(run)
  const { identity } = verifyReceipt(run, doc, plan.identity)

  return {
    run,
    identity,
    ...materialIndex(doc),
    reports: new Map(doc.reports.map((r) => [r.key, r]))
  }
}

// A reused result may need no worker at all. Only the matching original
// report may identify its tools. The next plan still checks the complete
// installation identity before selection.
function references(plan, origins, resources) {
  const refs = new Map(origins.map((o) => [o.key, { origin: o }]))

  if (refs.size !== origins.length) {
    return []
  }

  for (const id of plan.reused ?? []) {
    const item = plan.operations[id]

    if (!item.proof) {
      continue
    }

    const keys = [...item.tools]

    if (item.operation.runner === 'build') {
      keys.push(item.key)
    }

    for (const key of keys) {
      if (!resources.has(key) && !refs.has(key)) {
        refs.set(key, { origin: { ...item.proof, key }, consumer: id })
      }
    }
  }

  return refs.values()
}

// Reopen the original receipt once per producer. References are flat, never
// another producer's inherited inventory. An expired origin is a cold miss.
export function inheritedMaterials(plan, origins = [], remote) {
  const rows = []

  if (plan.identity.fork || plan.identity.attempt !== 1) {
    return rows
  }

  const originsByRun = new Map()
  const resources = new Map(plan.resources.map((r) => [r.key, r]))

  for (const { origin, consumer } of references(plan, origins, resources)) {
    const { run, attempt, head, tree, key } = origin

    if (
      !Number.isSafeInteger(run) ||
      run < 1 ||
      run >= plan.identity.run ||
      (!consumer && !resources.has(key))
    ) {
      continue
    }

    try {
      if (!originsByRun.has(run)) {
        if (originsByRun.size >= 32) {
          continue
        }

        originsByRun.set(run, null)
        originsByRun.set(run, reopen(remote, plan, run))
      }

      const source = originsByRun.get(run)

      if (!source) {
        continue
      }

      const { identity } = source

      assert.deepEqual(
        [attempt, head, tree],
        [identity.attempt, identity.head, identity.tree]
      )
      const item = source.rows.get(key)

      if (consumer) {
        const usage = plan.operations[consumer]
        const report = source.reports.get(usage.key)

        assert.equal(report.id, consumer)
        assert.equal(usage.proof.digest, source.proofs.get(usage.key))
        if (item.kind === 'installation') {
          const observed = report.observed
          const tools = observed.tools ?? [
            observed.events?.find((event) => event.type === 'start')?.tools
          ]

          assert.deepEqual(tools, usage.tools)
          assert.ok(tools.includes(key))
        }
      } else {
        assert.ok(item && digest(item) === origin.material)
      }

      assert.ok([key, item.digest, item.checksum].every(isDigest))
      const name = payload(attempt, item.group, item)
      const row = {
        ...item,
        name,
        repo: identity.repo,
        run,
        attempt,
        head,
        tree
      }
      const resource = resources.get(key)

      if (item.kind === 'build') {
        const op = plan.operations[item.id]

        if (consumer) {
          assert.equal(consumer, item.id)
          assert.equal(op.status, 'reused')
        } else {
          assert.equal(resource.kind, 'build')
          assert.equal(op.status, 'restore')
        }

        assert.equal(op.operation.runner, 'build')
        assert.equal(op.key, key)
        row.proof = source.proofs.get(key)
        row.report = source.reports.get(key)
        assert.equal(row.report.id, item.id)
        assert.deepEqual(row.report.observed.output, {
          digest: item.digest,
          bytes: item.bytes,
          members: item.members
        })
        assert.deepEqual(op.proof, {
          run,
          attempt,
          head,
          tree,
          digest: row.proof
        })
      } else {
        assert.equal(item.kind, 'installation')
        assert.ok(isDigest(item.identity))
        if (!consumer) {
          assert.ok(['tools', 'installation'].includes(resource.kind))
          assert.equal(item.identity, digest(resource))
        }
      }

      remote.entry(source.run, name)
      rows.push(row)
    } catch {
      // Optional provenance must never replace or invalidate original work.
    }
  }

  return rows
}

import assert from 'node:assert/strict'
import { digest } from '../planning/identity.mjs'
import { clock } from './timings.mjs'

// Resolve optional inputs only after the ordinary plan has been signed.
// All misses remain executable. Direct obligations never become optional.
export function prepareGroup(plan, group, shared, archive, observation) {
  const prerequisites = new Set(plan.prepare)
  const operations = group.operations.filter((id) => {
    const item = plan.operations[id]
    const row = shared[item.key]

    if (!row || row.kind !== 'build') {
      return true
    }

    assert.ok(
      prerequisites.has(id) &&
        item.status === 'execute' &&
        row.id === id &&
        item.operation.runner === 'build' &&
        !plan.identity.fork
    )
    const start = clock()
    const hit = archive.restore(id, row, true)

    observation.product(start, id, hit ? 'restore' : 'miss')

    return !hit
  })

  return { ...group, operations }
}

export function restoredInputs(plan, result) {
  return (result.restored ?? []).filter(
    (row) => plan.operations[row.id].status === 'execute'
  )
}

// Replay only authenticated hits as ordinary restorations, without
// modifying the signed cold plan or the submitted worker report.
export function verifiedWork(plan, results, shared, originals) {
  const required = new Set(plan.prepare)
  const hits = new Map()
  const operations = { ...plan.operations }
  const groups = plan.groups.map((group) => {
    const result = results.find((r) => r.id === group.id)
    const members = new Set(group.operations)

    for (const effect of restoredInputs(plan, result)) {
      const { id, key } = effect
      const item = plan.operations[id]
      const row = shared[key]

      assert.ok(
        !plan.identity.fork &&
          members.has(id) &&
          required.has(id) &&
          !hits.has(id)
      )
      assert.ok(
        row?.kind === 'build' &&
          row.id === id &&
          item.key === key &&
          row.key === key
      )
      const { run, attempt, head, tree, proof: hash, report } = row

      assert.deepEqual(effect, { id, key, ...report.observed.output })
      assert.equal(hash, digest(report))
      assert.equal(row.digest, effect.digest)
      const proof = { run, attempt, head, tree, digest: hash }

      operations[id] = { ...item, status: 'restore', proof, resources: [key] }
      hits.set(id, row)
    }

    for (const effect of result.effects) {
      const row = shared[effect.key]

      if (effect.action === 'restore' && row) {
        assert.equal(row.kind, 'installation')
        const { digest: hash, bytes, members } = row

        assert.deepEqual(effect, {
          key: row.key,
          action: 'restore',
          digest: hash,
          bytes,
          members
        })
      }
    }

    return {
      ...group,
      operations: group.operations.filter((id) => !hits.has(id))
    }
  })

  if (!hits.size) {
    return { work: plan, originals }
  }

  const execute = plan.execute.filter((id) => !hits.has(id))
  const tools = new Set(execute.flatMap((id) => operations[id].tools))
  const resources = plan.resources.filter(
    (r) => !['tools', 'installation'].includes(r.kind) || tools.has(r.key)
  )

  resources.push(...hits.values())

  return {
    work: {
      ...plan,
      operations,
      groups,
      execute,
      resources,
      reused: [...plan.reused, ...hits.keys()]
    },
    originals: {
      load(proof, id, key) {
        return hits.has(id)
          ? hits.get(id).report
          : originals.load(proof, id, key)
      },

      authenticate(proof, report, id, key) {
        return hits.has(id)
          ? hits.get(id).report === report && proof === operations[id].proof
          : originals.authenticate(proof, report, id, key)
      }
    }
  }
}

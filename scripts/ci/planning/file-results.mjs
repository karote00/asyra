import assert from 'node:assert/strict'
import { proofLookup } from './history.mjs'
import path from 'node:path'
import { digest, scope } from './identity.mjs'

// Review covers the actual executable closure. Editing any module withdraws
// partial execution until its map and reduction have been reviewed together.
export function reviewedMap(operation, entries) {
  const { independent, reduction } = operation

  if (
    !independent ||
    reduction?.kind !== 'all-pass' ||
    !reduction.modules.includes(operation.args[1])
  ) {
    return false
  }

  const modules = reduction.modules.map((file) => {
    const { mode, oid } = entries.get(file)

    return [file, mode, oid]
  })

  return digest([reduction.kind, modules]) === reduction.implementation
}

// Only explicitly declared maps with no effects or inter-file state qualify.
// Every other input, including executable modules, remains a control.
export function fileKeys(operation, entries, identity) {
  const { independent, inputs, ...rule } = operation
  const subjects = new Set(independent)

  assert.equal(operation.runner, 'node')
  assert.equal(subjects.size, independent.length)
  for (const field of [
    'needs',
    'tools',
    'presence',
    'absent',
    'calls',
    'scratch',
    'fixtureLinks',
    'children'
  ]) {
    assert.ok(
      !operation[field]?.length,
      'Unsupported independent audit - ' + field
    )
  }

  assert.ok(
    !operation.thread && !operation.aliases && !subjects.has(operation.args[1])
  )

  const material = (file) => {
    const { mode, oid } = entries.get(file)

    return [file, mode, oid]
  }

  const controls = inputs.filter((file) => !subjects.has(file))

  assert.equal(controls.length + subjects.size, inputs.length)
  const context = digest([scope(identity), rule, controls.map(material)])

  return independent.map((file) => digest([context, ...material(file)]))
}

// Only fresh observations can seed another request in this PR. Recheck the
// whole report digest and its latest authenticated proof before using a part.
export function fileOrigins(
  identity,
  history,
  proof,
  operation,
  keys,
  aggregate
) {
  if (
    identity.fork ||
    identity.attempt !== 1 ||
    !history?.complete ||
    history.barrier ||
    !history.originals
  ) {
    return []
  }

  const { id } = operation
  const wanted = new Set(keys)
  const results = []
  const candidates = []

  for (const record of history.records) {
    if (
      record.conclusion !== 'success' &&
      record.outcomes.some((o) => o.id === id)
    ) {
      break
    }

    const row = record.outcomes.find((o) => o.id === id && o.original)

    if (row) {
      candidates.push({ record, row })
    }
  }

  // Reconstruct the exact aggregate's own fresh reads first, including when
  // the same contents returned after intervening changes.
  candidates.sort(
    (a, b) => Number(b.row.key === aggregate) - Number(a.row.key === aggregate)
  )
  for (const { record, row } of candidates) {
    if (!wanted.size && row.key !== aggregate) {
      break
    }

    const source = proof({ operation, key: row.key })

    if (
      !source ||
      source.run !== record.identity.run ||
      source.attempt !== record.identity.attempt
    ) {
      continue
    }

    const original = history.originals.load(source, id, row.key)

    assert.ok(history.originals.authenticate(source, original, id, row.key))
    assert.equal(digest(original), source.digest)
    // Full execution has a valid aggregate but issues no member claims.
    // Only a reviewed execution can contribute to a later reduction.
    const { checked } = original.observed

    if (checked === undefined) {
      continue
    }

    assert.ok(
      Array.isArray(checked) && new Set(checked).size === checked.length
    )
    const found = checked.filter((key) => wanted.delete(key))

    if (found.length || row.key === aggregate) {
      results.push({ key: row.key, source, files: found })
    }
  }

  return results
}

export function verifyFileOrigins(plan, history) {
  let proof

  for (const id of [...plan.execute, ...plan.reused]) {
    const { operation, audit, key } = plan.operations[id]

    if (audit?.origins.length) {
      proof ??= proofLookup(plan.identity, history)
      assert.deepEqual(
        fileOrigins(plan.identity, history, proof, operation, audit.keys, key),
        audit.origins,
        'File origins changed - ' + id
      )
    }
  }
}

export function auditWork(item) {
  const { operation, audit } = item

  if (!audit) {
    return operation
  }

  assert.equal(operation.reduction.kind, 'all-pass')
  assert.equal(audit.keys.length, operation.independent.length)
  const inherited = audit.origins.flatMap((o) =>
    item.status === 'reused' && o.key === item.key ? [] : o.files
  )
  const used = new Set(inherited)

  assert.equal(used.size, inherited.length, 'Duplicate file result')
  const hits = new Set()
  const pending = []
  const checked = []

  for (const [index, file] of operation.independent.entries()) {
    const key = audit.keys[index]

    if (used.has(key)) {
      hits.add(file)
    } else {
      pending.push(file)
      checked.push(key)
    }
  }

  const directories = operation.directories.map((dir) => ({
    ...dir,
    members: dir.members.filter(
      (member) => !hits.has(path.posix.join(dir.path, member))
    )
  }))

  return {
    ...operation,
    inputs: operation.inputs.filter((file) => !hits.has(file)),
    directories,
    pending,
    reduction: {
      kind: operation.reduction.kind,
      members: audit.keys,
      inherited
    },
    checked
  }
}

export function checkObservations(work, observed) {
  if (!work.checked) {
    assert.equal(observed.checked, undefined)

    return
  }

  assert.deepEqual(observed.checked, work.checked)
  // Each original already passed independent collection. The live collector
  // combines those results with this report over the complete membership.
  const { members, inherited } = work.reduction
  const results = [...inherited, ...observed.checked]

  assert.equal(new Set(results).size, results.length, 'Duplicate file result')
  assert.deepEqual(
    results.sort(),
    [...members].sort(),
    'Incomplete file reduction'
  )
  const reads = new Set(
    observed.events
      .filter((e) => e.type === 'access' && e.kind === 'read')
      .map((e) => e.file)
  )

  for (const file of work.pending) {
    assert.ok(reads.has(file), 'Missing independent read - ' + file)
  }
}

import {
  reviewedMap,
  fileKeys,
  fileOrigins,
  auditWork
} from './file-results.mjs'
import { validateCandidate, digest, isDigest } from './identity.mjs'
import { obligations, revision } from './impact.mjs'
import { proofLookup } from './history.mjs'
import { dispatch } from './dispatch.mjs'

function immutable(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) {
      immutable(child)
    }

    Object.freeze(value)
  }

  return value
}

export function planCandidate(input) {
  validateCandidate(input.identity)

  return resolvePlan(input, revision(input))
}

export function resolvePlan(input, snapshot) {
  const { index, required, reasons } = obligations(input, snapshot)
  const proof = proofLookup(input.identity, input.history)
  const operations = Object.create(null)
  const reusable = new Set()
  const fresh = new Set()
  const prepare = new Set()
  const resources = new Map()
  const checkout = new Set()
  const materialized = new Set()

  function resource(record) {
    if (!record?.kind || !isDigest(record.key)) {
      throw new Error('Invalid resource')
    }

    const prior = resources.get(record.key)

    if (prior === record) {
      return record.key
    }

    if (prior && digest(prior) !== digest(record)) {
      throw new Error('Resource collision - ' + record.key)
    }

    resources.set(record.key, record)

    return record.key
  }

  function register(id) {
    if (!Object.hasOwn(operations, id)) {
      const row = index.lookup(id)
      let accepted = proof(row)
      let audit

      if (
        input.identity.event === 'pr' &&
        reviewedMap(row.operation, snapshot.current.entries)
      ) {
        const keys = fileKeys(
          row.operation,
          snapshot.current.entries,
          input.identity
        )
        const origins = fileOrigins(
          input.identity,
          input.history,
          proof,
          row.operation,
          keys,
          row.key
        )

        // An aggregate assembled from partial hits cannot renew their lifetime.
        if (
          !origins.some((o) => o.key === row.key) ||
          origins.reduce((count, o) => count + o.files.length, 0) !==
            keys.length
        ) {
          accepted = null
        }

        audit = { keys, origins }
      }

      operations[id] = {
        key: row.key,
        ...(audit ? { audit } : {}),
        ...(row.advisories ? { advisories: row.advisories } : {}),
        operation: row.operation,
        tools: row.tools.map((r) => (r.material ?? r).key),
        ...(['naming', 'eslint', 'dependency'].includes(row.operation.runner)
          ? {
              subject: snapshot.current.entries.get(row.operation.args[0]).oid
            }
          : {}),
        proof: accepted,
        resources: [],
        status: accepted ? 'reused' : 'required'
      }
    }

    return operations[id]
  }

  function execute(id) {
    if (fresh.has(id)) {
      return
    }

    fresh.add(id)
    reusable.delete(id)
    const actual = register(id)

    actual.proof = null
    actual.status = 'execute'
    const { operation } = actual

    for (const file of auditWork(actual).inputs) {
      checkout.add(file)
    }

    for (const tool of index.lookup(id).tools) {
      const material = tool.material ?? tool

      actual.resources.push(resource(material))
      for (const file of material.inputs ?? []) {
        checkout.add(file)
      }
    }

    for (const parent of operation.mounts ?? operation.needs) {
      if (materialized.has(parent)) {
        continue
      }

      materialized.add(parent)
      const item = register(parent)
      const archive = item.proof && input.archive?.(item)

      if (
        archive &&
        archive.proof === item.proof.digest &&
        archive.key === item.key &&
        isDigest(archive.digest) &&
        archive.kind === 'build' &&
        input.verifyArchive?.(archive) === true
      ) {
        item.resources.push(resource(archive))
        item.status = 'restore'
        reusable.add(parent)
        continue
      }

      execute(parent)
    }
  }

  const requiredSet = new Set(required)

  for (const id of required) {
    const item = register(id)

    if (item.proof) {
      reusable.add(id)
    } else {
      execute(id)
    }
  }

  for (const id of [...fresh, ...reusable]) {
    if (!requiredSet.has(id)) {
      prepare.add(id)
    }
  }

  const ordered = index
    ? index.graph.order([...fresh]).filter((id) => fresh.has(id))
    : []

  if (checkout.size) {
    const paths = [...checkout].sort()
    const entries = Object.fromEntries(
      paths.map((file) => {
        const metadata = snapshot.current.entries.get(file)

        if (!metadata) {
          throw new Error('Missing material - ' + file)
        }

        return [file, metadata]
      })
    )
    const bytes = Object.values(entries).reduce(
      (total, file) =>
        total === null || file.size === undefined ? null : total + file.size,
      0
    )
    const key = digest(
      paths.map((file) => [file, entries[file].mode, entries[file].oid])
    )

    resource({ kind: 'checkout', key, paths, entries, bytes })
  }

  const candidate = immutable(
    structuredClone({
      version: 1,
      identity: input.identity,
      changes: snapshot.changes,
      required,
      reasons,
      operations,
      execute: ordered,
      reused: [...reusable].sort(),
      prepare: [...prepare].sort(),
      resources: [...resources.values()].sort((a, b) =>
        a.key.localeCompare(b.key)
      )
    })
  )
  // Only placement depends on the optional offers. Never remove the cold
  // commands, mounts or input grants before the collector has verified a hit.
  const offers = input.placementInputs?.(candidate)
  const groups = dispatch(candidate.execute, candidate.operations, offers)

  return Object.freeze({ ...candidate, groups: immutable(groups) })
}

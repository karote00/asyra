import { digest, isDigest, scope, validateCandidate } from './identity.mjs'

const miss = () => null

function sequence(identity, history) {
  const boundary = digest(scope(identity))
  const items = []
  const attempts = new Set()

  for (const record of history.records) {
    const { identity: prior, order, outcomes, conclusion } = record

    validateCandidate(prior)
    if (digest(scope(prior)) !== boundary) {
      continue
    }

    if (history.authenticate(record) !== true) {
      throw new Error('Unverified receipt')
    }

    const { run, attempt } = prior

    if (run === identity.run && attempt >= identity.attempt) {
      continue
    }

    if (run > identity.run && order === undefined) {
      continue
    }

    const token = run + '-' + attempt

    if (
      attempts.has(token) ||
      !Array.isArray(outcomes) ||
      (!outcomes.length && conclusion !== 'success') ||
      (order !== undefined && (!Number.isSafeInteger(order) || order < 1))
    ) {
      throw new Error('Incomplete or duplicate attempt')
    }

    attempts.add(token)
    items.push(record)
  }

  const ordered = items.some((row) => row.order !== undefined)

  if (ordered && items.some((row) => row.order === undefined)) {
    throw new Error('Incomparable receipt clocks')
  }

  return items.sort((a, b) =>
    ordered
      ? a.order - b.order
      : a.identity.run - b.identity.run ||
        a.identity.attempt - b.identity.attempt
  )
}

function replay(items) {
  const seen = new Map()

  for (const { identity, conclusion, outcomes, order } of items) {
    const { run, attempt, head, tree } = identity
    const keys = new Set()
    const ids = new Set()
    const green =
      conclusion === 'success' &&
      outcomes.every((row) => row.status === 'passed')

    for (const outcome of outcomes) {
      const { key, id, status, original, proof } = outcome

      if (
        !isDigest(key) ||
        typeof id !== 'string' ||
        !id ||
        ids.has(id) ||
        keys.has(key)
      ) {
        throw new Error('Ambiguous result')
      }

      ids.add(id)
      keys.add(key)
      const prior = seen.get(key)
      const duplicate = order !== undefined && order === prior?.order
      const success =
        !duplicate && green && status === 'passed' && isDigest(outcome.digest)
      let source = null

      if (success && original === true && proof === undefined) {
        source = { run, attempt, digest: outcome.digest, head, tree }
      } else if (
        success &&
        original === false &&
        prior?.id === id &&
        prior.source &&
        prior.source.digest === outcome.digest &&
        digest(prior.source) === digest(proof)
      ) {
        source = prior.source
      }

      seen.set(key, { id, order, source })
    }
  }

  return (row) => {
    const found = seen.get(row.key)

    return found?.id === row.operation.id ? found.source : null
  }
}

// The adapter checks authenticity and completeness against original runner
// records. A cache hit or a green aggregate alone never constitutes evidence.
export function proofLookup(identity, history) {
  if (
    identity.fork ||
    history?.complete !== true ||
    !Array.isArray(history.records) ||
    typeof history.authenticate !== 'function'
  ) {
    return miss
  }

  try {
    return replay(sequence(identity, history))
  } catch {
    return miss
  }
}

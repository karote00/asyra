import { digest, isDigest, scope, validateCandidate } from './identity.mjs'

// The adapter checks authenticity against original runner records. A cache
// hit, a previous plan, or an unverified pass can never stand in for proof.
export function proofLookup(identity, history) {
  if (
    !history ||
    identity.fork ||
    !history.complete ||
    typeof history.authenticate !== 'function'
  ) {
    return () => null
  }

  const seen = new Map()
  const boundary = digest(scope(identity))

  for (const item of history.records) {
    let verified = false

    try {
      validateCandidate(item.identity)
      if (digest(scope(item.identity)) !== boundary) {
        continue
      }

      verified = history.authenticate(item) === true
    } catch {
      return () => null
    }

    if (!verified) {
      return () => null
    }

    const { run, attempt } = item.identity

    if (
      run > identity.run ||
      (run === identity.run && attempt >= identity.attempt)
    ) {
      continue
    }

    if (!Array.isArray(item.outcomes)) {
      return () => null
    }

    for (const outcome of item.outcomes) {
      if (!isDigest(outcome.key) || !outcome.id) {
        return () => null
      }

      const token = outcome.key
      const prior = seen.get(token)

      if (
        prior &&
        (prior.run > run || (prior.run === run && prior.attempt > attempt))
      ) {
        continue
      }

      const ambiguous = prior?.run === run && prior.attempt === attempt
      const success =
        !ambiguous &&
        outcome.status === 'passed' &&
        outcome.original === true &&
        isDigest(outcome.digest) &&
        item.conclusion === 'success'

      seen.set(token, {
        id: outcome.id,
        run,
        attempt,
        proof: success
          ? {
              run,
              attempt,
              digest: outcome.digest,
              head: item.identity.head,
              tree: item.identity.tree
            }
          : null
      })
    }
  }

  return (row) => {
    const found = seen.get(row.key)

    return found?.id === row.operation.id ? found.proof : null
  }
}

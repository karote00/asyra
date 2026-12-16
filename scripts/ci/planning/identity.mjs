import { createHash } from 'node:crypto'

function ordered(value) {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    Number.isFinite(value)
  ) {
    return value
  }

  if (Array.isArray(value)) {
    return value.map(ordered)
  }

  if (
    !value ||
    typeof value !== 'object' ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(value))
  ) {
    throw new Error('Non-serializable plan value')
  }

  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, ordered(value[key])])
  )
}

export const serialize = (value) => JSON.stringify(ordered(value))

export const digest = (value) =>
  createHash('sha256').update(serialize(value)).digest('hex')

export const isDigest = (value) =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

export function validateCandidate(id) {
  const scheduled = ['daily', 'weekly'].includes(id?.event)

  if (
    !id ||
    !['pr', 'local', 'main', 'daily', 'weekly'].includes(id.event) ||
    !['hosted', 'local', 'scheduled'].includes(id.domain) ||
    (id.domain === 'local') !== (id.event === 'local') ||
    (id.domain === 'scheduled') !== scheduled ||
    (scheduled && (!id.period || typeof id.period !== 'string')) ||
    ![id.run, id.attempt].every((n) => Number.isSafeInteger(n) && n > 0) ||
    (id.event === 'pr' &&
      (!Number.isSafeInteger(id.request) || id.request < 1)) ||
    ![id.repo, id.producer, id.policy, id.platform].every(
      (s) => typeof s === 'string' && s.length > 0
    ) ||
    typeof id.fork !== 'boolean' ||
    ![id.head, id.base, id.tree].every(
      (s) => typeof s === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(s)
    )
  ) {
    throw new Error('Invalid candidate identity')
  }
}

export function scope(id) {
  return [
    id.repo,
    id.domain,
    id.request ?? null,
    id.event,
    id.period ?? null,
    id.producer,
    id.policy,
    id.platform,
    id.fork
  ]
}

import { validateCandidate } from './identity.mjs'
import { gitBytes } from './trees.mjs'

function commit(oid) {
  if (!/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(oid)) {
    throw new Error('Invalid source revision')
  }

  const [header] = gitBytes(['cat-file', 'commit', oid])
    .toString()
    .split('\n\n', 1)

  return {
    tree: header.split('\n')[0].slice(5),
    parents: [...header.matchAll(/^parent ([a-f0-9]+)$/gm)].map((row) => row[1])
  }
}

function candidate({ repo, run, attempt, producer, policy, platform }, event) {
  const value = {
    repo,
    run,
    attempt,
    producer,
    policy,
    platform,
    fork: false,
    ...event
  }

  validateCandidate(value)

  return Object.freeze(value)
}

function readyRequest(id, pull) {
  return (
    id.event === 'pr' &&
    pull?.number === id.request &&
    pull.state === 'open' &&
    pull.draft === false &&
    pull.base?.repo?.full_name === id.repo &&
    pull.base.ref === 'main' &&
    pull.head?.sha === id.head &&
    Boolean(pull.head.repo?.full_name) &&
    (pull.head.repo.full_name !== id.repo) === id.fork
  )
}

// The webhook describes the source action. Its merge projection can predate
// the synthetic merge. Only the live PR and target can confirm that checkout.
export function currentRequest(id, pull, target) {
  return (
    readyRequest(id, pull) &&
    target === id.base &&
    pull.base.sha === id.base &&
    pull.merge_commit_sha === id.integration
  )
}

export function prEvent(info, payload, inspect = commit) {
  const { number, action, pull_request: pull } = payload
  const { integration } = info
  const { tree, parents } = inspect(integration)
  const result = candidate(info, {
    event: 'pr',
    domain: 'hosted',
    head: pull.head.sha,
    base: parents[0],
    tree,
    integration,
    request: number,
    fork: pull.head.repo?.full_name !== info.repo
  })

  if (
    !['opened', 'synchronize', 'reopened', 'ready_for_review'].includes(
      action
    ) ||
    !readyRequest(result, pull)
  ) {
    throw new Error('PR event is not ready for this repository and target')
  }

  if (parents.length !== 2 || parents[1] !== result.head) {
    throw new Error(
      'The checked merge does not contain the event head as its second parent'
    )
  }

  return result
}

export function localEvent(info, inspect = commit) {
  const { base, head } = info

  return candidate(info, {
    event: 'local',
    domain: 'local',
    base,
    head,
    tree: inspect(head).tree
  })
}

export function scheduledEvent(info, event, created, inspect = commit) {
  if (
    !['daily', 'weekly'].includes(event) ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(created)
  ) {
    throw new Error('Invalid schedule')
  }

  const period = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei'
  }).format(new Date(created))
  const head = info.integration

  return candidate(info, {
    event,
    domain: 'scheduled',
    head,
    base: head,
    tree: inspect(head).tree,
    period
  })
}

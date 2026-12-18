import assert from 'node:assert/strict'

// This is the local infrastructure gate. Product routing is compiled once
// from the source graph and never launches these local proofs.
export function routingChange(files) {
  return files.some(
    (file) =>
      /^(?:scripts\/(?:ci\/|ci-[^/]+\.mjs$|git-hooks\/|local-validation[^/]*\.mjs$|__tests__\/operations\/|workspace-(?:catalog|index)\.mjs$|deps-validate\.js$|gen-turbo\.js$)|\.github\/(?:workflows|actions)\/|(?:eslint\.config\.js|package\.json|turbo\.json)$)/.test(
        file
      ) ||
      /^(?:apps|experiments|packages|sdk|tools)\/[^/]+\/tsconfig[^/]*\.json$/.test(
        file
      )
  )
}

export function requirePushTip(updates, { branch, head, previous }) {
  const fields = updates.trimEnd().split(' ')
  const [source, oid, destination, old] = fields

  if (
    fields.length !== 4 ||
    ![branch, 'HEAD'].includes(source) ||
    oid !== head ||
    !/^refs\/heads\/.+/.test(branch) ||
    destination !== branch ||
    branch === 'refs/heads/main' ||
    !/^[a-f0-9]{40}$/.test(previous) ||
    old !== previous
  ) {
    throw new Error(
      'Expected a single push of the verified branch from the fetched remote tip'
    )
  }
}

export async function verifyDelivery({
  snapshot,
  store,
  proof,
  browser,
  review,
  hook,
  run
}) {
  const candidate = snapshot()

  assert.ok(
    candidate.clean &&
      candidate.branch.startsWith('refs/heads/') &&
      candidate.branch !== 'refs/heads/main',
    'Delivery requires a clean feature branch'
  )
  let issued

  if (hook) {
    assert.equal(hook.remote, 'origin', 'Expected the fetched origin target')
    requirePushTip(hook.updates, candidate)
    issued = store.read('delivery', candidate)
    run = issued.data.run
  }

  const finish = hook ? null : store.begin('delivery', candidate)

  assert.match(
    run,
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,
    'Expected a local browser run ID'
  )
  const receipt = proof(candidate)
  const routing = receipt?.hash ?? null

  if (hook) {
    assert.equal(routing, issued.data.routing)
  }

  await review(receipt?.data, candidate)
  const record = { run, routing, browser: await browser(run, candidate) }

  if (hook) {
    assert.deepEqual(record, issued.data, 'Changed delivery evidence')
  }

  assert.equal(
    proof(candidate)?.hash ?? null,
    routing,
    'Changed routing evidence'
  )
  assert.deepEqual(
    snapshot(),
    candidate,
    'Candidate changed during verification'
  )
  if (hook) {
    assert.equal(store.read('delivery', candidate).hash, issued.hash)
  } else {
    finish(record)
  }

  return candidate
}

import assert from 'node:assert/strict'
import { isDigest } from '../planning/identity.mjs'

// Offline review only. Trust and revocation decisions belong to an
// independent authority. This code neither signs nor publishes a status.
export function reviewProtection({
  rules,
  checks,
  identity,
  proof,
  authenticated,
  sourceApp,
  deliveryApp
}) {
  assert.equal(rules.enforcement, 'active')
  assert.deepEqual(rules.bypass_actors, [])
  const required = rules.rules.filter(
    (row) => row.type === 'required_status_checks'
  )

  assert.equal(required.length, 1)
  const { parameters } = required[0]

  assert.equal(parameters.strict_required_status_checks_policy, true)
  assert.ok(
    [sourceApp, deliveryApp].every((n) => Number.isSafeInteger(n) && n > 0) &&
      deliveryApp !== sourceApp,
    'Missing independent producer'
  )
  for (const key of ['head', 'base', 'tree']) {
    assert.match(identity[key], /^[a-f0-9]{40}$/)
  }

  for (const key of ['run', 'attempt', 'request']) {
    assert.ok(Number.isSafeInteger(identity[key]) && identity[key] > 0)
  }

  assert.ok(isDigest(identity.policy))
  assert.match(identity.repo, /^[\w.-]+\/[\w.-]+$/)

  function check(name, provider) {
    const selected = parameters.required_status_checks.filter(
      (r) => r.context === name
    )

    assert.deepEqual(selected, [{ context: name, integration_id: provider }])
    const rows = checks.filter((r) => r.name === name)

    assert.equal(rows.length, 1, name)
    const [row] = rows

    assert.equal(row.app.id, provider)
    assert.equal(row.head_sha, identity.head)
    assert.equal(row.status, 'completed')
    assert.equal(row.conclusion, 'success')
    assert.ok(Number.isSafeInteger(row.id) && row.id > 0)

    return row.id
  }

  const validation = check('validate', sourceApp)
  const delivery = check('delivery-evidence', deliveryApp)

  assert.notEqual(validation, delivery)
  assert.equal(authenticated(proof), true)
  assert.deepEqual(proof, { identity, validation, delivery })
}

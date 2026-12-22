import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'

// Check the release commit and its action.yml runs.using before approving a
// new pin. Keep this check offline even for workflows that accept forks.
const reviewedNode24 = new Set([
  'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
  'actions/setup-node@820762786026740c76f36085b0efc47a31fe5020',
  'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
  'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333',
  'cloudflare/wrangler-action@953926a2e2182532811c01a25e53647d93bf07c0'
])

function checkPins(actions) {
  for (const reference of actions) {
    assert.match(reference, /^[^@]+@[0-9a-f]{40}$/)
  }

  assert.deepEqual(actions, reviewedNode24)
}

function checkTransfer(action, inputs = {}) {
  for (const [key, value] of Object.entries(inputs)) {
    const name = key.toLowerCase()

    if (action === 'actions/upload-artifact') {
      if (name === 'archive') {
        assert.equal(String(value), 'true')
      }

      if (name === 'overwrite') {
        assert.equal(String(value), 'false')
      }
    }

    if (action === 'actions/download-artifact') {
      if (name === 'skip-decompress') {
        assert.equal(String(value), 'false')
      }

      if (name === 'digest-mismatch') {
        assert.equal(value, 'error')
      }
    }
  }
}

test('workflow steps use reviewed Node 24 actions and preserve archived transfers', () => {
  const workflows = readdirSync('.github/workflows')
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => '.github/workflows/' + name)
  const actions = new Set()

  for (const file of workflows) {
    const { jobs } = yaml.load(readFileSync(file, 'utf8'))

    for (const job of Object.values(jobs)) {
      if (Object.hasOwn(job, 'uses')) {
        assert.ok(
          workflows.some((path) => './' + path === job.uses),
          job.uses
        )
        continue
      }

      for (const step of job.steps) {
        if (Object.hasOwn(step, 'uses')) {
          actions.add(step.uses)
          checkTransfer(step.uses.split('@')[0], step.with)
        } else {
          assert.ok(Object.hasOwn(step, 'run'), file)
        }
      }
    }
  }

  checkPins(actions)
})

test('mutable, unreviewed and substituted action references fail review', () => {
  const commit = 'a'.repeat(40)

  for (const uses of [
    'actions/upload-artifact@v7',
    'actions/download-artifact@' + commit,
    'other/upload-artifact@' + commit
  ]) {
    const actions = new Set(reviewedNode24).add(uses)

    assert.throws(() => checkPins(actions), assert.AssertionError)
  }
})

test('direct uploads, replacement and weaker download verification fail review', () => {
  const upload = 'actions/upload-artifact'
  const download = 'actions/download-artifact'

  for (const [action, inputs] of [
    [upload, { archive: false }],
    [upload, { overwrite: true }],
    [download, { 'skip-decompress': true }],
    [download, { 'digest-mismatch': 'warn' }],
    [download, { 'DIGEST-MISMATCH': 'ignore' }]
  ]) {
    assert.throws(() => checkTransfer(action, inputs), assert.AssertionError)
  }
})

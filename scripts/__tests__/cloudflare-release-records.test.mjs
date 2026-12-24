import assert from 'node:assert/strict'
import test from 'node:test'
import { guidanceHash } from '../release-guidance.mjs'
import { archiveDeployment } from '../cloudflare-release-records.mjs'
import { deploymentGitHub } from '../cloudflare-release-run.mjs'

const sha = 'a'.repeat(40)
const owner = 'asyra-framework'
const reference = 'refs/heads/deployment-records'

function fixture() {
  const run = {
    id: 101,
    run_attempt: 2,
    path: '.github/workflows/site-cloudflare.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: sha,
    repository: { id: 893098287, full_name: 'owner/repo' },
    head_repository: { id: 893098287 }
  }
  const artifacts = []
  const files = new Map()
  const writes = []
  const state = { head: undefined, tree: undefined }

  function add(id, verified) {
    const name = `release-guidance-${id}-${sha}`
    const common = { sourceSha: sha, owner: 'cloudflare/' + id }
    const candidate = {
      ...common,
      schemaVersion: 1,
      status: 'CANDIDATE',
      deliveries: [{ id, artifact: { id }, changes: ['docs/public/intro.md'] }]
    }
    const result = {
      ...common,
      guidance: guidanceHash(candidate),
      outcomes: {
        [id]: {
          status: verified ? 'verified' : 'failed',
          published: true,
          verified,
          attemptPublished: true,
          attemptVerified: verified,
          deploymentId: 'recorded'
        }
      }
    }

    artifacts.push(
      { name },
      { name: name + '-result-1' },
      { name: name + '-result-2' }
    )
    files.set(name, candidate)
    files.set(name + '-result-2', result)

    return { candidate, result }
  }

  function api(route, method, body) {
    if (!method) {
      if (route === 'actions/runs/101') {
        return run
      }

      if (route === 'actions/runs/101/artifacts?per_page=100') {
        return { artifacts }
      }

      if (route === 'git/matching-refs/heads/deployment-records') {
        return state.head
          ? [{ ref: reference, object: { sha: state.head } }]
          : []
      }

      if (route === 'git/commits/' + state.head) {
        return { tree: { sha: state.tree } }
      }

      assert.fail('Unexpected GitHub read: ' + route)
    }

    writes.push({ route, method, body })
    if (route === 'git/trees') {
      return { sha: 'b'.repeat(40) }
    }

    if (route === 'git/commits') {
      return { sha: 'c'.repeat(40) }
    }

    if (route === 'git/refs' || route === 'git/refs/heads/deployment-records') {
      return { ref: reference, object: { sha: body.sha } }
    }

    assert.fail('Unexpected GitHub write: ' + route)
  }

  const repository = 'owner/repo'
  const github = deploymentGitHub({
    repository,
    runId: 101,

    runCommand: (command, args, { input }) => {
      assert.equal(command, 'gh')
      const [operation, endpoint, ...options] = args
      const prefix = 'repos/' + repository + '/'

      assert.equal(operation, 'api')
      assert.ok(endpoint.startsWith(prefix))
      const route = endpoint.slice(prefix.length)

      if (input === undefined) {
        assert.deepEqual(options, ['--paginate', '--slurp'])

        return JSON.stringify([api(route)])
      }

      const method = options[1]

      assert.deepEqual(options, ['--method', method, '--input', '-'])

      return JSON.stringify(api(route, method, JSON.parse(input)))
    }
  })

  return {
    run,
    artifacts,
    writes,
    state,
    add,

    archive: () =>
      archiveDeployment({
        ...github,
        attempt: 2,

        download: (name) => files.get(name)
      })
  }
}

test('archive records the exact attempt on a separate root branch, even after failed verification', () => {
  const { add, archive, writes } = fixture()
  const pair = add(owner, false)

  archive()
  assert.deepEqual(
    writes.map((item) => item.route),
    ['git/trees', 'git/commits', 'git/refs']
  )
  const [file] = writes[0].body.tree

  assert.equal(file.path, owner + '/' + sha + '/101/2.json')
  assert.deepEqual(JSON.parse(file.content), pair)
  assert.deepEqual(writes[1].body.parents, [])
  assert.equal(writes[2].body.ref, reference)
})

test('combined app records preserve history and advance only by fast-forward, replay is idempotent', () => {
  const { run, add, archive, writes, state } = fixture()

  run.path = '.github/workflows/app-cloudflare.yml'
  state.head = 'd'.repeat(40)
  state.tree = 'e'.repeat(40)
  add('asyra-design', true)
  add('asyra-bim', false)
  archive()
  assert.equal(writes[0].body.base_tree, state.tree)
  assert.equal(writes[0].body.tree.length, 2)
  assert.deepEqual(writes[1].body.parents, [state.head])
  assert.deepEqual(writes[2], {
    route: 'git/refs/heads/deployment-records',
    method: 'PATCH',
    body: { sha: 'c'.repeat(40), force: false }
  })
  state.tree = 'b'.repeat(40)
  state.head = 'c'.repeat(40)
  writes.length = 0
  archive()
  assert.deepEqual(
    writes.map(({ route }) => route),
    ['git/trees']
  )
})

test('the writer refuses mismatched events, owners, revisions, expired files and modified receipts before any write', () => {
  for (const corrupt of [
    (f) => {
      f.run.head_branch = 'feature'
    },
    (f) => {
      f.run.event = 'pull_request'
    },
    (f) => {
      f.run.head_repository.id++
    },
    (f) => {
      f.run.path = '.github/workflows/unrelated.yml'
    },
    (f) => {
      f.artifacts[0].expired = true
    },
    (f) => {
      f.artifacts[2].expired = true
    },
    (f) => {
      f.run.repository.id = 123
      f.run.head_repository.id = 123
    },
    (f, pair) => {
      pair.result.owner = 'cloudflare/asyra-bim'
    },
    (f, pair) => {
      pair.result.sourceSha = 'b'.repeat(40)
    },
    (f, pair) => {
      pair.candidate.deliveries[0].changes.push('unexpected')
    }
  ]) {
    const f = fixture()

    corrupt(f, f.add(owner, true))
    assert.throws(f.archive, assert.AssertionError)
    assert.deepEqual(f.writes, [])
  }
})

test('a skipped upload never archives an earlier attempt under a new number', () => {
  const f = fixture()

  assert.equal(f.archive(), 0)
  f.add(owner, true)
  f.artifacts.pop()
  assert.equal(f.archive(), 0)
  assert.deepEqual(f.writes, [])
})

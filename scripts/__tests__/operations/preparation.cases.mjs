import test from 'node:test'
import assert from 'node:assert/strict'
import { testFolder } from './worker-fixture.mjs'
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { digest } from '../../ci/planning/identity.mjs'
import { identity } from './plan-examples.mjs'
import { parserProject } from '../../ci/hosted/parser.mjs'
import { plannerInputs } from '../../ci/hosted/planner-inputs.mjs'
import {
  prepareBatch,
  readAhead,
  producerRoutes,
  checkpointRoutes
} from '../../ci/hosted/preparation.mjs'
import { verifiedArtifact, pageRows } from '../../ci/hosted/github.mjs'

test('parallel preparation coalesces duplicates, drains errors and respects the cap', async () => {
  let active = 0
  let peak = 0
  const calls = []

  const load = async (key) => {
    active++
    calls.push(key)
    peak = Math.max(active, peak)
    await Promise.resolve()
    active--
    if (key === 3) {
      throw new Error('unavailable')
    }

    return key
  }

  assert.equal((await prepareBatch([], load)).size, 0)
  const keys = Array.from({ length: 1000 }, (_, i) => i)
  const result = await prepareBatch([...keys, ...keys], load, 3)

  assert.deepEqual(calls, keys)
  assert.equal(peak, 3)
  assert.equal(active, 0)
  assert.throws(result.get(3), /unavailable/)
  assert.equal(result.get(999)(), 999)
  await assert.rejects(prepareBatch(keys, load, 5))
})

test('independent reads preserve pagination and never satisfy the next live lookup', async () => {
  const routes = producerRoutes([7, 7])
  const [producer, files] = routes
  const [jobs, again] = checkpointRoutes({ id: 7, run_attempt: 2 })
  const calls = []
  const remote = readAhead(
    async (route) => {
      calls.push(route)
      if (route === jobs) {
        throw new Error('revoked')
      }

      return route === producer
        ? 'first'
        : {
            total_count: 101,
            artifacts: Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))
          }
    },
    (route) =>
      route === producer
        ? 'current'
        : { total_count: 101, artifacts: [{ id: 101 }] }
  )

  await remote.prime([...routes, jobs, again])
  assert.deepEqual(calls, [producer, files, jobs])
  assert.equal(remote.api(producer), 'first')
  assert.equal(remote.api(producer), 'current')
  assert.throws(() => remote.api(jobs), /revoked/)
  assert.equal(
    pageRows(remote.api, 'actions/runs/7/artifacts', 'artifacts').at(-1).id,
    101
  )
  assert.throws(() => producerRoutes(['7']))
})

test('planner transfers the newest syntax and only an original same-request parser', async () => {
  const key = parserProject(
    JSON.parse(readFileSync('package.json')),
    readFileSync('yarn.lock', 'utf8')
  ).key
  const target = identity(3)
  const syntax = {
    content: { entries: [] },
    origin: { checkpoint: { run: 7 } }
  }

  syntax.digest = digest(syntax.content)

  const build = (n, action) => ({
    run: { id: n, head_sha: identity(n).head, run_attempt: 1 },
    doc: {
      index: syntax.digest,
      record: { identity: identity(n), conclusion: 'success' },
      parser: { key, action }
    }
  })

  const prior = {
    documents: [build(2, 'restore'), build(1, 'install')],
    history: { complete: true }
  }
  const calls = []
  const remote = {
    entry: (run, name) => ({
      id: run.id,
      digest: 'sha256:' + digest(name),
      size_in_bytes: 25,
      name
    }),

    stage(assets) {
      calls.push(assets.map((a) => a.name))
    },

    json(run, name, member) {
      calls.push([run.id, name, member])

      return syntax
    },

    file(run, name, member) {
      calls.push([run.id, name, member])
    }
  }
  const main = {
    prepareSyntax: () => true,

    syntax(profile) {
      assert.equal(profile, key)

      return syntax
    }
  }

  const open = (history, host = remote, id = target) =>
    plannerInputs(id, history, host, main, 'source', (_, fn) => fn())

  assert.equal((await open({ ...prior, documents: [] })).parser(), undefined)
  for (const patch of [{ fork: true }, { attempt: 2 }]) {
    assert.equal(
      (await open(prior, remote, { ...target, ...patch })).parser(),
      undefined
    )
  }

  assert.equal(
    (
      await open(prior, {
        ...remote,

        entry() {
          return verifiedArtifact({}, [], 'expired')
        }
      })
    ).parser(),
    undefined
  )
  assert.deepEqual(calls, [])

  const missing = () => verifiedArtifact({}, [], 'removed')

  const absentParser = await open(prior, { ...remote, file: missing })

  assert.equal(absentParser.parser(), undefined)
  const absentIndex = await open(prior, { ...remote, json: missing })

  assert.equal(absentIndex.priorIndex, syntax)
  assert.equal(absentIndex.parser().action, 'install')
  await assert.rejects(
    () =>
      open(prior, {
        ...remote,

        entry: () => {
          throw new Error('ambiguous')
        }
      }),
    /ambiguous/
  )
  calls.length = 0
  const loaded = await open(prior)

  assert.ok(loaded.priorIndex.authenticate(syntax.content))
  assert.equal(loaded.parser().action, 'install')
  assert.deepEqual(calls, [
    ['source-index-1', 'source-parser-1'],
    [2, 'source-index-1', 'syntax.gz'],
    [1, 'source-parser-1', 'parser.zip']
  ])
  await assert.rejects(() =>
    open(prior, {
      ...remote,

      json: () => ({ ...syntax, content: {} })
    })
  )
  prior.documents[0].doc.record.identity.request++
  await assert.rejects(() => open(prior))
})

test('runner bootstrap rejects the wrong architecture and patch before touching the network', () => {
  const script = 'scripts/ci/hosted/node-runtime.sh'

  execFileSync('bash', ['-n', script])
  for (const env of [{ RUNNER_ARCH: 'ARM64' }, { SOURCE_NODE: '24.0.0' }]) {
    assert.throws(
      () =>
        execFileSync('bash', [script], {
          env: {
            RUNNER_OS: 'Linux',
            RUNNER_ARCH: 'X64',
            SOURCE_NODE: '24.22.3',
            ...env
          },
          stdio: 'pipe'
        }),
      (err) => err.status === 1 && err.stderr.length === 0
    )
  }
})

test('a substituted runner tool cannot execute or enter the job path', (t) => {
  const root = testFolder(t)
  const cache = root + '/node/24.22.3/x64'

  mkdirSync(cache + '/bin', { recursive: true })
  writeFileSync(cache + '.complete', '')
  writeFileSync(cache + '/bin/node', '#!/bin/sh\ntouch "$GITHUB_PATH"\n', {
    mode: 0o755
  })
  const env = {
    PATH: process.env.PATH,
    GITHUB_JOB: 'validate',
    RUNNER_OS: 'Linux',
    RUNNER_ARCH: 'X64',
    SOURCE_NODE: '24.22.3',
    RUNNER_TEMP: root,
    RUNNER_TOOL_CACHE: root,
    GITHUB_PATH: root + '/path'
  }

  assert.throws(
    () =>
      execFileSync('bash', ['scripts/ci/hosted/node-runtime.sh'], {
        env,
        stdio: 'pipe'
      }),
    (err) => err.status !== 0 && err.stdout.toString().includes('FAILED')
  )
  assert.equal(existsSync(env.GITHUB_PATH), false)
})

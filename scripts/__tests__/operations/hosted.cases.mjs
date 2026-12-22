import { execFileSync } from 'node:child_process'
import yaml from 'js-yaml'
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { testFolder } from './worker-fixture.mjs'
import { runtimeArchive, restoreRuntime } from '../../ci/hosted/runtime.mjs'
import { parserProject, prepareParser } from '../../ci/hosted/parser.mjs'
import { digest } from '../../ci/planning/identity.mjs'

test('the hosted parser bootstraps only the required locked tools without a project install and rejects mutations', (t) => {
  const parent = testFolder(t)

  const read = (f) => fs.readFileSync(f, 'utf8')

  const manifest = JSON.parse(read('package.json'))
  const lock = read('yarn.lock')
  const profile = parserProject(manifest, lock)

  assert.equal(profile.key, digest([manifest.packageManager, profile.sections]))
  assert.deepEqual(Object.keys(profile.manifest.dependencies).sort(), [
    'js-yaml',
    'typescript'
  ])
  assert.equal(profile.sections.length, 5)
  assert.equal(
    parserProject({ ...manifest, description: 'ignored' }, lock).key,
    profile.key
  )
  assert.throws(() =>
    parserProject(
      {
        ...manifest,
        devDependencies: { ...manifest.devDependencies, typescript: '0.0.0' }
      },
      lock
    )
  )
  assert.throws(() =>
    parserProject(
      manifest,
      lock.replace('"argparse@npm:^2.0.1', '"missing@npm:^2.0.1')
    )
  )
  const cwd = path.join(parent, 'bootstrap')
  const result = prepareParser(cwd, profile, {
    cache: path.resolve('.yarn/cache')
  })

  assert.equal(result.action, 'install')
  const local = createRequire(path.join(cwd, 'package.json'))

  for (const name of ['typescript', 'js-yaml']) {
    assert.equal(
      local(name + '/package.json').version,
      createRequire(import.meta.url)(name + '/package.json').version
    )
  }

  assert.deepEqual(
    fs
      .readdirSync(path.join(cwd, 'node_modules'))
      .filter((f) => !f.startsWith('.'))
      .sort(),
    ['argparse', 'js-yaml', 'typescript']
  )
  const again = prepareParser(cwd, profile, { prior: result })

  assert.equal(again.action, 'restore')
  const checkout = path.join(parent, 'isolated')
  const workflow = yaml.load(read('.github/workflows/main.yml'))
  const sparse = workflow.jobs.plan.steps[0].with['sparse-checkout']

  for (const item of sparse.trim().split('\n')) {
    assert.match(item, /^\/[\w./-]+$/)
    assert.ok(!item.includes('..'))
    fs.cpSync(item.slice(1), path.join(checkout, item), { recursive: true })
  }

  function load(entries) {
    const code = entries
      .map((entry) => 'await import("./scripts/ci/' + entry + '.mjs")')
      .join('\n')

    execFileSync(
      process.execPath,
      [
        '--permission',
        '--allow-fs-read=' + parent,
        '--input-type=module',
        '-e',
        code
      ],
      { cwd: checkout, stdio: 'pipe' }
    )
  }

  load(['hosted/request', 'hosted/jobs', 'planning/sources'])
  fs.symlinkSync(
    path.join(cwd, 'node_modules'),
    path.join(checkout, 'node_modules')
  )
  load(['planning/compiler', 'execution/group', 'execution/accept'])
  fs.unlinkSync(path.join(checkout, 'node_modules'))
  const lean = path.join(checkout, 'node_modules')
  const archive = runtimeArchive(parent, path.join(cwd, 'node_modules'))

  assert.ok(archive.tree.bytes < result.tree.bytes)
  assert.throws(() =>
    restoreRuntime(parent, { ...archive, checksum: digest('bad') }, lean)
  )
  assert.throws(() =>
    restoreRuntime(parent, { ...archive, tree: result.tree }, lean)
  )
  restoreRuntime(parent, archive, lean)
  assert.equal(fs.existsSync(path.join(lean, 'typescript')), false)
  load(['execution/group', 'execution/accept', 'hosted/request'])
  fs.appendFileSync(local.resolve('typescript'), '\n')
  assert.throws(() => prepareParser(cwd, profile, { prior: result }))
  assert.throws(() =>
    prepareParser(cwd, profile, { prior: { ...result, key: 'x' } })
  )
})

import { identity, tree } from './plan-examples.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import {
  storePlan,
  readPlan,
  storeGroup,
  readGroups,
  verifyWorkerStatus
} from '../../ci/hosted/transfer.mjs'

test('the hosted handoff binds the compressed plan, dispatched matrix, candidate, work and an exact attempt', (t) => {
  const dir = testFolder(t)
  const base = tree({ input: 'unchanged' })
  const candidate = identity()
  const empty = planCandidate({
    identity: candidate,

    collect: () => ({ base, current: base })
  })
  const token = storePlan(dir, empty)

  assert.deepEqual(token.groups, [])
  const decoded = readPlan(dir, token, candidate)

  assert.equal(digest(empty), digest(decoded))
  assert.throws(() => readPlan(dir, token, { ...candidate, attempt: 2 }))
  assert.throws(() => readPlan(dir, { ...token, groups: ['g0'] }, candidate))
  assert.throws(() =>
    readPlan(dir, { ...token, digest: '0'.repeat(64) }, candidate)
  )
  assert.deepEqual(readGroups(dir, empty), [])
  verifyWorkerStatus(empty, 'skipped')
  assert.throws(() => verifyWorkerStatus(empty, 'success'))
  const planned = { ...empty, groups: [{ id: 'g0', operations: ['a'] }] }

  verifyWorkerStatus(planned, 'success')
  for (const status of ['skipped', 'cancelled', 'timed_out', 'failure', '']) {
    assert.throws(() => verifyWorkerStatus(planned, status))
  }

  assert.throws(() => readGroups(dir, planned))
  const good = {
    id: 'g0',
    identity: candidate,
    plan: digest(planned),
    status: 'success',
    reports: []
  }

  assert.throws(() => storeGroup(dir, planned, { ...good, id: 'g1' }))
  assert.throws(() => storeGroup(dir, planned, { ...good, status: 'failed' }))
  assert.throws(() =>
    storeGroup(dir, planned, {
      ...good,
      identity: { ...candidate, attempt: 99 }
    })
  )
  storeGroup(dir, planned, good)
  assert.deepEqual(readGroups(dir, planned), [good])
  assert.throws(() => storeGroup(dir, planned, good))
  assert.throws(() => readGroups(dir, empty))
  fs.writeFileSync(path.join(dir, 'groups', 'unknown.gz'), '')
  assert.throws(() => readGroups(dir, planned))
})

test('an inert plan touches no hosted history, parser, package manager or restored material', async () => {
  const { planSources } = await import('../../ci/planning/sources.mjs')
  const base = tree({ 'x.js': 'x' })
  const current = tree({ 'x.js': 'x', 'apps/site/.gitignore': 'unused' })
  let opens = 0

  const prepare = () => {
    opens++

    return {}
  }

  const collect = () => ({ base, current })

  const plan = await planSources({
    identity: identity(),
    collect,
    prepare,

    load: () => assert.fail('parser')
  })

  assert.equal(opens, 0)
  assert.deepEqual(plan.groups, [])
  const stop = Error('compiler reached')

  await assert.rejects(
    () =>
      planSources({
        identity: identity(),

        collect: () => ({ base, current: tree({ 'x.js': 'y' }) }),

        prepare,

        load: () => {
          throw stop
        }
      }),
    (error) => error === stop
  )
  assert.equal(opens, 1)
  const workflow = yaml.load(
    fs.readFileSync('.github/workflows/main.yml', 'utf8')
  )

  assert.ok(!workflow.jobs.plan.steps.some((s) => s.run?.includes('corepack')))
})

test('PR workers reserve 180 minutes for at least 500 isolated test files', async () => {
  const { largeTestGroups } = await import('../../ci/hosted/request.mjs')
  const operations = {}
  let next = 0

  const files = (runner, count) =>
    Array.from({ length: count }, () => {
      const id = runner + next++

      operations[id] = { operation: { runner } }

      return id
    })

  const groups = [
    { id: 'g0', operations: files('vitest', 499) },
    { id: 'g1', operations: files('eslint', 1000) },
    {
      id: 'g2',
      operations: [...files('vitest', 300), ...files('supervised', 200)]
    },
    { id: 'g3', operations: files('supervised', 501) }
  ]

  assert.deepEqual(largeTestGroups({ groups, operations }), ['g2', 'g3'])
  assert.deepEqual(largeTestGroups({ groups: [], operations }), [])
})

test('workers prepare Yarn only for audits, missing installations and the real version probe', async () => {
  const { yarnGroups } = await import('../../ci/hosted/jobs.mjs')
  const groups = ['audit', 'node', 'restored', 'install'].map((id, i) => ({
    id: 'g' + i,
    operations: [id]
  }))
  const operations = Object.fromEntries(
    groups.map(({ operations: [id] }) => [
      id,
      {
        operation:
          id === 'node'
            ? {
                runner: 'node',
                args: ['--test', 'scripts/__tests__/wait-for-http.test.mjs']
              }
            : { runner: id === 'audit' ? 'audit' : 'eslint' },
        tools: ['restored', 'install'].includes(id) ? [digest(id)] : []
      }
    ])
  )
  const refs = { [digest('restored')]: { kind: 'installation' } }

  assert.deepEqual(yarnGroups({ groups, operations }, refs), ['g0', 'g3'])
  assert.deepEqual(yarnGroups({ groups, operations }, {}), ['g0', 'g2', 'g3'])

  const version = 'scripts/__tests__/node-runtime-contract.test.mjs'

  const node = (entry) => ({
    operation: { runner: 'node', args: ['--test', entry] },
    tools: []
  })

  const probes = {
    runtime: node(version),
    native: node(
      'apps/asyra-design/scripts/__tests__/native-client-admission.test.mjs'
    ),
    generator: node('scripts/__tests__/create-app-cli.test.mjs')
  }
  const plan = {
    operations: { ...operations, ...probes },
    groups: [
      { id: 'g0', operations: ['node', 'runtime'] },
      { id: 'g1', operations: ['native', 'generator'] },
      { id: 'g2', operations: ['restored'] }
    ]
  }

  assert.deepEqual(yarnGroups(plan, refs), ['g0'])
  assert.deepEqual(yarnGroups(plan, {}), ['g0', 'g2'])
  plan.groups[0].operations = ['node']
  assert.deepEqual(yarnGroups(plan, refs), [])

  const workflow = yaml.load(
    fs.readFileSync('.github/workflows/main.yml', 'utf8')
  )
  const step = workflow.jobs.worker.steps.find((s) =>
    s.run?.includes('corepack')
  )

  assert.equal(
    step.if,
    'contains(fromJSON(needs.plan.outputs.yarn), matrix.id)'
  )
  assert.equal(
    workflow.jobs.plan.outputs.yarn,
    '${{ steps.plan.outputs.yarn }}'
  )
})

import { hydrate } from '../../ci/hosted/jobs.mjs'
import { pathToFileURL } from 'node:url'

test('a sparse merge ref cannot imply possession of the blobs reachable from its commit', (t) => {
  const parent = testFolder(t)
  const server = path.join(parent, 'source.git')
  const client = path.join(parent, 'checkout.git')

  const git = (root, args, input) =>
    execFileSync('git', ['--no-replace-objects', ...args], {
      cwd: root,
      input,
      encoding: 'utf8',
      stdio: 'pipe',
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'CI',
        GIT_AUTHOR_EMAIL: 'ci@example.invalid',
        GIT_COMMITTER_NAME: 'CI',
        GIT_COMMITTER_EMAIL: 'ci@example.invalid'
      }
    }).trim()

  for (const root of [server, client]) {
    git(parent, ['init', '--bare', '--quiet', root])
  }

  git(server, ['config', 'uploadpack.allowFilter', 'true'])
  git(server, ['config', 'uploadpack.allowAnySHA1InWant', 'true'])
  const ids = ['selected', 'also selected', 'excluded'].map((value) =>
    git(server, ['hash-object', '-w', '--stdin'], value)
  )
  const tree = git(
    server,
    ['mktree'],
    ids.map((oid, n) => '100644 blob ' + oid + '\tfile' + n + '\n').join('')
  )
  const commit = git(server, [
    'commit-tree',
    tree,
    '-m',
    'Test partial checkout'
  ])

  git(server, ['update-ref', 'refs/heads/main', commit])
  git(client, ['remote', 'add', 'origin', pathToFileURL(server).href])
  git(client, [
    'fetch',
    '--no-tags',
    '--filter=blob:none',
    '--depth=2',
    'origin',
    '+' + commit + ':refs/remotes/pull/1/merge'
  ])

  const refs = () => [
    git(client, ['show-ref']),
    fs.readFileSync(path.join(client, 'FETCH_HEAD'), 'utf8')
  ]

  const before = refs()
  const selected = ids.slice(0, 2)

  const objects = () =>
    git(client, [
      'cat-file',
      '--batch-all-objects',
      '--batch-check=%(objectname)'
    ])
      .split('\n')
      .sort()

  assert.deepEqual(objects(), [commit, tree].sort())
  let fetches = 0

  hydrate(selected, (args, input) => {
    fetches++
    assert.equal(input, selected.join('\n') + '\n')
    git(client, args, input)
    assert.equal(
      args[args.indexOf('-c') + 1],
      'fetch.negotiationAlgorithm=noop'
    )
  })
  assert.equal(fetches, 1)
  assert.deepEqual(objects(), [commit, tree, ...selected].sort())
  assert.deepEqual(refs(), before)
})

test('all source jobs use the same exact hosted Node patch across machines and cadences', () => {
  const versions = new Set()

  for (const file of ['main', 'source-schedule']) {
    const workflow = yaml.load(
      fs.readFileSync('.github/workflows/' + file + '.yml', 'utf8')
    )

    for (const job of Object.values(workflow.jobs)) {
      const steps = job.steps.filter((step) =>
        step.uses?.startsWith('actions/setup-node@')
      )

      const pinned = job.steps.filter(
        (step) => step.run === 'bash scripts/ci/hosted/node-runtime.sh'
      )

      assert.equal(steps.length + pinned.length, 1)
      assert.equal(pinned.length, Number(file === 'main'))
      const version = pinned.length
        ? workflow.env.SOURCE_NODE
        : steps[0].with['node-version']

      assert.match(String(version), /^24\.\d+\.\d+$/)
      versions.add(version)
    }
  }

  assert.equal(versions.size, 1)
})

test('planning spans exclude nested work and preserve errors', async () => {
  const { planningTimers } = await import('../../ci/hosted/jobs.mjs')
  let now = 0
  const timers = planningTimers(() => now)
  const value = timers.measure('resolve', () => {
    now += 3
    timers.measure('compile', () => {
      now += 7
      timers.measure('syntax', () => {
        now += 2
      })
    })
    now += 4

    return 11
  })

  assert.equal(value, 11)
  assert.throws(
    () =>
      timers.measure('resolve', () => {
        now++
        throw Error('unavailable')
      }),
    /unavailable/
  )
  await timers.timed('inputs', async () => {
    now++
    await Promise.resolve()
    timers.measure('parse', () => {
      now += 3
    })
    now++
  })
  assert.deepEqual(timers.report(), {
    elapsedMs: 22,
    exclusiveMs: { resolve: 8, compile: 7, syntax: 2, inputs: 2, parse: 3 },
    calls: { resolve: 2, compile: 1, syntax: 1, inputs: 1, parse: 1 }
  })
})

test('optional tool hits defer Yarn and multiple misses bootstrap once without hiding setup failure', async () => {
  const { yarnGroups, prepareWorkerTools } =
    await import('../../ci/hosted/jobs.mjs')
  const plan = {
    groups: [{ id: 'g0', operations: ['build', 'test'] }],
    operations: {
      build: { key: 'a', operation: { runner: 'build' }, tools: ['builder'] },
      test: {
        operation: { runner: 'node', args: ['--test', 'sample'] },
        tools: ['consumer']
      }
    }
  }
  const refs = { consumer: { kind: 'installation' }, a: { kind: 'build' } }

  assert.deepEqual(yarnGroups(plan, refs), [])
  assert.deepEqual(yarnGroups(plan, { consumer: refs.consumer }), ['g0'])
  let count = 0
  const input = { restore: (item) => (item.hit ? item : null) }
  const prepare = prepareWorkerTools(input, false, () => {
    count++
  })
  const cached = { hit: true }

  assert.equal(prepare.restore(cached), cached)
  assert.equal(count, 0)
  assert.equal(prepare.restore({}), null)
  assert.equal(prepare.restore({}), null)
  assert.equal(count, 1)
  prepareWorkerTools(input, true, () => assert.fail('duplicate setup')).restore(
    {}
  )
  assert.throws(
    () =>
      prepareWorkerTools(input, false, () => {
        throw Error('install')
      }).restore({}),
    /install/
  )
})

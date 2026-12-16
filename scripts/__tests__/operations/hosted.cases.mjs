import { execFileSync } from 'node:child_process'
import yaml from 'js-yaml'
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { testFolder } from './worker-fixture.mjs'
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
  assert.equal(profile.sections.length, 7)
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
      lock.replace('"argparse@npm:^1.0.7', '"missing@npm:^1.0.7')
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
    ['argparse', 'esprima', 'js-yaml', 'sprintf-js', 'typescript']
  )
  const again = prepareParser(cwd, profile, { prior: result })

  assert.equal(again.action, 'restore')
  const checkout = path.join(parent, 'isolated')
  const workflow = yaml.safeLoad(read('.github/workflows/main.yml'))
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
  const workflow = yaml.safeLoad(
    fs.readFileSync('.github/workflows/main.yml', 'utf8')
  )

  assert.ok(!workflow.jobs.plan.steps.some((s) => s.run?.includes('corepack')))
})
test('only an audit or missing installation requires Yarn on a source worker', async () => {
  const { yarnGroups } = await import('../../ci/hosted/jobs.mjs')
  const groups = ['audit', 'node', 'restored', 'install'].map((id, i) => ({
    id: 'g' + i,
    operations: [id]
  }))
  const operations = Object.fromEntries(
    groups.map(({ operations: [id] }) => [
      id,
      {
        operation: { runner: id === 'audit' ? 'audit' : 'node' },
        tools: ['restored', 'install'].includes(id) ? [digest(id)] : []
      }
    ])
  )
  const refs = { [digest('restored')]: { kind: 'installation' } }

  assert.deepEqual(yarnGroups({ groups, operations }, refs), ['g0', 'g3'])
  assert.deepEqual(yarnGroups({ groups, operations }, {}), ['g0', 'g2', 'g3'])
  const workflow = yaml.safeLoad(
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

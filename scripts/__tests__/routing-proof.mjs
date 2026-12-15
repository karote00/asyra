import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { ESLint } from 'eslint'
import ts from 'typescript'
import { workspaceFixture } from './local-validation-fixtures.mjs'
import { browserKeys } from '../ci/browser-freshness.mjs'
import { selectLocalValidation } from '../local-validation-inputs.mjs'
import { browserSource } from '../ci/source-test-policy.cjs'
import { browserTests } from '../ci/pull-request-policy.cjs'
import { repositoryFiles } from '../ci/cadence-inventory.mjs'
import { reviewSourceTests } from '../ci/source-test-boundary.mjs'

const app = 'apps/asyra-design'
const file = app + '/e2e/properties.spec.ts'
const entry = 'scripts/__tests__/routing-acceptance.test.mjs'

const read = (name) => JSON.parse(fs.readFileSync(name, 'utf8'))

test('4. Isolation - ordinary lint excludes all browser sources and still checks ordinary tests', async () => {
  const explicit = repositoryFiles()
    .filter((f) => /^(?:apps|sdk|packages|tools)\/[^/]+\/package.json$/.test(f))
    .filter((f) => /\b(?:e2e|playwright)\b/.test(read(f).scripts?.lint ?? ''))

  assert.deepEqual(explicit, [])
  const workflow = fs.readFileSync('.github/workflows/e2e.yml', 'utf8')

  assert.ok(
    workflow.includes('run: node scripts/ci/e2e/check-browser-sources.mjs')
  )
  assert.ok(
    !fs
      .readFileSync('.github/workflows/main.yml', 'utf8')
      .includes('check-browser-sources.mjs')
  )
  const command = read('package.json').scripts.lint

  assert.equal(command, 'eslint --config eslint.config.js .')
  const lint = new ESLint({ overrideConfigFile: 'eslint.config.js' })
  const files = repositoryFiles().filter(
    (f) =>
      (browserSource(f) || /(?:\/e2e\/|\.browser\.spec\.)/.test(f)) &&
      /\.[cm]?[tj]sx?$/.test(f)
  )

  assert.ok(files.includes(file))
  const bad = []

  for (const f of [...files, ...browserTests]) {
    if (!(await lint.isPathIgnored(f))) {
      bad.push(f)
    }
  }

  assert.deepEqual(bad.slice(0, 5), [])
  assert.equal(
    await lint.isPathIgnored(app + '/__tests__/pen-handoff-types.test.mjs'),
    false
  )
})

test('4. Isolation - resolve the ordinary TypeScript project instead of matching script names', () => {
  const scripts = read(app + '/package.json').scripts
  const project = scripts['typecheck:pen-handoff'].split(' -p ')[1]
  const config = ts.getParsedCommandLineOfConfigFile(
    path.resolve(app, project),
    {},
    ts.sys
  )

  assert.ok(config.fileNames.includes(path.resolve(app, 'src/types.d.ts')))
  assert.deepEqual(
    config.fileNames.filter((f) => f.includes('/e2e/')),
    []
  )
})

test('5. Recursion - ordinary test helpers cannot read browser source as data', () => {
  const helper = 'scripts/__tests__/read-guard.mjs'

  for (const method of [
    'readFileSync',
    'readFile',
    'createReadStream',
    'openSync'
  ]) {
    const sources = new Map([
      [entry, "import './read-guard.mjs'"],
      [helper, "import fs from 'node:fs'; fs." + method + "('" + file + "')"]
    ])

    assert.ok(
      reviewSourceTests([{ file: entry, pullRequest: 'affected' }], { sources })
        .violations.length,
      method
    )
  }
})

test('4. Isolation - inherited guards reject computed reads before opening even an absent spec', () => {
  const probe = [
    "import fs, { readFileSync } from 'node:fs'",
    "import { readFile } from 'node:fs/promises'",
    "import assert from 'node:assert/strict'",
    "const spec = ['apps','asyra-design','e2e','never-created.spec.ts'].join('/')",
    'assert.throws(()=>readFileSync(spec), /Forbidden source/)',
    'await assert.rejects(async()=>readFile(spec), /Forbidden source/)',
    "assert.ok(fs.readFileSync('package.json','utf8').length)"
  ].join('\n')
  const result = spawnSync(
    process.execPath,
    [
      '--require',
      './scripts/ci/source-test-guard.cjs',
      '--input-type=module',
      '-e',
      probe
    ],
    { encoding: 'utf8' }
  )

  assert.equal(result.status, 0, result.stderr)
})

test('7. Freshness - runner-only changes invalidate only the consuming local commands', (t) => {
  const { root, base, write } = workspaceFixture(t, { withDesign: true })
  const plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: { baseRevision: base, headRevision: base, changedPaths: [] },
    e2e: true
  })
  const commands = [
    {
      id: '@fixture/client',
      executable: process.execPath,
      args: ['scripts/run-workspace-checks.mjs'],
      env: {},
      evidence: { type: 'workspace' }
    },
    {
      id: 'e2e-discovery',
      executable: process.execPath,
      args: [
        'scripts/ci/run-browser-discovery.mjs',
        app + '/__tests__/playwright-config.test.mjs'
      ],
      env: {},
      evidence: { type: 'exit' }
    }
  ]

  const keys = () => browserKeys(plan, commands, root, {})

  const before = keys()

  write('scripts/ci/local-browser.mjs', 'export const planner = 1')
  assert.deepEqual(keys(), before)
  write('scripts/ci/node-test-reporter.mjs', 'export const reporter=1')
  const next = keys()

  assert.equal(next[0], before[0])
  assert.notEqual(next[1], before[1])
  write('scripts/run-workspace-checks.mjs', 'export const executor=2')
  const changed = keys()

  assert.notEqual(changed[0], next[0])
  assert.equal(changed[1], next[1])
  commands.push({
    id: 'e2e-functional',
    executable: 'yarn',
    args: ['test:e2e'],
    env: {},
    evidence: { type: 'playwright', files: ['e2e/app.spec.ts'] }
  })
  for (const subdir of ['__tests__', 'e2e']) {
    fs.mkdirSync(path.join(root, app, subdir), { recursive: true })
  }

  const initial = keys()

  write(
    app + '/__tests__/playwright-handoff.cases.mjs',
    'export const contract=1'
  )
  const helper = keys()

  assert.notEqual(helper[1], initial[1])
  assert.equal(helper[2], initial[2])
  write(app + '/e2e/app.spec.ts', 'export const product=1')
  assert.notEqual(keys()[2], helper[2])
})

test('9. Work counts - overlapping local builds execute each task once and reject false summaries', async () => {
  const { localBuildPlan, validateLocalBuilds } =
    await import('../ci/local-workspace-builds.mjs')
  const graph = ['core', 'app', 'sdk'].map((name, i) => ({
    name: '@fixture/' + name,
    buildTask: 'build:' + name,
    directory: 'packages/' + name,
    dependencies: i ? ['@fixture/core'] : []
  }))
  const plan = localBuildPlan(graph, ['@fixture/app', '@fixture/sdk'])
  const tasks = ['core', 'app', 'sdk'].map((name) => ({
    taskId: '@fixture/' + name + '#build:' + name,
    execution: { exitCode: 0 }
  }))

  assert.deepEqual(plan.tasks, tasks.map((t) => t.taskId).sort())
  assert.deepEqual(validateLocalBuilds(plan, tasks), plan.tasks)
  for (const altered of [
    [...tasks, tasks[0]],
    tasks.slice(1),
    [...tasks, { taskId: 'other', execution: { exitCode: 0 } }],
    [{ ...tasks[0], execution: { exitCode: 1 } }, ...tasks.slice(1)]
  ]) {
    assert.throws(() => validateLocalBuilds(plan, altered), /build/)
  }

  assert.throws(() => localBuildPlan(graph, ['@fixture/app', '@fixture/app']))
  assert.throws(() => localBuildPlan(graph.slice(1), ['@fixture/app']))
})

test('8. Failure handling - every required routing dimension must complete', async () => {
  const { verifyRoutingCases, requiredCases: cases } =
    await import('../ci/routing-contract.cjs')

  verifyRoutingCases(cases)
  for (const omitted of cases) {
    assert.throws(() => verifyRoutingCases(cases.filter((c) => c !== omitted)))
  }

  assert.throws(() => verifyRoutingCases([...cases, cases[0]]))
})

test('8. Failure handling - a push must carry the reviewed branch tip and no second update', async () => {
  const { requirePushTip } = await import('../ci/delivery-policy.mjs')
  const branch = 'refs/heads/codex/routing'
  const head = 'a'.repeat(40)
  const remote = '0'.repeat(40)
  const line = [branch, head, branch, remote].join(' ')

  const check = (updates) => requirePushTip(updates, branch, head)

  check(line + '\n')
  check(line.replace(branch, 'HEAD'))
  for (const bad of [
    '',
    line + '\n' + line,
    line.replace(head, remote),
    line.replace(branch, 'refs/tags/other'),
    line.replaceAll(branch, 'refs/heads/main'),
    line.replace(' ' + branch + ' ', ' refs/heads/other '),
    line + ' garbage'
  ]) {
    assert.throws(() => check(bad), /push/)
  }
})

test('8. Failure handling - a failed check or a moving candidate cannot complete delivery', async () => {
  const { confirmDelivery } = await import('../ci/delivery-policy.mjs')
  const snapshot = {
    branch: 'refs/heads/codex/routing',
    head: 'a'.repeat(40),
    target: 'b'.repeat(40),
    clean: true
  }
  const steps = []
  const options = {
    snapshot: () => snapshot,

    verify: () => steps.push('proof'),

    review: () => steps.push('routing')
  }

  confirmDelivery(options)
  assert.deepEqual(steps, ['proof', 'routing'])
  for (const step of ['verify', 'review']) {
    assert.throws(
      () =>
        confirmDelivery({
          ...options,

          [step]: () => {
            throw new Error('failed')
          }
        }),
      /failed/
    )
  }

  for (const change of [
    { head: 'c'.repeat(40) },
    { target: 'c'.repeat(40) },
    { branch: 'refs/heads/other' },
    { clean: false }
  ]) {
    let first = true

    assert.throws(() =>
      confirmDelivery({
        ...options,

        snapshot: () => {
          if (first) {
            first = false

            return snapshot
          }

          return { ...snapshot, ...change }
        }
      })
    )
  }
})

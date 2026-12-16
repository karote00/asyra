import { testFolder } from './worker-fixture.mjs'
import { inventoryTree } from '../../ci/execution/artifacts.mjs'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { digest } from '../../ci/planning/identity.mjs'
import {
  browserLock,
  browserLocal,
  browserExternal
} from '../../ci/browser-inputs.mjs'
import {
  buildOnce,
  localBuildPlan,
  validateLocalBuilds
} from '../../ci/local-workspace-builds.mjs'
import { verifyBrowserWork, browserWork } from '../../ci/browser-work.mjs'

function locked(version, unused = '1') {
  const text = JSON.stringify({
    __metadata: { version: 8 },
    'client@workspace:apps/client': {
      resolution: 'client@workspace:apps/client',
      dependencies: { lib: 'npm:1' }
    },
    'lib@npm:1': { resolution: 'lib@npm:1', dependencies: { nested: 'npm:1' } },
    'nested@npm:1': { resolution: 'nested@npm:' + version },
    'other@npm:1': { resolution: 'other@npm:' + unused }
  })

  return browserLock(text, {})({ name: 'client', directory: 'apps/client' })
}

test('browser lock closure excludes unrelated packages and follows resolution changes transitively', () => {
  assert.deepEqual(locked('1'), locked('1', '2'))
  assert.notDeepEqual(locked('1'), locked('2'))
  const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  const lock = browserLock(fs.readFileSync('yarn.lock', 'utf8'), manifest)

  for (const directory of [
    'apps/asyra-design',
    'sdk/fieldscope',
    'apps/asyra-fieldscope',
    'apps/asyra-bim',
    'apps/asyra-sim'
  ]) {
    const { name } = JSON.parse(
      fs.readFileSync(directory + '/package.json', 'utf8')
    )

    assert.match(lock({ name, directory }).lock, /^[a-f0-9]{64}$/)
  }
})

test('browser product freshness excludes unit setup and licenses and follows actual shared SDK tools', () => {
  for (const file of [
    'apps/client/vitest.config.ts',
    'apps/client/LICENSE',
    'apps/client/vitest.setup.ts',
    'packages/preset/tsconfig.test-types.json',
    'packages/preset/__tests__/input.test.ts',
    'apps/client/.gitignore'
  ]) {
    assert.equal(browserLocal(file), true, file)
  }

  for (const file of [
    'apps/client/src/scene.ts',
    'apps/client/vite.build.config.ts',
    'apps/client/e2e/setup.ts'
  ]) {
    assert.equal(browserLocal(file), false, file)
  }

  assert.equal(
    browserExternal('scripts/sdk-editor-package.mjs', 'sdk/design'),
    true
  )
  assert.equal(
    browserExternal('scripts/sdk-editor-package.mjs', 'sdk/fieldscope'),
    false
  )
})

const entry = {
  name: '@fixture/demo',
  directory: 'apps/demo',
  buildTask: 'build',
  dependencies: [],
  e2eSelection: { mode: 'not-selected', inputs: [] },
  testSelection: { mode: 'not-selected', inputs: [] }
}
const none = { mode: 'not-selected', inputs: [] }

test('a build-only browser owner admits no implicit workspace checks or nested browser command', () => {
  const work = browserWork(entry)

  assert.deepEqual(work, { kind: 'build' })
  const receipt = {
    version: 1,
    name: entry.name,
    work,
    scope: digest('scope'),
    builds: ['@fixture/demo#build']
  }

  const verify = (report) =>
    verifyBrowserWork(entry, report, digest('scope'), receipt.builds)

  verify(receipt)
  for (const edit of [
    { name: 'other' },
    { work: { kind: 'full' } },
    { scope: digest('other') },
    { builds: [] },
    { extra: true }
  ]) {
    assert.throws(() => verify({ ...receipt, ...edit }))
  }

  for (const edit of [
    { testSelection: { mode: 'full', inputs: [] } },
    { e2eSelection: { mode: 'related', inputs: [] } },
    { e2eSelection: { mode: 'full', inputs: ['a'] } },
    { lintSelection: { mode: 'full' } }
  ]) {
    assert.throws(() => browserWork({ ...entry, ...edit }))
  }
})

test('the explicit browser owner accepts only its own reviewed inputs', () => {
  const dir = 'apps/asyra-fieldscope'
  const file = JSON.parse(
    fs.readFileSync('scripts/ci/test-cadence.json', 'utf8')
  ).browser[dir].daily[0]
  const related = {
    ...entry,
    directory: dir,
    e2eTask: 'test:e2e:ci',
    e2eSelection: { mode: 'related', inputs: [dir + '/' + file] }
  }

  assert.equal(browserWork(related).kind, 'playwright')
  for (const inputs of [
    ['apps/other/' + file],
    [dir + '/' + file, dir + '/' + file],
    ['--help'],
    []
  ]) {
    assert.throws(() =>
      browserWork({ ...related, e2eSelection: { mode: 'related', inputs } })
    )
  }

  assert.throws(() => browserWork({ ...related, e2eTask: 'test:ci' }))
  assert.throws(() =>
    browserWork({ ...related, testSelection: { mode: 'full', inputs: [] } })
  )
  assert.throws(() =>
    browserWork({
      ...related,
      e2eSelection: none,
      testTask: 'test:e2e:consumer',
      testSelection: { mode: 'full', inputs: [] }
    })
  )
})

test('one browser build per owner includes checked source workspaces without a phantom artifact', () => {
  const source = {
    ...entry,
    name: 'sdk',
    directory: 'sdk/example',
    sourceExports: ['src/index.ts']
  }
  const plan = localBuildPlan(
    [source, { ...entry, dependencies: ['sdk'] }],
    [entry.name]
  )

  assert.equal(plan.owners.find((w) => w.name === 'sdk').source, true)
  assert.deepEqual(plan.tasks, ['@fixture/demo#build', 'sdk#build'])
  const tasks = plan.tasks.map((taskId) => ({
    taskId,
    execution: { exitCode: 0 }
  }))

  validateLocalBuilds(plan, tasks)
  for (const invalid of [
    [],
    tasks.slice(1),
    [...tasks, tasks[0]],
    tasks.map((row) => ({ ...row, execution: { exitCode: 1 } }))
  ]) {
    assert.throws(() => validateLocalBuilds(plan, invalid))
  }
})

test('consumer reports reject missing, failed, empty and duplicate files even if another file passed', async () => {
  const { default: report } = await import('../../ci/node-test-reporter.mjs')
  const [one, two] = ['one.test.mjs', 'two.test.mjs']

  const row = (file, change = {}) => ({
    type: 'test:summary',
    data: {
      file,
      success: true,
      counts: {
        passed: 1,
        tests: 1,
        failed: 0,
        cancelled: 0,
        skipped: 0,
        todo: 0,
        ...change
      }
    }
  })

  const args = process.argv
  const status = process.exitCode

  try {
    for (const [requested, actual, ok] of [
      [[one], [row(one)], true],
      [[one, two], [row(one)], false],
      [[one], [row(one), row(two)], false],
      [[one], [row(one), row(one)], false],
      [[one, one], [row(one)], false],
      [[one], [row(one, { tests: 2 })], false],
      [[one], [row(one, { passed: 0 })], false],
      [[one], [row(one, { failed: 1 })], false],
      [[one], [row(one, { skipped: 1 })], false],
      [[one], [row(one, { cancelled: 1 })], false]
    ]) {
      process.argv = [process.execPath, ...requested]
      process.exitCode = 0
      const output = await Array.fromAsync(report(actual))

      assert.equal(process.exitCode, ok ? 0 : 1, JSON.stringify(requested))
      assert.equal(output.length === 0, ok)
    }
  } finally {
    process.argv = args
    process.exitCode = status
  }
})

test('local Next builds verify declared server links without mutating them or trusting development output', async (t) => {
  const root = testFolder(t)
  const directory = 'apps/example'
  const owner = { name: 'site', directory, task: 'site#build', source: false }
  const app = path.join(root, directory)
  const dist = path.join(app, 'dist')
  const modules = path.join(root, 'node_modules')
  const link = path.join(dist, 'node_modules', 'library-0123456789abcdef')
  const lib = path.join(modules, 'library')
  const wrong = path.join(modules, 'another')

  for (const dir of [lib, wrong, path.dirname(link), path.join(dist, 'dev')]) {
    fs.mkdirSync(dir, { recursive: true })
  }

  const external = path.join(lib, 'index.js')
  const page = path.join(dist, 'page.html')

  fs.writeFileSync(external, 'export default 1')
  fs.writeFileSync(page, 'first')
  const manifest = path.join(app, 'package.json')

  const save = (deps) =>
    fs.writeFileSync(
      manifest,
      JSON.stringify({ scripts: { build: 'next build' }, dependencies: deps })
    )

  save({ library: '1' })
  fs.symlinkSync(path.relative(path.dirname(link), lib), link)
  assert.throws(() => inventoryTree(dist), /Uncontained link/)
  const { localProduct } = await import('../../ci/local-workspace-builds.mjs')

  const read = () => localProduct(root, owner)

  const original = read()

  assert.ok(fs.lstatSync(link).isSymbolicLink())
  fs.writeFileSync(path.join(dist, 'dev', 'hot-update.js'), 'dev')
  assert.deepEqual(read(), original)
  fs.writeFileSync(external, 'export default 2')
  assert.notDeepEqual(read(), original)
  fs.writeFileSync(external, 'export default 1')
  save({})
  assert.throws(read, /Unknown external/)
  save({ library: '1', another: '1' })
  fs.unlinkSync(link)
  fs.symlinkSync(path.relative(path.dirname(link), wrong), link)
  assert.throws(read)
  fs.unlinkSync(link)
  fs.symlinkSync(path.relative(path.dirname(link), lib), link)
  fs.writeFileSync(page, 'changed')
  assert.notDeepEqual(read(), original)
  assert.throws(() => inventoryTree(dist), /Uncontained link/)
})
test('a browser consumer rejects substituted output even with a valid task list and unchanged scope', async (t) => {
  const root = testFolder(t)
  const owners = ['one', 'two']
  const workspaceGraph = owners.map((name) => ({
    name,
    directory: 'apps/' + name,
    buildTask: 'build',
    dependencies: []
  }))

  for (const w of workspaceGraph) {
    const app = path.join(root, w.directory)

    fs.mkdirSync(path.join(app, 'dist'), { recursive: true })
    fs.writeFileSync(
      path.join(app, 'package.json'),
      JSON.stringify({ scripts: { build: 'vite build' } })
    )
    fs.writeFileSync(path.join(app, 'dist', 'index.js'), 'built')
  }

  const identity = { repository: 'local' }
  const relationshipMap = {
    executionPlan: { localOnly: true },
    workspaceMatrix: workspaceGraph,
    workspaceGraph
  }
  const relationshipMapDigest = digest(relationshipMap)
  const scope = { identity, relationshipMapDigest, names: owners }
  const plan = localBuildPlan(workspaceGraph, owners)
  const tasks = plan.tasks.map((taskId) => ({
    taskId,
    execution: { exitCode: 0 }
  }))
  const products = Object.fromEntries(
    plan.owners.map((owner) => [
      owner.name,
      inventoryTree(path.join(root, owner.directory, 'dist'))
    ])
  )

  fs.writeFileSync(
    path.join(root, 'local-builds.json'),
    JSON.stringify({ scope, tasks, products })
  )
  const { prepareLocalBuilds } =
    await import('../../ci/local-workspace-builds.mjs')

  const verify = () =>
    prepareLocalBuilds(
      { identity, relationshipMap, relationshipMapDigest },
      workspaceGraph[1],
      owners,
      root,
      root
    )

  verify()
  fs.writeFileSync(
    path.join(root, workspaceGraph[1].directory, 'dist', 'index.js'),
    'substituted'
  )
  assert.throws(verify, /Changed local product/)
})

test('combined local and scheduled builds isolate static Design from local collaboration', (t) => {
  const root = testFolder(t)
  const runs = path.join(root, '.turbo/runs')
  const tasks = [
    '@asyra/asyra-design#react:build',
    '@asyra/asyra-sim#react:build'
  ]
  const original = process.env.VITE_COLLABORATION_WS_URL
  let calls = 0

  fs.mkdirSync(runs, { recursive: true })

  const execute = (command, args, options) => {
    calls++
    assert.equal(command, 'yarn')
    assert.deepEqual(args, [
      'turbo',
      'run',
      ...tasks,
      '--concurrency=2',
      '--summarize'
    ])
    assert.equal(options.env.VITE_COLLABORATION_WS_URL.trim(), '')
    assert.equal(process.env.VITE_COLLABORATION_WS_URL, original)
    fs.writeFileSync(
      path.join(runs, 'static.json'),
      JSON.stringify({
        tasks: tasks.map((taskId) => ({ taskId, execution: { exitCode: 0 } }))
      })
    )
  }

  assert.equal(buildOnce({ tasks }, root, execute).length, 2)
  assert.equal(calls, 1)
})

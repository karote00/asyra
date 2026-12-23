import { execFileSync } from 'node:child_process'
import { workspaceProviders } from '../../ci/operations/providers.mjs'
import ts from 'typescript'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileLinks } from '../../ci/operations/syntax.mjs'
import test from 'node:test'
import { testOwners } from '../../ci/operations/suites.mjs'

test('ordinary entry points and type projects exclude manual, discovery and production selectors', () => {
  const dir = 'apps/asyra-design/'
  const pkg = JSON.parse(fs.readFileSync(dir + 'package.json', 'utf8'))
  const project = JSON.parse(
    fs.readFileSync(dir + 'tsconfig.flow-proof.json', 'utf8')
  )

  assert.deepEqual(
    project.include.filter((f) =>
      /\.manual\.|native-.*integration\.test/.test(f)
    ),
    []
  )
  for (const name of [
    'test:ci',
    'test:local',
    'test:server-response-harness'
  ]) {
    assert.doesNotMatch(
      pkg.scripts[name],
      /test:bundles|\.manual\.|execution-continuity|action-batch-interceptor/
    )
  }

  const manual = JSON.parse(
    fs.readFileSync(dir + 'tsconfig.manual.json', 'utf8')
  )

  assert.deepEqual(
    manual.include.filter((f) => f.endsWith('.test.ts')).sort(),
    Object.entries(pkg.scripts)
      .filter(([name]) => name.startsWith('test:manual:'))
      .flatMap(([, cmd]) =>
        cmd.split(' ').filter((f) => f.endsWith('.test.ts'))
      )
      .sort()
  )
})

function catalog(
  files,
  updates = {},
  imports = (file) => new Set([file.endsWith('.ts') ? 'vitest' : 'node:test'])
) {
  const providers = new Map([
    ['@org/new', { manifest: 'apps/new/package.json' }],
    ['@org/lib', { manifest: 'packages/new/package.json' }]
  ])
  const policy = {
    workspaces: { daily: ['apps/*'], manual: {} },
    browser: {},
    repository: { release: [], ownerOnly: [] },
    browserChecks: { localTests: [] },
    supervised: {},
    profiles: { daily: ['source'], weekly: ['heavy'] },
    ...updates
  }

  return testOwners({
    files,
    providers,
    policy,
    imports,
    discovery: {},
    isolated: {},
    journeys: {}
  })
}

test('the packed BIM SDK runs in the browser lane and stays out of PR source checks', () => {
  const file = 'fixtures/bim/__tests__/consumer.test.mjs'
  const row = catalog([file]).get(file)

  assert.equal(row.runner, 'browser')
  assert.deepEqual(row.events, ['daily', 'local-browser', 'weekly'])
})

test('new workspaces and helper cases have one source entry per standalone check', () => {
  const files = [
    'apps/new/src/a.test.ts',
    'packages/new/src/b.test.ts',
    'scripts/__tests__/example.test.mjs',
    'scripts/__tests__/helper.cases.mjs'
  ]
  const rows = catalog(files)

  assert.deepEqual([...rows.keys()].sort(), files.slice(0, 3).sort())
  assert.equal(rows.get(files[0]).runner, 'vitest')
  assert.equal(rows.get(files[1]).owner, 'packages/new')
  assert.equal(rows.get(files[2]).runner, 'node')
  assert.ok(rows.get(files[1]).events.includes('weekly'))
  assert.ok(!rows.get(files[1]).events.includes('daily'))
  assert.ok(rows.get(files[0]).events.includes('daily'))
  for (const row of rows.values()) {
    assert.ok(row.events.includes('pr'))
  }
})

test('exact source assignments keep one primary trigger and the daily rollup', () => {
  const change = 'apps/new/src/a.test.ts'
  const daily = 'scripts/__tests__/example.test.mjs'
  const weekly = 'packages/new/src/b.test.ts'
  const files = [change, daily, weekly]
  const rows = catalog(files, {
    sourceTests: { change: [change], daily: [daily], weekly: [weekly] }
  })

  assert.deepEqual(rows.get(change).events, ['local', 'main', 'pr'])
  assert.equal(rows.get(daily).runner, 'node')
  assert.deepEqual(rows.get(daily).events, ['daily', 'weekly'])
  assert.equal(rows.get(weekly).runner, 'vitest')
  assert.deepEqual(rows.get(weekly).events, ['weekly'])
})

test('invalid source schedules cannot omit a check or steal a dedicated runner', () => {
  const file = 'apps/new/src/a.test.ts'
  const type = 'apps/new/src/a.type-test.ts'
  const browser = 'apps/new/e2e/a.browser.spec.ts'

  for (const sourceTests of [
    null,
    [],
    { hourly: [file] },
    { daily: file },
    { weekly: ['missing.test.ts'] },
    { change: [file, file] },
    { daily: [file], weekly: [file] },
    { weekly: [type] },
    { change: [browser] }
  ]) {
    assert.throws(
      () =>
        catalog([file, type, browser], {
          sourceTests,
          browser: { 'apps/new': { daily: ['e2e/a.browser.spec.ts'] } }
        }),
      /source test/i
    )
  }
})

test('unowned tests and missing, unassigned or multiply assigned browser suites block admission', () => {
  const file = 'apps/new/e2e/canvas.spec.ts'
  const config = { browser: { 'apps/new': { daily: ['e2e/canvas.spec.ts'] } } }

  assert.throws(() => catalog(['unknown/test.test.ts']))
  assert.throws(() => catalog([], config))
  assert.throws(() => catalog([file]))
  assert.deepEqual(catalog([file], config).get(file).events, [
    'daily',
    'local-browser',
    'weekly'
  ])
  config.browser['apps/new'].manual = ['e2e/canvas.spec.ts']
  assert.throws(() => catalog([file], config))
})

test('manual contracts need explicit ownership and cannot pass through skipped registration', () => {
  const file = 'apps/new/src/test.manual.test.ts'

  assert.throws(() => catalog([file]), /Unassigned manual/)
  const rows = catalog([file], {
    workspaces: { daily: [], manual: { REQUIRE_FILE: [file] } }
  })

  assert.deepEqual(rows.get(file).events, ['manual'])
})

test('edited profiles and browser group contracts never enter source execution', () => {
  for (const file of [
    'apps/new/src/cpu.source.profile.test.ts',
    'apps/new/scripts/__tests__/e2e-ci-groups.test.mjs'
  ]) {
    const { events } = catalog([file]).get(file)

    assert.ok(
      events.includes('daily') &&
        !events.includes('pr') &&
        !events.includes('local')
    )
  }
})

test('a distributed test template is data and a consumer fixture keeps its own owner', () => {
  const template = 'create-app/new/template/src/item.test.ts'
  const fixture = 'fixtures/app-update-text-consumer/src/__tests__/item.test.ts'
  const rows = catalog([template, fixture])

  assert.equal(rows.get(template).runner, 'archive')
  assert.equal(rows.get(fixture).runner, 'fixture')
  assert.deepEqual(rows.get(fixture).events, ['weekly'])
  assert.deepEqual(rows.get(template).events, [])
})

test('ordinary tooling readers do not open browser fixtures, runners or browser-only configuration', () => {
  for (const name of [
    'workflow-definition',
    'workspace-automation',
    'vitest-config'
  ]) {
    const file = 'scripts/__tests__/' + name + '.test.mjs'
    const links = fileLinks(file, fs.readFileSync(file, 'utf8'))
    const inputs = [...links.reads, ...links.modules, ...links.relative]

    assert.deepEqual(
      inputs.filter((f) =>
        /\/e2e\.yml$|\/run-e2e[.-]|vitest\.browser\.|\/consumer\.test\.mjs|ci-cadence\.mjs/.test(
          f
        )
      ),
      [],
      file
    )
  }
})

test('ordinary Design source and site editorial contracts do not build bundles or validate local artwork ignores', () => {
  const bundle = 'apps/new/__tests__/framework-production-bundle.test.mjs'

  assert.deepEqual(catalog([bundle]).get(bundle).events, [
    'daily',
    'local-browser',
    'main',
    'weekly'
  ])

  for (const file of [
    'apps/asyra-design/__tests__/framework-runtime-boundary.test.mjs',
    'apps/asyra-framework-site/__tests__/editorial-landing.test.mjs'
  ]) {
    const links = fileLinks(file, fs.readFileSync(file, 'utf8'))

    assert.equal(links.modules.has('vite'), false, file)
    assert.deepEqual(
      [...links.reads, ...links.relative, ...links.computedReads].filter(
        (ref) => ref.includes('.gitignore')
      ),
      [],
      file
    )
  }
})

test('ordinary workspace suites have no opt-in case registration or environment-triggered diagnostics', () => {
  const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  )
    .split('\0')
    .filter(Boolean)

  const read = (file) => fs.readFileSync(file, 'utf8')

  const json = (file) => JSON.parse(read(file))

  const policy = json('scripts/ci/test-cadence.json')
  const journeys = json('scripts/ci/design-journeys.json')
  const providers = workspaceProviders(new Set(files), read)
  const owners = testOwners({
    files,
    providers,
    policy,

    independent: (owner) =>
      files.includes(owner + '/package.json') &&
      Boolean(json(owner + '/package.json').scripts?.test),

    imports: (file) => fileLinks(file, read(file)).modules,

    discovery: policy.browserCadence.discovery,
    isolated: policy.isolatedBrowserProofs,
    journeys
  })

  assert.equal(
    owners.get('packages/ai-agent-runtime/src/__tests__/host-journey.test.mjs')
      .runner,
    'vitest'
  )
  const controls = []

  for (const [file, row] of owners) {
    if (
      !file.endsWith('.manual.test.ts') &&
      !['vitest', 'supervised'].includes(row.runner)
    ) {
      continue
    }

    const tree = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest)

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        /^(?:it|test|describe|suite)\.(?:only|skip|skipIf|runIf|todo)(?:\.|$)/.test(
          node.expression.getText(tree)
        )
      ) {
        controls.push(file)
      }

      ts.forEachChild(node, visit)
    }

    visit(tree)
  }

  assert.deepEqual([...new Set(controls)], [])
})

test('the imported harness selects the source runner even for mixed extensions', () => {
  const js = 'apps/new/src/sample.test.mjs'
  const tsFile = 'apps/new/src/probe.test.ts'
  const rows = catalog(
    [js, tsFile],
    {},
    (file) => new Set([file === js ? 'vitest' : 'node:test'])
  )

  assert.equal(rows.get(js).runner, 'vitest')
  assert.equal(rows.get(tsFile).runner, 'node')
  for (const modules of [[], ['vitest', 'node:test']]) {
    assert.throws(() => catalog([js], {}, () => new Set(modules)), /runner/)
  }
})

test('build command integration owns its own clean build and never recursively builds from a PR test', () => {
  for (const mode of ['turbo', 'direct']) {
    for (const event of ['local', 'ci']) {
      const file =
        'scripts/__tests__/workspace-build-' + mode + '-' + event + '.test.mjs'
      const row = catalog([file]).get(file)

      assert.equal(row.runner, 'fixture')
      assert.deepEqual(row.events, ['weekly'])
    }
  }
})

test('ordinary source selection has one owner per task and never stores a second command or checkout plan', () => {
  const { workspaces, repository } = JSON.parse(
    fs.readFileSync('scripts/ci/test-cadence.json', 'utf8')
  )

  assert.deepEqual(Object.keys(workspaces).sort(), [
    'daily',
    'manual',
    'manualSupport',
    'vitest'
  ])
  assert.deepEqual(Object.keys(repository).sort(), ['ownerOnly', 'release'])
  for (const [directory, policy] of Object.entries(workspaces.vitest)) {
    const { scripts } = JSON.parse(
      fs.readFileSync(directory + '/package.json', 'utf8')
    )

    for (const name of policy.tasks) {
      assert.match(scripts[name], /^vitest run /)
    }
  }
})

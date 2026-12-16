import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileLinks } from '../../ci/operations/syntax.mjs'
import test from 'node:test'
import { testOwners } from '../../ci/operations/suites.mjs'

function catalog(files, updates = {}) {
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
    discovery: {},
    isolated: {},
    journeys: {}
  })
}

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

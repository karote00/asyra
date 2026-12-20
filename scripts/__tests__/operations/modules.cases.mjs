import { moduleManifest } from '../../ci/operations/module-manifest.mjs'
import { sourceExports } from '../../workspace-catalog.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { tree, identity, operation } from './plan-examples.mjs'

const pkg = 'packages/unit/package.json'
const base = {
  type: 'module',
  name: 'internal',
  scripts: { test: 'node --test' },
  exports: { '.': { node: 'a', default: 'b' } }
}

const snapshot = (manifest) =>
  tree({
    [pkg]: JSON.stringify(manifest),
    'program.ts': 'code',
    'read.mjs': 'read',
    'test.ts': 'test'
  })

const compile = (source) =>
  operationGraph({
    files: [...source.entries.keys()],
    declarations: [
      operation('build:packages/unit', [pkg, 'program.ts'], {
        runner: 'build',
        owner: 'packages/unit',
        tool: 'tsc',
        outputs: ['packages/unit/dist']
      }),
      operation('test:read', ['read.mjs', pkg], {
        runner: 'node',
        args: ['--test', 'read.mjs']
      }),
      operation('test:vitest', ['test.ts'], {
        runner: 'vitest',
        needs: ['build:packages/unit']
      }),
      operation('test:raw', ['test.ts', pkg], {
        runner: 'vitest',
        needs: ['build:packages/unit']
      })
    ]
  })

const plan = (manifest) =>
  planCandidate({
    identity: identity(),
    compile,

    collect: () => ({ base: snapshot(base), current: snapshot(manifest) })
  })

test('build resolution ignores only isolated test commands and retains build hooks, dependencies and export order', () => {
  const file = {
    name: 'tool',
    exports: { node: 'a', default: 'b' },
    dependencies: { pkg: '1' },
    scripts: {
      build: 'vite build',
      'test:unit': 'node --test',
      prebuild: 'prepare'
    }
  }

  const view = (scripts = {}, more = {}) =>
    moduleManifest(
      JSON.stringify({
        ...file,
        ...more,
        scripts: { ...file.scripts, ...scripts }
      }),
      true
    )

  assert.equal(view(), view({ 'test:unit': 'other', test: 'test' }))
  for (const key of ['build', 'postbuild', 'prebuild', 'testing', 'prepare']) {
    assert.notEqual(view(), view({ [key]: 'changed' }))
  }

  assert.notEqual(view(), view({}, { exports: { default: 'b', node: 'a' } }))
  assert.notEqual(view(), view({}, { dependencies: { pkg: '2' } }))
})
test('editing an unrelated package command keeps module consumers valid but expires actual readers of script text', () => {
  const changed = plan({
    ...base,
    scripts: { ...base.scripts, manual: 'node example' }
  })

  assert.deepEqual(changed.required, ['test:raw', 'test:read'])
  assert.ok(
    changed.execute.includes('build:packages/unit'),
    'a fresh consumer still needs its inputs when no archive is available'
  )
})
test('module resolution changes including export condition order invalidate the compiler and every mounted consumer', () => {
  for (const fields of [
    { type: 'commonjs' },
    { exports: { '.': { default: 'b', node: 'a' } } },
    { name: 'other' }
  ]) {
    assert.deepEqual(plan({ ...base, ...fields }).required, [
      'build:packages/unit',
      'test:raw',
      'test:read',
      'test:vitest'
    ])
  }
})

test('the materialized module view preserves the source-export contract and ignores other scripts', () => {
  const manifest = { name: '@scope/typed', exports: { '.': './src/main.ts' } }

  function project(build, other) {
    return JSON.parse(
      moduleManifest(JSON.stringify({ ...manifest, scripts: { build, other } }))
    )
  }

  const typed = project('tsc --noEmit', 'one')

  assert.deepEqual(sourceExports(typed), ['src/main.ts'])
  assert.deepEqual(typed, project('tsc --noEmit', 'two'))
  assert.deepEqual(sourceExports(project('tsc', 'two')), [])
})

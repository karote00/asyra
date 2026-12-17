import assert from 'node:assert/strict'
import test from 'node:test'
import {
  retiredRoutes,
  inspectTests,
  requireReady
} from '../../ci/acceptance/cutover.mjs'

test('a remaining implementation, rule, workflow, hook or package alias blocks cutover', () => {
  const old = 'scripts/ci-scope.mjs'
  const fixtures = {
    [old]: 'export {}',
    'apps/new/package.json': JSON.stringify({
      scripts: { check: 'yarn test:scripts:ci' }
    }),
    'scripts/git-hooks/pre-push':
      'exec node scripts/run-repository-tests.mjs routing',
    '.github/workflows/renamed.yml':
      'run: node scripts/run-workspace-checks.mjs',
    'scripts/tools/nested.mjs': "await import('../ci/check-reuse.cjs')",
    'docs/ai/workflows/development.md': 'Use shared-validation',
    'tools/sample/bin/check': '#!/bin/sh\nnode scripts/ci-input-impact.mjs',
    '.github/actions/new/action.yaml':
      'run: node scripts/ci/workflow-results.cjs',
    'scripts/__tests__/retained.test.mjs':
      "assert.ok(steps['shared-validation'])",
    'docs/ai/framework/plans/completed/old.md': 'Use shared-validation',
    'RELEASE_NOTES.md': 'Use shared-validation',
    'apps/new/.env': 'shared-validation',
    'apps/new/cache/env.json': '{}'
  }
  const files = Object.keys(fixtures)
  const findings = retiredRoutes({
    files,

    read: (file) => {
      assert.ok(!file.endsWith('.env'))

      return fixtures[file]
    }
  })

  assert.deepEqual(
    [...new Set(findings.map((r) => r.file))].sort(),
    files.slice(0, 9).sort()
  )
  assert.throws(() => requireReady(findings), /cutover blocked/i)
})

test('each PR test requires a declaration, an executable worker and all prerequisite inputs', () => {
  const roots = ['unresolved', 'unknown', 'uncontained', 'valid']
  const calls = []
  const tests = {
    owners: new Map([
      ...roots.map((name) => [name, { events: ['pr'] }]),
      ['dedicated', { events: ['daily'] }]
    ]),

    declaration(file) {
      calls.push(file)
      if (file === 'unresolved') {
        throw new Error('unresolved input')
      }

      return {
        id: 'test:' + file,
        runner: file === 'unknown' ? 'other' : 'node',
        args: ['--test', file],
        roots: [file]
      }
    },

    sources: {
      commands: (file) =>
        file === 'uncontained' ? [{ file, method: 'spawn' }] : []
    }
  }
  const report = inspectTests(tests)

  assert.deepEqual(calls, roots)
  assert.deepEqual(
    report.map((r) => r.file),
    roots.slice(0, 3)
  )
  assert.throws(() => requireReady(report), /cutover blocked/i)
  assert.doesNotThrow(() => requireReady([]))
})

test('operation IDs and longer identifiers are distinct from retired package commands', () => {
  const file = 'scripts/helper.mjs'

  const read = () =>
    "const id='test:scripts/__tests__/check.test.mjs'; const name='contest:scripts'; const other='test:scripts-extra'"

  assert.deepEqual(retiredRoutes({ files: [file], read }), [])
  const result = retiredRoutes({
    files: [file],

    read: () => read() + "\nrun('yarn test:scripts:ci')"
  })

  assert.equal(result.length, 1)
  assert.equal(result[0].line, 2)
})

test('the cutover covers all former support modules including root configs and distinguishes independent tool ownership', () => {
  const samples = {
    'package.json': JSON.stringify({ workspaces: ['apps/*'] }),
    'tools/standalone/package.json': JSON.stringify({
      scripts: { test: 'node --test' }
    }),
    'tools/standalone/old.data.cjs': "module.exports=['scripts/ci-scope.mjs']",
    'tools/standalone/control/workflow-results.cjs': 'module.exports={}',
    'tools/standalone/control/consumer.cjs':
      "require('./workflow-results.cjs')",
    'tools/standalone/control/handoff.cjs':
      "const names=['scripts/ci-relationships.json']",
    'tools/standalone/control/call.cjs':
      "require('../../../scripts/ci/workflow-results.cjs')",
    'tools/standalone/bin/start': 'node scripts/ci-scope.mjs',
    'tools/standalone/indirect.cjs':
      "execFileSync('node',['scripts/ci-scope.mjs'])",
    'eslint.config.js':
      "import {rules} from './scripts/ci/pull-request-policy.cjs'",
    'apps/site/package.json': JSON.stringify({
      scripts: { test: 'node ../../scripts/ci/direct-tests.mjs' }
    }),
    '.github/workflows/new.yml':
      'run: node tools/flow-inspector/control-plane/current-flows.cjs',
    'scripts/ci/new.mjs':
      "import owner from '../../tools/flow-inspector/control-plane/api.cjs'",
    'scripts/ci/validation-history.cjs': 'module.exports={}'
  }
  const files = Object.keys(samples)
  const results = retiredRoutes({
    files,

    read: (f) => samples[f]
  })

  assert.deepEqual(
    results.map((r) => r.file),
    [files[5], ...files.slice(6)]
  )
})

import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { commandInventory, inspectSource } from '../ci/validation-inventory.mjs'
import { manualWorkspaceTests } from '../ci-cadence.mjs'

test('validation inventory resolves nested commands and reports cycles, missing tasks and masked failures', () => {
  const rows = commandInventory([
    {
      directory: '.',
      name: 'root',
      scripts: { ci: 'yarn workspace app test:ci', loop: 'npm run loop' }
    },
    {
      directory: 'apps/app',
      name: 'app',
      scripts: {
        'test:ci': 'npm run check && npm run missing',
        check: 'node --test --test-name-pattern=demo a.test.mjs || true'
      }
    }
  ])

  const calls = commandInventory([
    {
      directory: '.',
      name: 'root',
      scripts: {
        check: 'yarn workspace app test && yarn workspace app exec vitest run'
      }
    },
    {
      directory: 'apps/app',
      name: 'app',
      workspace: true,
      scripts: { test: 'vitest run' }
    },
    { directory: 'fixtures/app', name: 'app', workspace: false, scripts: {} }
  ])[0]

  assert.deepEqual(calls.calls, ['apps/app#test'])
  assert.deepEqual(calls.risks, [])
  assert.deepEqual(rows[0].calls, ['apps/app#test:ci'])
  assert.deepEqual(rows[0].risks.sort(), [
    'masked failure',
    'missing task',
    'unchecked filter'
  ])
  assert.deepEqual(rows[1].risks, ['cycle'])
  const source = inspectSource(
    'example.test.ts',
    "const fake = 'it.skip()'\ndescribe.runIf(enabled)('suite', () => { it.only('case', () => expect(1).toBe(1)) })"
  )

  assert.deepEqual(
    source.controls.map((c) => c.expression),
    ['describe.runIf', 'it.only']
  )
  assert.equal(source.assertions, 1)
})

test('a workspace CI command cannot hide a global test alias, a browser suite or an empty task behind a helper', () => {
  const rows = commandInventory([
    {
      directory: '.',
      name: 'root',
      scripts: {
        'test:workspaces:ci': 'turbo run test:ci',
        'test:e2e': 'playwright test'
      }
    },
    {
      directory: 'apps/a',
      name: 'a',
      scripts: {
        'test:ci': 'yarn helper',
        helper: 'yarn test:workspaces:ci && yarn test:e2e && yarn empty',
        empty: 'true'
      }
    },
    {
      directory: 'fixtures/a',
      workspace: false,
      name: 'a',
      scripts: { 'test:workspaces:ci': 'test' }
    }
  ])
  const ci = rows.find((r) => r.id === 'apps/a#test:ci')

  assert.deepEqual(ci.risks.sort(), [
    'browser suite',
    'empty command',
    'workspace fan-out'
  ])
})

test('active CI scripts cannot inherit hidden failures or workspace-wide test commands', () => {
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

  const root = read('package.json')
  const workspaces = root.workspaces
    .flatMap((pattern) => fs.globSync(pattern + '/package.json'))
    .map((file) => ({ ...read(file), directory: path.dirname(file) }))
  const commands = commandInventory([
    { ...root, directory: '.' },
    ...workspaces
  ])
  const active = commands.filter(({ id }) =>
    /#(?:test(?::e2e)?:ci|test:scripts:(?:ci|daily))$/.test(id)
  )

  assert.ok(active.length)
  assert.deepEqual(
    active
      .filter(({ risks }) => risks.length)
      .map(({ id, risks }) => ({ id, risks })),
    []
  )
})

test('manual source files have explicit conditions and no unconditional top-level suites', () => {
  const files = [...manualWorkspaceTests.keys()]

  assert.ok(files.length)
  for (const file of files) {
    const analysis = inspectSource(file, fs.readFileSync(file, 'utf8'))

    assert.equal(analysis.parseErrors, 0, file)
    assert.ok(analysis.controls.length, file)
    assert.deepEqual(analysis.unconditional, [], file)
  }

  const mixed = inspectSource(
    'mixed.test.ts',
    "describe.runIf(ready)('manual', () => it('conditional',work))\nit.each([1,2])('ordinary', work)"
  )

  assert.deepEqual(mixed.unconditional, [2])
})

test('conditional Node test aliases have visible controls and case counts', () => {
  const report = inspectSource(
    'test.mjs',
    "const chosen=env.LOCAL==='1'?test:test.skip\nchosen('local',()=>{})\ntest('regular',()=>{})"
  )

  assert.equal(report.declarations, 2)
  assert.deepEqual(report.unconditional, [3])
  assert.equal(report.controls.length, 1)
})

test('a focused tool install includes the workspace that supplies Pixi evidence', async () => {
  const { toolWorkspaces } = await import('../ci/ci-script-selection.cjs')
  const owners = toolWorkspaces({
    checks: {
      repositoryScripts: {
        tests: ['scripts/__tests__/pixi-proof-identity.test.mjs']
      }
    }
  })
  const manifest = JSON.parse(
    fs.readFileSync('packages/render-engine-pixi/package.json', 'utf8')
  )

  assert.ok(manifest.dependencies['pixi.js'])
  assert.ok(owners.includes(manifest.name))
})

test('ordinary consultation and display tests have no import path to a browser driver', async () => {
  const { preProcessFile } = await import('typescript')
  const queue = new Set([
    'apps/asyra-design/test-data/knowledge-evaluation/__tests__/consultation.test.mjs',
    'scripts/__tests__/bim-display.test.mjs'
  ])
  const drivers = []

  for (const file of queue) {
    const source = fs.readFileSync(file, 'utf8')
    const { importedFiles } = preProcessFile(source, true, true)

    for (const { fileName } of importedFiles) {
      if (
        /^(?:@playwright\/test|playwright(?:-core)?|puppeteer)(?:\/|$)/.test(
          fileName
        )
      ) {
        drivers.push(file)
      } else if (fileName.startsWith('.')) {
        const target = path.join(path.dirname(file), fileName)

        if (!target.endsWith('.json')) {
          queue.add(target)
        }
      }
    }
  }

  assert.deepEqual(drivers, [])
})

test('source planners, validators and their contract tests cannot reach browser CLI launchers', async () => {
  const ts = await import('typescript')
  const { relativeImports } = await import('../test-impact.mjs')
  const queue = new Set([
    'scripts/run-workspace-checks.mjs',
    'scripts/validation-checks.mjs',
    'scripts/local-validation-runner.mjs',
    'scripts/__tests__/ci-cadence.test.mjs',
    'scripts/__tests__/cadence-inventory.test.mjs',
    'scripts/__tests__/local-validation.test.mjs',
    'scripts/__tests__/pull-request-browser.test.mjs',
    'apps/asyra-fieldscope/scripts/__tests__/e2e-ci-groups.test.mjs',
    'apps/asyra-sim/scripts/__tests__/e2e-ci-groups.test.mjs'
  ])
  const violations = new Set()

  for (const file of queue) {
    const source = fs.readFileSync(file, 'utf8')
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)

    const inspect = (node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(tree).split('.').at(-1)

        if (
          (callee === 'resolve' || callee === 'require') &&
          node.arguments.some(
            (arg) =>
              ts.isStringLiteralLike(arg) &&
              /^(?:@playwright\/test|playwright)\/cli/.test(arg.text)
          )
        ) {
          violations.add(file)
        }

        if (
          /^(?:execFile|exec|spawn|fork)(?:Sync)?$/.test(callee) &&
          /run-(?:collaboration-)?e2e(?:-ci)?\.(?:sh|mjs)|['"]playwright['"]\s*,\s*['"]test['"]/.test(
            node.getText(tree)
          )
        ) {
          violations.add(file)
        }
      }

      ts.forEachChild(node, inspect)
    }

    inspect(tree)
    for (const specifier of relativeImports(file)) {
      const target = path.join(path.dirname(file), specifier)

      if (/\.[cm]?[jt]sx?$/.test(target)) {
        queue.add(target)
      }
    }
  }

  assert.deepEqual([...violations].sort(), [])
})

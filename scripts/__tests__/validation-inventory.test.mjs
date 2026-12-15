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

test('the inventory cannot pass a routing run that dropped the replay', async () => {
  // The omitted test cannot report its own absence.
  const { repositoryTests } = await import('../run-repository-tests.mjs')

  assert.ok(
    repositoryTests('routing').includes(
      'scripts/__tests__/routing-acceptance.test.mjs'
    ),
    'Missing routing replay'
  )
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
    /#(?:test(?::e2e)?:ci|test:scripts:(?:ci|daily)|validate:routing)$/.test(id)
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

test('ordinary runners reach every assigned test and exclude browser helpers, configurations and manual tests', async (t) => {
  const { testInventory, repositoryFiles } =
    await import('../ci/cadence-inventory.mjs')
  const { reviewSourceTests } = await import('../ci/source-test-boundary.mjs')
  const paths = repositoryFiles()
  const entries = testInventory(paths)
  const browserInputs = [
    'apps/asyra-design/__tests__/document-database-middleware.test.mjs',
    'apps/asyra-design/__tests__/performance-resource-guard.test.mjs',
    'apps/asyra-design/__tests__/prepared-server-response-artifacts.test.mjs',
    'apps/asyra-design/__tests__/render-profile.test.mjs',
    'apps/asyra-framework-site/__tests__/visual-output-paths.test.mjs',
    'apps/asyra-sim/scripts/__tests__/playwright-config.test.mjs',
    'scripts/__tests__/bim-browser-discovery.test.mjs'
  ]

  for (const file of browserInputs) {
    const item = entries.find((entry) => entry.file === file)

    assert.equal(item?.pullRequest, 'none', file)
    assert.equal(item.owner, 'Browser discovery', file)
  }

  const graph = reviewSourceTests(entries, { paths })

  assert.deepEqual(graph.violations, [])
  assert.ok(graph.configurations.includes('apps/asyra-design/vite.config.ts'))
  assert.ok(graph.tasks.includes('apps/asyra-sim#lint'))
  assert.ok(graph.tasks.includes('apps/asyra-design#test:server'))
  assert.equal(graph.visited, new Set(graph.files).size)
  const roots = new Set(graph.roots)
  const reachable = new Set(graph.files)

  for (const row of entries) {
    if (row.pullRequest === 'none') {
      assert.ok(!reachable.has(row.file), row.file)
    } else if (row.via) {
      assert.ok(reachable.has(row.file), row.file)
    } else {
      assert.ok(roots.has(row.file), row.file)
    }
  }

  t.diagnostic(
    roots.size + ' ordinary roots, ' + reachable.size + ' reachable files'
  )
})

test('source graph follows aliases, re-exports, mixed extensions and subprocesses without executing fixtures', async () => {
  const { reviewSourceTests } = await import('../ci/source-test-boundary.mjs')
  const native = 'packages/demo/native.test.ts'
  const first = 'packages/demo/unit.test.ts'
  const rows = [
    { file: first, pullRequest: 'affected' },
    { file: native, pullRequest: 'none' }
  ]
  const files = new Map([
    [first, "export * from './middle.js'"],
    ['packages/demo/middle.ts', "const child = './nested'; import(child)"]
  ])

  const review = (text) => {
    files.set('packages/demo/nested.ts', text)

    return reviewSourceTests(rows, { sources: files })
  }

  for (const source of [
    "import '../demo/playwright.config.ts?ci'",
    "const cmd=['run','native.test.ts']; spawnSync('vitest',cmd)",
    "import { spawn as start } from 'node:child_process'; start('yarn',['playwright','test'])",
    "export * from './e2e/guard.mjs'",
    "require('@playwright/test')",
    "const file='./native.test.ts'; import(file)",
    "const target = './playwright' + '.config'; require(target)",
    "execFileSync('node', ['--test', './native.test.ts'])",
    "execFileSync('node', ['--import=./native.test.ts', '--test', 'only.mjs'])",
    "import './native.test.js'"
  ]) {
    const { violations } = review(source)

    assert.ok(violations.length, source)
    assert.match(violations[0], /unit\.test\.ts.*middle\.ts.*nested\.ts/)
  }

  const safe = review("import './middle'; const data = ['playwright', 'test']")

  assert.deepEqual(safe.violations, [])
  assert.equal(safe.visited, 3)
})

test('a source test cannot select another suite through a runner, import or a package alias', async () => {
  const { reviewSourceTests } = await import('../ci/source-test-boundary.mjs')
  const first = 'apps/demo/check.test.ts'
  const sibling = 'apps/demo/other.test.ts'
  const rows = [first, sibling].map((file) => ({
    file,
    pullRequest: 'affected'
  }))
  const sources = new Map([
    [sibling, ''],
    ['apps/demo/wrapper.ts', "import './e2e/driver'"]
  ])
  const packages = [
    {
      directory: 'apps/demo',
      name: 'demo',
      scripts: {
        build: 'npm run bundle',
        bundle: 'node wrapper.ts',
        later: 'vitest run other.test.ts',
        nested: 'node ../../scripts/run-repository-tests.mjs hosted'
      }
    }
  ]

  for (const source of [
    "import './other.test'",
    "spawn('node',['--test','other.test.ts'])",
    "exec('yarn later')",
    "exec('yarn nested')",
    "spawn('node',['../../scripts/run-repository-tests.mjs','routing'])",
    "spawn('vitest',['run'])"
  ]) {
    sources.set(first, source)
    assert.ok(
      reviewSourceTests(rows, { sources, packages }).violations.length,
      source
    )
  }

  sources.set(first, '')
  const graph = reviewSourceTests(rows, {
    sources,
    packages,
    taskIds: ['apps/demo#build']
  })

  assert.match(graph.violations[0], /#build.*#bundle.*wrapper.ts.*e2e/)
})

test('registered fixture proofs have one repository runner and cannot be reached from a sibling test', async () => {
  const { testInventory } = await import('../ci/cadence-inventory.mjs')
  const { reviewSourceTests } = await import('../ci/source-test-boundary.mjs')
  const entries = testInventory()
  const via = 'scripts/__tests__/app-update-fixtures.test.mjs'
  const proof = 'fixtures/app-update-text-cross-version/tools/test-delivery.py'
  const nested = entries.filter((row) =>
    row.file.startsWith('fixtures/app-update-text-')
  )

  assert.ok(nested.some((row) => row.file === proof))
  for (const item of nested) {
    assert.equal(item.via, via, item.file)
    assert.equal(item.pullRequest, 'affected')
  }

  const sources = new Map([
    [via, ''],
    [proof, ''],
    ['other.test.ts', "exec('python3 " + proof + "')"]
  ])
  const rows = [
    ...entries.filter((row) => [via, proof].includes(row.file)),
    { file: 'other.test.ts', pullRequest: 'affected' }
  ]
  const selected = reviewSourceTests(rows, { sources, roots: [via] })

  assert.deepEqual(selected.violations, [])
  assert.ok(selected.files.includes(proof))
  assert.ok(
    reviewSourceTests(rows, { sources, roots: ['other.test.ts'] }).violations
      .length
  )
})

test('lint paths are data, but configurations, chained commands and wrapper launches are executable', async () => {
  const { reviewSourceTests } = await import('../ci/source-test-boundary.mjs')
  const sources = new Map([
    ['probe.sh', 'yarn nested'],
    ['probe.py', "import subprocess\nsubprocess.run(['node','helper.mjs'])"],
    ['helper.mjs', "import './e2e/bootstrap.js'"]
  ])

  const review = (command) =>
    reviewSourceTests([], {
      sources,
      packages: [
        {
          name: 'root',
          directory: '.',
          scripts: { lint: command, nested: 'node helper.mjs' }
        }
      ],
      taskIds: ['.#lint']
    }).violations

  const lint =
    'node ../../node_modules/eslint/bin/eslint.js src e2e playwright.config.ts'

  assert.deepEqual(review(lint), [])
  for (const command of [
    lint + ' && yarn nested',
    'eslint --config helper.mjs src',
    'sh probe.sh',
    'python3 probe.py'
  ]) {
    assert.ok(review(command).length, command)
  }
})

test('PR subprocess guard stops a computed browser import before its first instruction', async (t) => {
  const { spawnSync } = await import('node:child_process')
  const root = path.resolve('tmp/source-boundary-tests')

  fs.mkdirSync(root, { recursive: true })
  const dir = fs.mkdtempSync(path.join(root, 'guard-'))

  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'e2e'))
  fs.writeFileSync(
    path.join(dir, 'e2e', 'probe.mjs'),
    "throw Error('reached browser body')"
  )
  const env = {
    ...process.env,
    NODE_OPTIONS:
      '--require="' + path.resolve('scripts/ci/source-test-guard.cjs') + '"'
  }
  const result = spawnSync(
    process.execPath,
    ['-e', "import('./'+process.argv[1]+'/probe.mjs')", 'e2e'],
    { env, cwd: dir, encoding: 'utf8' }
  )

  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Forbidden source-test execution/)
  assert.doesNotMatch(result.stderr, /reached browser body/)
  assert.equal(
    spawnSync(process.execPath, ['-e', 'require("node:path")'], {
      env,
      cwd: dir
    }).status,
    0
  )
})

import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { testIndex } from '../../ci/operations/test-index.mjs'
import { sim, requiredReaders } from './expectations.mjs'

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
)
  .split('\0')
  .filter(Boolean)

test('source modules and setup cannot import another test through a helper', () => {
  const base = {
    'package.json': JSON.stringify({ workspaces: ['apps/*'] }),
    'apps/a/package.json': JSON.stringify({
      name: 'a',
      scripts: { 'test:ci': 'vitest run' }
    }),
    'apps/a/src/__tests__/x.test.ts':
      "import {test} from 'vitest';test('first',()=>{})",
    'apps/a/src/__tests__/y.test.ts':
      "import {test} from 'vitest';test('second',()=>{})",
    'apps/a/src/__tests__/helper.ts': "await import('./y.test')",
    'apps/a/vitest.config.ts':
      'export default {test:{testTimeout:0,hookTimeout:0,}}'
  }

  function compile(extra) {
    const tree = { ...base, ...extra }

    return testIndex({
      files: Object.keys(tree),

      read: (file) => tree[file],

      policy: {
        workspaces: { daily: [], manual: {} },
        browser: {},
        repository: { release: [], ownerOnly: [] },
        browserChecks: { localTests: [] },
        supervised: {}
      },
      discovery: {},
      isolated: {},
      journeys: {}
    }).declaration('apps/a/src/__tests__/x.test.ts')
  }

  assert.throws(
    () =>
      compile({
        'apps/a/src/__tests__/x.test.ts':
          base['apps/a/src/__tests__/x.test.ts'] + ";import './helper'"
      }),
    /another test/
  )
  assert.throws(
    () =>
      compile({
        'apps/a/vitest.config.ts':
          "export default {test:{testTimeout:0,hookTimeout:0,setupFiles:['./src/__tests__/helper.ts']}}"
      }),
    /another test/
  )
})

const read = (file) => fs.readFileSync(file, 'utf8')

const json = (file) => JSON.parse(read(file))

const policy = json('scripts/ci/test-cadence.json')
const metadata = {
  policy,
  discovery: policy.browserCadence.discovery,
  isolated: policy.isolatedBrowserProofs,
  journeys: json('scripts/ci/design-journeys.json')
}

test('one source inventory resolves each application and package entry without reading excluded suites', (t) => {
  const counts = new Map()
  const index = testIndex({
    files,
    ...metadata,

    read(file) {
      assert.ok(
        !/(?:^|\/)e2e\/|\.browser\.spec\.|\.profile\.test\.|\.manual\.test\.|\.gitignore$/.test(
          file
        ),
        file
      )
      counts.set(file, (counts.get(file) ?? 0) + 1)

      return read(file)
    }
  })
  const products = [...index.owners.values()].filter(
    (row) =>
      (row.events.includes('pr') || ['node', 'vitest'].includes(row.runner)) &&
      /^(?:apps|packages)\//.test(row.file)
  )

  assert.ok(products.length)
  const entries = products.map(({ file }) => index.declaration(file))

  assert.equal(new Set(entries.map((row) => row.id)).size, products.length)
  for (const [i, row] of entries.entries()) {
    assert.equal(row.roots[0], products[i].file)
    assert.ok(!row.args.includes('--coverage'))
    assert.ok(!row.args.includes('test:ci'))
  }

  const readers = {
    'workspace-map': [
      'docs/workspace-map.html',
      'apps/asyra-sim/src/init/custom-renderer.ts',
      'scripts/workspace-map/map.css'
    ],
    'workspace-graph': [
      'release-configs/sdk/whiteboard.json',
      'sdk/simulation/package.json',
      'turbo.json'
    ],
    'workspace-automation': [
      '.github/dependabot.yml',
      'apps/asyra-design/src/index.css',
      'packages/factory/tsconfig.json'
    ],
    'deps-validate': [
      'domain-knowledge/package.json',
      'packages/core/package.json'
    ],
    'developer-agent-bundle': [
      'sdk/design/README.md',
      'sdk/sdk-components/package.json'
    ],
    'release-guidance': ['scripts/release-guidance.mjs'],
    'release-sdk': [
      'release-configs/sdk/design.json',
      'release-configs/sdk/simulation.json',
      'sdk/sdk-components/package.json'
    ]
  }

  for (const [name, expected] of Object.entries(readers)) {
    const file = 'scripts/__tests__/' + name + '.test.mjs'

    index.declaration(file)
    for (const input of expected) {
      assert.ok(index.sources.dependencies(file).includes(input), input)
      assert.ok(index.sources.consumers(input).includes(file), file)
    }

    if (name.startsWith('release-')) {
      const irrelevant = index.sources
        .dependencies(file)
        .filter(
          (f) =>
            f.startsWith('packages/') ||
            f.endsWith('/publish-framework-release.js')
        )

      assert.deepEqual(irrelevant, [], name)
    }
  }

  t.diagnostic(entries.length + ' product and package operations')
  assert.equal(Math.max(...counts.values()), 1)
  for (const row of index.owners.values()) {
    if (row.file.startsWith('scripts/__tests__/operations/')) {
      assert.equal(row.runner, 'acceptance')
      assert.ok(!row.events.includes('pr'))
    }

    if (row.file.startsWith('scripts/docs/') && row.events.includes('pr')) {
      assert.equal(index.declaration(row.file).runner, 'node')
    }
  }

  const page = 'scripts/docs/__tests__/public-documentation.test.mjs'

  const producer = 'scripts/docs/__tests__/public-api-sources.test.mjs'
  const entry = 'packages/design-system/src/index.tsx'

  assert.ok(index.sources.dependencies(producer).includes(entry))
  assert.ok(!index.sources.dependencies(page).includes(entry))
  for (const consumer of [producer, page]) {
    assert.ok(
      index.sources
        .dependencies(consumer)
        .includes('docs/public/generated/api-index.json')
    )
  }

  assert.ok(
    index.sources
      .dependencies(page)
      .includes('apps/asyra-framework-site/public/llms.txt')
  )
  assert.ok(!index.sources.dependencies(page).includes(sim))
  const support = 'scripts/docs/__tests__/support-policy-validation.test.mjs'

  assert.ok(
    index.sources.dependencies(support).includes('packages/utils/README.md')
  )
  assert.ok(
    !index.sources.dependencies(support).includes('packages/utils/src/index.ts')
  )
  assert.equal(index.declaration(sim).runner, 'node')
  const tools = [
    'app-delivery',
    'node-runtime-contract',
    'security-audit',
    'release-records',
    'task-context',
    'plan-closeout',
    'domain-knowledge',
    'release-automation',
    'changeset-all-patch'
  ]
  const failures = []

  for (const name of tools) {
    const file = 'scripts/__tests__/' + name + '.test.mjs'

    try {
      index.declaration(file)
    } catch (e) {
      failures.push(e.message)
    }
  }

  assert.deepEqual(failures, [])
  assert.ok(
    !index.sources
      .dependencies('scripts/__tests__/app-delivery.test.mjs')
      .includes('scripts/sdk-editor-package.mjs')
  )
  for (const file of [
    'apps/asyra-design/__tests__/app-local-naming.test.mjs',
    'apps/asyra-design/__tests__/debug-global-boundary.test.mjs'
  ]) {
    assert.deepEqual(
      index.sources
        .dependencies(file)
        .filter((f) => f.includes('/playwright-')),
      []
    )
  }

  assert.deepEqual(index.sources.dependencies(sim), [
    '.github/workflows/main.yml',
    'apps/asyra-sim/package.json',
    sim
  ])
  assert.deepEqual(index.sources.tools(sim), [])
  for (const [file, readers] of requiredReaders) {
    for (const reader of readers) {
      assert.ok(
        index.sources.consumers(file).includes(reader),
        file + ' -> ' + reader
      )
    }
  }

  const design = 'apps/asyra-design/'
  const dom = index.declaration(
    design + 'server/__tests__/local-tool-operation-composition.test.ts'
  )

  assert.ok(dom.args.includes('jsdom'))
  assert.ok(
    !index
      .declaration(design + 'server/__tests__/local-ai-provider.test.ts')
      .args.includes('jsdom')
  )
  assert.throws(() =>
    index.declaration(
      design + 'server/__tests__/native-registration.manual.test.ts'
    )
  )
  for (const app of ['asyra-sim', 'asyra-fieldscope']) {
    const row = entries.find(
      (row) => row.owner === 'apps/' + app && row.runner === 'supervised'
    )

    assert.ok(row, app)
    assert.ok(row.inputs.includes(row.owner + '/scripts/supervise-tests.py'))
    assert.ok(row.args.includes(row.roots[0].slice(row.owner.length + 1)))
  }

  const type = entries.find((row) => row.roots[0].endsWith('.type-test.ts'))

  assert.ok(type.args.includes('--strict') && type.args.includes('--noEmit'))
  assert.deepEqual(index.sources.consumers('apps/starter-app/.gitignore'), [])
})

test('unknown settings, implicit native probes and unregistered tool trees are not ordinary entries', () => {
  const base = {
    'package.json': JSON.stringify({ workspaces: ['apps/*'] }),
    'apps/a/package.json': JSON.stringify({
      name: 'a',
      scripts: { 'test:ci': 'vitest run' }
    }),
    'apps/a/src/__tests__/x.test.ts':
      "import {test} from 'vitest';test('first',()=>{})"
  }

  function compile(extra) {
    const tree = { ...base, ...extra }

    return testIndex({
      files: Object.keys(tree),

      read: (file) => tree[file],

      policy: {
        workspaces: { daily: [], manual: {} },
        browser: {},
        repository: { release: [], ownerOnly: [] },
        browserChecks: { localTests: [] },
        supervised: {}
      },
      discovery: {},
      isolated: {},
      journeys: {}
    }).declaration('apps/a/src/__tests__/x.test.ts')
  }

  assert.throws(() => compile({}), /config/i)
  const config = {
    'apps/a/vitest.config.ts':
      'export default {test:{testTimeout:0,hookTimeout:0,}}'
  }

  assert.ok(compile(config).roots.includes('apps/a/vitest.config.ts'))
  assert.throws(() =>
    compile({
      ...config,
      'apps/a/src/native-new.integration.test.ts':
        base['apps/a/src/__tests__/x.test.ts']
    })
  )
  assert.throws(() =>
    compile({
      ...config,
      'tools/new/src/a.test.mjs': 'import test from "node:test"'
    })
  )
})

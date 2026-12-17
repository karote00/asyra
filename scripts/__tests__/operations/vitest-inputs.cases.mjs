import test from 'node:test'
import assert from 'node:assert/strict'
import { workingSource } from './worker-fixture.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { testIndex } from '../../ci/operations/test-index.mjs'

test('Vitest and supervised tests use the effective file environment and the workspace entry that actually runs', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)

  const get = (file) => graph.operation('test:' + file)

  const runtime = 'packages/ai-agent-runtime/src/'
  const boundary = get(runtime + '__tests__/public-boundary.test.ts')

  for (const name of ['types.ts', 'knowledge-types.ts', 'recipe-types.ts']) {
    assert.ok(boundary.inputs.includes(runtime + name), name)
  }

  assert.ok(!boundary.inputs.some((file) => file.startsWith(runtime + 'node/')))
  assert.deepEqual(boundary.needs, [])
  assert.deepEqual(boundary.tools, ['vite', 'vitest'])

  const discovery = get('scripts/__tests__/vitest-config.test.mjs')

  for (const file of inventory.files.filter((f) =>
    /^packages\/[^/]+\/package\.json$/.test(f)
  )) {
    const config = file.replace(/package\.json$/, 'vitest.config.ts')

    assert.ok(discovery.inputs.includes(config), config)
  }

  for (const name of [
    'native-client-admission',
    'generate-crdt-7076-document'
  ]) {
    const file = 'apps/asyra-design/scripts/' + name + '.mjs'
    const consumers = graph.consumers(file)

    for (const kind of ['dependency', 'eslint', 'naming']) {
      assert.ok(consumers.includes(kind + ':' + file))
    }

    for (const id of consumers.filter((value) => value.startsWith('test:'))) {
      const op = graph.operation(id)

      assert.equal(op.runner, 'node')
      assert.equal(op.owner, 'apps/asyra-design')
    }
  }

  const dom = new Set([
    'packages/core',
    'packages/input-system',
    'packages/preset',
    'packages/render',
    'apps/asyra-office',
    'apps/asyra-whiteboard',
    'apps/starter-app',
    'packages/design-system'
  ])
  let count = 0
  let files = 0
  let withBuilds = 0
  let inputs = 0

  for (const id of graph.ids()) {
    const row = graph.operation(id)

    if (!['supervised', 'vitest'].includes(row.runner)) {
      continue
    }

    assert.ok(
      !row.inputs.some((f) => f.endsWith('/native-provider-fixture.ts')),
      'Native client in source plan - ' + id
    )
    const directive = inventory
      .read(row.roots[0])
      .match(/@(?:vitest|jest)-environment\s+([\w-]+)/)?.[1]
    const expected =
      directive ??
      (dom.has(row.owner) || row.args.includes('jsdom') ? 'jsdom' : 'node')

    assert.equal(row.environment, expected, id)
    assert.ok(row.tools.includes('vite'), id)
    assert.equal(row.tools.includes('jsdom'), expected === 'jsdom', id)
    if (expected === 'jsdom') {
      count++
    }

    if (row.needs.length) {
      withBuilds++
    }

    files++
    inputs += row.inputs.length
  }

  assert.ok(count > 0 && count < files)
  t.diagnostic(JSON.stringify({ files, jsdom: count, withBuilds, inputs }))
  for (const file of inventory.files.filter((file) => file.endsWith('.snap'))) {
    const owner = file.replace('/__snapshots__/', '/').slice(0, -5)
    const id = 'test:' + owner
    const consumers = graph
      .consumers(file)
      .filter((key) => key.startsWith('test:'))

    if (owner.endsWith('.profile.test.ts')) {
      assert.deepEqual(consumers, [], file)
    } else {
      assert.ok(get(owner).inputs.includes(file), file)
      assert.deepEqual(consumers, [id], file)
    }
  }

  const bim = get(
    'apps/asyra-bim/src/derived-state/__tests__/publication.test.ts'
  )

  assert.ok(bim.needs.includes('build:packages/preset'))
  assert.ok(bim.mounts.includes('build:packages/core'))
  assert.ok(!bim.inputs.some((f) => f.startsWith('packages/preset/src/')))
  const starter = get('apps/starter-app/src/init/__tests__/init-app.test.ts')

  assert.ok(starter.inputs.includes('packages/core/src/index.ts'))
  assert.ok(!starter.needs.includes('build:packages/core'))
  const sim = get('apps/asyra-sim/src/init/__tests__/bootstrap.test.ts')

  assert.equal(sim.runner, 'supervised')
  assert.equal(sim.environment, 'jsdom')
})

test('a runtime consumes public exports while erased imports and unrelated workspaces add no build', () => {
  const file = 'apps/a/src/__tests__/one.test.ts'
  const config = 'apps/a/vitest.config.ts'

  function index(code, settings = 'environment:"jsdom"') {
    const tree = {
      'package.json': JSON.stringify({ workspaces: ['apps/*', 'packages/*'] }),
      'apps/a/package.json': JSON.stringify({
        name: 'a',
        scripts: { 'test:ci': 'vitest run' }
      }),
      [file]: "import { it } from 'vitest'\n" + code + "\nit('case',()=>{})",
      [config]:
        'export default {test:{testTimeout:0,hookTimeout:0,' + settings + '}}',
      'packages/p/package.json': JSON.stringify({
        name: '@asyra/p',
        exports: {
          '.': { types: './dist/index.d.ts', import: './dist/index.js' }
        }
      }),
      'packages/p/src/index.ts': 'export const p=1',
      'packages/p/tsconfig.json':
        '{"compilerOptions":{"outDir":"dist","rootDir":"src"}}'
    }

    return testIndex({
      files: Object.keys(tree),

      read: (key) => tree[key],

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
    })
  }

  const value = index("import {p} from '@asyra/p'")

  assert.deepEqual(value.sources.artifacts(file), [
    { path: 'packages/p/dist', producer: 'build:packages/p' }
  ])
  for (const line of [
    "import type {p} from '@asyra/p'",
    "import {type p} from '@asyra/p'",
    "type P = typeof import('@asyra/p')",
    ''
  ]) {
    const erased = index(line)

    assert.deepEqual(erased.sources.artifacts(file), [])
    assert.ok(
      !erased.sources.dependencies(file).some((f) => f.startsWith('packages/'))
    )
  }

  assert.throws(() => index('', 'environment:pick()').declaration(file))
  assert.throws(() => index('// @vitest-environment browser').declaration(file))
  assert.throws(() =>
    index(
      '// @vitest-environment node\n// @vitest-environment jsdom'
    ).declaration(file)
  )
})

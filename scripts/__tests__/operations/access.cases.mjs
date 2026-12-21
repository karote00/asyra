import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { inputGraph } from '../../ci/operations/inputs.mjs'
import { accessContracts } from '../../ci/operations/access.mjs'

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
)
  .split('\0')
  .filter(Boolean)

const read = (file) => fs.readFileSync(file, 'utf8')

test('declarations come from the requested snapshot and cannot leak between revisions', () => {
  const key = 'scripts/ci/operations/access/tooling.json'

  const rule = (target) =>
    accessContracts([key], (file) => {
      assert.equal(file, key)

      return JSON.stringify({ 'test.mjs': { reads: { input: [target] } } })
    })

  const a = rule('a.json')
  const b = rule('b.json')

  assert.deepEqual(a['test.mjs'].reads.input, ['a.json'])
  assert.deepEqual(b['test.mjs'].reads.input, ['b.json'])
  assert.deepEqual(Object.keys(accessContracts([], () => assert.fail())), [])
})

const declarations = accessContracts(files, read)

test('public documentation uses package facts without executing Git or opening release prerequisites', () => {
  const query = 'scripts/docs/public-documentation-inputs.mjs'
  const graph = inputGraph({
    files,
    roots: [query],
    read,

    declarations
  })

  assert.deepEqual(graph.commands(query), [])
  graph.requireResolved(query)
  const expected = files.filter((file) =>
    /^packages\/[^/]+\/package\.json$/.test(file)
  )

  assert.ok(expected.length)
  assert.deepEqual(
    graph.dependencies(query).filter((file) => file.endsWith('/package.json')),
    expected.sort()
  )
  assert.ok(graph.dependencies(query).includes('package.json'))
  assert.deepEqual(
    graph
      .dependencies(query)
      .filter((file) => file.startsWith('docs/ai/framework/')),
    []
  )
})

function actual(roots) {
  const graph = inputGraph({
    files,
    read,
    roots,
    declarations,

    cwd: (file) =>
      /^(?:apps|packages)\//.test(file)
        ? file.split('/').slice(0, 2).join('/')
        : '.'
  })

  for (const file of roots) {
    graph.requireResolved(file)
  }

  return graph
}

test('Design document, knowledge and materialized fixture readers have scoped file identities', () => {
  const server = 'apps/asyra-design/server/'
  const testFile = server + '__tests__/action-batch.test.ts'
  const docs = 'apps/asyra-design/__tests__/current-feature-contracts.test.mjs'
  const contracts =
    'apps/asyra-design/__tests__/conversation-contract-docs.test.mjs'
  const graph = actual([
    testFile,
    docs,
    contracts,
    server + 'local-knowledge.ts'
  ])

  assert.deepEqual(
    graph.consumers('docs/ai/apps/asyra-design/specs/editable-text.md'),
    [docs]
  )
  assert.deepEqual(
    graph.consumers('docs/ai/apps/asyra-design/specs/ai-execution-flow.md'),
    [contracts]
  )
  assert.ok(
    graph
      .consumers('domain-knowledge/package.json')
      .includes(server + 'local-knowledge.ts')
  )
  assert.ok(
    graph
      .consumers('domain-knowledge/icons.md')
      .includes(server + 'local-knowledge.ts')
  )
  assert.ok(
    graph
      .absent(testFile)
      .includes('apps/asyra-design/samples/crdt-7076/converted-vector-data.svg')
  )
  assert.deepEqual(graph.consumers('docs/ai/apps/asyra-sim/README.md'), [])
})

test('site media, BIM boundaries and package boundaries watch only their source sets', () => {
  const film = 'apps/asyra-framework-site/__tests__/action-film.test.mjs'
  const bim =
    'apps/asyra-bim/src/features/__tests__/composition-boundaries.test.ts'
  const pkg =
    'packages/render-engine-pixi/src/__tests__/package-boundary.test.ts'
  const graph = actual([film, bim, pkg])
  const base = 'apps/asyra-framework-site/public/motion/'
  const media = JSON.parse(read(base + 'provenance.json'))

  for (const name of ['video', 'poster']) {
    assert.deepEqual(graph.consumers(base + media[name].file), [film])
  }

  for (const file of files.filter((file) =>
    /^apps\/asyra-bim\/src\/(features\/[^/]+\.ts|ui\/[^/]+\.tsx?)$/.test(file)
  )) {
    assert.deepEqual(graph.consumers(file), [bim], file)
  }

  assert.ok(
    graph.dependencies(pkg).includes('packages/render-engine-pixi/src/index.ts')
  )
  assert.deepEqual(graph.consumers('packages/render-engine/src/index.ts'), [])
})

test('tooling readers require generated workspace files and installed metadata separately', () => {
  const build = 'scripts/__tests__/workspace-build-direct-ci.test.mjs'
  const pixi = 'scripts/__tests__/pixi-proof-identity.test.mjs'
  const graph = actual([build, pixi])

  assert.deepEqual(
    graph
      .artifacts(build)
      .map((a) => a.path)
      .sort(),
    [
      'apps/starter-app/dist/frontend/index.html',
      'packages/props-manager/dist/components/base.js',
      'packages/utils/dist/index.js'
    ]
  )
  assert.ok(graph.tools(pixi).includes('pixi.js'))
  assert.ok(
    !graph.dependencies(pixi).some((file) => file.includes('node_modules'))
  )
})

test('the Sim consumer contract never loads a release planner or depends on release evidence', () => {
  const test = 'apps/asyra-sim/scripts/__tests__/consumer-contract.test.mjs'
  const graph = inputGraph({
    files,
    read,
    roots: [test],

    declarations
  })

  assert.deepEqual(
    graph
      .dependencies(test)
      .filter((name) =>
        /^scripts\/.*release-|^docs\/ai\/framework\//.test(name)
      ),
    []
  )
  graph.requireResolved(test)
})

test('cost proof watches maintained sources even when archival evidence lists removed owners', () => {
  const file = 'apps/asyra-design/server/__tests__/model-delivery-cost.test.ts'
  const graph = actual([file])

  assert.ok(
    graph
      .dependencies(file)
      .includes('apps/asyra-design/server/design-workflow-discovery.ts')
  )
  assert.ok(
    graph
      .dependencies(file)
      .includes('apps/asyra-design/server/local-design-workflow.ts')
  )
})

test('package verification reads the delivered gitignore and never the unrelated App ignore', () => {
  const cli = 'scripts/__tests__/create-app-cli.test.mjs'
  const pack = 'scripts/__tests__/create-app-archive.test.mjs'
  const graph = actual([cli, ...(files.includes(pack) ? [pack] : [])])

  assert.deepEqual(graph.consumers('apps/starter-app/.gitignore'), [])
  assert.ok(
    graph.consumers('create-app/starter-app/template/gitignore').includes(pack)
  )
  assert.ok(
    !graph
      .commands(cli)
      .some((call) => call.argv[0] === 'npm' && call.argv[1] === 'pack')
  )
  assert.equal(
    graph
      .commands(pack)
      .filter((call) => call.argv[0] === 'npm' && call.argv[1] === 'pack')
      .length,
    1
  )
})

test('multiline and element file system calls keep content, listing and presence dependencies', () => {
  const script =
    "import fs from 'node:fs'\n fs\n.readFileSync('data.txt');fs\n.readdirSync('folder');fs['existsSync']('proof.txt')"
  const graph = inputGraph({
    files: ['reader.mjs', 'data.txt', 'proof.txt', 'folder/data.txt'],
    roots: ['reader.mjs'],

    read: () => script
  })

  graph.requireResolved('reader.mjs')
  assert.deepEqual(graph.dependencies('reader.mjs'), ['data.txt', 'reader.mjs'])
  assert.deepEqual(graph.directories('reader.mjs'), [
    { path: 'folder', members: ['data.txt'] }
  ])
  assert.deepEqual(graph.presence('reader.mjs'), ['proof.txt'])
})
test('isolated documentation checks include the README example and linked Sim source records', () => {
  for (const [entry, target] of [
    [
      'scripts/docs/__tests__/public-readme-inputs.test.mjs',
      'apps/asyra-design/src/features/undo-redo/index.ts'
    ],
    [
      'apps/asyra-sim/scripts/__tests__/distribution.test.mjs',
      'docs/ai/framework/FRAMEWORK_ESSENTIALS.md'
    ]
  ]) {
    const graph = inputGraph({
      files,
      roots: [entry],
      read,
      declarations: accessContracts(files, read)
    })

    graph.requireResolved(entry)
    assert.deepEqual(graph.consumers(target), [entry], target)
  }
})

test('compiling a source traces imported types but cannot grant its data reads or launches', () => {
  const reader = "import {test} from 'node:test';test('check',()=>{})"
  const types =
    "import {spawn} from 'node:child_process';import fs from 'node:fs';export type Name=import('./contract').Name;fs.readFileSync('unrelated');spawn('test')"
  const source = {
    'test.mjs': reader,
    'app.ts': types,
    'contract.ts': 'export type Name=string',
    unrelated: 'other'
  }

  function build(text) {
    return inputGraph({
      files: Object.keys(source),
      roots: ['test.mjs'],

      read: (file) => (file === 'test.mjs' ? text : source[file]),

      declarations: { 'test.mjs': { typeSources: ['app.ts'] } }
    })
  }

  const graph = build(reader)

  graph.requireResolved('test.mjs')
  assert.deepEqual(graph.dependencies('test.mjs'), [
    'app.ts',
    'contract.ts',
    'test.mjs'
  ])
  assert.deepEqual(graph.commands('test.mjs'), [])
  assert.deepEqual(graph.modules('test.mjs'), ['test.mjs'])
  assert.deepEqual(graph.consumers('contract.ts'), ['test.mjs'])
  const both = build(reader + ";import './app.ts'")

  assert.equal(both.commands('test.mjs').length, 1)
  assert.ok(both.dependencies('test.mjs').includes('unrelated'))
})

test('a shared entry keeps its compiler dependencies without granting runtime access', () => {
  const source = {
    'test.ts': "import { value } from './app'; value()",
    'app.ts':
      "import type { Name } from './contract'; export const value = (): Name => 'ok'",
    'contract.ts':
      "import { spawn } from 'node:child_process'; spawn('disallowed'); export type Name = string"
  }
  const graph = inputGraph({
    files: Object.keys(source),
    roots: ['test.ts'],

    read: (file) => source[file],

    runtimes: new Map([
      [
        'test.ts',
        {
          key: 'vitest',

          resolve: () => undefined
        }
      ]
    ]),
    declarations: { 'test.ts': { typeSources: ['app.ts'] } }
  })

  graph.requireResolved('test.ts')
  assert.deepEqual(graph.dependencies('test.ts'), [
    'app.ts',
    'contract.ts',
    'test.ts'
  ])
  assert.deepEqual(graph.consumers('contract.ts'), ['test.ts'])
  assert.deepEqual(graph.modules('test.ts'), ['app.ts', 'test.ts'])
  assert.deepEqual(graph.typeSources('test.ts'), ['contract.ts'])
  assert.deepEqual(graph.commands('test.ts'), [])
})

test('the signature audit reads compiler sources and both configs without unrelated tests', () => {
  const root = 'apps/asyra-design/server/__tests__/basic-api-contracts.test.ts'
  const graph = actual([root])
  const inputs = graph.dependencies(root)

  for (const file of [
    'packages/core/src/core.ts',
    'apps/asyra-design/src/common-apis/element/apis.ts',
    'apps/asyra-design/src/types.d.ts',
    'apps/asyra-design/tsconfig.typecheck.json',
    'apps/asyra-design/tsconfig.json'
  ]) {
    assert.ok(inputs.includes(file), file)
  }

  const declared = declarations[root].typeSources

  assert.equal(declared.length, 15)
  assert.ok(declared.includes('packages/core/src/core.ts'))
  for (const owner of declared) {
    assert.ok(inputs.includes(owner), owner)
  }

  const revised = accessContracts(files, (file) =>
    file === root
      ? read(file).replace(
          'packages/core/src/core.ts',
          'packages/core/src/index.ts'
        )
      : read(file)
  )

  assert.ok(revised[root].typeSources.includes('packages/core/src/index.ts'))
  assert.ok(!revised[root].typeSources.includes('packages/core/src/core.ts'))
  assert.ok(!inputs.some((file) => file.endsWith('local-image-tools.test.ts')))
})

test('a shared reader narrows only the declared entry, independent of traversal order', () => {
  const control = 'scripts/ci/operations/access/checks.json'
  const sources = {
    'a.mjs': "import './shared.mjs'",
    'b.mjs': "import './shared.mjs'",
    'shared.mjs':
      "import fs from 'node:fs'; export const scan=file=>fs.readFileSync(file)",
    'a.txt': 'one',
    'b.txt': 'two',
    'extra.txt': 'other'
  }

  function graph(roots, scope = ['a.txt'], common = ['a.txt', 'b.txt']) {
    const read = (file) =>
      file === control
        ? JSON.stringify({
            'shared.mjs': {
              reads: { file: common },
              readsByEntry: { 'a.mjs': { file: scope } }
            }
          })
        : sources[file]

    const names = [...Object.keys(sources), control]

    return inputGraph({
      files: names,
      read,
      roots,
      declarations: accessContracts(names, read)
    })
  }

  for (const roots of [
    ['a.mjs', 'b.mjs'],
    ['b.mjs', 'a.mjs']
  ]) {
    const first = graph(roots)

    for (const root of roots) {
      first.requireResolved(root)
    }

    assert.deepEqual(first.consumers('b.txt'), ['b.mjs'])
    assert.deepEqual(first.consumers('shared.mjs').sort(), ['a.mjs', 'b.mjs'])
    assert.deepEqual(first.consumers('a.txt').sort(), ['a.mjs', 'b.mjs'])
    const revised = graph(roots, ['b.txt'], ['b.txt', 'extra.txt'])

    assert.deepEqual(revised.consumers('extra.txt'), ['b.mjs'])
    assert.deepEqual(revised.consumers('a.txt'), [])
    for (const scope of [[], ['extra.txt']]) {
      assert.throws(() => graph(roots, scope).requireResolved('a.mjs'))
    }
  }
})

test('the Design debug audit does not request data fixtures while the naming audit retains every JSON check', async () => {
  const base = 'apps/asyra-design/'
  const names = base + '__tests__/app-local-naming.test.mjs'
  const handles = base + '__tests__/debug-global-boundary.test.mjs'
  const graph = actual([names, handles])
  const entries =
    declarations[base + '__tests__/source-audits.mjs'].reads.filePath
  // Observe the real predicates against the full checkout, independently
  // of the narrowed tree. A newly admitted data read must not disappear.
  const { assertDebugHandles, assertLocalNames, ordinarySource } =
    await import('../../../apps/asyra-design/__tests__/source-audits.mjs')
  const tracked = new Set(files)

  for (const [entry, scan] of [
    [handles, assertDebugHandles],
    [names, assertLocalNames]
  ]) {
    const selected = new Set(graph.dependencies(entry))

    scan((file) => {
      if (tracked.has(file) && ordinarySource(file)) {
        assert.ok(selected.has(file), file)
      }

      return false
    })
  }

  for (const file of entries) {
    const consumers = graph.consumers(file)

    assert.ok(consumers.includes(names), file)
    if (!file.endsWith('.json')) {
      assert.ok(consumers.includes(handles), file)
    }
  }

  assert.deepEqual(
    graph.consumers(base + 'samples/crdt-7076/action-batch.json'),
    [names]
  )
  assert.deepEqual(
    graph
      .dependencies(handles)
      .filter((f) => f.startsWith(base) && f.endsWith('.json')),
    [base + 'package.json']
  )
})

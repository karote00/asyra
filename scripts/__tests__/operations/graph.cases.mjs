import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import test from 'node:test'
import { checkReaders, checkColdContract } from './oracle.mjs'
import { requiredReaders, sim } from './expectations.mjs'
import { inputGraph } from '../../ci/operations/inputs.mjs'
import { fileLinks } from '../../ci/operations/syntax.mjs'

const project = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  }
)
  .split('\0')
  .filter(Boolean)

test('binds the real configuration, test helpers and fixture data to every reader', () => {
  const readers = new Set(requiredReaders.flatMap(([, files]) => files))
  const graph = inputGraph({
    files: project,
    roots: readers,

    read: (file) => fs.readFileSync(file, 'utf8'),

    links: fileLinks
  })

  for (const [file, expected] of requiredReaders) {
    checkReaders(expected, graph.consumers(file))
    for (const reader of expected) {
      assert.ok(graph.dependencies(reader).includes(file), file)
    }
  }

  assert.deepEqual(graph.dependencies(sim), [
    '.github/workflows/main.yml',
    'apps/asyra-sim/package.json',
    sim
  ])
  checkColdContract(sim, graph.consumers(sim), graph.installation(sim))
})

function sample(text, options = {}) {
  const reads = new Map()
  const sources = {
    'test.mjs': text,
    'a.ts': "export { value } from './b.js'",
    'b.ts': "import './a'; export const value = true",
    'other.test.ts': 'export {}',
    'data/good.txt': 'yes',
    'e2e/secret.spec.ts': "throw new Error('unreachable')"
  }
  const graph = inputGraph({
    files: Object.keys(sources),
    roots: ['test.mjs', 'other.test.ts'],

    read(file) {
      assert.ok(!file.startsWith('e2e/'))
      reads.set(file, (reads.get(file) ?? 0) + 1)

      return sources[file]
    },

    links: fileLinks,
    ...options
  })

  return { graph, reads }
}

test('retains reverse edges through a source cycle and visits a source once', () => {
  const { graph, reads } = sample("import './a.js'; import './b.js'")

  assert.deepEqual(graph.dependencies('test.mjs'), ['a.ts', 'b.ts', 'test.mjs'])
  assert.deepEqual(graph.consumers('b.ts'), ['test.mjs'])
  assert.deepEqual(graph.consumers('other.test.ts'), ['other.test.ts'])
  assert.deepEqual([...reads.values()], [1, 1, 1, 1])
  graph.requireResolved('test.mjs')
})

test('follows declared dynamic membership without executing source', () => {
  const { graph } = sample('import(runtimePath)', {
    declarations: {
      'test.mjs': { imports: { runtimePath: ['a.ts'] }, data: ['data/*.txt'] }
    }
  })

  graph.requireResolved('test.mjs')
  assert.deepEqual(graph.dependencies('test.mjs'), [
    'a.ts',
    'b.ts',
    'data/good.txt',
    'test.mjs'
  ])
  assert.deepEqual(graph.consumers('data/good.txt'), ['test.mjs'])
})

test('rejects unresolved input edges before admitting an operation', () => {
  for (const text of [
    "import './missing.js'",
    'import(runtimePath)',
    'require(parameter)',
    'const x = ;'
  ]) {
    const { graph } = sample(text)

    assert.throws(() => graph.requireResolved('test.mjs'), /test\.mjs/)
    graph.requireResolved('other.test.ts')
  }
})

test('forbids browser edges before reading any product browser source', () => {
  const { graph } = sample("import './e2e/secret.spec.ts'", {
    forbidden: (file) => file.startsWith('e2e/')
  })

  assert.throws(() => graph.requireResolved('test.mjs'), /e2e\/secret/)
})

test('separates repository data from file names mentioned in assertions', () => {
  const { graph } = sample(
    "const mentioned = 'other.test.ts'; const name='./data/good.txt'; readFileSync(new URL(name, import.meta.url))"
  )

  assert.deepEqual(graph.dependencies('test.mjs'), [
    'data/good.txt',
    'test.mjs'
  ])
})

test('resolves aliases and inherits configuration transitively', () => {
  const files = new Map([
    ['lib/index.ts', 'export const x = 1'],
    ['app/test.ts', "import {x} from '@/index'"],
    ['app/tsconfig.json', '{"extends":"../base.json"}'],
    ['base.json', '{"compilerOptions":{"paths":{"@/*":["lib/*"]}}}']
  ])
  const graph = inputGraph({
    files: files.keys(),
    roots: ['app/test.ts'],

    read: (f) => files.get(f),

    links: fileLinks
  })

  graph.requireResolved('app/test.ts')
  assert.deepEqual(graph.dependencies('app/test.ts'), [...files.keys()].sort())
})

test('discovers a workspace by manifest and follows its exported subpath without installed links', () => {
  const files = new Map([
    ['package.json', JSON.stringify({ workspaces: ['packages/*'] })],
    ['app/test.mjs', "import {run} from '@org/new/tool'"],
    [
      'packages/tool/package.json',
      JSON.stringify({
        name: '@org/new',
        exports: {
          './tool': { types: './lib/tool.d.ts', default: './lib/tool.js' }
        }
      })
    ],
    [
      'packages/tool/tsconfig.json',
      JSON.stringify({ compilerOptions: { rootDir: 'source', outDir: 'lib' } })
    ],
    ['packages/tool/source/tool.ts', 'export const run=1']
  ])

  function inspect() {
    return inputGraph({
      files: files.keys(),
      roots: ['app/test.mjs'],

      read: (f) => files.get(f),

      links: fileLinks
    })
  }

  const graph = inspect()

  graph.requireResolved('app/test.mjs')
  assert.deepEqual(graph.consumers('packages/tool/source/tool.ts'), [
    'app/test.mjs'
  ])
  assert.deepEqual(graph.consumers('packages/tool/package.json'), [
    'app/test.mjs'
  ])
  assert.deepEqual(graph.consumers('packages/tool/tsconfig.json'), [
    'app/test.mjs'
  ])
  assert.deepEqual(graph.tools('app/test.mjs'), [])
  files.delete('packages/tool/source/tool.ts')
  assert.throws(
    () => inspect().requireResolved('app/test.mjs'),
    /@org\/new\/tool/
  )
})

test('treats missing declared data, unresolved reads and duplicate operation roots as errors', () => {
  for (const text of [
    "readFileSync(new URL('./missing.txt', import.meta.url))",
    'readFileSync(path.join(root, id))',
    'readFileSync(getName())'
  ]) {
    const { graph } = sample(text)

    assert.throws(() => graph.requireResolved('test.mjs'), /test\.mjs/)
  }

  assert.throws(
    () => sample('', { roots: ['test.mjs', 'test.mjs'] }),
    /Duplicate/
  )
})

test('never admits an unresolved dynamic call because an unrelated data declaration exists', () => {
  const { graph } = sample('readFileSync(first); readFileSync(second)', {
    declarations: { 'test.mjs': { data: ['data/*.txt'] } }
  })

  assert.throws(() => graph.requireResolved('test.mjs'), /computed read/)
})

test('retains inputs for file reads relative to either a module URL or the command directory', () => {
  const files = new Map([
    [
      'checks/run.mjs',
      "readFileSync('./example.json');readFileSync(new URL('./other.json',import.meta.url))"
    ],
    ['example.json', '{}'],
    ['checks/other.json', '{}']
  ])
  const graph = inputGraph({
    files: files.keys(),
    roots: ['checks/run.mjs'],

    read: (f) => files.get(f),

    links: fileLinks
  })

  graph.requireResolved('checks/run.mjs')
  assert.deepEqual(
    graph.dependencies('checks/run.mjs'),
    [...files.keys()].sort()
  )
})

test('only filesystem opens contribute file dependencies', () => {
  for (const source of [
    "indexedDB.open('db')",
    'const open=(i)=>i>0;open(1)',
    "model.readText('document'); window.open('some-url')"
  ]) {
    sample(source).graph.requireResolved('test.mjs')
  }

  for (const source of [
    "import {open as lookup} from 'node:fs/promises'; lookup(parameter)",
    "import * as disk from 'fs'; disk.open('absent.txt')",
    "const disk=require('fs'); disk.openSync(unknown)"
  ]) {
    assert.throws(() => sample(source).graph.requireResolved('test.mjs'))
  }
})

test('recover literal inputs through a module-relative data helper', () => {
  const { graph } = sample(
    "import fs from 'node:fs'; const load = filename => fs.readFileSync(new URL(filename,import.meta.url),'utf8'); load('./data/good.txt')"
  )

  graph.requireResolved('test.mjs')
  assert.deepEqual(graph.consumers('data/good.txt'), ['test.mjs'])
})

test('resolves shared helper reads against the requesting operation directory', () => {
  const files = new Map([
    [
      'lib/reader.mjs',
      "readFileSync('src/file.json'); readFileSync(new URL('./fixed.txt',import.meta.url))"
    ],
    ['lib/fixed.txt', 'fixed'],
    ['a/test.mjs', "import '../lib/reader.mjs'"],
    ['b/test.mjs', "import '../lib/reader.mjs'"],
    ['a/src/file.json', '{}'],
    ['b/src/file.json', '{}']
  ])
  const graph = inputGraph({
    files: files.keys(),
    roots: ['a/test.mjs', 'b/test.mjs'],

    cwd: (root) => root.split('/')[0],

    read: (f) => files.get(f),

    links: fileLinks
  })

  graph.requireResolved('a/test.mjs')
  graph.requireResolved('b/test.mjs')
  assert.deepEqual(graph.consumers('lib/fixed.txt'), [
    'a/test.mjs',
    'b/test.mjs'
  ])
  assert.deepEqual(graph.consumers('a/src/file.json'), ['a/test.mjs'])
  assert.deepEqual(graph.consumers('b/src/file.json'), ['b/test.mjs'])
})

test('refuses an absolute input outside of the checkout', () => {
  const { graph } = sample("readFileSync('/outside.json')")

  assert.throws(() => graph.requireResolved('test.mjs'), /outside.json/)
})

test('project references are transitive and a config cycle cannot pass', () => {
  const files = new Map([
    ['app/test.ts', 'export {}'],
    ['app/tsconfig.json', '{"references":[{"path":"../lib"}]}'],
    ['lib/tsconfig.json', '{"extends":"../base.json"}'],
    ['base.json', '{}']
  ])

  const make = () =>
    inputGraph({
      files: files.keys(),
      roots: ['app/test.ts'],

      read: (f) => files.get(f),

      links: fileLinks
    })

  assert.deepEqual(make().consumers('base.json'), ['app/test.ts'])
  files.set('base.json', '{"extends":"./app/tsconfig.json"}')
  assert.throws(make, /project reference/)
})

test('resolves nested file URLs, import.meta.dirname and scoped constants without conflating siblings', () => {
  for (const text of [
    "const root=new URL('./data/',import.meta.url);readFileSync(new URL('good.txt',root))",
    "readFileSync(path.resolve(import.meta.dirname,'data','good.txt'))",
    "const dir='data';readFileSync(`${dir}/good.txt`)",
    "const a='./data/';readFileSync(new URL(a+'good.txt',import.meta.url))",
    "const name='data/good.txt'; {const name='unrelated.txt'} readFileSync(name)"
  ]) {
    const { graph } = sample(text)

    graph.requireResolved('test.mjs')
    assert.deepEqual(graph.consumers('data/good.txt'), ['test.mjs'])
  }
})

test('absolute paths, URL escapes and a shadowed parameter cannot acquire a tracked name', () => {
  for (const text of [
    "readFileSync('/checkout/data/good.txt')",
    "readFileSync(new URL('/data/good.txt',import.meta.url))",
    "readFileSync(path.resolve(import.meta.dirname,'/data/good.txt'))",
    "const file='data/good.txt'; function check(file){readFileSync(file)}; check(runtimeName)"
  ]) {
    assert.throws(() => sample(text).graph.requireResolved('test.mjs'))
  }
})

test('a module declaration covers only the reviewed dynamic expression', () => {
  const declarations = { 'test.mjs': { imports: { runtimePath: ['a.ts'] } } }

  sample('import(runtimePath)', { declarations }).graph.requireResolved(
    'test.mjs'
  )
  assert.throws(() =>
    sample('import(runtimePath);import(otherPath)', {
      declarations
    }).graph.requireResolved('test.mjs')
  )
})

test('distinguishes database and regular expression methods from real process launchers', () => {
  const { graph } = sample(`
   import {exec as shell} from 'node:child_process'
   const proc = require('child_process')
   const invoke = proc.spawnSync
   const query = /file/
   db.exec('COMMIT')
   query.exec('file')
   shell('git version')
   invoke('node',['check.mjs'])
 `)

  assert.deepEqual(
    graph.commands('test.mjs').map((c) => c.argv),
    [['git version'], ['node', 'check.mjs']]
  )
})

test('keeps computed, wrapped and indirect child calls visible even when arguments are unknown', () => {
  for (const body of [
    "import * as cp from 'child_process';cp[lookup](command)",
    "const {fork:child}=require('node:child_process');child(file)",
    "import {execFile} from 'node:child_process'; const run=promisify(execFile);run(cmd)",
    "const launch=(await import('node:child_process')).spawn;launch(program)",
    "import {spawn} from 'node:child_process'; spawn.call(null,program)",
    "import {run as discover} from 'node:test'; discover({files})"
  ]) {
    assert.equal(sample(body).graph.commands('test.mjs').length, 1, body)
  }
})

test('Design source tests consume a shared sample without opening the browser tree', () => {
  const owner = 'apps/asyra-design'
  const roots = [
    '__tests__/vtracer-tool-server.test.mjs',
    'server/__tests__/local-vector-artifact.test.ts',
    'server/__tests__/responses-handoff.integration.test.ts'
  ].map((f) => owner + '/' + f)
  const graph = inputGraph({
    files: project,
    roots,

    cwd: () => owner,

    read: (file) => fs.readFileSync(file, 'utf8'),

    links: fileLinks
  })

  assert.deepEqual(
    graph.consumers(owner + '/samples/reference-logo.png'),
    roots
  )
  for (const root of roots) {
    assert.ok(!graph.issues(root).some((x) => x.includes('/e2e/')))
  }
})

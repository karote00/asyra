import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import test from 'node:test'
import { checkReaders, checkColdContract } from './oracle.mjs'
import { requiredReaders, sim } from './expectations.mjs'
import { accessContracts } from '../../ci/operations/access.mjs'
import { inputGraph } from '../../ci/operations/inputs.mjs'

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

    read: (file) => fs.readFileSync(file, 'utf8')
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

test('action review tracks both workflow extensions and directory membership', () => {
  const root = '.github/__tests__/workflow-actions.test.mjs'
  const directory = '.github/workflows'
  const outside = project.filter((file) => !file.startsWith(directory + '/'))

  const read = (file) => fs.readFileSync(file, 'utf8')

  for (const names of [
    ['build.yml'],
    ['build.yml', 'review.yaml'],
    ['renamed.yaml']
  ]) {
    const definitions = names.map((name) => directory + '/' + name)
    const files = [...outside, ...definitions, directory + '/notes.md']
    const graph = inputGraph({
      files,
      roots: [root],
      read,
      declarations: accessContracts(files, read)
    })

    graph.requireResolved(root)
    assert.deepEqual(
      graph
        .dependencies(root)
        .filter((file) => file.startsWith(directory + '/')),
      definitions
    )
    assert.deepEqual(graph.directories(root), [
      { path: directory, members: [...names, 'notes.md'].sort() }
    ])
  }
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

    read: (f) => files.get(f)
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

      read: (f) => files.get(f)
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

    read: (f) => files.get(f)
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

    read: (f) => files.get(f)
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

      read: (f) => files.get(f)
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

    read: (file) => fs.readFileSync(file, 'utf8')
  })

  assert.deepEqual(
    graph.consumers(owner + '/samples/reference-logo.png'),
    roots
  )
  for (const root of roots) {
    assert.ok(!graph.issues(root).some((x) => x.includes('/e2e/')))
  }
})

test('a previously absent input has a reverse edge and becomes a material input on addition', () => {
  const root = 'probe.mjs',
    missing = 'samples/retired.svg'
  const sources = new Map([[root, "readFileSync('./samples/retired.svg')"]])

  function graph() {
    return inputGraph({
      files: sources.keys(),
      roots: [root],

      read: (f) => sources.get(f),

      declarations: { [root]: { optional: [missing] } }
    })
  }

  const before = graph()

  before.requireResolved(root)
  assert.deepEqual(before.dependencies(root), [root])
  assert.deepEqual(before.absent(root), [missing])
  assert.deepEqual(before.consumers(missing), [root])
  sources.set(missing, 'wrong')
  const after = graph()

  after.requireResolved(root)
  assert.deepEqual(after.dependencies(root), [root, missing])
  assert.deepEqual(after.absent(root), [])
  assert.deepEqual(after.consumers(missing), [root])
})
test('optional paths never permit external or dedicated files', () => {
  for (const input of [
    '/outside',
    '../outside',
    'e2e/absent.spec.ts',
    'e2e/secret.spec.ts'
  ]) {
    const { graph } = sample("readFileSync('" + input + "')", {
      declarations: { 'test.mjs': { optional: [input] } }
    })

    assert.throws(() => graph.requireResolved('test.mjs'))
  }
})
test('a loop variable cannot borrow the name of an outer literal', () => {
  const { graph } = sample(
    "const file='data/good.txt';for(const file of records){ readFileSync(file) }"
  )

  assert.throws(() => graph.requireResolved('test.mjs'), /computed read/)
  assert.deepEqual(graph.consumers('data/good.txt'), [])
})
test('workspace virtual imports require a declared application root and cannot escape it', () => {
  const declarations = { 'test.mjs': { webRoot: '.' } }

  for (const spec of ['/a.ts', '/a.js']) {
    const { graph } = sample("import('" + spec + "')", { declarations })

    graph.requireResolved('test.mjs')
    assert.deepEqual(graph.consumers('b.ts'), ['test.mjs'])
  }

  for (const spec of ['/../a.ts', '//a.ts', '/e2e/secret.spec.ts']) {
    const { graph } = sample("import('" + spec + "')", { declarations })

    assert.throws(() => graph.requireResolved('test.mjs'))
  }
})

test('resolves literal config loops and file URL aliases without evaluating modules', () => {
  for (const text of [
    "const file=new URL('./a.ts',import.meta.url).href; import(file)",
    "const file=path.join(import.meta.dirname,'a.ts'); const moduleUrl=`${pathToFileURL(file).href}?123`; import(moduleUrl)",
    "for(const path of ['a.ts','b.ts']){ import(new URL(`./${path}`,import.meta.url).href) }",
    'import(`./a.ts?time=${Date.now()}`)'
  ]) {
    const { graph } = sample(text)

    graph.requireResolved('test.mjs')
    assert.deepEqual(graph.consumers('b.ts'), ['test.mjs'])
  }
})
test('mixed static and unknown loop members cannot narrow an unresolved import', () => {
  for (const body of [
    "for(const p of ['a.ts',unknown]){import(`./${p}`)}",
    'import(`./${p}?random=x`)',
    "function load(p){import(p)};load('./a.ts')"
  ]) {
    assert.throws(() => sample(body).graph.requireResolved('test.mjs'))
  }
})

test('only the direct CI fixture reads the Starter build products', () => {
  const helper = 'scripts/__tests__/workspace-build-validation-helpers.mjs'
  const [, roots] = requiredReaders.find(([file]) => file === helper)
  const target = 'scripts/__tests__/workspace-build-direct-ci.test.mjs'
  const graph = inputGraph({
    files: project,
    roots,

    read: (file) => fs.readFileSync(file, 'utf8')
  })

  for (const name of roots) {
    assert.equal(
      graph.issues(name).some((msg) => msg.includes('/dist/')),
      name === target,
      name
    )
  }
})

test('materialized inputs need a declared producer and cannot overlap a tracked source', () => {
  const output = 'lib/dist/a.js'
  const text = "import('./lib/dist/a.js')"
  const declarations = { 'test.mjs': { artifacts: { [output]: 'compile' } } }
  const { graph } = sample(text, { declarations })

  graph.requireResolved('test.mjs')
  assert.deepEqual(graph.artifacts('test.mjs'), [
    { path: output, producer: 'compile' }
  ])
  assert.deepEqual(graph.dependencies('test.mjs'), ['test.mjs'])
  for (const [file, producer] of [
    ['a.ts', 'compile'],
    ['e2e/secret.spec.ts', 'compile'],
    ['../outside', 'compile'],
    [output, '']
  ]) {
    const reference = sample("import('./" + file + "')", {
      declarations: { 'test.mjs': { artifacts: { [file]: producer } } }
    })

    assert.throws(() => reference.graph.requireResolved('test.mjs'))
  }
})

test('scratch reads and imports are expression-specific and cannot grant project reads', () => {
  const declaration = {
    runtime: { read: { file: 'scratch' }, import: { source: 'memory' } }
  }
  const declarations = { 'test.mjs': declaration }
  const { graph } = sample('readFileSync(file);import(source)', {
    declarations
  })

  graph.requireResolved('test.mjs')
  assert.deepEqual(graph.dependencies('test.mjs'), ['test.mjs'])
  assert.deepEqual(
    graph
      .runtime('test.mjs')
      .map((x) => [x.kind, x.expression, x.area])
      .sort(),
    [
      ['import', 'source', 'memory'],
      ['read', 'file', 'scratch']
    ]
  )
  for (const text of [
    'readFileSync(otherFile)',
    'import(file)',
    "readFileSync('missing')",
    "readFileSync('/etc/other')",
    "import('./other.mjs')"
  ]) {
    assert.throws(() =>
      sample(text, { declarations }).graph.requireResolved('test.mjs')
    )
  }

  for (const area of ['project', '*', '../unsafe', 'memory']) {
    const declarations = { 'test.mjs': { runtime: { read: { file: area } } } }

    assert.throws(() =>
      sample('readFileSync(file)', { declarations }).graph.requireResolved(
        'test.mjs'
      )
    )
  }
})

test('literal tool input identifies the installation without pretending it is tracked', () => {
  const root = 'test.mjs'
  const declarations = {
    [root]: { installed: ['node_modules/pixi.js/package.json'] }
  }
  const { graph } = sample(
    "readFileSync('node_modules/pixi.js/package.json')",
    { declarations }
  )

  graph.requireResolved(root)
  assert.deepEqual(graph.tools(root), ['pixi.js'])
  assert.deepEqual(graph.dependencies(root), [root])
  assert.throws(() =>
    sample("readFileSync('node_modules/other/file')", {
      declarations
    }).graph.requireResolved(root)
  )
})

test('a computed product import has to resolve to a declared build output', () => {
  const source = 'await import(pathToFileURL(target))'

  const probe = (producer) =>
    sample(source, {
      declarations: {
        'test.mjs': {
          imports: { 'pathToFileURL(target)': ['build/mod.js'] },
          artifacts: { 'build/mod.js': producer }
        }
      }
    }).graph

  const graph = probe('build:mod')

  graph.requireResolved('test.mjs')
  assert.deepEqual(graph.artifacts('test.mjs'), [
    { producer: 'build:mod', path: 'build/mod.js' }
  ])
  assert.throws(() => probe('').requireResolved('test.mjs'))
  assert.deepEqual(graph.dependencies('test.mjs'), ['test.mjs'])
})

test('retired dynamic access cannot leave a permanent unused grant', () => {
  for (const stale of [
    { runtime: { read: { filename: 'scratch' } } },
    { imports: { expr: ['a.ts'] } },
    { reads: { expr: ['data/good.txt'] } },
    { artifacts: { 'build/mod.js': 'build:mod' } }
  ]) {
    const { graph } = sample('export {}', {
      declarations: { 'test.mjs': stale }
    })

    assert.throws(() => graph.requireResolved('test.mjs'), /unused/)
  }
})

test('source runner settings are independent of server startup, bundling and live environments', (t) => {
  const configs = project.filter((file) =>
    /^(?:apps|packages|tools|sdk|create-app)\/[^/]+\/vitest\.config\.[cm]?[jt]s$/.test(
      file
    )
  )
  const source = inputGraph({
    files: project,
    roots: configs,

    read: (file) => fs.readFileSync(file, 'utf8')
  })
  const invalid = []

  for (const file of configs) {
    const found = source
      .dependencies(file)
      .filter((path) =>
        /(?:^|\/)(?:vite\.config\.|server\/|app-environment\.|\.env$)/.test(
          path
        )
      )
    const builds = source
      .tools(file)
      .filter((name) => name === 'vite-plugin-dts')

    if (
      found.length ||
      builds.length ||
      source.commands(file).length ||
      source.issues(file).length
    ) {
      invalid.push({
        file,
        inputs: found.length,
        builds,
        calls: source.commands(file).length,
        issues: source.issues(file).slice(0, 1)
      })
    }
  }

  assert.ok(configs.includes('apps/asyra-design/vitest.config.ts'))
  assert.ok(configs.includes('packages/design-system/vitest.config.ts'))
  t.diagnostic(configs.length + ' workspace configurations')
  assert.deepEqual(invalid, [])
})

test('a Vitest operation observes imported setup modules but no sibling configuration', () => {
  const fixtures = {
    'x/vitest.config.ts':
      "export default {test:{testTimeout:0,hookTimeout:0,setupFiles:['./setup.ts'],globalSetup:fileURLToPath(new URL('./start.ts',import.meta.url))}}",
    'x/setup.ts': "import './flags'",
    'x/start.ts': 'export {}',
    'x/flags.ts': 'export {}',
    'y/setup.ts': 'export {}'
  }

  const inspect = (source) =>
    inputGraph({
      files: Object.keys(fixtures),
      roots: ['x/vitest.config.ts'],

      read: (file) =>
        file.endsWith('config.ts') && source ? source : fixtures[file]
    })

  const graph = inspect()

  assert.deepEqual(graph.dependencies('x/vitest.config.ts'), [
    'x/flags.ts',
    'x/setup.ts',
    'x/start.ts',
    'x/vitest.config.ts'
  ])
  assert.deepEqual(graph.consumers('y/setup.ts'), [])
  for (const setup of [
    '[...shared]',
    'choose()',
    "['./gone.ts']",
    "['./e2e/test.ts']"
  ]) {
    assert.throws(() =>
      inspect(
        'export default {test:{testTimeout:0,hookTimeout:0,setupFiles:' +
          setup +
          '}}'
      ).requireResolved('x/vitest.config.ts')
    )
  }
})

test('all real source settings own their runner setup files', () => {
  const pairs = [
    ...['render', 'core', 'preset', 'input-system'].map((name) => [
      'packages/' + name,
      'test-setup.ts'
    ]),
    ...['asyra-whiteboard', 'starter-app'].map((name) => [
      'apps/' + name,
      'src/test-support/setup-canvas.ts'
    ]),
    ['apps/asyra-fieldscope', 'vitest.setup.ts']
  ]
  const graph = inputGraph({
    files: project,
    roots: pairs.map(([owner]) => owner + '/vitest.config.ts'),

    read: (file) => fs.readFileSync(file, 'utf8')
  })

  for (const [owner, setup] of pairs) {
    assert.deepEqual(
      graph.consumers(owner + '/' + setup),
      [owner + '/vitest.config.ts'],
      owner
    )
  }
})

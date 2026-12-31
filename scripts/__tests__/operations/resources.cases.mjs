import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { lockedPackages } from '../../ci/planning/locks.mjs'
import { inputGraph } from '../../ci/operations/inputs.mjs'
import { fileLinks } from '../../ci/operations/syntax.mjs'

test('directory imports and domain registry lookups cannot become phantom external tools', () => {
  const entry = 'apps/a/src/__tests__/one.test.ts'
  const module = 'apps/a/src/index.ts'
  const sources = {
    [entry]: "import {registry} from '..';registry.require('ticket')",
    [module]: 'export const registry={require(value:string){return value}}'
  }
  const graph = inputGraph({
    files: Object.keys(sources),

    read: (f) => sources[f],

    roots: [entry]
  })

  graph.requireResolved(entry)
  assert.deepEqual(graph.tools(entry), [])
  assert.deepEqual(graph.consumers(module), [entry])
  assert.deepEqual(
    [
      ...fileLinks(
        'example.cjs',
        "const load=require;load('lodash');require.resolve('typescript')"
      ).modules
    ].sort(),
    ['lodash', 'typescript']
  )
})

const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)

const read = (file) => readFileSync(file, 'utf8')

function registry(overrides = {}, platform = 'linux-node24-x64') {
  return resourceIndex({
    files,

    read: (file) => overrides[file] ?? read(file),

    platform
  })
}

test('source tools cannot include a browser driver or an unknown workspace', () => {
  const env = registry()

  for (const tool of ['playwright', '@playwright/test', 'puppeteer']) {
    assert.throws(
      () => env.resources({ runner: 'node', tools: [tool] }),
      /dedicated/i
    )
  }

  assert.throws(
    () =>
      env.resources({ runner: 'tsc', tools: ['typescript'], owner: 'missing' }),
    /owner/i
  )
})
test('installation identity uses reachable resolutions, workspace fields, hooks, platform, configuration and patches', () => {
  const env = registry()
  const design = {
    runner: 'vitest',
    owner: 'apps/asyra-design',
    tools: ['vite', 'vitest']
  }
  const compiler = { runner: 'dependency', owner: '.', tools: ['typescript'] }
  const utility = {
    runner: 'tsc',
    owner: 'packages/utils',
    tools: ['typescript']
  }
  const manifest = design.owner + '/package.json'

  const change = (patch) => ({
    [manifest]: JSON.stringify({ ...JSON.parse(read(manifest)), ...patch })
  })

  const key = (row, r = env) => r.resources(row)[0].key

  const stable = registry({
    ...change({ scripts: { dev: 'new' }, description: 'updated' }),
    'apps/asyra-design/src/index.tsx': 'new'
  })

  for (const op of [design, compiler, utility]) {
    assert.equal(key(op), key(op, stable))
    assert.notEqual(key(op), key(op, registry({}, 'linux-arm64')))
    assert.notEqual(
      key(op),
      key(
        op,
        registry({
          '.yarnrc.yml':
            read('.yarnrc.yml') + '\nenableImmutableInstalls: true\n'
        })
      )
    )
  }

  const lock = read('yarn.lock')
  const changed = registry({
    'yarn.lock': lock.replace(
      /("lodash@npm:[\s\S]*?checksum: )[^\n]+/,
      '$1modified'
    )
  })

  assert.notEqual(key(utility), key(utility, changed))
  assert.equal(key(compiler), key(compiler, changed))
  const patchChange = lock.replace(
    /("typescript@patch:[^\n]*%3A\^[^\n]*":[\s\S]*?checksum: )[^\n]+/,
    '$1modified'
  )

  assert.ok(patchChange !== lock)
  assert.notEqual(
    key(compiler),
    key(compiler, registry({ 'yarn.lock': patchChange })),
    'typescript builtin patch'
  )
  assert.notEqual(
    key(utility),
    key(utility, registry({ 'yarn.lock': patchChange }))
  )
  const standalone = { runner: 'node', tools: ['lodash'] }

  assert.equal(
    key(standalone),
    key(standalone, registry({ 'yarn.lock': patchChange }))
  )
  assert.ok(lockedPackages(lock, {}).resolve('resolve', 'npm:~1.22.1').patch)
  assert.throws(
    () =>
      key(design, registry(change({ scripts: { postinstall: 'npm test' } }))),
    /lifecycle/i
  )
  assert.throws(
    () => key(design, registry(change({ dependencies: {} }))),
    /lock/i
  )
  assert.throws(() => key({ ...compiler, tools: ['missing-tool'] }), /tool/i)
})

test('identical external packages share one physical install while workspace bindings retain their own identity', () => {
  const registryForTree = registry()

  const projected = (owner) =>
    registryForTree.resources({
      runner: 'build',
      owner,
      tools: ['typescript']
    })[0]

  const a = projected('packages/factory')
  const b = projected('packages/feature-system')

  assert.notEqual(a.key, b.key)
  assert.deepEqual(a.project, b.project)
  assert.ok(a.material && b.material)
  assert.deepEqual(a.material, b.material)
  assert.notEqual(a.material.key, projected('packages/utils').material.key)
  assert.ok(!a.material.inputs.some((name) => name.startsWith('packages/')))
})

test('a Node type tool without a workspace pin follows the declared runtime and never chooses an unrelated major', () => {
  const env = registry()
  const operation = {
    runner: 'build',
    owner: 'packages/ai-agent-runtime',
    tool: 'tsc',
    tools: ['typescript', '@types/node']
  }

  const node = (entry) => entry.material.project.dependencies['@types/node']

  const [runtime] = env.resources(operation)

  assert.equal(node(runtime), 'npm:^24.13.3')
  const [site] = env.resources({
    ...operation,
    owner: 'apps/asyra-framework-site'
  })

  assert.equal(node(site), 'npm:^16.18.121')
  const manifest = operation.owner + '/package.json'
  const other = registry({
    [manifest]: JSON.stringify({
      ...JSON.parse(read(manifest)),
      engines: { node: '30.x' }
    })
  })

  assert.throws(() => other.resources(operation), /ambiguous tool/)
})

test('the lock resolver requests workspace manifests together without unrelated nested manifests', () => {
  const batches = []
  const opened = []

  resourceIndex({
    files,
    platform: 'linux-node24-x64',

    prefetch(paths) {
      batches.push(paths)
    },

    read(file) {
      opened.push(file)

      return read(file)
    }
  })
  const manifests = opened.filter((f) => f.endsWith('/package.json'))

  assert.ok(manifests.length > 1)
  assert.deepEqual(batches, [manifests])
})

test('local patch bytes only invalidate the installation consuming that patch', () => {
  const patch = '.yarn/patches/example.patch'
  const range = 'patch:example@npm%3A1.0.0#~/' + patch
  const dependencies = { example: range, separate: 'npm:2.0.0' }
  const owner = 'root@workspace:.'
  const patched = 'example@' + range
  const lock = {
    __metadata: { version: 8 },
    [owner]: { resolution: owner, dependencies },
    [patched]: { resolution: patched },
    'example@npm:1.0.0': { resolution: 'example@npm:1.0.0' },
    'separate@npm:2.0.0': { resolution: 'separate@npm:2.0.0' }
  }
  const source = {
    'package.json': JSON.stringify({
      name: 'root',
      workspaces: [],
      packageManager: 'yarn@4.3.1',
      dependencies
    }),
    'yarn.lock': JSON.stringify(lock)
  }

  function key(name, bytes) {
    const registry = resourceIndex({
      files: [...Object.keys(source), patch],

      read: (file) => (file === patch ? bytes : source[file]),

      platform: 'linux-node24-x64'
    })

    return registry.resources({ runner: 'node', tools: [name] })[0].key
  }

  assert.notEqual(key('example', 'before'), key('example', 'after'))
  assert.equal(key('separate', 'before'), key('separate', 'after'))
})

test('Node tests ignore the optional Vitest DOM peer but keep explicit tools and workspace dependencies', () => {
  const before = registry()
  const lock = read('yarn.lock')
  const changed = lock.replace(
    /("ws@npm:[\s\S]*?checksum: )[^\n]+/,
    '$1modified'
  )

  assert.notEqual(changed, lock)
  const after = registry({ 'yarn.lock': changed })
  const tools = ['vite', 'vitest']
  const node = {
    runner: 'vitest',
    owner: 'packages/utils',
    environment: 'node',
    tools
  }
  const dom = { ...node, environment: 'jsdom', tools: [...tools, 'jsdom'] }
  const rows = [
    node,
    { ...node, runner: 'supervised' },
    dom,
    { ...dom, runner: 'supervised' },
    { ...node, tools: dom.tools },
    { ...node, owner: 'apps/asyra-design' }
  ]

  const resources = rows.map((row) => before.resources(row)[0])
  const changedRows = rows.map((row) => after.resources(row)[0])

  assert.deepEqual(
    resources.map((entry, i) => entry.key !== changedRows[i].key),
    [false, false, true, true, true, true]
  )
  assert.equal(new Set(resources.map((r) => r.material)).size, 3)
  assert.equal(resources[0].project.dependencies.jsdom, undefined)
  assert.ok(resources[2].project.dependencies.jsdom)
  assert.ok(resources[5].project.dependencies.ws)

  const config = { runner: 'node', tools: ['vitest'] }

  assert.notEqual(
    before.resources(config)[0].key,
    after.resources(config)[0].key
  )
})

test('identical locked tools share one physical installation without changing their logical ownership', () => {
  const consumer = { runner: 'dependency', owner: '.', tools: ['typescript'] }
  const builder = {
    runner: 'build',
    owner: 'packages/render-engine',
    tools: ['typescript']
  }

  const run = (order, env = registry()) => order.map((r) => env.resources(r)[0])

  const [a, b] = run([consumer, builder])

  assert.equal(a.kind, 'tools')
  assert.equal(b.kind, 'installation')
  assert.notEqual(a.key, b.key)
  assert.notEqual(a.owner, b.owner)
  assert.deepEqual(a.material.project, b.material.project)
  assert.equal(a.material, b.material)
  assert.deepEqual(run([builder, consumer]), [b, a])
  assert.notEqual(
    run([consumer], registry({}, 'another-platform'))[0].material.key,
    a.material.key
  )
  assert.notEqual(
    run([{ ...consumer, tools: ['lodash'] }])[0].material.key,
    a.material.key
  )
})

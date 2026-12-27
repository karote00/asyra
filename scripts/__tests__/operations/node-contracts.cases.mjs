import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs, { readdirSync, readlinkSync } from 'node:fs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import {
  isolatedTree,
  snapshotReader
} from '../../ci/execution/materialize.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { testFolder, workingSource } from './worker-fixture.mjs'
import { sim } from './expectations.mjs'

test('every child-free Node contract has the required real cases and works using only its declared checkout', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const completed = new Set()
  let count = 0

  for (const file of [
    'apps/asyra-framework-site/__tests__/copy-style.test.mjs',
    'scripts/__tests__/release-records.test.mjs',
    'scripts/__tests__/plan-closeout.test.mjs',
    'scripts/__tests__/app-cloudflare.test.mjs',
    'apps/asyra-framework-site/__tests__/production-smoke.test.mjs'
  ]) {
    const op = graph.operation('test:' + file)

    assert.deepEqual(op.calls, [], file)
    assert.deepEqual(op.tools, [], file)
    assert.deepEqual(op.needs, [], file)
  }

  for (const id of graph.ids()) {
    if (!id.startsWith('test:')) {
      continue
    }

    const op = graph.operation(id)

    if (
      op.runner !== 'node' ||
      op.calls.length ||
      op.tools.length ||
      op.needs.length
    ) {
      continue
    }

    assert.ok(!completed.has(id))
    const result = isolatedNode(op, inventory.select(op), parent)
    const observed = verifyNode(op, result)

    assert.equal(observed.launches.length, 1)
    count += observed.cases.length
    completed.add(id)
  }

  assert.ok(completed.has('test:' + sim))
  assert.deepEqual(readdirSync(parent), [])
  t.diagnostic(completed.size + ' processes and ' + count + ' completed cases')
})
test('source material is checked by content once, cannot escape the input tree and is removed on failure', (t) => {
  const parent = testFolder(t)
  let reads = 0
  const file = 'package.json'
  const bytes = Buffer.from('{}')
  const entry = { oid: blobId(bytes), mode: '100644', size: 2 }
  const source = snapshotReader({ [file]: entry, 'second.json': entry }, () => {
    reads++

    return bytes
  })
  const op = { inputs: [file, 'second.json'] }

  assert.throws(
    () =>
      isolatedTree({ op, parent, source }, () => {
        throw new Error('case failed')
      }),
    /case failed/
  )
  isolatedTree(
    {
      op: {
        ...op,
        scratch: ['tmp'],
        fixtureLinks: [
          { parent: 'outside.png' },
          { parent: 'other.md', levels: 3 }
        ]
      },
      source,
      parent
    },
    ({ env, writable }) => {
      const link = path.join(env.TEST_LINK_DIRECTORY, 'outside.png')

      assert.equal(readlinkSync(link), '../outside.png')
      const deep = path.join(env.TEST_LINK_DIRECTORY, 'level/level/other.md')

      assert.equal(readlinkSync(deep), '../../../other.md')
      assert.equal(
        path.resolve(path.dirname(deep), readlinkSync(deep)),
        path.join(writable[0], 'other.md')
      )
      assert.equal(
        path.resolve(path.dirname(link), readlinkSync(link)),
        path.join(writable[0], 'outside.png')
      )
    }
  )
  assert.equal(reads, 1)
  assert.equal(source.fetched.length, 1)
  assert.deepEqual(readdirSync(parent), [])
  assert.throws(
    () =>
      snapshotReader({ [file]: entry }, () => Buffer.from('[]')).bytes(file),
    /Wrong content/
  )
  for (const input of [
    '../sibling',
    'absolute/../parent',
    '/etc',
    'repo/e2e/internal.spec.ts',
    '.gitignore'
  ]) {
    assert.throws(() => source.bytes(input), /Invalid material/)
  }

  for (const fixtureLinks of [
    [{ parent: 'unsafe', levels: 0 }],
    [{ parent: 'unsafe', levels: 42 }],
    [{ parent: 'unsafe', levels: 1.5 }],
    ['../unsafe'],
    ['/external'],
    ['e2e/hidden'],
    [{ parent: '../../escape' }],
    [{ parent: 'e2e/hidden' }],
    [{ parent: '../.git/config' }]
  ]) {
    assert.throws(
      () =>
        isolatedTree(
          { op: { ...op, fixtureLinks, scratch: ['tmp'] }, source, parent },
          () => true
        ),
      /Invalid material/
    )
  }

  assert.deepEqual(readdirSync(parent), [])
})

test('isolated inputs and listings create each shared parent once per private tree', (t) => {
  const parent = testFolder(t)
  const bytes = Buffer.from('source')
  const inputs = ['src/first', 'src/second']
  const entries = Object.fromEntries(
    inputs.map((file) => [file, { mode: '100644', oid: blobId(bytes) }])
  )
  const source = snapshotReader(entries, () => bytes)
  const op = {
    inputs,
    presence: ['src/placeholder'],
    directories: [{ path: 'src', members: ['placeholder', 'first', 'second'] }]
  }
  const mkdir = t.mock.method(fs, 'mkdirSync')
  const roots = []

  for (let pass = 0; pass < 2; pass++) {
    isolatedTree({ op, parent, source }, ({ cwd }) => {
      roots.push(path.join(cwd, 'src'))
      for (const file of inputs) {
        assert.deepEqual(fs.readFileSync(path.join(cwd, file)), bytes)
      }
    })
  }

  assert.notEqual(roots[0], roots[1])
  assert.deepEqual(
    mkdir.mock.calls.map((call) => call.arguments[0]),
    roots
  )
  assert.deepEqual(readdirSync(parent), [])
})

test('a declared listing preserves only the observed file names and directory kinds without fetching member content', (t) => {
  const parent = testFolder(t)
  const op = {
    inputs: [],
    presence: ['input/file'],
    directories: [{ path: 'input', members: ['file', 'nested/', 'second'] }]
  }
  const source = snapshotReader(
    { 'input/file': { mode: '100644', oid: '2'.repeat(40) } },
    () => assert.fail('read of membership-only data')
  )

  isolatedTree({ op, source, parent }, ({ cwd }) => {
    const members = readdirSync(cwd + '/input', { withFileTypes: true })
      .map((entry) => entry.name + (entry.isDirectory() ? '/' : ''))
      .sort()

    assert.deepEqual(members, op.directories[0].members)
  })
  for (const member of ['../escape', 'e2e/', 'a/b', '.gitignore', '/']) {
    assert.throws(() =>
      isolatedTree(
        {
          op: {
            inputs: [],
            directories: [{ path: 'input', members: [member] }]
          },
          source,
          parent
        },
        () => true
      )
    )
  }

  assert.deepEqual(source.fetched, [])
})

test('Sim consumer configuration exercises its real fence with no build, Vite installation or command launch', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const op = graph.operation(
    'test:apps/asyra-sim/scripts/__tests__/consumer-contract.test.mjs'
  )

  assert.ok(op.inputs.includes('apps/asyra-sim/scripts/consumer-builder.mjs'))
  assert.deepEqual(op.tools, [])
  assert.deepEqual(op.needs, [])
  const result = isolatedNode(op, inventory.select(op), parent)

  assert.equal(
    result.events.find((e) => e.type === 'summary')?.success,
    true,
    result.stderr.slice(0, 960)
  )
  const observed = verifyNode(op, result)

  assert.equal(observed.launches.length, 1)
  assert.equal(observed.cases.length, 9)
})

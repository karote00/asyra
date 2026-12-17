import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import {
  parseTree,
  gitCandidate,
  gitSnapshot,
  gitBytes,
  blobId,
  readBatch,
  applyLocalChanges
} from '../../ci/planning/trees.mjs'
import { identity, tree, ref } from './plan-examples.mjs'
import { revision } from '../../ci/planning/impact.mjs'
import { planSources } from '../../ci/planning/sources.mjs'

const oid = ref('source')
const row = '100644 blob ' + oid + '\tfile name\0'

test('Git metadata rejects incomplete, repeated, ambiguous and unrepresentable paths before any reads', () => {
  assert.equal(parseTree(Buffer.from(row)).get('file name').oid, oid)
  for (const input of [
    '',
    row + row,
    row.slice(0, -1),
    row.replace('blob', 'commit'),
    row.replace('100644', '120000'),
    row.replace('file name', '../escape'),
    row.replace('file name', '.Git/config'),
    row.replace(oid, 'master'),
    row.replace('file name', 'a\nb'),
    Buffer.concat([Buffer.from(row.slice(0, -1)), Buffer.of(255, 0)])
  ]) {
    assert.throws(() => parseTree(Buffer.from(input)))
  }

  const content = Buffer.from('raw\0source\n')
  const hash = blobId(content)
  const batch = Buffer.concat([
    Buffer.from(hash + ' blob ' + content.length + '\n'),
    content,
    Buffer.of(10)
  ])

  assert.deepEqual(readBatch(batch, [hash]).get(hash), content)
  for (const output of [
    batch.subarray(0, -1),
    Buffer.concat([batch, batch]),
    Buffer.from(batch.toString().replace('raw', 'bad'))
  ]) {
    assert.throws(() => readBatch(output, [hash]))
  }
})
test('a real commit uses one immutable comparison and no source or parser on a metadata-only plan', async () => {
  const rev = (name) =>
    execFileSync('git', ['rev-parse', name], { encoding: 'utf8' }).trim()

  const id = {
    ...identity(),
    base: rev('HEAD'),
    head: rev('HEAD'),
    tree: rev('HEAD^{tree}')
  }
  const commands = []
  const collect = gitCandidate({
    identity: id,

    git(args, input) {
      commands.push(args[0])

      return gitBytes(args, input)
    }
  })
  const state = collect()

  assert.deepEqual(commands, ['ls-tree', 'ls-tree'])
  assert.throws(() => collect(), /already/i)
  const current = state.current

  assert.equal(current.entries.get('package.json').size, undefined)
  const fake = { ...current, entries: new Map(current.entries) }

  fake.entries.set('another/.gitignore', { oid, mode: '100644' })

  const noLoad = () => assert.fail('bootstrap loaded')

  const result = await planSources({
    identity: id,

    collect: () => ({ base: state.base, current: fake }),

    load: noLoad
  })

  assert.deepEqual(result.execute, [])
  assert.deepEqual(commands, ['ls-tree', 'ls-tree'])
  state.base.prefetch(['package.json', 'yarn.lock', 'package.json'])
  for (const entry of [state.base, current]) {
    assert.equal(
      entry.read('package.json'),
      readFileSync('package.json', 'utf8')
    )
  }

  assert.deepEqual(commands, ['ls-tree', 'ls-tree', 'cat-file', 'cat-file'])
  assert.throws(() => current.read('outside'))
})
test('the worktree overlay retains combined staged, unstaged and untracked edits, deletions and executable bits', () => {
  const start = tree({ a: 'one', b: 'two', c: 'three', d: 'four' })
  const overlay = applyLocalChanges(start, ['a', 'b', 'd', 'e', 'a'], (file) =>
    file === 'b'
      ? null
      : {
          mode: file === 'd' ? '100755' : '100644',
          bytes: Buffer.from(file + ' final')
        }
  )
  const state = revision({ collect: () => ({ base: start, current: overlay }) })

  assert.deepEqual(state.effective, ['a', 'b', 'd', 'e'])
  assert.equal(overlay.read('a'), 'a final')
  assert.equal(overlay.read('e'), 'e final')
  assert.equal(overlay.read('c'), 'three')
  assert.equal(overlay.entries.get('d').mode, '100755')
  assert.throws(() => overlay.read('b'))
  assert.throws(() =>
    applyLocalChanges(start, ['f'], () => ({
      mode: '120000',
      bytes: Buffer.of(1)
    }))
  )
})
test('collection rejects invalid identities and never treats a mixed candidate as an ignore-only edit', async () => {
  const bad = { ...identity(), tree: '--help' }

  assert.throws(
    () =>
      gitCandidate({
        identity: bad,

        git: () => assert.fail('spawned')
      }),
    /identity/
  )
  let calls = 0
  const state = {
    base: tree({ '.gitignore': 'old' }),
    current: tree({ 'app.ts': 'old' })
  }

  await assert.rejects(
    planSources({
      identity: identity(),

      collect() {
        calls++

        return state
      },

      load: () => {
        throw new Error('required parser')
      }
    }),
    /required parser/
  )
  assert.equal(calls, 1)
})

test('sparse cold reads stay below the Git response limit, preserve every byte and share verified objects', () => {
  const sources = [
    Buffer.from('short'),
    Buffer.from('two'),
    Buffer.from('3'),
    Buffer.from('four')
  ]
  const entries = new Map(
    sources.map((source, i) => [String(i), { oid: blobId(source) }])
  )

  entries.set('duplicate', entries.get('0'))
  const reads = []
  const sizes = []
  const seen = []
  const subject = gitSnapshot(entries, {
    batchBytes: 110,

    observe: ({ oid }) => seen.push(oid),

    git(args, input) {
      const hashes = input.trim().split('\n')
      const batch = hashes.map((id) => sources.find((b) => blobId(b) === id))

      if (args[1] === '--batch-check') {
        sizes.push(...hashes)

        return Buffer.from(
          hashes.map((id, i) => id + ' blob ' + batch[i].length + '\n').join('')
        )
      }

      assert.deepEqual(args, ['cat-file', '--batch'])
      const data = Buffer.concat(
        hashes.flatMap((id, i) => [
          Buffer.from(id + ' blob ' + batch[i].length + '\n'),
          batch[i],
          Buffer.of(10)
        ])
      )

      assert.ok(data.length <= 110, 'Unbounded Git response')
      reads.push(hashes)

      return data
    }
  })

  subject.prefetch([...entries.keys()])
  assert.equal(reads.length, 2)
  assert.deepEqual(
    sizes,
    sources.map((b) => blobId(b))
  )
  assert.deepEqual(reads.flat(), sizes)
  for (const [file, { oid }] of entries) {
    assert.equal(blobId(subject.bytes(file)), oid)
  }

  assert.deepEqual(seen, sizes)
  for (const info of [
    oid + ' missing\n',
    oid + ' tree 4\n',
    oid + ' blob 0',
    ref('other') + ' blob 4\n',
    oid + ' blob 130\n',
    oid + ' blob 0\nextra\n'
  ]) {
    assert.throws(
      () =>
        gitSnapshot(new Map([['item', { oid }]]), {
          batchBytes: 110,

          git: () => Buffer.from(info)
        }).bytes('item'),
      /Git object/
    )
  }
})

test('sparse hydration requests only absent objects in a single batch and verifies them before use', () => {
  const files = ['a', 'b', 'c']
  const entries = new Map(
    files.map((name) => [name, { oid: blobId(Buffer.from(name)) }])
  )
  const ids = [...entries.values()].map((r) => r.oid)
  const fetched = []
  const requests = []

  const git = ([, mode], body) => {
    const oids = body.trim().split('\n')

    requests.push([mode, oids])

    return Buffer.from(
      oids
        .map((oid) => {
          if (mode === '--batch-check') {
            return (
              oid +
              (oid === ids[1] || fetched.length ? ' blob 1\n' : ' missing\n')
            )
          }

          return oid + ' blob 1\n' + files[ids.indexOf(oid)] + '\n'
        })
        .join('')
    )
  }

  const snapshot = gitSnapshot(entries, {
    git,

    hydrate: (oids) => fetched.push(oids)
  })

  snapshot.prefetch(files)
  assert.deepEqual(fetched, [[ids[0], ids[2]]])
  assert.deepEqual(requests, [
    ['--batch-check', ids],
    ['--batch-check', fetched[0]],
    ['--batch', ids]
  ])
  assert.equal(snapshot.read('a'), 'a')
  fetched.length = 0
  assert.throws(
    () =>
      gitSnapshot(entries, {
        git,

        hydrate: () => undefined
      }).prefetch(files),
    /Missing Git object/
  )
})

import {
  fixtureOwner,
  verifyFixture
} from '../../ci/execution/vitest-fixture.mjs'
import { syncRecording } from '../../ci/execution/record-sync.mjs'
import { testFolder } from './worker-fixture.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'

test('only the exact open recording can be synchronized and path substitution fails', (t) => {
  const root = testFolder(t)
  const file = 'tmp/public-activity-test-abcdef/' + randomUUID() + '.jsonl'
  const target = path.join(root, file)

  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, '{}\n')
  const { dev, ino, size } = fs.statSync(target, { bigint: true })
  const request = {
    method: 'sync',
    file,
    device: String(dev),
    inode: String(ino),
    size: String(size)
  }

  assert.equal(syncRecording(request, root).event.status, 0)
  for (const edit of [
    { method: 'open' },
    { file: '../outside.jsonl' },
    { file: 'tmp/elsewhere.jsonl' },
    { device: 'wrong' },
    { inode: 'wrong' },
    { size: 'wrong' }
  ]) {
    assert.throws(() => syncRecording({ ...request, ...edit }, root))
  }

  fs.renameSync(target, target + '.saved')
  fs.symlinkSync(target + '.saved', target)
  assert.throws(() => syncRecording(request, root))
  fs.unlinkSync(target)
  fs.linkSync(target + '.saved', target)
  assert.throws(() => syncRecording(request, root))
})

test('fixture requests cannot switch tools, scripts or storage paths or lose denied events', () => {
  for (const [type, request] of [
    ['source-git', { method: 'git', args: ['status'] }],
    ['source-git', { method: 'sqlite', args: [] }],
    [
      'sqlite-interruption',
      { method: 'sqlite', args: ['-e', 'unexpected', 'file'] }
    ],
    ['record-storage', { method: 'sync', file: 'tmp/other/file.jsonl' }],
    ['room-storage', { method: 'sync', file: '../room.events' }],
    [undefined, { method: 'sync' }]
  ]) {
    const owner = fixtureOwner(type)

    assert.throws(() => owner.perform(request))
    assert.deepEqual(owner.events, [])
  }

  const proof = {
    pid: 19,
    child: 20,
    denied: [],
    events: [{ action: 'sqlite', pid: 21, status: 0 }]
  }

  verifyFixture('sqlite-interruption', proof, 19, 20)
  for (const changes of [
    { child: 19 },
    { denied: ['exec'] },
    { events: [] },
    { events: [...proof.events, ...proof.events] },
    { events: [{ ...proof.events[0], status: 1 }] },
    { events: [{ ...proof.events[0], pid: 20 }] }
  ]) {
    assert.throws(() =>
      verifyFixture('sqlite-interruption', { ...proof, ...changes }, 19, 20)
    )
  }

  assert.throws(() =>
    verifyFixture(
      'room-storage',
      { ...proof, events: [{ action: 'file' }] },
      19,
      20
    )
  )
  assert.throws(() => verifyFixture(undefined, proof, 19, 20))
})

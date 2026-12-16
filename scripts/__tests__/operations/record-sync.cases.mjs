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

import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readdirSync, writeSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { transport, verifiedArtifact } from '../../ci/hosted/github.mjs'
import { testFolder } from './worker-fixture.mjs'

const asset = (id) => ({
  id,
  name: 'part-' + id,
  digest: 'sha256:' + createHash('sha256').update(String(id)).digest('hex'),
  size_in_bytes: String(id).length
})

test('transport coalesces immutable bytes, bounds live downloads and cleans failed transfers', async (t) => {
  const dir = testFolder(t)
  const calls = []
  let active = 0
  let peak = 0
  const remote = transport(
    dir,
    { GITHUB_REPOSITORY: 'sample/project', GH_TOKEN: 'fixture', PATH: dir },
    async (id, fd) => {
      active++
      peak = Math.max(peak, active)
      calls.push(id)
      await Promise.resolve()
      active--
      writeSync(fd, id === 5 ? '0' : String(id))
      if (id === 4) {
        throw new Error('interrupted')
      }
    }
  )
  const batch = [1, 2, 3, 4, 5, 6, 1, 3].map(asset)

  await Promise.all([remote.stage(batch), remote.stage(batch)])
  assert.deepEqual(calls, [1, 2, 3, 4, 5, 6])
  assert.equal(active, 0)
  assert.equal(peak, 3)
  assert.equal(remote.metrics.downloadBytes, 4)
  assert.equal(remote.metrics.downloads, 4)
  const root = path.join(dir, 'downloads')

  assert.deepEqual(readdirSync(root).sort(), [
    '1.zip',
    '2.zip',
    '3.zip',
    '6.zip'
  ])
  assert.equal(existsSync(path.join(root, '4.zip')), false)
  await assert.rejects(
    remote.stage([{ ...asset(1), digest: asset(3).digest }]),
    /identity/
  )
})

test('only confirmed missing or expired artifacts are unavailable', () => {
  const run = {
    id: 1,
    head_sha: 'a',
    repository: { id: 1 },
    head_repository: { id: 1 }
  }

  const missing = (error) => error.name === 'ArtifactUnavailable'

  assert.throws(() => verifiedArtifact(run, [], 'part-1'), missing)
  const file = {
    ...asset(1),
    expired: true,
    workflow_run: {
      id: 1,
      head_sha: 'a',
      repository_id: 1,
      head_repository_id: 1
    }
  }

  assert.throws(() => verifiedArtifact(run, [file], file.name), missing)
  for (const files of [
    [file, file],
    [{ ...file, workflow_run: { ...file.workflow_run, id: 2 } }]
  ]) {
    assert.throws(
      () => verifiedArtifact(run, files, file.name),
      (error) => !missing(error)
    )
  }
})

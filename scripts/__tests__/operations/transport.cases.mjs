import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readdirSync, writeFileSync, writeSync } from 'node:fs'
import { ArtifactUnavailable } from '../../ci/hosted/transfers.mjs'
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

test('staged and on-demand CLI reads discard partial archives and classify only confirmed loss', async (t) => {
  const run = {
    id: 2,
    head_sha: 'abc',
    repository: { id: 3 },
    head_repository: { id: 3 }
  }
  const item = {
    ...asset(7),
    expired: false,
    workflow_run: {
      id: run.id,
      head_sha: run.head_sha,
      repository_id: 3,
      head_repository_id: 3
    }
  }
  const listing = JSON.stringify({ total_count: 1, artifacts: [item] })

  for (const stage of [false, true]) {
    for (const status of [404, 410, 403, 500, 0, 200]) {
      const dir = testFolder(t)
      const tool = [
        '#!/bin/sh',
        'case "$2" in',
        "  */runs/2/artifacts\\?*) echo '" + listing + "' ;;",
        '  */artifacts/7/zip)',
        status === 200 ? '    printf 7' : '    printf x',
        status && status !== 200
          ? '    echo "gh: unavailable (HTTP ' + status + ')" >&2; exit 1 ;;'
          : '    exit 0 ;;',
        '  *) exit 2 ;;',
        'esac'
      ].join('\n')

      writeFileSync(path.join(dir, 'gh'), tool, { mode: 0o755 })
      const remote = transport(dir, {
        GITHUB_REPOSITORY: 'sample/project',
        GH_TOKEN: 'fixture',
        PATH: dir
      })
      const listed = remote.entry(run, item.name)

      if (stage) {
        await remote.stage([listed])
      }

      if (status === 200) {
        const dest = path.join(dir, 'member')

        // The outer digest matches the listed bytes, but those bytes do
        // not form a ZIP. The real extractor must reject and remove its output.
        assert.throws(
          () => remote.file(run, item.name, 'data.gz', dest),
          (error) => error.status > 0 && error.message.includes('unzip')
        )
        assert.equal(existsSync(dest), false)
        assert.equal(remote.metrics.downloads, 1)
        assert.equal(remote.metrics.downloadBytes, 1)
        assert.equal(remote.metrics.requests, 2)
        continue
      }

      const missing = status === 404 || status === 410

      assert.throws(
        () => remote.file(run, item.name, 'data.gz'),
        (error) => error instanceof ArtifactUnavailable === missing
      )
      assert.deepEqual(readdirSync(path.join(dir, 'downloads')), [])
      assert.equal(remote.metrics.downloads, 0)
      assert.equal(remote.metrics.downloadBytes, 0)
      assert.equal(remote.metrics.requests, 2)
    }
  }
})

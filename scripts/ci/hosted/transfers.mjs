import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import { prepareBatch } from './preparation.mjs'

export class ArtifactUnavailable extends Error {
  name = 'ArtifactUnavailable'
}

export function optionalInput(open) {
  try {
    return open()
  } catch (error) {
    if (!(error instanceof ArtifactUnavailable)) {
      throw error
    }

    return undefined
  }
}

export function downloadArtifact(repo, cli, id, fd) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'gh',
      ['api', 'repos/' + repo + '/actions/artifacts/' + id + '/zip'],
      { env: cli, stdio: ['ignore', fd, 'pipe'] }
    )
    let message = ''

    child.stderr.on('data', (part) => {
      message = (message + part).slice(-512)
    })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) {
        resolve()
      } else if (code === 1 && /\(HTTP (?:404|410)\)\s*$/.test(message)) {
        reject(new ArtifactUnavailable('Removed artifact - ' + id))
      } else {
        reject(new Error('Artifact download failed - ' + id))
      }
    })
  })
}

// One queue per job. All consumers see the same checked bytes or the same
// failure. A second stage cannot race an in-flight exclusive download.
export function transfers(root, metrics, verify, fetchAsset) {
  const pending = new Map()
  let tail = Promise.resolve()

  async function download(asset) {
    const zip = path.join(root, asset.id + '.zip')
    const fd = fs.openSync(zip, 'wx', 0o600)
    const start = performance.now()

    try {
      metrics.requests++
      await fetchAsset(asset.id, fd)
      verify(zip, asset)
      metrics.downloads++
      metrics.downloadMs += Math.round(performance.now() - start)
      metrics.downloadBytes += asset.size_in_bytes
    } catch (error) {
      fs.rmSync(zip, { force: true })
      throw error
    } finally {
      fs.closeSync(fd)
    }
  }

  function stage(assets) {
    tail = tail.then(async () => {
      const batch = new Map()

      for (const asset of assets) {
        assert.ok(Number.isSafeInteger(asset.id) && asset.id > 0)
        const prior = pending.get(asset.id)?.asset ?? batch.get(asset.id)

        if (prior) {
          assert.ok(
            prior.digest === asset.digest &&
              prior.size_in_bytes === asset.size_in_bytes,
            'Changed artifact identity'
          )
        } else {
          batch.set(asset.id, { ...asset })
        }
      }

      const rows = await prepareBatch(
        batch.keys(),
        (id) => download(batch.get(id)),
        3
      )

      for (const [id, result] of rows) {
        pending.set(id, { asset: batch.get(id), result })
      }
    })

    return tail
  }

  return {
    stage,

    check: (id) => pending.get(id)?.result()
  }
}

import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { digest, isDigest } from '../planning/identity.mjs'
import { blobId } from '../planning/trees.mjs'
import { packTree, openTree } from './archives.mjs'
import { gzipSync, gunzipSync } from 'node:zlib'

function payload(attempt, group) {
  assert.match(group, /^g(?:0|[1-9]\d{0,2})$/)

  return 'source-assets-' + attempt + '-' + group
}

export function resources(documents, remote) {
  const cache = new Map()
  const available = new Set()
  const objects = new Map()

  for (const { run, doc } of documents) {
    const proofs = new Map(
      doc.record.outcomes
        .filter((row) => row.original)
        .map((row) => [row.key, row.digest])
    )

    for (const resource of doc.materials) {
      const { group, key, kind } = resource

      assert.ok(isDigest(key))
      const name = payload(run.run_attempt, group)

      try {
        remote.entry(run, name)
      } catch {
        continue
      }

      const item = {
        ...resource,
        run: run.id,
        attempt: run.run_attempt,
        head: run.head_sha,
        name
      }

      if (kind === 'objects') {
        for (const oid of resource.oids) {
          if (!objects.has(oid)) {
            objects.set(oid, item)
          }
        }
      } else if (!cache.has(key)) {
        if (kind === 'build') {
          const proof = proofs.get(key)

          if (!proof) {
            continue
          }

          item.proof = proof
        }

        cache.set(key, item)
        available.add(item)
      }
    }
  }

  return {
    archive(item) {
      const row = cache.get(item.key)

      return row?.kind === 'build' && row.proof === item.proof.digest
        ? row
        : null
    },

    verifyArchive: (entry) => available.has(entry),

    select(plan) {
      const result = {}

      for (const row of plan.resources) {
        if (row.kind === 'checkout') {
          const byKey = new Map()

          for (const { oid } of Object.values(row.entries)) {
            const match = objects.get(oid)

            if (!match) {
              continue
            }

            if (!byKey.has(match)) {
              byKey.set(match, new Set())
            }

            byKey.get(match).add(oid)
          }

          for (const [item, oids] of byKey) {
            result[item.key] = { ...item, oids: [...oids] }
          }
        } else {
          const entry = cache.get(row.key)

          if (
            entry &&
            (row.kind === 'build' || digest(row) === entry.identity)
          ) {
            result[row.key] = entry
          }
        }
      }

      return result
    }
  }
}

export function workerAssets(dir, group, selected, remote) {
  const root = path.join(dir, 'assets')
  const saved = []
  const trusted = new WeakSet()
  const sources = new Map()
  const fresh = new Map()
  const loaded = new Set()

  fs.mkdirSync(root)

  const from = (entry) => {
    const run = remote.api('actions/runs/' + entry.run)

    assert.equal(run.id, entry.run)
    assert.equal(run.head_sha, entry.head)
    assert.equal(run.run_attempt, entry.attempt)
    assert.equal(run.conclusion, 'success')
    assert.equal(run.path, '.github/workflows/main.yml')
    assert.equal(run.head_repository.full_name, run.repository.full_name)
    assert.equal(entry.name, payload(entry.attempt, entry.group))

    return run
  }

  for (const entry of Object.values(selected)) {
    if (entry.kind === 'objects') {
      for (const oid of entry.oids) {
        sources.set(oid, entry)
      }
    }
  }

  function save({ path: src, ...record }) {
    assert.ok(isDigest(record.key))
    const checksum = packTree(src, path.join(root, record.key + '.zip'))

    saved.push({
      ...record,
      kind: record.id ? 'build' : 'installation',
      group,
      checksum
    })
  }

  function restore(row) {
    const entry = selected[row.key]

    if (!entry) {
      return null
    }

    const { key, checksum, bytes, members, digest: hash } = entry

    assert.equal(key, row.key)
    assert.ok(isDigest(key) && isDigest(hash) && isDigest(checksum))
    if (row.kind === 'build') {
      assert.deepEqual(row, entry)
    } else {
      assert.equal(entry.identity, digest(row))
    }

    const zip = path.join(dir, key + '.zip')
    const folder = path.resolve(dir, key)

    remote.file(from(entry), entry.name, key + '.zip', zip)
    openTree(zip, folder, checksum, { bytes, members, digest: hash })
    fs.rmSync(zip)
    const item = { ...entry, path: folder }

    trusted.add(item)

    return item
  }

  const store = {
    save,
    restore,

    authenticate: (item) => trusted.has(item)
  }
  const objects = {
    has: (oid) => sources.has(oid),

    get(oid) {
      const entry = sources.get(oid)

      if (!entry) {
        return null
      }

      if (Buffer.isBuffer(entry)) {
        return entry
      }

      if (!loaded.has(entry.key)) {
        const data = gunzipSync(
          remote.file(from(entry), entry.name, entry.key + '.gz'),
          { maxOutputLength: 512 * 1024 * 1024 }
        )
        const decoded = JSON.parse(data)

        assert.equal(digest(decoded), entry.key)
        for (const id of entry.oids) {
          const bytes = Buffer.from(decoded[id], 'base64')

          assert.equal(blobId(bytes, id.length), id)
          sources.set(id, bytes)
        }

        loaded.add(entry.key)
      }

      return sources.get(oid)
    },

    put: (oid, bytes) => fresh.set(oid, bytes.toString('base64'))
  }

  function finish() {
    if (fresh.size) {
      const body = Object.fromEntries(fresh)
      const key = digest(body)

      fs.writeFileSync(
        path.join(root, key + '.gz'),
        gzipSync(JSON.stringify(body)),
        { flag: 'wx' }
      )
      saved.push({ key, kind: 'objects', group, oids: [...fresh.keys()] })
    }

    return saved
  }

  return { builds: store, installations: store, objects, finish }
}

export function verifyMaterials(groups) {
  const rows = []
  const keys = new Set()

  for (const group of groups) {
    const install = group.effects.filter((x) => x.action === 'install')
    const objects = [
      ...new Set(
        group.objects.filter((o) => o.source === 'fetch').map((o) => o.oid)
      )
    ].sort()
    const builds = group.reports.filter(
      (r) => r.id.startsWith('build:') && r.observed.output
    )
    const expected = new Map([
      ...install.map((entry) => [entry.key, entry]),
      ...builds.map((row) => [row.key, row.observed.output])
    ])
    let found = false

    for (const item of group.materials) {
      assert.equal(item.group, group.id)
      assert.ok(isDigest(item.key))
      if (item.kind === 'objects') {
        assert.ok(objects.length && !found)
        assert.deepEqual([...item.oids].sort(), objects)
        found = true
      } else {
        assert.ok(!keys.has(item.key))
        keys.add(item.key)
        const summary = expected.get(item.key)

        for (const field of ['digest', 'bytes', 'members']) {
          assert.equal(item[field], summary[field])
        }

        assert.ok(isDigest(item.checksum))
        assert.equal(
          item.kind,
          summary.action === 'install' ? 'installation' : 'build'
        )
        expected.delete(item.key)
      }

      rows.push(item)
    }

    assert.equal(found, objects.length > 0)
    assert.equal(expected.size, 0)
  }

  return rows
}

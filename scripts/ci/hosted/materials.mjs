import { producerRoutes } from './preparation.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { digest, isDigest } from '../planning/identity.mjs'
import { blobId } from '../planning/trees.mjs'
import { packTree, openTree } from './archives.mjs'
import { gzipSync, gunzipSync } from 'node:zlib'

const bulkSize = 1024 * 1024
export const buckets = [
  'objects',
  'bulk',
  'products',
  'large-products',
  'assets',
  'standalone',
  'builders'
]

// Keep a single tool available to future direct consumers without also
// transferring every workspace installation that used it as a builder.
export function prerequisiteTools(plan, id) {
  const group = plan.groups.find((g) => g.id === id)
  const prepare = new Set(plan.prepare)
  const direct = new Set()
  const builders = new Set()

  for (const name of group.operations) {
    const target = prepare.has(name) ? builders : direct

    for (const key of plan.operations[name].tools) {
      target.add(key)
    }
  }

  for (const key of direct) {
    builders.delete(key)
  }

  const partitions = new Map()

  for (const resource of plan.resources) {
    if (builders.has(resource.key)) {
      const count = Object.keys(resource.project.dependencies).length

      partitions.set(resource.key, count === 1 ? 'standalone' : 'builders')
    }
  }

  assert.equal(partitions.size, builders.size)

  return partitions
}

export function bucket(item) {
  if (item.kind === 'objects') {
    return item.bulk ? 'bulk' : 'objects'
  }

  assert.ok(['installation', 'build'].includes(item.kind))

  if (item.kind === 'build') {
    return item.bytes >= 8 * bulkSize ? 'large-products' : 'products'
  }

  if (item.buildOnly) {
    return item.standalone ? 'standalone' : 'builders'
  }

  return 'assets'
}

export function payload(attempt, group, item) {
  assert.match(group, /^g(?:0|[1-9]\d{0,2})$/)

  return 'source-' + bucket(item) + '-' + attempt + '-' + group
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
      const name = payload(run.run_attempt, group, resource)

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

export function workerAssets(
  dir,
  group,
  selected,
  remote,
  { objectBytes = 8 * 1024 * 1024, builders = new Map() } = {}
) {
  assert.ok(
    Number.isSafeInteger(objectBytes) &&
      objectBytes > 0 &&
      objectBytes <= 96 * 1024 * 1024
  )

  const saved = []
  const trusted = new WeakSet()
  const sources = new Map()
  const fresh = new Map()
  let size = 0
  const loaded = new Set()

  function destination(item, extension) {
    const root = path.join(dir, bucket(item))

    fs.mkdirSync(root, { recursive: true })

    return path.join(root, item.key + extension)
  }

  const origins = new Map()

  const from = (entry) => {
    if (!origins.has(entry.run)) {
      origins.set(entry.run, remote.api('actions/runs/' + entry.run))
    }

    const run = origins.get(entry.run)

    if (entry.repo) {
      assert.equal(run.repository.full_name, entry.repo)
      assert.equal(run.status, 'completed')
      assert.equal(run.event, 'pull_request')
    }

    assert.equal(run.id, entry.run)
    assert.equal(run.head_sha, entry.head)
    assert.equal(run.run_attempt, entry.attempt)
    assert.equal(run.conclusion, 'success')
    assert.equal(run.path, '.github/workflows/main.yml')
    assert.equal(run.head_repository.full_name, run.repository.full_name)
    assert.equal(entry.name, payload(entry.attempt, entry.group, entry))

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
    const kind = record.id ? 'build' : 'installation'
    const item = { ...record, kind, group }

    if (kind === 'installation' && builders.has(item.key)) {
      item.buildOnly = true
      if (builders.get(item.key) === 'standalone') {
        item.standalone = true
      }
    }

    const checksum = packTree(src, destination(item, '.zip'))

    saved.push({ ...item, checksum })
  }

  function restore(row, parent = dir) {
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
    const container = path.resolve(parent, key)
    // Node resolves transitive imports from the real node_modules directory.
    // A symlink at the consumer alone cannot restore that search path.
    const folder =
      row.kind === 'build' ? container : path.join(container, 'node_modules')

    // An optional main miss must leave an empty destination for a real
    // installation. Never delete a destination owned by another operation.
    assert.ok(!fs.existsSync(zip) && !fs.existsSync(container))
    if (row.kind !== 'build') {
      fs.mkdirSync(container)
    }

    try {
      remote.file(from(entry), entry.name, key + '.zip', zip)
      openTree(zip, folder, checksum, { bytes, members, digest: hash })
    } catch (error) {
      if (row.kind !== 'build') {
        fs.rmdirSync(container)
      }

      if (!entry.repo) {
        throw error
      }

      return null
    } finally {
      fs.rmSync(zip, { force: true })
    }

    const item = { ...entry, path: folder }

    trusted.add(item)

    return item
  }

  const store = {
    available: (key) => selected[key]?.kind === 'installation',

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

    put(oid, bytes) {
      const large = bytes.length >= bulkSize

      if (fresh.size && (large || size + bytes.length > objectBytes)) {
        flush()
      }

      assert.ok(Buffer.isBuffer(bytes) && bytes.length <= 96 * 1024 * 1024)
      fresh.set(oid, bytes.toString('base64'))
      size += bytes.length
      if (large) {
        flush(true)
      }
    }
  }

  // Keep each serialization bounded even when the complete inventory
  // exceeds the JavaScript string limit. A large blob owns its own member.
  function flush(bulk = false) {
    if (fresh.size) {
      const body = Object.fromEntries(fresh)
      const key = digest(body)

      const item = {
        key,
        kind: 'objects',
        group,
        bulk,
        oids: [...fresh.keys()]
      }

      fs.writeFileSync(
        destination(item, '.gz'),
        gzipSync(JSON.stringify(body)),
        { flag: 'wx' }
      )
      saved.push(item)
      fresh.clear()
      size = 0
    }
  }

  function finish() {
    flush()

    return saved
  }

  async function prepare(keys) {
    const entries = [...new Set(keys)]
      .map((key) => selected[key])
      .filter(Boolean)

    if (!entries.length) {
      return
    }

    await remote.prime(
      producerRoutes(entries.map((e) => e.run).filter((id) => !origins.has(id)))
    )
    const assets = []

    for (const entry of entries) {
      try {
        assets.push(remote.entry(from(entry), entry.name))
      } catch (error) {
        if (!entry.repo) {
          throw error
        }
        // Optional main material will take the ordinary checked miss path.
      }
    }

    await remote.stage(assets)
  }

  return { builds: store, installations: store, objects, finish, prepare }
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
    const large = new Set(
      group.objects.filter((o) => o.bytes >= bulkSize).map((o) => o.oid)
    )
    const unresolved = new Set(objects)
    const parts = new Set()

    for (const item of group.materials) {
      assert.equal(item.group, group.id)
      assert.ok(isDigest(item.key))
      if (item.kind === 'objects') {
        assert.ok(
          !parts.has(item.key) && Array.isArray(item.oids) && item.oids.length
        )
        parts.add(item.key)
        for (const oid of item.oids) {
          assert.equal(item.bulk, large.has(oid))
          assert.ok(
            unresolved.delete(oid),
            'Repeated or unexpected source object'
          )
        }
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

    assert.equal(unresolved.size, 0, 'Missing source objects')
    assert.equal(expected.size, 0)
  }

  return rows
}

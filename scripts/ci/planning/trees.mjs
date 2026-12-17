import { TextDecoder } from 'node:util'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { validateCandidate } from './identity.mjs'
import { safePath } from './paths.mjs'

const decode = (data) =>
  new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)

export const gitBytes = (args, input) =>
  execFileSync('git', ['--no-replace-objects', ...args], {
    input,
    ...(args[1] === '--batch-check'
      ? { env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } }
      : {}),
    maxBuffer: 128 * 1024 * 1024
  })

export const blobId = (bytes, width = 40) =>
  createHash(width === 40 ? 'sha1' : 'sha256')
    .update('blob ' + bytes.length + '\0')
    .update(bytes)
    .digest('hex')

function lines(data) {
  const text = decode(data)

  if (text === '') {
    return []
  }

  if (!text.endsWith('\0')) {
    throw new Error('Truncated path inventory')
  }

  return text.slice(0, -1).split('\0')
}

export function parseTree(data) {
  const entries = new Map()

  for (const entry of lines(data)) {
    const parts =
      /^(100644|100755) blob ([a-f0-9]{40}(?:[a-f0-9]{24})?)\t(.+)$/.exec(entry)

    if (!parts || !safePath(parts[3]) || entries.has(parts[3])) {
      throw new Error('Unusable tree entry - ' + entry)
    }

    entries.set(parts[3], { mode: parts[1], oid: parts[2] })
  }

  if (!entries.size) {
    throw new Error('Empty source tree')
  }

  return entries
}

export function readBatch(data, oids) {
  const contents = new Map()
  let offset = 0

  for (const oid of oids) {
    const end = data.indexOf(10, offset)

    if (end < 0) {
      throw new Error('Truncated Git response')
    }

    const header = decode(data.subarray(offset, end)).split(' ')
    const size = Number(header[2])

    if (
      header.length !== 3 ||
      header[0] !== oid ||
      header[1] !== 'blob' ||
      !Number.isSafeInteger(size) ||
      size < 0
    ) {
      throw new Error('Unavailable source object - ' + oid)
    }

    offset = end + 1 + size
    const bytes = data.subarray(end + 1, offset)

    if (data[offset++] !== 10 || blobId(bytes, oid.length) !== oid) {
      throw new Error('Corrupt source object - ' + oid)
    }

    contents.set(oid, bytes)
  }

  if (offset !== data.length) {
    throw new Error('Unexpected source objects')
  }

  return contents
}

// Size responses include the exact header used by --batch. Reserve a
// trailing newline for the payload as well, including zero-length blobs.
function objectBatches(wanted, git, hydrate, limit) {
  const sizes = new Map()

  function probe(oids, missing) {
    const reply = git(['cat-file', '--batch-check'], oids.join('\n') + '\n')
    const lines = decode(reply).split('\n')

    if (lines.pop() !== '' || lines.length !== oids.length) {
      throw Error('Incomplete Git object sizes')
    }

    for (const [i, oid] of oids.entries()) {
      const line = lines[i]

      if (line === oid + ' missing') {
        if (!missing || !hydrate) {
          throw Error('Missing Git object - ' + oid)
        }

        missing.push(oid)
        continue
      }

      const [key, type, count] = line.split(' ')
      const bytes = Number(count) + line.length + 2

      if (
        key !== oid ||
        type !== 'blob' ||
        !/^\d+$/.test(count) ||
        line !== oid + ' blob ' + count ||
        !Number.isSafeInteger(bytes) ||
        bytes > limit
      ) {
        throw Error('Invalid Git object size - ' + oid)
      }

      sizes.set(oid, bytes)
    }
  }

  const missing = []

  probe(wanted, missing)
  if (missing.length) {
    hydrate(missing)
    probe(missing)
  }

  const groups = []
  let size = 0

  for (const oid of wanted) {
    const next = sizes.get(oid)

    if (!groups.length || size + next > limit) {
      groups.push([])
      size = 0
    }

    groups.at(-1).push(oid)
    size += next
  }

  return groups
}

export function gitSnapshot(
  entries,
  {
    git = gitBytes,
    cache = new Map(),
    observe,
    hydrate,
    batchBytes = 96 * 1024 * 1024
  } = {}
) {
  function lookup(file) {
    const item = entries.get(file)

    if (!item) {
      throw new Error('Missing source input - ' + file)
    }

    return item.oid
  }

  function prefetch(files) {
    const wanted = [...new Set(files.map(lookup))].filter(
      (oid) => !cache.has(oid)
    )

    if (!wanted.length) {
      return
    }

    for (const batch of objectBatches(wanted, git, hydrate, batchBytes)) {
      const raw = git(['cat-file', '--batch'], batch.join('\n') + '\n')

      for (const [oid, bytes] of readBatch(raw, batch)) {
        observe?.({ oid, bytes: bytes.length })
        cache.set(oid, bytes)
      }
    }
  }

  function bytes(file) {
    prefetch([file])

    return cache.get(lookup(file))
  }

  return {
    entries,
    prefetch,
    bytes,

    read: (file) => decode(bytes(file))
  }
}

function local(file) {
  const stat = lstatSync(file, { throwIfNoEntry: false })

  if (!stat || stat.isDirectory()) {
    return null
  }

  if (!stat.isFile() || realpathSync(file) !== resolve(file)) {
    throw new Error('Unsupported local input - ' + file)
  }

  return {
    mode: stat.mode & 0o111 ? '100755' : '100644',
    bytes: readFileSync(file)
  }
}

export function applyLocalChanges(start, names, load = local) {
  const entries = new Map(start.entries)
  const width = entries.values().next().value.oid.length
  const changed = new Map()

  for (const file of new Set(names)) {
    if (!safePath(file)) {
      throw new Error('Invalid worktree path - ' + file)
    }

    const row = load(file)

    if (!row) {
      entries.delete(file)
      continue
    }

    if (!['100644', '100755'].includes(row.mode)) {
      throw new Error('Unsupported file type - ' + file)
    }

    changed.set(file, row.bytes)
    entries.set(file, {
      mode: row.mode,
      oid: blobId(row.bytes, width),
      size: row.bytes.length
    })
  }

  function read(file) {
    if (!entries.has(file)) {
      throw new Error('Absent worktree input - ' + file)
    }

    return changed.has(file) ? decode(changed.get(file)) : start.read(file)
  }

  return {
    entries,
    read,

    bytes(file) {
      if (!entries.has(file)) {
        throw new Error('Absent worktree input - ' + file)
      }

      return changed.get(file) ?? start.bytes(file)
    },

    prefetch: (files) =>
      start.prefetch?.(files.filter((file) => !changed.has(file)))
  }
}

export function gitCandidate({
  identity,
  git = gitBytes,
  observe,
  hydrate,
  worktree = false
}) {
  validateCandidate(identity)
  if (worktree && identity.event !== 'local') {
    throw new Error('Local overlay is not hosted evidence')
  }

  const cache = new Map()
  let collected = false

  function snapshot(revision) {
    const entries = parseTree(git(['ls-tree', '-rz', '--full-tree', revision]))

    return gitSnapshot(entries, { git, cache, observe, hydrate })
  }

  return () => {
    if (collected) {
      throw new Error('Candidate was already collected')
    }

    collected = true
    const base = snapshot(identity.base)
    const current = snapshot(identity.tree)

    if (!worktree) {
      return { base, current }
    }

    const names = [
      ...lines(
        git([
          'diff',
          '--name-only',
          '-z',
          '--no-renames',
          '--no-ext-diff',
          identity.tree,
          '--'
        ])
      ),
      ...lines(git(['ls-files', '--others', '--exclude-standard', '-z']))
    ]

    return { base, current: applyLocalChanges(current, names) }
  }
}

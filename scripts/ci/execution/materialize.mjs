import { digest } from '../planning/identity.mjs'
import { moduleManifest, bundleView } from '../operations/module-manifest.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { safePath } from '../planning/paths.mjs'
import { blobId } from '../planning/trees.mjs'
import { dedicatedSource } from '../operations/boundary.mjs'
import { clock } from './timings.mjs'

function admissible(file) {
  assert.ok(
    safePath(file) &&
      !dedicatedSource(file) &&
      !/(?:^|\/)\.gitignore$/.test(file) &&
      !/[*,]/.test(file),
    'Invalid material - ' + file
  )
}

export function snapshotReader(entries, read) {
  const objects = new Map()
  const fetched = []

  function bytes(file) {
    admissible(file)
    const row = entries[file]

    assert.ok(
      row &&
        ['100644', '100755'].includes(row.mode) &&
        /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(row.oid),
      'Missing object - ' + file
    )
    if (!objects.has(row.oid)) {
      const data = read(file)

      assert.ok(Buffer.isBuffer(data))
      assert.equal(
        blobId(data, row.oid.length),
        row.oid,
        'Wrong content - ' + file
      )
      if (row.size !== undefined) {
        assert.equal(data.length, row.size)
      }

      objects.set(row.oid, data)
      fetched.push({ file, oid: row.oid, bytes: data.length })
    }

    return objects.get(row.oid)
  }

  return { bytes, entries, fetched }
}

// Separate filesystem per contract. Only the temporary output directories
// survive as writable targets under the child permission policy.
export function isolatedTree({ op, source, parent, phases }, execute) {
  // Bundlers embed paths relative to the task in maps and asset names.
  // Reserve the directory exclusively, never reopen a previous execution.
  const cwd =
    op.runner === 'build'
      ? path.join(parent, 'build-' + digest(op.id))
      : fs.mkdtempSync(path.join(parent, 'task-'))

  if (op.runner === 'build') {
    fs.mkdirSync(cwd)
  }

  const cleanup = () => {
    const start = clock()

    fs.rmSync(cwd, { recursive: true, force: true })
    if (phases) {
      phases.cleanupMs = clock() - start
    }
  }

  let result

  try {
    const writable = (op.scratch ?? []).map((dir) => {
      admissible(dir)
      assert.ok(
        dir === 'tmp' ||
          (op.owner && dir === op.owner + '/tmp') ||
          dir === 'apps/asyra-whiteboard/.local/test-rooms' ||
          dir ===
            'apps/asyra-design/server/__tests__/.document-backend-reset-store' ||
          dir.endsWith('/.artifacts/consumer-tests') ||
          dir === 'apps/asyra-fieldscope/.artifacts/supervisor-tests' ||
          dir ===
            'apps/asyra-fieldscope/.artifacts/profile-group-runner-tests' ||
          dir === 'apps/asyra-sim/.artifacts/server-tests'
      )
      const target = path.join(cwd, dir)

      fs.mkdirSync(target, { recursive: true })

      return target
    })
    const files = new Set(op.inputs)
    const directories = new Set([cwd])

    // Only this synchronous materialization owns the private tree until execute.
    function ensureDirectory(dir) {
      if (!directories.has(dir)) {
        fs.mkdirSync(dir, { recursive: true })
        directories.add(dir)
      }
    }

    // A listing is a signed snapshot of immediate names, not a grant to
    // read the contents. Readers reject attempts to open name-only entries.
    const member = (name, dir) => {
      admissible(name)
      const target = path.join(cwd, name)

      assert.ok(
        !writable.some(
          (root) => target === root || target.startsWith(root + '/')
        )
      )
      if (dir) {
        ensureDirectory(target)
      } else if (!files.has(name)) {
        ensureDirectory(path.dirname(target))
        if (!fs.existsSync(target)) {
          fs.writeFileSync(target, '', { flag: 'wx', mode: 0 })
        }

        assert.ok(fs.statSync(target).isFile())
      }
    }

    for (const name of op.presence ?? []) {
      member(name, op.folders?.includes(name))
    }

    for (const listing of op.directories ?? []) {
      if (listing.path !== '.') {
        member(listing.path, true)
      }

      for (const value of listing.members) {
        const leaf = value.replace(/\/$/, '')

        assert.ok(
          leaf && !leaf.includes('/') && safePath(leaf),
          'Invalid member'
        )
        member(path.join(listing.path, leaf), value.endsWith('/'))
      }
    }

    for (const file of files) {
      admissible(file)
      const output = path.join(cwd, file)

      assert.ok(
        !writable.some((dir) => output === dir || output.startsWith(dir + '/'))
      )
      ensureDirectory(path.dirname(output))
      const bytes = source.bytes(file)

      // cpSync propagates the source mode to generated files. For Node-only
      // template copies preserve checkout modes. Their parent and CLI both
      // deny writes to the input directory through the permission model.
      const template =
        op.runner === 'node' && /^create-app\/[\w-]+\/template\//.test(file)

      fs.writeFileSync(
        output,
        op.moduleManifests?.includes(file)
          ? moduleManifest(bytes, bundleView(op))
          : bytes,
        {
          flag: 'wx',
          mode:
            (source.entries[file].mode === '100755' ? 0o555 : 0o444) |
            (template ? 0o200 : 0)
        }
      )
    }

    const env = {}

    if (op.fixtureLinks?.length) {
      assert.equal(writable.length, 1)
      const folder = fs.mkdtempSync(path.join(writable[0], 'links-'))

      for (const entry of op.fixtureLinks) {
        if (entry?.sibling) {
          const name = entry.sibling

          admissible(name)
          assert.equal(path.basename(name), name)
          const dir = path.join(folder, 'sibling')

          fs.mkdirSync(dir, { recursive: true })
          fs.symlinkSync(name, path.join(dir, name))
          continue
        }

        const sibling = typeof entry !== 'string'
        const name = sibling ? entry?.parent : entry

        admissible(name)
        const levels = sibling ? (entry.levels ?? 1) : 0

        assert.ok(
          !sibling ||
            (Number.isSafeInteger(levels) && levels > 0 && levels <= 16),
          'Invalid material depth'
        )
        const base = path.join(folder, 'level/'.repeat(Math.max(0, levels - 1)))

        fs.mkdirSync(base, { recursive: true })
        const target = '../'.repeat(levels) + name

        assert.ok(path.resolve(base, target).startsWith(writable[0] + '/'))
        fs.symlinkSync(target, path.join(base, path.basename(name)))
      }

      env.TEST_LINK_DIRECTORY = folder
    }

    result = execute({ cwd, writable, env })

    return result instanceof Promise ? result.finally(cleanup) : result
  } finally {
    if (!(result instanceof Promise)) {
      cleanup()
    }
  }
}

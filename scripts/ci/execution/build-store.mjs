import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { inventoryTree } from './artifacts.mjs'
import { isDigest } from '../planning/identity.mjs'
import { sourceExports } from '../../workspace-catalog.mjs'
import { safePath } from '../planning/paths.mjs'

export function buildStore({ save, restore: load, authenticate } = {}) {
  const products = new Map()
  const effects = []

  function check(id) {
    assert.ok(!products.has(id), 'Duplicate build - ' + id)
    assert.ok(id.startsWith('build:') && safePath(id.slice(6)))
  }

  function finish(item, folder, verify) {
    const {
      key,
      operation: { id, owner, outputs, server }
    } = item

    check(id)
    if (server) {
      assert.match(server, /^[a-z][a-z0-9-]+$/)
      assert.equal(id, 'build:' + owner + '/dist/' + server)
      assert.deepEqual(outputs, [id.slice(6) + '/' + server + '.js'])
    } else {
      assert.equal(id, 'build:' + owner)
      assert.deepEqual(outputs, [owner + '/dist'])
    }

    assert.ok(isDigest(key))
    const summary = inventoryTree(folder)
    const product = Object.freeze({ id, key, path: folder, ...summary })

    verify(summary)
    products.set(id, product)
    save?.(product)

    return summary
  }

  function restore(id, record, optional = false) {
    check(id)
    assert.ok(
      record.kind === 'build' &&
        [record.digest, record.proof, record.key].every(isDigest)
    )
    const product = load(record)

    if (optional && product === null) {
      return null
    }

    assert.ok(
      authenticate(product, record) === true &&
        product.id === id &&
        product.key === record.key
    )
    const actual = inventoryTree(product.path)

    assert.deepEqual(actual, {
      digest: record.digest,
      bytes: product.bytes,
      members: product.members
    })
    assert.equal(product.digest, record.digest)
    products.set(id, Object.freeze(product))
    effects.push({ id, key: record.key, ...actual })

    return product
  }

  function mount(operation, area) {
    area.packages = new Map()
    const inputs = new Set(operation.inputs)

    for (const file of inputs) {
      if (!/^[\w-]+(?:\/[\w-]+)?\/package\.json$/.test(file)) {
        continue
      }

      const dir = path.dirname(file)

      if (dir === operation.cwd) {
        continue
      }

      const manifest = JSON.parse(fs.readFileSync(path.join(area.cwd, file)))

      if (
        (manifest.contentOnly === true &&
          manifest.files?.some((pattern) =>
            [...inputs].some((entry) =>
              path.matchesGlob(entry, dir + '/' + pattern)
            )
          )) ||
        sourceExports(manifest).some((entry) => inputs.has(dir + '/' + entry))
      ) {
        assert.ok(!area.packages.has(manifest.name))
        area.packages.set(manifest.name, dir)
      }
    }

    for (const id of operation.mounts ?? operation.needs) {
      const product = products.get(id)

      assert.ok(product, 'Missing build - ' + id)
      const dir = id.slice('build:'.length)

      if (dir.includes('/dist/')) {
        assert.ok(
          operation.materials.some(
            (m) =>
              m.producer === id &&
              m.path === dir + '/' + path.basename(dir) + '.js'
          )
        )
        const target = path.join(area.cwd, dir)

        assert.ok(!fs.existsSync(target))
        fs.cpSync(product.path, target, {
          recursive: true,
          force: false,
          errorOnExist: true,
          verbatimSymlinks: true
        })
        assert.deepEqual(fs.readdirSync(target), [path.basename(dir) + '.js'])
        assert.equal(inventoryTree(target).digest, product.digest)
        continue
      }

      const manifest = dir + '/package.json'

      assert.ok(
        operation.inputs.includes(manifest),
        'Missing dependency manifest - ' + manifest
      )
      const { name } = JSON.parse(
        fs.readFileSync(path.join(area.cwd, manifest))
      )

      assert.ok(!area.packages.has(name))
      area.packages.set(name, dir)
      const target = path.join(area.cwd, dir, 'dist')

      assert.ok(!fs.existsSync(target))
      fs.cpSync(product.path, target, {
        recursive: true,
        force: false,
        errorOnExist: true,
        verbatimSymlinks: true
      })
      assert.equal(inventoryTree(target).digest, product.digest)
    }
  }

  return { check, finish, restore, mount, effects }
}

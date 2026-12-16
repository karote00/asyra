/* eslint-disable @typescript-eslint/no-require-imports -- This handoff precedes dependency installation. */
const { isDeepStrictEqual } = require('node:util')
const { digestSelection } = require('./validation-parity.cjs')

function scopeInputs(identity, read, record, expected) {
  if (expected === undefined && record === undefined) {
    return { identity, paths: read() }
  }

  if (
    !expected ||
    !record ||
    !Array.isArray(record.paths) ||
    !isDeepStrictEqual(record.identity, identity) ||
    digestSelection(record) !== expected
  ) {
    throw new Error('Unverified scope input list')
  }

  return record
}

// Each classification owns one index. Resolve each manifest snapshot and
// each downstream closure once, even for diamonds with several changed roots.
function indexInputs(edges) {
  const lookups = new Map()
  const links = new Map()
  const closures = new Map()
  const byOwner = new Map()

  for (const { dependency, consumer } of edges) {
    if (!links.has(dependency)) {
      links.set(dependency, [])
    }

    links.get(dependency).push(consumer)
  }

  function consumers(name) {
    if (!closures.has(name)) {
      const nodes = new Set([name])

      for (const node of nodes) {
        for (const next of links.get(node) ?? []) {
          nodes.add(next)
        }
      }

      closures.set(name, nodes)
    }

    return closures.get(name)
  }

  function workspaceForPath(file, manifests) {
    let index = lookups.get(manifests)

    if (!index) {
      index = {
        paths: new Map(),
        entries: [...manifests.values()].sort(
          (a, b) => b.directory.length - a.directory.length
        )
      }
      lookups.set(manifests, index)
    }

    if (!index.paths.has(file)) {
      index.paths.set(
        file,
        index.entries.find(
          (w) => file === w.directory || file.startsWith(w.directory + '/')
        )
      )
    }

    return index.paths.get(file)
  }

  function addInput(name, file, propagate) {
    for (const owner of propagate ? consumers(name) : [name]) {
      if (!byOwner.has(owner)) {
        byOwner.set(owner, new Set())
      }

      byOwner.get(owner).add(file)
    }
  }

  return { workspaceForPath, addInput, byOwner, consumers }
}

module.exports = { scopeInputs, indexInputs }

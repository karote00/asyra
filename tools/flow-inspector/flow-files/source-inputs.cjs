/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { safePath } = require('../control-plane/snapshot.cjs')
const { dataPath, resolveProject } = require('./project.cjs')
const { digest } = require('./policy.cjs')

function selector(root, value) {
  if (!value || !['vitest', 'playwright', 'node'].includes(value.producer)) {
    return null
  }

  let parsed

  try {
    parsed = JSON.parse(value.identity)
  } catch {
    throw new Error('Invalid portable selector JSON')
  }

  if (Array.isArray(parsed)) {
    return null
  } // Explicit Asyra architecture projection adapter owns arrays.

  if (
    !parsed ||
    Object.keys(parsed).sort().join(',') !== 'config,cwd,file,project,title' ||
    typeof parsed.title !== 'string' ||
    !parsed.title ||
    typeof parsed.project !== 'string'
  ) {
    throw new Error('Expected exact portable selector fields')
  }

  dataPath(root, parsed.file)
  dataPath(root, parsed.config)
  if (parsed.cwd !== '.') {
    dataPath(root, parsed.cwd)
  }

  return { ...parsed, producer: value.producer }
}

function declaredInputs(doc, node, project) {
  const architecture = doc.definition.architecture
  const step = architecture?.steps.find((s) => s.id === node.id)
  const refs = [
    ...(node.specRefs ?? []),
    ...(node.implementationRefs ?? []),
    ...(step?.implementationBoundary ?? []),
    ...(node.actions ?? []).flatMap((action) => action.inputs ?? [])
  ]

  if (step) {
    refs.push(architecture.authority.specPath, ...step.specRefs)
    for (const contract of [
      ...architecture.invariants,
      ...architecture.acceptanceContracts
    ]) {
      if (contract.stepIds.includes(node.id)) {
        refs.push(...contract.specRefs)
      }
    }
  }

  for (const criterion of node.criteria) {
    const test = selector(project.root, criterion.selector)

    if (test) {
      refs.push(test.file, test.config)
    }
  }

  const patterns = refs
    .map((ref) => ref.split('#')[0].replace(/\/(?:\*\*)?$/, ''))
    .filter(Boolean)
    .map((pattern) => path.posix.join(project.prefix, pattern))

  if (project.config) {
    patterns.push(project.config)
  }

  return [...new Set(patterns)].sort()
}

function matches(file, pattern) {
  return (
    file === pattern ||
    file.startsWith(pattern + '/') ||
    (['*', '?', '{', '['].some((token) => pattern.includes(token)) &&
      path.posix.matchesGlob(file, pattern))
  )
}

function repositoryRoot(directory) {
  // Ordinary portable projects do not depend on Git or an ambient source tree.
  for (
    let dir = directory;
    dir !== path.dirname(dir);
    dir = path.dirname(dir)
  ) {
    if (fs.existsSync(path.join(dir, '.git'))) {
      if (path.relative(dir, directory).split(path.sep)[0] === 'tmp') {
        return null
      }

      return fs.existsSync(
        path.join(dir, 'tools/flow-inspector/control-plane/current-flows.cjs')
      )
        ? dir
        : null
    }
  }

  return null
}

// One inventory per CI checkout. Local readers refresh membership and file
// stamps on every snapshot and retain content hashes only for unchanged files.
function checkoutInputs(
  root,
  { cache = new Map(), trackedOnly = false, onWork, comparison } = {}
) {
  const list = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024
    })
      .split('\0')
      .filter(Boolean)

  const tracked = comparison
    ? list('ls-tree', '-r', '-z', '--name-only', comparison.base)
    : list('ls-files', '-z')
  const files =
    trackedOnly || comparison
      ? tracked.sort()
      : [
          ...new Set([
            ...tracked,
            ...list('ls-files', '-z', '--others', '--exclude-standard')
          ])
        ].sort()
  const projects = new Map()
  const hashes = new Map()
  const resolved = new Map()
  const children = new Map()

  for (const name of files) {
    for (let part = name; part !== '.'; part = path.posix.dirname(part)) {
      if (!children.has(part)) {
        children.set(part, [])
      }

      children.get(part).push(name)
    }

    if (
      name.endsWith('.flow.json') &&
      !name.startsWith('tools/flow-inspector/flow-files/examples/') &&
      !/^create-app\/[^/]+\/template\//.test(name)
    ) {
      projects.set(path.dirname(name), { root, prefix: '' })
    }
  }

  for (const name of files.filter((s) =>
    s.endsWith('flow-inspector.config.json')
  )) {
    const project = resolveProject(safePath(root, name))
    const directory = path.relative(root, project.directory) || '.'

    if (!projects.has(directory)) {
      throw new Error(name + ': No flow documents')
    }

    projects.set(directory, {
      ...project,
      config: name,
      prefix: path.relative(root, project.root)
    })
  }

  // Only the initial handoff compares input inventories. Unchanged files
  // share the checkout cache, changed base blobs never enter that cache.
  function contentHash(name, content) {
    // A specification can point at its own flow. Recording evidence must
    // never change the inputs that the evidence just verified.
    return name.endsWith('.flow.json')
      ? digest(JSON.parse(content).definition)
      : createHash('sha256').update(content).digest('hex')
  }

  function fingerprint(name) {
    if (hashes.has(name)) {
      return hashes.get(name)
    }

    if (comparison?.changed.has(name)) {
      onWork?.('base-fingerprint', name)
      const hash = contentHash(name, comparison.read(name))

      hashes.set(name, hash)

      return hash
    }

    const file = safePath(root, name)
    const stat = fs.lstatSync(file, { throwIfNoEntry: false, bigint: true })

    if (!stat?.isFile()) {
      hashes.set(name, null)

      return null
    }

    const stamp = [stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join('/')
    let entry = cache.get(name)

    if (entry?.stamp !== stamp) {
      onWork?.('fingerprint', name)
      entry = { stamp, hash: contentHash(name, fs.readFileSync(file)) }
      cache.set(name, entry)
    }

    hashes.set(name, entry.hash)

    return entry.hash
  }

  function resolve(pattern) {
    if (!resolved.has(pattern)) {
      const candidates =
        children.get(pattern) ??
        (['*', '?', '{', '['].some((token) => pattern.includes(token))
          ? files.filter((name) => matches(name, pattern))
          : [])
      const entries = candidates
        .map((name) => [name, fingerprint(name)])
        .filter(([, hash]) => hash)

      resolved.set(pattern, entries.length ? digest(entries) : null)
    }

    return resolved.get(pattern)
  }

  function inputs(directory, documents) {
    const project = projects.get(directory)

    if (!project) {
      return undefined
    }

    const result = {}

    for (const doc of documents) {
      for (const node of [
        ...doc.definition.nodes,
        { id: 'integration', criteria: doc.definition.criteria }
      ]) {
        const refs = declaredInputs(doc, node, project)
        const entries = refs.map((ref) => [ref, resolve(ref)])

        result[doc.flowId + '/' + node.id] = {
          refs,
          missing: entries.filter(([, hash]) => !hash).map(([ref]) => ref),
          signature: refs.length ? digest(entries) : undefined
        }
      }
    }

    return result
  }

  return { projects, inputs }
}

module.exports = { checkoutInputs, repositoryRoot, matches, selector }

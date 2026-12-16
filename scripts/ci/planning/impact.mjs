import { posix as path } from 'node:path'
import { digest, isDigest } from './identity.mjs'

function records(snapshot) {
  const names = new Set()
  const folders = new Set()

  for (const [file, { mode, oid, size }] of snapshot.entries) {
    if (
      !file ||
      file.startsWith('/') ||
      file.includes('\\') ||
      file
        .split('/')
        .some(
          (name) => !name || name === '.' || name === '..' || name === '.git'
        ) ||
      [...file].some((char) => char.charCodeAt(0) < 32) ||
      !['100644', '100755'].includes(mode) ||
      !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(oid) ||
      (size !== undefined && (!Number.isSafeInteger(size) || size < 0))
    ) {
      throw new Error('Unverified tree entry - ' + file)
    }

    names.add(file)
    for (
      let dir = path.dirname(file);
      dir !== '.' && !folders.has(dir);
      dir = path.dirname(dir)
    ) {
      folders.add(dir)
    }
  }

  for (const folder of folders) {
    if (names.has(folder)) {
      throw new Error('Ambiguous file and directory - ' + folder)
    }
  }

  return folders
}

export function revision(input) {
  const { base, current } = input.collect()
  const previous = records(base)
  const folders = records(current)
  const changes = []

  for (const file of [
    ...new Set([...base.entries.keys(), ...current.entries.keys()])
  ].sort()) {
    const prior = base.entries.get(file)
    const next = current.entries.get(file)

    if (prior?.oid !== next?.oid || prior?.mode !== next?.mode) {
      changes.push(file)
    }
  }

  const effective = changes.filter((f) => path.basename(f) !== '.gitignore')

  return { base, current, previous, folders, changes, effective }
}

function semanticIndex(snapshot, folders, input) {
  const graph = input.compile(snapshot)
  const ids = new Set(graph.ids())
  const rows = new Map()

  function lookup(id) {
    if (rows.has(id)) {
      return rows.get(id)
    }

    const operation = graph.operation(id)
    const { inputs, presence, needs } = operation
    const files = inputs.map((file) => {
      const entry = snapshot.entries.get(file)

      if (!entry) {
        throw new Error('Missing material - ' + file)
      }

      return [file, entry.mode, entry.oid]
    })
    const probes = presence.map((file) => [
      file,
      snapshot.entries.get(file)?.mode ??
        (folders.has(file) ? 'directory' : 'missing')
    ])
    const prerequisites = needs.map((parent) => lookup(parent).key)
    const tools = input.tools?.(operation, snapshot) ?? []

    if (
      !Array.isArray(tools) ||
      Boolean(operation.tools.length) !== Boolean(tools.length) ||
      tools.some(
        (tool) =>
          !['tools', 'installation'].includes(tool?.kind) || !isDigest(tool.key)
      ) ||
      new Set(tools.map((tool) => tool.key)).size !== tools.length
    ) {
      throw new Error('Unresolved tools - ' + id)
    }

    const semantic = digest([
      operation,
      files,
      probes,
      prerequisites,
      tools.map((r) => r.key)
    ])
    const key = digest([
      semantic,
      input.identity.platform,
      input.identity.policy
    ])
    const row = { operation, key, semantic, tools }

    rows.set(id, row)

    return row
  }

  return { graph, ids, lookup }
}

function permitRemoval(id, old, next, current, retired, event) {
  const { operation } = old.lookup(id)

  if (
    ['naming', 'eslint', 'dependency'].includes(operation.runner) &&
    !next.entries.has(operation.args[0])
  ) {
    return
  }

  const entry = retired?.[id]

  const targets = entry?.replacements

  if (
    typeof entry?.reason !== 'string' ||
    !entry.reason.trim() ||
    entry.previous !== old.lookup(id).semantic ||
    !Array.isArray(targets) ||
    !targets.length ||
    new Set(targets).size !== targets.length ||
    targets.some(
      (target) =>
        target === id ||
        !current.ids.has(target) ||
        !current.graph.operation(target).events.includes(event)
    )
  ) {
    throw new Error('Undeclared retirement - ' + id)
  }
}

export function obligations(input, state) {
  const { base, current, previous, folders, effective } = state
  const { event } = input.identity

  if (input.full === true && event !== 'local') {
    throw new Error('Only a local source request may force full coverage')
  }

  const full = input.full === true || ['daily', 'weekly'].includes(event)

  if (!effective.length && !full) {
    return { required: [], reasons: {}, index: null }
  }

  const currentIndex = semanticIndex(current, folders, input)
  const old = full ? null : semanticIndex(base, previous, input)
  const reasons = Object.create(null)

  if (old) {
    for (const file of effective) {
      if (
        !currentIndex.graph.consumers(file).length &&
        !old.graph.consumers(file).length &&
        !input.disposition?.(file, state)
      ) {
        throw new Error('Unclassified input - ' + file)
      }
    }

    for (const id of old.ids) {
      if (
        (!currentIndex.ids.has(id) ||
          !currentIndex.graph.operation(id).events.includes(event)) &&
        old.graph.operation(id).events.includes(event)
      ) {
        permitRemoval(id, old, current, currentIndex, input.retired, event)
      }
    }
  }

  for (const id of currentIndex.ids) {
    const row = currentIndex.lookup(id)

    if (!row.operation.events.includes(event)) {
      continue
    }

    if (!full && old.ids.has(id) && old.lookup(id).semantic === row.semantic) {
      continue
    }

    const inputs = new Set(currentIndex.graph.inputs(id))

    if (old?.ids.has(id)) {
      for (const file of old.graph.inputs(id)) {
        inputs.add(file)
      }
    }

    const changed = effective.filter((file) => inputs.has(file))

    reasons[id] = changed.length
      ? changed
      : [full ? 'requested set' : 'operation or membership changed']
  }

  return { index: currentIndex, required: Object.keys(reasons).sort(), reasons }
}

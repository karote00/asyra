import { moduleManifest, bundleView } from '../operations/module-manifest.mjs'
import { safePath } from './paths.mjs'
import { posix as path } from 'node:path'
import { digest, isDigest } from './identity.mjs'

function records(snapshot) {
  const names = new Set()
  const folders = new Set()

  for (const [file, { mode, oid, size }] of snapshot.entries) {
    if (
      !safePath(file) ||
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
  const manifests = new Map()

  const inspect = (id) => (graph.view ? graph.view(id) : graph.operation(id))

  function lookup(id) {
    if (rows.has(id)) {
      return rows.get(id)
    }

    const operation = inspect(id)
    const { inputs, presence, needs } = operation
    const files = inputs.map((file) => {
      const entry = snapshot.entries.get(file)

      if (!entry) {
        throw new Error('Missing material - ' + file)
      }

      if (
        operation.runner === 'audit' &&
        path.basename(file) === 'package.json'
      ) {
        return [file, digest(operation.projects[file])]
      }

      if (operation.moduleManifests?.includes(file)) {
        const bundle = bundleView(operation)
        const key = file + '\0' + bundle

        if (!manifests.has(key)) {
          const text = input.read?.(snapshot, file) ?? snapshot.read(file)

          manifests.set(key, digest(moduleManifest(text, bundle)))
        }

        return [file, entry.mode, manifests.get(key)]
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
    const freshness = []

    if (operation.runner === 'audit') {
      // No trusted advisory snapshot means no cross-attempt reuse.
      const { advisories, run, attempt, head } = input.identity
      const token = advisories ?? digest([run, attempt, head])

      if (!isDigest(token)) {
        throw new Error('Invalid advisory snapshot')
      }

      freshness.push(token)
    }

    const key = digest([
      semantic,
      input.identity.platform,
      input.identity.policy,
      ...freshness
    ])
    const row = {
      operation,
      key,
      semantic,
      tools,
      ...(freshness.length ? { advisories: freshness[0] } : {})
    }

    rows.set(id, row)

    return row
  }

  return {
    graph,
    ids,
    lookup,
    inspect,

    consumes: (file) => graph.consumers(file).length > 0
  }
}

// An intact workspace move changes path-based operation IDs. Require a
// one-to-one successor and let normal planning run it with its own inputs.
function movedToExperiments(operation, state, old, current) {
  const { owner, id } = operation

  if (!/^apps\/[a-z0-9-]+$/.test(owner) || current.ids.has(id)) {
    return false
  }

  const destination = 'experiments/' + path.basename(owner)

  if (state.folders.has(owner) || state.previous.has(destination)) {
    return false
  }

  const prefix = new RegExp('^([a-z-]+:)?' + owner + '(?=/|$)')

  const move = (value) => value.replace(prefix, '$1' + destination)

  const target = move(id)

  if (!current.ids.has(target) || old.ids.has(target)) {
    return false
  }

  for (const file of [owner + '/package.json', ...operation.inputs]) {
    if (!file.startsWith(owner + '/')) {
      continue
    }

    const before = state.base.entries.get(file)
    const after = state.current.entries.get(move(file))

    if (!before || before.oid !== after?.oid || before.mode !== after.mode) {
      return false
    }
  }

  const relocated = JSON.stringify(operation, (_, value) =>
    typeof value === 'string' ? move(value) : value
  )

  return (
    digest(JSON.parse(relocated)) === digest(current.graph.operation(target))
  )
}

// Moving an existing source test off changes requires one last verified
// execution on the transition. A rewritten or missing check still retires.
function rescheduledSourceTest(id, old, current, state) {
  if (!id.startsWith('test:') || !current.ids.has(id)) {
    return false
  }

  const file = id.slice('test:'.length)
  const prior = state.base.entries.get(file)
  const next = state.current.entries.get(file)
  const before = old.graph.operation(id)
  const after = current.graph.operation(id)

  return Boolean(
    prior &&
    next &&
    prior.oid === next.oid &&
    prior.mode === next.mode &&
    ['node', 'vitest'].includes(after.runner) &&
    after.events.includes('weekly') &&
    after.events.every((event) => event === 'weekly' || event === 'daily') &&
    digest({ ...after, events: before.events }) === digest(before)
  )
}

function permitRemoval(id, old, state, current, retired, event) {
  const { operation } = old.lookup(id)

  if (
    ['naming', 'eslint', 'dependency'].includes(operation.runner) &&
    !state.current.entries.has(operation.args[0])
  ) {
    return
  }

  if (movedToExperiments(operation, state, old, current)) {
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
  const initial = !full && input.initial?.(state, currentIndex.graph)
  const checkpoint = !full && !initial && input.previous?.(base, currentIndex)
  const old =
    full || initial ? null : checkpoint || semanticIndex(base, previous, input)

  input.capture?.(current, currentIndex)
  const reasons = Object.create(null)

  if (!full) {
    for (const file of effective) {
      if (
        !currentIndex.consumes(file) &&
        !old?.consumes(file) &&
        !initial?.removed(file) &&
        !input.disposition?.(file, state)
      ) {
        throw new Error('Unclassified input - ' + file)
      }
    }
  }

  if (old && !checkpoint) {
    for (const id of old.ids) {
      if (
        (!currentIndex.ids.has(id) ||
          !currentIndex.inspect(id).events.includes(event)) &&
        old.inspect(id).events.includes(event)
      ) {
        if (rescheduledSourceTest(id, old, currentIndex, state)) {
          reasons[id] = ['source test schedule transition']
        } else {
          permitRemoval(id, old, state, currentIndex, input.retired, event)
        }
      }
    }
  }

  for (const id of currentIndex.ids) {
    const row = currentIndex.lookup(id)

    if (!row.operation.events.includes(event)) {
      continue
    }

    if (
      !full &&
      row.operation.change === 'edited' &&
      !effective.includes(row.operation.roots[0])
    ) {
      continue
    }

    if (initial && !initial.changed(id)) {
      continue
    }

    if (old?.ids.has(id) && old.lookup(id).semantic === row.semantic) {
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

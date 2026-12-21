import { posix as path } from 'node:path'
import { dedicatedSource } from './boundary.mjs'

const events = new Set([
  'pr',
  'main',
  'daily',
  'weekly',
  'local',
  'manual',
  'hardware',
  'release',
  'local-browser'
])
const runners = new Set([
  'node',
  'tsc',
  'vitest',
  'supervised',
  'eslint',
  'naming',
  'dependency',
  'build',
  'python',
  'install',
  'audit',
  'contract'
])
const dedicated = new Set([
  'browser',
  'production',
  'profile',
  'hardware',
  'release'
])

function strings(input, id, nonempty = false) {
  if (
    !Array.isArray(input) ||
    (nonempty && !input.length) ||
    input.some((v) => typeof v !== 'string' || !v.trim() || v.includes('\0'))
  ) {
    throw new Error('Invalid operation fields - ' + id)
  }
}

function unique(input, id) {
  strings(input, id)
  if (new Set(input).size !== input.length) {
    throw new Error('Duplicate operation input - ' + id)
  }

  return [...input].sort()
}

function safe(file) {
  return (
    !file.startsWith('/') &&
    !file.includes('\\') &&
    !file.split('/').some((part) => ['.', '..', ''].includes(part))
  )
}

const projectsManifests = (row) => ['tsc', 'node', 'vite'].includes(row.tool)

const resolvesModules = (row) =>
  ['vitest', 'supervised', 'node'].includes(row.runner) ||
  projectsManifests(row)

// A producer may satisfy several consumers. Keep it separate from its
// consuming operations and derive the input union once at compile time.
export function operationGraph({
  files,
  declarations,
  sources,
  runtimeTools,
  forbidden = dedicatedSource
}) {
  const names = new Set(files)
  const rows = new Map()
  const producers = new Map()
  const membership = new Map()
  const byFile = new Map()
  const missing = new Map()
  const probes = new Map()
  const transitive = new Map()
  const sorted = []

  function members(pattern, id) {
    if (!safe(pattern)) {
      throw new Error('Invalid input - ' + id + ' - ' + pattern)
    }

    if (!membership.has(pattern)) {
      const items = pattern.includes('*')
        ? [...names].filter((f) => path.matchesGlob(f, pattern))
        : [pattern].filter((f) => names.has(f))

      if (!items.length) {
        throw new Error('Missing input - ' + id + ' - ' + pattern)
      }

      membership.set(pattern, items)
    }

    return membership.get(pattern)
  }

  for (const declaration of declarations) {
    const row = structuredClone(declaration)
    const { id, owner, runner, args } = row

    strings([id, owner, runner], String(id))
    if (rows.has(id) || !(runners.has(runner) || dedicated.has(runner))) {
      throw new Error('Invalid operation - ' + id)
    }

    strings(args, id, true)
    row.events = unique(row.events, id)
    if (row.events.some((event) => !events.has(event))) {
      throw new Error('Invalid event - ' + id)
    }

    row.needs = unique(row.needs ?? [], id)
    row.outputs = unique(row.outputs ?? [], id)
    for (const output of row.outputs) {
      if (!safe(output) || producers.has(output) || names.has(output)) {
        throw new Error('Ambiguous output - ' + output)
      }

      producers.set(output, id)
    }

    const inputs = new Set(
      unique(row.inputs ?? [], id).flatMap((pattern) => members(pattern, id))
    )
    const tools = new Set(unique(row.tools ?? [], id))

    const absent = new Set(unique(row.absent ?? [], id))

    const presence = new Set(unique(row.presence ?? [], id))
    const directories = new Map()
    const materials = new Map()

    const calls = new Map()
    const runtime = new Map()
    const raw = new Set(
      projectsManifests(row) ? (row.importedManifests ?? []) : inputs
    )
    const linked = new Set()

    row.children = unique(row.children ?? [], id)
    row.roots = unique(row.roots ?? [], id)
    for (const root of row.roots) {
      sources.requireResolved(root)
      for (const file of sources.presence?.(root) ?? []) {
        presence.add(file)
      }

      for (const dir of sources.directories?.(root) ?? []) {
        directories.set(dir.path, dir)
      }

      for (const [target, entries] of [
        [runtime, sources.runtime?.(root) ?? []],
        [calls, sources.commands?.(root) ?? []]
      ]) {
        for (const item of entries) {
          target.set(JSON.stringify(item), structuredClone(item))
        }
      }

      for (const { path, producer } of sources.artifacts(root)) {
        if (
          !safe(path) ||
          (materials.has(path) && materials.get(path) !== producer)
        ) {
          throw new Error('Invalid product - ' + path)
        }

        materials.set(path, producer)
      }

      for (const item of sources.absent(root)) {
        absent.add(item)
      }

      const projected = new Set(sources.resolutionOnly?.(root) ?? [])

      for (const file of sources.dependencies(root)) {
        inputs.add(file)
        if (projected.has(file)) {
          linked.add(file)
        } else {
          raw.add(file)
        }
      }

      for (const name of sources.tools(root)) {
        tools.add(name)
      }
    }

    if (!inputs.size) {
      throw new Error('Operation without inputs - ' + id)
    }

    row.runtime = [...runtime.values()]
    row.calls = [...calls.values()]
    if (runner === 'node') {
      const [mode, entry] = args

      if (
        mode !== '--test' ||
        args.length !== 2 ||
        !safe(entry) ||
        entry.startsWith('-') ||
        /[*?{}[\]]/.test(entry) ||
        !inputs.has(entry) ||
        (row.roots.length && !row.roots.includes(entry))
      ) {
        throw new Error('Expected one exact Node contract - ' + id)
      }
    }

    row.materials = [...materials]
      .map(([path, producer]) => ({ path, producer }))
      .sort((a, b) => a.path.localeCompare(b.path))
    row.needs = [...new Set([...row.needs, ...materials.values()])].sort()
    row.absent = [...absent].sort()
    if (
      row.absent.some(
        (file) => !safe(file) || file.includes('*') || names.has(file)
      )
    ) {
      throw new Error('Contradictory absent input - ' + id)
    }

    row.presence = [...presence].filter((file) => !inputs.has(file)).sort()
    if (row.presence.length) {
      row.folders = row.presence.filter((file) => !names.has(file))
    }

    row.directories = [...directories.keys()]
      .sort()
      .map((key) => directories.get(key))
    for (const file of row.presence) {
      if (
        !safe(file) ||
        absent.has(file) ||
        (!names.has(file) && !files.some((name) => name.startsWith(file + '/')))
      ) {
        throw new Error('Invalid presence input - ' + file)
      }
    }

    if (resolvesModules(row)) {
      const manifests = [...inputs].filter(
        (f) =>
          f.endsWith('/package.json') &&
          !raw.has(f) &&
          (linked.has(f) || projectsManifests(row))
      )

      if (manifests.length) {
        row.moduleManifests = manifests.sort()
      }
    }

    row.inputs = [...inputs].sort()
    row.tools = [...tools].sort()
    rows.set(id, row)
  }

  function get(id) {
    if (!rows.has(id)) {
      throw new Error('Missing operation - ' + id)
    }

    return rows.get(id)
  }

  const visiting = new Set()
  const unsafe = new Set()

  function resolve(id) {
    if (transitive.has(id)) {
      return transitive.get(id)
    }

    if (visiting.has(id)) {
      throw new Error('Cyclic prerequisite - ' + id)
    }

    visiting.add(id)
    const row = get(id)

    for (const { path, producer } of row.materials) {
      if (producers.get(path) !== producer) {
        throw new Error(
          'Missing product - ' + id + ' - ' + producer + ' - ' + path
        )
      }
    }

    if (Object.hasOwn(row, 'mounts')) {
      throw new Error('Workspace mounts must be derived - ' + id)
    }

    const all = new Set(row.inputs)
    const absent = new Set(row.absent)
    const observed = new Set([
      ...row.presence,
      ...row.directories.map((d) => d.path)
    ])

    if (
      dedicated.has(row.runner) ||
      row.inputs.some(forbidden) ||
      row.absent.some(forbidden) ||
      [...observed].some(forbidden) ||
      row.args.some((arg) => forbidden(arg.slice(arg.indexOf('=') + 1)))
    ) {
      unsafe.add(id)
    }

    for (const producer of row.needs) {
      if (
        !['build', 'tsc', 'install'].includes(get(producer).runner) ||
        !get(producer).outputs.length
      ) {
        throw new Error(
          'Prerequisite does not produce a resource - ' +
            producer +
            ' for ' +
            id
        )
      }

      for (const input of resolve(producer)) {
        all.add(input)
      }

      for (const file of probes.get(producer)) {
        observed.add(file)
      }

      for (const file of missing.get(producer)) {
        absent.add(file)
      }

      if (unsafe.has(producer)) {
        unsafe.add(id)
      }
    }

    // A workspace declaration can reference another package's declarations
    // even when its consumer never imports that package directly.
    if (
      (row.tool || ['node', 'vitest', 'supervised'].includes(row.runner)) &&
      row.needs.length
    ) {
      const mounts = new Set(row.needs)
      const inputs = new Set(row.inputs)

      for (const producer of mounts) {
        const dependency = get(producer)
        const manifest = dependency.owner + '/package.json'

        if (!dependency.inputs.includes(manifest) || !all.has(manifest)) {
          throw new Error('Missing producer manifest - ' + manifest)
        }

        if (!inputs.has(manifest) && resolvesModules(row)) {
          row.moduleManifests ??= []
          row.moduleManifests.push(manifest)
        }

        inputs.add(manifest)
        if (dependency.server) {
          if (
            row.runner !== 'node' ||
            !row.materials.some(
              (m) =>
                m.producer === producer && dependency.outputs.includes(m.path)
            )
          ) {
            throw Error('Missing server consumer - ' + id)
          }

          continue
        }

        if (row.runner === 'node') {
          const tools = runtimeTools?.get(manifest)

          if (!tools) {
            throw new Error('Missing runtime manifest - ' + manifest)
          }

          row.tools = [...new Set([...row.tools, ...tools])].sort()
        }

        for (const target of dependency.mounts ?? dependency.needs) {
          mounts.add(target)
        }
      }

      row.moduleManifests?.sort()
      row.mounts = [...mounts].sort()
      row.inputs = [...inputs].sort()
    }

    if (
      unsafe.has(id) &&
      row.events.some((event) => ['pr', 'local'].includes(event))
    ) {
      throw new Error('Forbidden source operation - ' + id)
    }

    missing.set(id, absent)
    probes.set(id, observed)
    for (const file of [...all, ...absent, ...observed]) {
      if (!byFile.has(file)) {
        byFile.set(file, new Set())
      }

      byFile.get(file).add(id)
    }

    visiting.delete(id)
    transitive.set(id, all)
    sorted.push(id)

    return all
  }

  for (const id of [...rows.keys()].sort()) {
    resolve(id)
  }

  function protect(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      for (const child of Object.values(value)) {
        protect(child)
      }

      Object.freeze(value)
    }

    return value
  }

  function order(ids) {
    const included = new Set(ids)

    for (const id of included) {
      for (const other of get(id).needs) {
        included.add(other)
      }
    }

    return sorted.filter((name) => included.has(name))
  }

  return {
    ids: () => [...sorted],

    consumedPaths: () => [...byFile.keys()],

    consumers: (file) => [...(byFile.get(file) ?? [])].sort(),

    inputs: (id) => [...resolve(id)].sort(),

    // The public copy remains editable. Planner reads stay inside the graph.
    view: (id) => protect(get(id)),

    operation: (id) => structuredClone(get(id)),

    order
  }
}

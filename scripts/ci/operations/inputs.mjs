import { fileLinks } from './syntax.mjs'
import { sourceFacts } from './source.mjs'
import { posix as path } from 'node:path'
import { dedicatedSource } from './boundary.mjs'
import { projectResolver } from './resolve.mjs'
import { workspaceProviders } from './providers.mjs'

export function sourceListings(files, forbidden = dedicatedSource) {
  const listings = new Map()

  for (const input of files) {
    if (path.basename(input) === '.gitignore' || forbidden(input)) {
      continue
    }

    let name = input

    while (name !== '.' && name !== '/') {
      const parent = path.dirname(name)

      if (!listings.has(parent)) {
        listings.set(parent, new Set())
      }

      listings
        .get(parent)
        .add(path.basename(name) + (name === input ? '' : '/'))
      name = parent
    }
  }

  return listings
}

export function inputGraph({
  files,
  roots,
  read: load,
  links,
  workspace,
  declarations = {},
  cwd = () => '.',
  runtimes,
  forbidden = dedicatedSource
}) {
  const names = new Set(files)
  const listings = sourceListings(files, forbidden)

  const cache = new Map()

  function read(file) {
    if (!cache.has(file)) {
      cache.set(file, load(file))
    }

    return cache.get(file)
  }

  const sources = new Map()
  const reverse = new Map()
  const rows = new Map()
  const { project, resolve } = projectResolver(
    names,
    read,
    workspace ?? workspaceProviders(names, read),
    forbidden
  )

  const inspect = sourceFacts({
    links: links ?? ((file) => fileLinks(file, read(file))),
    names,
    declarations,
    forbidden,
    project,
    resolve
  })

  const rules = new Map()

  function source(file, runtime, entry) {
    if (!rules.has(file)) {
      rules.set(file, declarations[file] ?? {})
    }

    const rule = rules.get(file)
    const reads = rule.readsByEntry?.get(entry)
    // Only specialized views need a separate cache entry. All other roots
    // still share the full reader, including new consumers.
    const base = runtime ? runtime.key + '\0' + file : file
    const key = reads ? base + '\0entry\0' + entry : base

    if (!sources.has(key)) {
      sources.set(
        key,
        inspect(file, runtime, reads ? { ...rule, reads } : rule)
      )
    }

    return sources.get(key)
  }

  for (const root of roots) {
    if (rows.has(root)) {
      throw new Error('Duplicate operation root - ' + root)
    }

    const inputs = new Set()
    const tools = new Set()
    const problems = new Set()
    const absent = new Set()
    const presence = new Set()
    const directories = new Map()
    const raw = new Set()
    const modules = new Set()

    function probe({ kind, path: name, relative }) {
      const file =
        relative && !path.isAbsolute(name) ? path.join(directory, name) : name

      if (
        file !== '.' &&
        (!file ||
          file.includes('\\') ||
          file.includes('\0') ||
          file.split('/').some((p) => !p || p === '.' || p === '..') ||
          forbidden(file) ||
          path.basename(file) === '.gitignore')
      ) {
        problems.add('unavailable ' + kind + ' ' + file)

        return
      }

      if (kind === 'presence' && file === '.') {
        return
      }

      const members = listings.get(file)

      if (kind === 'listing') {
        if (!members) {
          problems.add('missing directory ' + file)
        } else {
          directories.set(file, [...members].sort())
        }
      } else if (kind === 'presence') {
        if (names.has(file) || members) {
          presence.add(file)
        } else {
          absent.add(file)
        }
      } else if (members) {
        directories.set(file, [...members].sort())
      } else {
        raw.add(file)
        admit(file)
      }
    }

    const artifacts = new Map()
    const pending = new Set([root])
    const compiled = new Set()
    const directory = cwd(root)
    const commands = []
    const runtime = []

    function admit(file, optional) {
      if (
        optional?.has(file) &&
        !names.has(file) &&
        !forbidden(file) &&
        !file.startsWith('/') &&
        !file.includes('\\') &&
        !file.split('/').some((p) => !p || p === '.' || p === '..')
      ) {
        absent.add(file)

        return false
      }

      if (!names.has(file) || forbidden(file)) {
        problems.add('unavailable input ' + file)

        return false
      }

      inputs.add(file)

      return true
    }

    function data(file, facts) {
      const module =
        /^node_modules\/((?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+)\/(?:[\w.-]+\/)*[\w.-]+$/i.exec(
          file
        )

      if (
        module &&
        facts.installed.has(file) &&
        !file.split('/').some((part) => part === '..' || part === '.') &&
        !forbidden(file) &&
        !names.has(file)
      ) {
        tools.add(module[1])
        runtime.push({ kind: 'read', area: 'installed', expression: file })

        return
      }

      admit(file, facts.optional)
    }

    // A source cycle is one reachable set. Only operation prerequisites
    // require a topological order.
    for (const file of pending) {
      if (!admit(file)) {
        continue
      }

      const facts = source(file, runtimes?.get(root), root)

      for (const item of facts.issues) {
        problems.add(file + ' - ' + item)
      }

      for (const [file, producer] of facts.artifacts) {
        if (artifacts.has(file) && artifacts.get(file) !== producer) {
          problems.add('ambiguous artifact ' + file)
        }

        artifacts.set(file, producer)
      }

      for (const item of facts.probes) {
        probe(item)
      }

      for (const entry of facts.typeSources) {
        compiled.add(entry)
      }

      for (const child of facts.edges) {
        pending.add(child)
      }

      for (const input of facts.data) {
        if (facts.resolutionOnly?.has(input)) {
          modules.add(input)
        } else {
          raw.add(input)
        }

        data(input, facts)
      }

      for (const relative of facts.relative ?? []) {
        if (path.isAbsolute(relative)) {
          problems.add('external input ' + relative)
        } else {
          raw.add(path.join(directory, relative))
          data(path.join(directory, relative), facts)
        }
      }

      for (const tool of facts.tools) {
        tools.add(tool)
      }

      runtime.push(...facts.runtime)
      for (const command of facts.commands) {
        commands.push({ file, ...command })
      }
    }

    // A runtime import can erase type edges on a shared source. Visit each
    // compiler entry once in its own view without granting runtime effects.
    for (const file of compiled) {
      if (!admit(file)) {
        continue
      }

      const facts = source(file)

      for (const issue of facts.issues) {
        problems.add(file + ' - ' + issue)
      }

      for (const dependency of facts.declarations) {
        admit(dependency)
      }

      for (const child of facts.edges) {
        compiled.add(child)
      }

      for (const tool of facts.tools) {
        tools.add(tool)
      }
    }

    for (const file of inputs) {
      presence.delete(file)
    }

    for (const input of [
      ...inputs,
      ...absent,
      ...presence,
      ...directories.keys()
    ]) {
      if (!reverse.has(input)) {
        reverse.set(input, new Set())
      }

      reverse.get(input).add(root)
    }

    rows.set(root, {
      resolutionOnly: [...modules]
        .filter((f) => !raw.has(f) && !pending.has(f) && !compiled.has(f))
        .sort(),
      presence: [...presence].sort(),
      directories: [...directories.keys()]
        .sort()
        .map((path) => ({ path, members: directories.get(path) })),
      modules: [...pending].sort(),
      typeSources: [...compiled].filter((file) => !pending.has(file)).sort(),
      runtime,
      artifacts: [...artifacts].map(([path, producer]) => ({ path, producer })),
      inputs: [...inputs].sort(),
      absent: [...absent].sort(),
      tools: [...tools].sort(),
      commands,
      problems: [...problems].sort()
    })
  }

  function row(root) {
    if (!rows.has(root)) {
      throw new Error('Unregistered operation root - ' + root)
    }

    return rows.get(root)
  }

  return {
    resolutionOnly: (root) => [...row(root).resolutionOnly],

    presence: (root) => [...row(root).presence],

    directories: (root) => structuredClone(row(root).directories),

    modules: (root) => [...row(root).modules],

    typeSources: (root) => [...row(root).typeSources],

    runtime: (root) => structuredClone(row(root).runtime),

    artifacts: (root) => structuredClone(row(root).artifacts),

    absent: (root) => [...row(root).absent],

    dependencies: (root) => [...row(root).inputs],

    consumers: (file) => [...(reverse.get(file) ?? [])].sort(),

    issues: (root) => [...row(root).problems],

    commands: (root) => structuredClone(row(root).commands),

    tools: (root) => [...row(root).tools],

    installation: (root) => (row(root).tools.length ? 'tools' : 'none'),

    requireResolved(root) {
      const { problems } = row(root)

      if (problems.length) {
        throw new Error(root + ' - ' + problems.join(', '))
      }
    }
  }
}

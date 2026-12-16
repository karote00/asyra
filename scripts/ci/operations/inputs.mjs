import { isBuiltin } from 'node:module'
import { posix as path } from 'node:path'
import { forbiddenSource } from '../source-test-policy.cjs'
import { projectResolver } from './resolve.mjs'
import { workspaceProviders } from './providers.mjs'

const code = /\.[cm]?[jt]sx?$/

function expand(inputs, files, issues) {
  const selected = []

  for (const pattern of inputs ?? []) {
    if (!pattern.includes('*')) {
      selected.push(pattern)
      continue
    }

    const members = [...files].filter((file) => path.matchesGlob(file, pattern))

    if (!members.length) {
      issues.add('empty input pattern ' + pattern)
    }

    selected.push(...members)
  }

  return selected
}

export function inputGraph({
  files,
  roots,
  read: load,
  links,
  workspace,
  declarations = {},
  cwd = () => '.',
  forbidden = forbiddenSource
}) {
  const names = new Set(files)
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

  function source(file) {
    if (sources.has(file)) {
      return sources.get(file)
    }

    const edges = new Set()
    const data = new Set()
    const tools = new Set()
    const issues = new Set()
    const declared = declarations[file] ?? {}
    const metadata = { edges, data, tools, issues, commands: [] }

    sources.set(file, metadata)
    for (const name of expand(declared.modules, names, issues)) {
      edges.add(name)
    }

    for (const name of expand(declared.data, names, issues)) {
      data.add(name)
    }

    if (!code.test(file)) {
      return metadata
    }

    const info = links(file, read(file))

    metadata.commands = info.commands
    metadata.relative = info.relative
    if (info.invalid) {
      issues.add('syntax')
    }

    if (info.unresolved) {
      issues.add('unresolved expression')
    }

    for (const expression of info.computedImports) {
      const targets = declared.imports?.[expression]

      if (!Array.isArray(targets) || !targets.length) {
        issues.add('computed import ' + expression)
      } else {
        for (const target of expand(targets, names, issues)) {
          edges.add(target)
        }
      }
    }

    for (const expression of info.computedReads) {
      const binding = declared.reads?.[expression]

      if (!Array.isArray(binding) || !binding.length) {
        issues.add('computed read ' + expression)
      } else {
        for (const target of expand(binding, names, issues)) {
          data.add(target)
        }
      }
    }

    const config = /\.[cm]?tsx?$/.test(file)
      ? project(path.dirname(file))
      : null

    for (const ref of config?.references ?? []) {
      data.add(ref)
    }

    for (const specifier of info.modules) {
      if (isBuiltin(specifier)) {
        continue
      }

      if (forbidden(specifier)) {
        issues.add('forbidden import ' + specifier)
        continue
      }

      const match = resolve(file, specifier, config)

      if (match.config) {
        data.add(match.config)
      }

      if (match.manifest) {
        data.add(match.manifest)
      }

      if (match.external) {
        tools.add(match.external)
      } else if (match.file) {
        edges.add(match.file)
      } else {
        issues.add('unresolved import ' + specifier)
      }
    }

    for (const value of info.reads) {
      data.add(value)
    }

    return metadata
  }

  for (const root of roots) {
    if (rows.has(root)) {
      throw new Error('Duplicate operation root - ' + root)
    }

    const inputs = new Set()
    const tools = new Set()
    const problems = new Set()
    const pending = new Set([root])
    const directory = cwd(root)
    const commands = []

    function admit(file) {
      if (!names.has(file) || forbidden(file)) {
        problems.add('unavailable input ' + file)

        return false
      }

      inputs.add(file)

      return true
    }

    // A source cycle is one reachable set. Only operation prerequisites
    // require a topological order.
    for (const file of pending) {
      if (!admit(file)) {
        continue
      }

      const facts = source(file)

      for (const item of facts.issues) {
        problems.add(file + ' - ' + item)
      }

      for (const child of facts.edges) {
        pending.add(child)
      }

      for (const input of facts.data) {
        admit(input)
      }

      for (const relative of facts.relative ?? []) {
        if (path.isAbsolute(relative)) {
          problems.add('external input ' + relative)
        } else {
          admit(path.join(directory, relative))
        }
      }

      for (const tool of facts.tools) {
        tools.add(tool)
      }

      for (const command of facts.commands) {
        commands.push({ file, ...command })
      }
    }

    for (const input of inputs) {
      if (!reverse.has(input)) {
        reverse.set(input, new Set())
      }

      reverse.get(input).add(root)
    }

    rows.set(root, {
      inputs: [...inputs].sort(),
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

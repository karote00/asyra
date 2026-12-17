import { isBuiltin } from 'node:module'
import { posix as path } from 'node:path'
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

export function sourceFacts({
  links,
  names,
  declarations,
  forbidden,
  project,
  resolve
}) {
  return function source(file, runtime) {
    const edges = new Set()
    const data = new Set()
    const tools = new Set()
    const issues = new Set()
    const declared = declarations[file] ?? {}
    const metadata = {
      edges,
      probes: [],
      typeSources: expand(declared.typeSources, names, issues),
      declarations: new Set(),
      data,
      tools,
      issues,
      commands: [],
      runtime: [],
      installed: new Set(declared.installed),
      artifacts: new Map(),
      optional: new Set(declared.optional)
    }

    for (const name of expand(declared.presence, names, issues)) {
      metadata.probes.push({ kind: 'presence', path: name })
    }

    for (const name of expand(declared.modules, names, issues)) {
      edges.add(name)
    }

    for (const name of expand(declared.data, names, issues)) {
      data.add(name)
    }

    if (!code.test(file)) {
      return metadata
    }

    const info = links(file)

    for (const kind of ['presence', 'listing', 'metadata']) {
      const bindings = declared.probes?.[kind] ?? {}
      const areas = declared.runtime?.[kind] ?? {}
      const keys = new Set([...Object.keys(bindings), ...Object.keys(areas)])

      for (const probe of info.probes ?? []) {
        if (probe.kind !== kind) {
          continue
        }

        if (probe.path !== undefined) {
          if (probe.relative || !product(probe.path)) {
            metadata.probes.push(probe)
          }

          continue
        }

        const { expression } = probe

        keys.delete(expression)
        const targets = bindings[expression]
        const area = areas[expression]

        if (Array.isArray(targets) && targets.length && !area) {
          for (const path of expand(targets, names, issues)) {
            if (!product(path)) {
              metadata.probes.push({ kind, path })
            }
          }
        } else if (
          !targets &&
          (['scratch', 'installed', 'process'].includes(area) ||
            (area === 'inputs' &&
              kind === 'listing' &&
              (Object.keys(declared.reads ?? {}).length ||
                declared.data?.length)))
        ) {
          metadata.runtime.push({ file, kind, expression, area })
        } else {
          issues.add('computed ' + kind + ' ' + expression)
        }
      }

      for (const key of keys) {
        issues.add('unused ' + kind + ' binding ' + key)
      }
    }

    metadata.commands = info.commands
    metadata.relative = info.relative
    if (info.invalid) {
      issues.add('syntax')
    }

    if (info.unresolved) {
      issues.add('unresolved expression')
    }

    function product(target) {
      if (!Object.hasOwn(declared.artifacts ?? {}, target)) {
        return false
      }

      const producer = declared.artifacts[target]

      if (
        typeof producer !== 'string' ||
        !producer.trim() ||
        names.has(target) ||
        forbidden(target) ||
        target.includes('\\') ||
        target.split('/').some((part) => !part || part === '.' || part === '..')
      ) {
        issues.add('invalid artifact ' + target)
      } else {
        metadata.artifacts.set(target, producer)
      }

      return true
    }

    for (const [kind, expressions, bindings, inputs] of [
      ['import', info.computedImports, declared.imports, edges],
      ['read', info.computedReads, declared.reads, data]
    ]) {
      for (const key of [
        ...Object.keys(bindings ?? {}),
        ...Object.keys(declared.runtime?.[kind] ?? {})
      ]) {
        if (!new Set(expressions).has(key)) {
          issues.add('unused ' + kind + ' binding ' + key)
        }
      }

      for (const expression of expressions) {
        const targets = bindings?.[expression]
        const area = declared.runtime?.[kind]?.[expression]

        if (Array.isArray(targets) && targets.length && !area) {
          for (const target of expand(targets, names, issues)) {
            if (kind !== 'import' || !product(target)) {
              inputs.add(target)
            }
          }
        } else if (
          !targets &&
          (area === 'scratch' ||
            (kind === 'import' && area === 'memory') ||
            (kind === 'read' && area === 'process'))
        ) {
          metadata.runtime.push({ file, kind, expression, area })
        } else {
          issues.add('computed ' + kind + ' ' + expression)
        }
      }
    }

    const config = /\.[cm]?tsx?$/.test(file)
      ? project(path.dirname(file))
      : null

    for (const ref of config?.references ?? []) {
      data.add(ref)
      metadata.declarations.add(ref)
    }

    metadata.resolutionOnly = new Set()
    const raw = new Set([...data, ...info.reads])

    for (const specifier of info.modules) {
      if (
        isBuiltin(specifier) ||
        (runtime && info.erased?.includes(specifier))
      ) {
        continue
      }

      if (forbidden(specifier)) {
        issues.add('forbidden import ' + specifier)
        continue
      }

      if (specifier.startsWith('./') || specifier.startsWith('../')) {
        const target = path.join(path.dirname(file), specifier)

        if (product(target)) {
          continue
        }
      }

      const match =
        runtime?.resolve(specifier) ??
        resolve(file, specifier, config, declared.webRoot)

      if (match.config) {
        data.add(match.config)
        metadata.declarations.add(match.config)
      }

      if (match.manifest) {
        if (!raw.has(match.manifest)) {
          metadata.resolutionOnly.add(match.manifest)
        }

        data.add(match.manifest)
        metadata.declarations.add(match.manifest)
      }

      if (match.build) {
        metadata.artifacts.set(match.build + '/dist', 'build:' + match.build)
      } else if (match.external) {
        tools.add(match.external)
      } else if (match.file) {
        edges.add(match.file)
      } else {
        issues.add('unresolved import ' + specifier)
      }
    }

    for (const name of Object.keys(declared.artifacts ?? {})) {
      if (!metadata.artifacts.has(name)) {
        issues.add('unused artifact ' + name)
      }
    }

    for (const value of info.reads) {
      data.add(value)
    }

    return metadata
  }
}

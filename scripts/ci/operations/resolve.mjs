import { posix as path } from 'node:path'
import { configInfo } from './syntax.mjs'

const extensions = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.d.ts'
]

function resolveFile(files, base) {
  if (files.has(base)) {
    return base
  }

  const stem = base.replace(/\.(?:js|jsx|mjs|cjs)$/, '')
  const candidates = [stem, path.join(base, 'index')]

  for (const prefix of candidates) {
    for (const extension of extensions) {
      if (files.has(prefix + extension)) {
        return prefix + extension
      }
    }
  }
}

// All paths resolve in the supplied tree, including the old side of a move.
// Never let an installed workspace or an untracked dist directory decide it.
export function projectResolver(files, read, workspace, forbidden) {
  const projects = new Map()
  const folders = new Map()

  function load(file, parents = new Set()) {
    if (parents.has(file) || forbidden(file) || !files.has(file)) {
      throw new Error('Unresolved project reference - ' + file)
    }

    if (projects.has(file)) {
      return projects.get(file)
    }

    const config = configInfo(file, read(file))
    const active = new Set(parents).add(file)
    const directory = path.dirname(file)
    const references = new Set([file])
    const aliases = new Map()

    for (const name of [config.extends ?? []].flat()) {
      const target = name.startsWith('.')
        ? path.join(directory, name)
        : workspace.get(name)?.config
      const parent = load(files.has(target) ? target : target + '.json', active)

      for (const ref of parent.references) {
        references.add(ref)
      }

      for (const [key, paths] of parent.aliases) {
        aliases.set(key, paths)
      }
    }

    const options = config.compilerOptions ?? {}

    if (options.paths) {
      aliases.clear()
    }

    for (const [alias, targets] of Object.entries(options.paths ?? {})) {
      aliases.set(
        alias,
        targets.map((part) =>
          path.join(directory, options.baseUrl ?? '.', part)
        )
      )
    }

    for (const ref of config.references ?? []) {
      const name = path.join(directory, ref.path)

      const target = name.endsWith('.json')
        ? name
        : path.join(name, 'tsconfig.json')

      for (const input of load(target, active).references) {
        references.add(input)
      }
    }

    const result = { references, aliases }

    projects.set(file, result)

    return result
  }

  function project(dir) {
    if (folders.has(dir)) {
      return folders.get(dir)
    }

    const config = path.join(dir, 'tsconfig.json')
    let info = null

    if (files.has(config)) {
      info = load(config)
    } else if (dir !== '.') {
      info = project(path.dirname(dir))
    }

    folders.set(dir, info)

    return info
  }

  function resolve(file, specifier, config, webRoot) {
    const module = specifier.replace(/[?#].*$/, '')
    const local =
      module === '.' ||
      module === '..' ||
      module.startsWith('./') ||
      module.startsWith('../')

    if (module.startsWith('/')) {
      if (
        !webRoot ||
        path.isAbsolute(webRoot) ||
        webRoot.split('/').includes('..') ||
        module.includes('\\') ||
        module
          .slice(1)
          .split('/')
          .some((part) => !part || part === '..' || part === '.')
      ) {
        return {}
      }

      return { file: resolveFile(files, path.join(webRoot, module.slice(1))) }
    }

    if (local) {
      const base = path.join(path.dirname(file), module)

      return { file: resolveFile(files, base) }
    }

    for (const [alias, targets] of config?.aliases ?? []) {
      const [prefix, suffix] = alias.split('*')
      const partial = suffix !== undefined

      if (
        partial
          ? !module.startsWith(prefix) || !module.endsWith(suffix)
          : module !== alias
      ) {
        continue
      }

      const part = partial
        ? module.slice(prefix.length, module.length - suffix.length)
        : ''

      for (const target of targets) {
        const id = resolveFile(files, target.replace('*', part))

        if (id) {
          return { file: id }
        }
      }

      return {}
    }

    const name = module
      .split('/')
      .slice(0, module.startsWith('@') ? 2 : 1)
      .join('/')
    const provider = workspace.get(name)

    if (!provider) {
      return { external: name }
    }

    const key = module === name ? '.' : '.' + module.slice(name.length)

    return {
      file: provider.entries?.[key],
      manifest: provider.manifest,
      config: provider.config
    }
  }

  return { resolve, project }
}

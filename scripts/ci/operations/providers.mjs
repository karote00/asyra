import { posix as path } from 'node:path'
import { configInfo } from './syntax.mjs'

function sourceTarget(directory, definition, config, files) {
  const target =
    typeof definition === 'string'
      ? definition
      : (definition?.types ?? definition?.import ?? definition?.default)

  if (typeof target !== 'string') {
    return
  }

  const output = path.join(directory, target)

  if (files.has(output)) {
    return output
  }

  const { rootDir, outDir } = config.compilerOptions ?? {}

  if (!outDir) {
    return
  }

  const suffix = path.relative(path.join(directory, outDir), output)

  if (suffix.startsWith('..')) {
    return
  }

  const roots = rootDir
    ? [rootDir]
    : (config.include ?? []).map((glob) => glob.split('/')[0])
  const candidates = new Set()

  for (const root of roots) {
    if (root.includes('*')) {
      continue
    }

    const base = path.join(
      directory,
      root,
      suffix.replace(/(?:\.d)?\.[cm]?[tj]sx?$/, '')
    )

    for (const ext of ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx']) {
      if (files.has(base + ext)) {
        candidates.add(base + ext)
      }
    }
  }

  return candidates.size === 1 ? [...candidates][0] : undefined
}

export function workspaceProviders(files, read) {
  const providers = new Map()

  if (!files.has('package.json')) {
    return providers
  }

  const { workspaces = [] } = JSON.parse(read('package.json'))

  for (const manifest of files) {
    if (!manifest.endsWith('/package.json')) {
      continue
    }

    const directory = path.dirname(manifest)

    if (!workspaces.some((pattern) => path.matchesGlob(directory, pattern))) {
      continue
    }

    const {
      name,
      exports: published,
      main,
      types,
      dependencies,
      optionalDependencies,
      peerDependencies
    } = JSON.parse(read(manifest))

    if (!name || providers.has(name)) {
      throw new Error('Ambiguous workspace - ' + manifest)
    }

    const project = path.join(directory, 'tsconfig.json')
    const config = files.has(project) ? project : undefined
    let entries
    let runtime

    providers.set(name, {
      manifest,
      config,

      runtimeTools: Object.entries({
        ...peerDependencies,
        ...optionalDependencies,
        ...dependencies
      })
        .filter(([, range]) => !range.startsWith('workspace:'))
        .map(([name]) => name),

      get runtime() {
        if (!runtime) {
          const table =
            published &&
            Object.keys(published).some((key) => key.startsWith('.'))
              ? published
              : { '.': published ?? main }

          runtime = Object.fromEntries(
            Object.entries(table).map(([key, value]) => {
              const target =
                typeof value === 'string'
                  ? value
                  : (value?.import ?? value?.default)

              return [
                key,
                typeof target === 'string' ? path.join(directory, target) : null
              ]
            })
          )
        }

        return runtime
      },

      get entries() {
        if (entries) {
          return entries
        }

        const options = config ? configInfo(config, read(config)) : {}
        let table = { '.': published ?? types ?? main }

        if (
          published &&
          Object.keys(published).some((key) => key.startsWith('.'))
        ) {
          table = published
        }

        entries = Object.fromEntries(
          Object.entries(table).map(([key, target]) => [
            key,
            sourceTarget(directory, target, options, files)
          ])
        )

        return entries
      }
    })
  }

  return providers
}

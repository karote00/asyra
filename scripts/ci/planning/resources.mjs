import { posix as path } from 'node:path'
import { lockedPackages, protocol } from './locks.mjs'
import { digest } from './identity.mjs'
import { dedicatedSource } from '../operations/boundary.mjs'

const indirect = new Map([
  ['gray-matter', 'context-rag'],
  ['js-yaml', 'gray-matter'],
  ['@microsoft/api-extractor', 'vite-plugin-dts'],
  ['@tailwindcss/node', '@tailwindcss/vite']
])
const settings = [
  '.yarnrc.yml',
  '.npmrc',
  '.yarnrc',
  '.node-version',
  '.nvmrc',
  '.tool-versions'
]
const installed = new Set(['tsc', 'build', 'vitest', 'supervised'])

const fingerprint = (obj) =>
  Object.fromEntries(
    Object.entries(obj).map(([name, value]) => [name, protocol(value)])
  )

function confirm(entry, manifest, file) {
  if (
    ['preinstall', 'install', 'postinstall', 'prepare'].some((k) =>
      Object.hasOwn(manifest.scripts ?? {}, k)
    )
  ) {
    throw new Error('Uncontrolled install lifecycle - ' + file)
  }

  const dependencies = fingerprint({
    ...manifest.dependencies,
    ...manifest.optionalDependencies,
    ...manifest.devDependencies
  })

  if (digest(entry?.dependencies ?? {}) !== digest(dependencies)) {
    throw new Error('Workspace lock mismatch - ' + file)
  }

  return dependencies
}

export function resourceIndex({ files, read, platform, prefetch }) {
  const inputs = new Set(files)
  const root = JSON.parse(read('package.json'))
  const locks = lockedPackages(read('yarn.lock'), root.resolutions ?? {})
  const workspace = new Map()
  const available = new Map()
  const common = settings.filter((f) => inputs.has(f))
  const environment = [
    platform,
    root.packageManager,
    common.map((f) => [f, digest(read(f))])
  ]

  const workspaceManifests = files
    .filter(
      (f) =>
        f.endsWith('/package.json') &&
        root.workspaces.some((pattern) =>
          path.matchesGlob(path.dirname(f), pattern)
        )
    )
    .sort()

  prefetch?.(workspaceManifests)
  for (const file of ['package.json', ...workspaceManifests]) {
    const owner = path.dirname(file)
    const data = file === 'package.json' ? root : JSON.parse(read(file))
    const { entry } = locks.resolve(data.name, 'workspace:' + owner)
    const deps = confirm(entry, data, file)

    for (const [name, range] of Object.entries(deps)) {
      if (!available.has(name)) {
        available.set(name, new Set())
      }

      available.get(name).add(range)
    }

    workspace.set(owner, { file, deps, data })
  }

  const profiles = new Map()
  const materials = new Map()

  function resources(row) {
    if (!row.tools?.length) {
      return []
    }

    const local = installed.has(row.runner) ? workspace.get(row.owner) : null

    if (installed.has(row.runner) && !local) {
      throw new Error('Unregistered operation owner - ' + row.owner)
    }

    function select(name, optional = false) {
      if (dedicatedSource(name)) {
        if (optional) {
          return
        }

        throw new Error('Dedicated tool in source profile - ' + name)
      }

      const version = local?.deps[name] ?? workspace.get('.').deps[name]

      if (version) {
        return version
      }

      if (optional) {
        return
      }

      const via = indirect.get(name)

      if (via) {
        const linked = locks.resolve(via, select(via)).entry.dependencies[name]

        if (linked) {
          return linked
        }
      }

      const choices = [...(available.get(name) ?? [])]
        .filter((range) => {
          if (name !== '@types/node') {
            return true
          }

          const engine = local?.data.engines?.node ?? root.engines?.node
          const major = /^(\d+)\.x$/.exec(engine)?.[1]

          return (
            major !== undefined &&
            locks.resolve(name, range).entry.version.split('.')[0] === major
          )
        })
        .sort()

      if (
        choices.length &&
        new Set(choices.map((v) => locks.resolve(name, v).entry.resolution))
          .size === 1
      ) {
        return choices[0]
      }

      throw new Error('Unknown or ambiguous tool - ' + name)
    }

    const compiles =
      Boolean(row.aliases || row.editor) ||
      row.tool === 'tsc' ||
      row.runner === 'tsc'
    const key = JSON.stringify([
      compiles,
      ['vitest', 'supervised'].includes(row.runner),
      Boolean(row.svg),
      local?.file,
      row.tools,
      row.runner === 'tsc' || row.runner === 'build'
    ])

    if (!profiles.has(key)) {
      const roots = {}
      const manifests = new Set(['package.json'])
      const links = {}

      function include(owner, top) {
        const member = workspace.get(owner)

        if (!member) {
          throw new Error('Unregistered local dependency - ' + owner)
        }

        if (links[owner]) {
          return
        }

        const { data, deps, file } = member

        manifests.add(file)
        links[owner] = [
          data.name,
          data.version,
          data.peerDependencies ?? {},
          data.peerDependenciesMeta ?? {},
          data.dependenciesMeta ?? {},
          data.os ?? [],
          data.cpu ?? []
        ]
        for (const [name, range] of Object.entries(deps)) {
          if (range.startsWith('workspace:')) {
            include(
              locks
                .resolve(name, range)
                .entry.resolution.split('workspace:')[1],
              false
            )
          } else if (
            data.dependencies?.[name] ||
            data.optionalDependencies?.[name] ||
            (top &&
              name.startsWith('@types/') &&
              ['tsc', 'build'].includes(row.runner))
          ) {
            roots[name] = select(name)
          }
        }

        for (const name of Object.keys(data.peerDependencies ?? {})) {
          const spec = select(
            name,
            Boolean(data.peerDependenciesMeta?.[name]?.optional)
          )

          if (spec && !spec.startsWith('workspace:')) {
            roots[name] = spec
          }
        }
      }

      if (local) {
        include(row.owner, true)
      }

      for (const tool of row.tools) {
        roots[tool] = select(tool)
      }

      if (compiles) {
        // External source modules can supply declarations through a sibling
        // @types package. Do not inherit ambient types from a parent checkout.
        for (const name of Object.keys(roots)) {
          if (name.startsWith('@types/')) {
            continue
          }

          const declaration =
            '@types/' + name.replace(/^@/, '').replace('/', '__')

          if (!roots[declaration] && available.has(declaration)) {
            roots[declaration] = select(declaration)
          }
        }
      }

      const { patches, ...project } = locks.project(roots, select)
      const patchIds = patches.map((file) => [file, digest(read(file))])
      const inputs = [...manifests, ...common, 'yarn.lock', ...patches].sort()
      const kind = local ? 'installation' : 'tools'
      const record = { kind, inputs, project, owner: local ? row.owner : '.' }

      const packageKey = digest([kind, project, patchIds, environment])

      if (!materials.has(packageKey)) {
        materials.set(packageKey, {
          kind,
          key: packageKey,
          project,
          inputs: ['package.json', ...common, 'yarn.lock', ...patches].sort()
        })
      }

      const services = []

      if (['vitest', 'supervised'].includes(row.runner)) {
        const runner = locks.resolve(
          'vitest',
          project.dependencies.vitest
        ).entry

        const add = (owner, range) => {
          const vite = locks.resolve('vite', range).entry
          const version = locks.resolve('esbuild', vite.dependencies.esbuild)
            .entry.version

          if (!services.some((service) => service.version === version)) {
            services.push({ owner, tool: 'esbuild', version })
          }
        }

        add('vitest', runner.dependencies.vite)
        if (row.svg) {
          if (!project.dependencies['vite-plugin-svgr']) {
            throw new Error('Missing SVG plugin - ' + row.id)
          }

          add('vite-plugin-svgr', project.dependencies.vite)
        }
      }

      profiles.set(key, [
        {
          ...record,
          ...(services.length ? { services } : {}),
          key: digest([record, links, packageKey]),
          material: materials.get(packageKey)
        }
      ])
    }

    return profiles.get(key)
  }

  return { resources }
}

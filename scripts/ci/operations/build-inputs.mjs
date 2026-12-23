import { manifestReaders } from './build-readers.mjs'
import { editorInputs } from './editor-inputs.mjs'
import { createHash } from 'node:crypto'
import { isBuiltin } from 'node:module'
import { posix as path } from 'node:path'
import { projectResolver } from './resolve.mjs'
import { fileLinks } from './syntax.mjs'
import { snapshotBoundary } from './boundary.mjs'
import { accessContracts } from './access.mjs'
import { workspaceProviders } from './providers.mjs'

export const sourceFile = (f) =>
  !/(?:^|\/)__tests__\/|\.(test|spec|type-test)\.[cm]?[tj]sx?$/.test(f)

export function buildInputs(
  files,
  read,
  workspaces,
  forbidden = snapshotBoundary(files, read),
  links,
  shared = {}
) {
  const byName = new Map(workspaces.map((w) => [w.name, w]))
  const names = new Set(files)
  const providers = shared.providers ?? workspaceProviders(names, read)
  const bindings =
    shared.bindings ??
    accessContracts(files, read, providers, forbidden, shared.prefetch)
  const { project: projectAt, resolve } = projectResolver(
    names,
    read,
    providers,
    forbidden
  )
  const syntax = new Map()

  const parse = (file) => {
    if (!syntax.has(file)) {
      syntax.set(file, links ? links(file) : fileLinks(file, read(file)))
    }

    return syntax.get(file)
  }

  const members = new Map()

  for (const w of workspaces) {
    const prefix = w.dir + '/'

    members.set(
      w.dir,
      files
        .filter(
          (f) =>
            f.startsWith(prefix) &&
            sourceFile(f) &&
            !/\.stories\.[cm]?[jt]sx?$/.test(f) &&
            !forbidden(f) &&
            !/\.gitignore$/.test(f)
        )
        .map((f) => f.slice(prefix.length))
    )
  }

  // Batch admitted stylesheet inputs across workspaces before resolving imports.
  shared.prefetch?.(
    [...members].flatMap(([owner, paths]) =>
      paths
        .filter(
          (f) =>
            f.endsWith('.css') &&
            /^(?:src|public|app|components|workers|lib)\//.test(f)
        )
        .map((f) => owner + '/' + f)
    )
  )

  return function select(ws, tool, project, compiler, args = []) {
    const { dir } = ws
    const sources = new Set()
    const inputs = new Set([dir + '/package.json'])
    const needs = new Set()

    const add = (w, pattern) => {
      for (const item of members.get(w.dir)) {
        if (pattern.test(item)) {
          sources.add(w.dir + '/' + item)
        }
      }
    }

    if (project) {
      for (const file of project) {
        sources.add(file)
      }
    } else {
      add(ws, /^(?:src\/|public\/|tsconfig\.json$)/)
      if (tool === 'vite') {
        add(ws, /^(?:[^/]+\.html$|(?:tailwind|postcss)\.config\.\w+$)/)
        const config = dir + '/' + (args[2] ?? 'vite.config.ts')

        if (
          !names.has(config) ||
          forbidden(config) ||
          (names.has(dir + '/vite.build.config.ts') &&
            !config.endsWith('/vite.build.config.ts'))
        ) {
          throw new Error('Missing Vite config - ' + dir)
        }

        sources.add(config)
      } else if (tool === 'next') {
        add(
          ws,
          /^(?:app\/|components\/|workers\/|lib\/|(?:next|postcss)\.config\.\w+$)/
        )

        const reader = bindings[dir + '/lib/content.mjs']

        if (!reader) {
          throw new Error('Undeclared site content - ' + dir)
        }

        for (const list of Object.values(reader.reads ?? {})) {
          for (const target of list) {
            inputs.add(target)
          }
        }
      } else if (tool === 'node') {
        add(ws, /^(?:app\.definition\.mjs$|build\.mjs$|build-inputs\/)/)
      } else {
        throw new Error('Unknown producer - ' + dir)
      }
    }

    const imports = new Map()
    const external = new Set()
    const issues = new Set()

    function include(target, via) {
      if (
        !names.has(target) ||
        forbidden(target) ||
        (!project && !sourceFile(target))
      ) {
        issues.add(via + ' -> ' + target)

        return
      }

      sources.add(target)
      if (!imports.has(via)) {
        imports.set(via, new Set())
      }

      imports.get(via).add(target)
    }

    const editor =
      tool === 'node'
        ? editorInputs({ ws, byName, inputs, include, external, read, parse })
        : undefined

    shared.prefetch?.([...sources].filter((file) => file.endsWith('.css')))
    for (const file of sources) {
      inputs.add(file)
      if (file.endsWith('.css')) {
        for (const [, target] of read(file).matchAll(
          /@(?:config|import|plugin|reference)\s+['"]([^'"]+)['"]/g
        )) {
          if (target.startsWith('.')) {
            include(path.join(path.dirname(file), target), file)
          } else if (target === 'tailwindcss') {
            external.add(target)
          }
        }
      }

      if (!/\.[cm]?[jt]sx?$/.test(file)) {
        continue
      }

      const info = parse(file)

      if (tool === 'vite') {
        for (const entry of info.ssr ?? []) {
          if (
            !entry ||
            !entry.startsWith('/') ||
            path.normalize(entry) !== entry ||
            entry.includes('..')
          ) {
            throw new Error('Unresolved SSR module - ' + file)
          }

          include(dir + entry, file)
        }
      }

      if (tool === 'node') {
        for (const probe of info.probes ?? []) {
          if (probe.kind === 'metadata' && probe.path && !probe.relative) {
            if (
              !names.has(probe.path) ||
              forbidden(probe.path) ||
              !sourceFile(probe.path)
            ) {
              throw new Error('Missing SDK copy source - ' + probe.path)
            }

            inputs.add(probe.path)
            if (probe.path === 'scripts/sdk-workspace-host.mjs') {
              editor.host = createHash('sha256')
                .update(read(probe.path))
                .digest('hex')
            }
          }
        }
      }

      const ctx = projectAt(path.dirname(file))

      for (const config of ctx?.references ?? []) {
        inputs.add(config)
      }

      if (info.computedImports.length || info.unresolved || info.invalid) {
        issues.add('Unresolved source - ' + file)
      }

      for (const specifier of info.modules) {
        if (tool === 'tsc' && isBuiltin(specifier)) {
          external.add('@types/node')
        }

        if (forbidden(specifier)) {
          issues.add('Forbidden import - ' + file + ' - ' + specifier)
          continue
        }

        const name = specifier
          .split('/')
          .slice(0, specifier.startsWith('@') ? 2 : 1)
          .join('/')
        const dep = byName.get(name)

        if (
          dep &&
          dep.dir !== dir &&
          dep.group !== 'apps' &&
          !dep.sourceExports?.length
        ) {
          inputs.add(dep.dir + '/package.json')
          if (dep.contentOnly) {
            add(dep, /./)
          } else if (dep.buildTask) {
            needs.add('build:' + dep.dir)
          } else {
            issues.add('No producer - ' + name)
          }

          continue
        }

        if (compiler && /^\.{1,2}(?:\/|$)/.test(specifier)) {
          const selected = compiler.relativeModule(file, specifier, inputs)

          if (selected) {
            include(selected, file)
            continue
          }
        }

        const target = resolve(file, specifier, ctx, bindings[file]?.webRoot)

        if (target.manifest) {
          inputs.add(target.manifest)
        }

        if (target.external) {
          if (!isBuiltin(specifier) && !/^[a-z]+:/.test(specifier)) {
            external.add(target.external)
          }
        } else if (target.file) {
          include(target.file, file)
        } else {
          const generated = path.relative(
            dir + '/src',
            path.join(path.dirname(file), specifier)
          )

          if (tool === 'node' && specifier.startsWith('.')) {
            const virtual = path.join(path.dirname(file), specifier)
            const fromRoot = path.relative(dir, virtual)
            const roots = JSON.parse(read(dir + '/tsconfig.json'))
              .compilerOptions.rootDirs
            const [entry, ...parts] = fromRoot.split('/')
            const name = parts.join('/').replace(/\.js$/, '.ts')

            if (
              roots.includes(entry) &&
              roots.some((root) => sources.has(dir + '/' + root + '/' + name))
            ) {
              continue
            }

            const shared = ws.dependencies
              .map((n) => byName.get(n))
              .find((d) => d.dir === 'sdk/sdk-components')

            if (
              shared &&
              name.startsWith('shared/') &&
              names.has(shared.dir + '/src/' + name)
            ) {
              needs.add('build:' + shared.dir)
              inputs.add(shared.dir + '/package.json')
              continue
            }

            if (editor.virtual.includes(generated)) {
              continue
            }
          }

          issues.add(file + ' -> ' + specifier)
        }
      }
    }

    if (issues.size) {
      throw new Error('Build closure - ' + [...issues].slice(0, 6).join(', '))
    }

    if (
      tool === 'node' &&
      (!editor?.host || !editor.types.length || !inputs.has(editor.entry))
    ) {
      throw new Error('Missing editor input - ' + dir)
    }

    // Code bundled for later execution does not run during a build.
    // Follow the actual config/plugin closure separately from program inputs.
    const importedManifests = manifestReaders({
      sources,
      inputs,
      imports,
      tool,
      parse,
      bindings,
      dir
    })

    return { inputs, needs, external, editor, importedManifests }
  }
}

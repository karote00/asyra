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
  links
) {
  const byName = new Map(workspaces.map((w) => [w.name, w]))
  const names = new Set(files)
  const providers = workspaceProviders(names, read)
  const bindings = accessContracts(files, read, providers, forbidden)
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

  const outputs = new Map()

  function editorOutputs(dir) {
    if (!outputs.has(dir)) {
      const config = read(dir + '/app.definition.mjs')
      const types = /filename:\s*['"]([\w-]+)\.d\.ts['"]/.exec(config)

      if (!types) {
        throw new Error('Missing SDK declaration output - ' + dir)
      }

      const entries = new Set([
        'generated/api.js',
        'workspace-assets.js',
        'workspace-host.js',
        types[1] + '.js'
      ])
      const helper = dir + '/build-inputs/sdk-types.mjs'
      const source = read(helper)

      for (const filename of parse(helper).declarationWrites) {
        entries.add(filename.replace(/\.d\.ts$/, '.js'))
      }

      for (const [, name] of source.matchAll(
        /\['[\w-]+',\s*'([\w-]+-registry)'\]/g
      )) {
        entries.add(name + '.js')
      }

      outputs.set(dir, entries)
    }

    return outputs.get(dir)
  }

  return function select(ws, tool, project, compiler) {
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
        add(
          ws,
          /^(?:[^/]+\.html$|(?:vite|tailwind|postcss)\.config\.\w+$|app-environment\.\w+$|vtracer-tool-server\.\w+$|server\/)/
        )
        if (!sources.has(dir + '/vite.config.ts')) {
          throw new Error('Missing Vite config - ' + dir)
        }
      } else if (tool === 'next') {
        add(
          ws,
          /^(?:app\/|components\/|assets\/|lib\/|(?:next|postcss)\.config\.\w+$)/
        )
        for (const file of files) {
          if (file.startsWith('docs/public/')) {
            inputs.add(file)
          }
        }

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
        for (const file of files) {
          if (
            /^scripts\/sdk-(?:editor-package|generate|workspace-(?:bundle|build|contract|types))\.mjs$/.test(
              file
            )
          ) {
            sources.add(file)
          }
        }
      } else {
        throw new Error('Unknown producer - ' + dir)
      }
    }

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
    }

    if (tool === 'node') {
      for (const name of ws.dependencies) {
        const dependency = byName.get(name)

        if (dependency.group === 'apps') {
          inputs.add(dependency.dir + '/package.json')
          inputs.add(dependency.dir + '/tsconfig.json')
          const definition = read(dir + '/app.definition.mjs')

          for (const match of definition.matchAll(
            /(?:ambientTypes|files):\s*\[([^\]]*)\]/g
          )) {
            for (const [, entry] of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
              include(
                dependency.dir +
                  '/' +
                  (entry.startsWith('src/') ? entry : 'src/' + entry),
                dir
              )
            }
          }

          if (
            names.has(dependency.dir + '/src/properties/inspector-registry.ts')
          ) {
            include(
              dependency.dir + '/src/properties/inspector-registry.ts',
              dir
            )
          }
        }
      }
    }

    for (const file of sources) {
      inputs.add(file)
      if (!/\.[cm]?[jt]sx?$/.test(file)) {
        continue
      }

      const info = parse(file)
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

        if (dep && dep.dir !== dir && dep.group !== 'apps') {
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

            if (editorOutputs(dir).has(generated)) {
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

    return { inputs, needs, external }
  }
}

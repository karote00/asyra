import { posix as path } from 'node:path'
import { forbiddenSource } from '../source-test-policy.cjs'
import applications from './access/applications.json' with { type: 'json' }
import packages from './access/packages.json' with { type: 'json' }
import tooling from './access/tooling.json' with { type: 'json' }

// Bind a computed input to the same immutable tree as its reader. Derived
// menus are lazy so a narrow operation never opens unrelated manifests.
export function accessContracts(files, read) {
  const declarations = Object.create(null)
  const design = 'apps/asyra-design/'
  const site = 'apps/asyra-framework-site/'

  const safe = (file) => !forbiddenSource(file)

  const json = (file) => JSON.parse(read(file))

  const publicDocs = 'docs/public/'

  const source = (dir) =>
    files.filter(
      (file) =>
        file.startsWith(dir + '/src/') &&
        !file.includes('/__tests__/') &&
        /\.[cm]?[jt]sx?$/.test(file)
    )

  const selectors = {
    designCode: () =>
      files.filter(
        (file) =>
          file.startsWith(design) &&
          /\.(?:[cm]?js|json|tsx?)$/.test(file) &&
          safe(file)
      ),

    designProduction: () =>
      files.filter(
        (file) =>
          file === 'apps/asyra-design/collaboration-server.ts' ||
          (/^apps\/asyra-design\/(?:server|src)\//.test(file) &&
            !file.includes('/__tests__/') &&
            /\.(?:tsx?|mjs)$/.test(file))
      ),

    ordinaryContracts: () =>
      files.filter(
        (file) =>
          /^(?:apps\/asyra-design\/server|scripts)\/__tests__\/[^/]+\.(?:test|spec)\.(?:tsx?|mjs)$/.test(
            file
          ) && safe(file)
      ),

    references: () => {
      const folder = design + 'test-data/knowledge-evaluation/'

      return json(folder + 'architecture-101.json').attachments.map(
        (item) => folder + item.path
      )
    },

    motion: () => {
      const base = site + 'public/motion/'
      const motion = json(base + 'provenance.json')

      return [base + motion.video.file, base + motion.poster.file]
    },

    publicPages: () =>
      json(publicDocs + 'content-manifest.json').pages.map(
        (page) => publicDocs + page.path
      ),

    publicSources: () => [
      ...json(publicDocs + 'generated/source-map.json').pages.flatMap((page) =>
        page.sources.map((ref) => ref.path)
      ),
      ...json(publicDocs + 'generated/package-reference.json').packages.flatMap(
        (row) => [row.contractPath, row.guidePath, row.manifestPath]
      )
    ],

    'render-engine-pixi': () => source('packages/render-engine-pixi'),

    'render-engine': () => source('packages/render-engine'),

    render: () =>
      files.filter(
        (file) =>
          file.startsWith('packages/render/src/') &&
          /\.[cm]?[jt]sx?$/.test(file) &&
          safe(file)
      )
  }
  const selections = new Map()

  function expand(name) {
    if (!name.startsWith('$')) {
      return [name]
    }

    const key = name.slice(1)

    if (!Object.hasOwn(selectors, key)) {
      throw new Error('Unknown input declaration - ' + key)
    }

    if (!selections.has(key)) {
      const items = selectors[key]()

      if (
        !items.length ||
        items.some(
          (file) =>
            !file ||
            file.startsWith('/') ||
            file.split('/').includes('..') ||
            path.normalize(file) !== file ||
            !safe(file)
        )
      ) {
        throw new Error('Invalid derived inputs - ' + key)
      }

      selections.set(key, [...new Set(items)].sort())
    }

    return selections.get(key)
  }

  for (const group of [applications, packages, tooling]) {
    for (const [file, rule] of Object.entries(group)) {
      if (Object.hasOwn(declarations, file)) {
        throw new Error('Duplicate reader - ' + file)
      }

      Object.defineProperty(declarations, file, {
        enumerable: true,

        get() {
          if (!rule.reads) {
            return rule
          }

          const reads = Object.fromEntries(
            Object.entries(rule.reads).map(([expr, targets]) => [
              expr,
              targets.flatMap(expand)
            ])
          )

          return { ...rule, reads }
        }
      })
    }
  }

  return declarations
}

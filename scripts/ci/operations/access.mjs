import ts from 'typescript'
import { workspaceProviders } from './providers.mjs'
import { toolingSelectors } from './tooling.mjs'
import { documentationSelectors } from './documentation.mjs'
import { posix as path } from 'node:path'
import { dedicatedSource } from './boundary.mjs'

// Bind a computed input to the same immutable tree as its reader. Derived
// menus are lazy so a narrow operation never opens unrelated manifests.
export function accessContracts(
  files,
  read,
  providers = workspaceProviders(new Set(files), read),
  forbidden = dedicatedSource,
  prefetch
) {
  const declarations = Object.create(null)
  const design = 'apps/asyra-design/'
  const site = 'apps/asyra-framework-site/'

  const safe = (file) => !forbidden(file)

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
    ...documentationSelectors(files, read, providers, prefetch),
    ...toolingSelectors(files, providers, json),

    evaluationReferences: (id) => {
      evaluations ??= evaluationReferences(read)

      return id ? (evaluations.get(id) ?? []) : [...evaluations.values()].flat()
    },

    homeImages: () =>
      Array.from(
        read(site + '__tests__/home-integration.test.mjs').matchAll(
          /['"](public\/product-evidence\/[\w.-]+[.]webp)['"]/g
        ),
        (match) => site + match[1]
      ),

    designCode: () =>
      files.filter(
        (file) =>
          file.startsWith(design) &&
          /\.(?:[cm]?js|json|tsx?)$/.test(file) &&
          safe(file)
      ),

    designScripts: () =>
      expand('$designCode').filter((file) => !file.endsWith('.json')),

    designApiOwners: () => {
      const entry = design + 'server/__tests__/basic-api-contracts.test.ts'
      const syntax = ts.createSourceFile(
        entry,
        read(entry),
        ts.ScriptTarget.Latest,
        true
      )
      const paths = []

      function inspect(node) {
        if (
          ts.isVariableDeclaration(node) &&
          node.name.getText(syntax) === 'sources'
        ) {
          if (
            !node.initializer ||
            !ts.isObjectLiteralExpression(node.initializer) ||
            paths.length
          ) {
            throw new Error('Expected one literal public API source map')
          }

          for (const property of node.initializer.properties) {
            const pair = property.initializer

            if (
              !pair ||
              !ts.isArrayLiteralExpression(pair) ||
              pair.elements.length !== 2 ||
              !pair.elements.every(ts.isStringLiteral)
            ) {
              throw new Error('Expected a source file and public API owner')
            }

            paths.push(pair.elements[0].text)
          }
        }

        ts.forEachChild(node, inspect)
      }

      inspect(syntax)

      return paths
    },

    designSelectors: () => {
      const scripts = json(design + 'package.json').scripts
      const groups = scripts['test:ci']
        .split(' && ')
        .map((call) => call.replace(/^npm run /, ''))

      groups.push('test:server-response-harness')

      return groups.flatMap((name) =>
        scripts[name]
          .split(/\s+/)
          .filter((part) => /\.test\.[cm]?[jt]sx?$/.test(part))
          .map((part) => design + part)
      )
    },

    designTypeProof: () =>
      json(design + 'tsconfig.flow-proof.json').include.map(
        (file) => design + file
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
  let evaluations
  const selections = new Map()

  function expand(name) {
    if (!name.startsWith('$')) {
      return [name]
    }

    const key = name.slice(1)

    const [selector, argument, ...extra] = key.split(':')

    if (
      !Object.hasOwn(selectors, selector) ||
      extra.length ||
      (argument !== undefined &&
        (selector !== 'evaluationReferences' || !argument))
    ) {
      throw new Error('Unknown input declaration - ' + key)
    }

    if (!selections.has(key)) {
      const items = selectors[selector](argument)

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

  const manifests = files
    .filter((file) =>
      /^scripts\/ci\/operations\/access\/[^/]+\.json$/.test(file)
    )
    .sort()

  prefetch?.(manifests)
  for (const manifest of manifests) {
    const group = json(manifest)

    for (const [file, rule] of Object.entries(group)) {
      if (Object.hasOwn(declarations, file)) {
        throw new Error('Duplicate reader - ' + file)
      }

      Object.defineProperty(declarations, file, {
        enumerable: true,

        get() {
          const expandTargets = (entries) =>
            Object.fromEntries(
              Object.entries(entries).map(([expr, targets]) => [
                expr,
                targets.flatMap(expand)
              ])
            )

          const result = { ...rule }

          if (rule.reads) {
            result.reads = expandTargets(rule.reads)
          }

          if (rule.readsByEntry) {
            const scopes = new Map()

            for (const [entry, bindings] of Object.entries(rule.readsByEntry)) {
              const scope = expandTargets(bindings)

              for (const [expr, values] of Object.entries(scope)) {
                const allowed = new Set(result.reads?.[expr])

                if (
                  !values.length ||
                  values.some((value) => !allowed.has(value))
                ) {
                  throw new Error(
                    'Invalid reader scope - ' + file + ' - ' + entry
                  )
                }
              }

              scopes.set(entry, { ...result.reads, ...scope })
            }

            result.readsByEntry = scopes
          }

          if (rule.probes) {
            result.probes = Object.fromEntries(
              Object.entries(rule.probes).map(([kind, values]) => [
                kind,
                expandTargets(values)
              ])
            )
          }

          for (const key of [
            'data',
            'modules',
            'presence',
            'typeSources',
            'independent'
          ]) {
            if (rule[key]) {
              result[key] = rule[key].flatMap(expand)
            }
          }

          return result
        }
      })
    }
  }

  return declarations
}

function evaluationReferences(read) {
  const file = 'scripts/agent-evals/catalog.mjs'
  const syntax = ts.createSourceFile(
    file,
    read(file),
    ts.ScriptTarget.Latest,
    true
  )
  const list = syntax.statements
    .filter(ts.isVariableStatement)
    .flatMap((node) => node.declarationList.declarations)
    .find((entry) => entry.name.getText(syntax) === 'cases')?.initializer

  if (!list || !ts.isArrayLiteralExpression(list)) {
    throw new Error('Missing evaluation cases')
  }

  const byId = new Map()

  for (const entry of list.elements) {
    const id = entry.properties?.find(
      (p) => p.name?.getText(syntax) === 'id'
    )?.initializer

    if (!id || !ts.isStringLiteral(id) || byId.has(id.text)) {
      throw new Error('Invalid evaluation id')
    }

    const refs = entry.properties?.find(
      (p) => p.name?.getText(syntax) === 'references'
    )?.initializer

    if (
      !refs ||
      !ts.isArrayLiteralExpression(refs) ||
      !refs.elements.length ||
      !refs.elements.every(ts.isStringLiteral)
    ) {
      throw new Error('Expected explicit evaluation references')
    }

    byId.set(
      id.text,
      refs.elements.map((value) => value.text)
    )
  }

  return byId
}

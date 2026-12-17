import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const appDirectory = path.resolve(import.meta.dirname, '..')
const nodeBuiltins = new Set(
  builtinModules.flatMap((name) => [name, 'node:' + name])
)

for (const specifier of [
  '@asyra/ai-agent-runtime',
  '@asyra/ai-agent-runtime/node',
  '@asyra/ai-agent-runtime/schema'
]) {
  test(`${specifier} does not pull other framework execution owners into the backend`, async () => {
    const entry = fileURLToPath(import.meta.resolve(specifier))
    const runtimeDirectory = path.resolve(
      path.dirname(
        fileURLToPath(import.meta.resolve('@asyra/ai-agent-runtime'))
      ),
      '..'
    )
    const result = await build({
      configFile: false,
      logLevel: 'silent',
      ssr: { noExternal: true },
      build: {
        ssr: entry,
        write: false,
        minify: false,
        rolldownOptions: {
          external: specifier.endsWith('/schema') ? ['lodash'] : []
        }
      }
    })
    const chunks = (Array.isArray(result) ? result : [result])
      .flatMap((item) => item.output)
      .filter((item) => item.type === 'chunk')
    const modules = chunks.flatMap((chunk) => Object.keys(chunk.modules))

    assert.ok(modules.includes(entry))
    assert.deepEqual(
      modules.filter((file) => !file.startsWith(runtimeDirectory + path.sep)),
      [],
      'Runtime must not bundle Core, renderer, Design or another execution owner'
    )
    assert.deepEqual(
      chunks
        .flatMap((chunk) => [...chunk.imports, ...chunk.dynamicImports])
        .filter(
          (name) =>
            !nodeBuiltins.has(name) &&
            !(specifier.endsWith('/schema') && name === 'lodash')
        ),
      [],
      'Only declared adapter dependencies may remain external'
    )
    if (specifier.endsWith('/schema')) {
      assert.ok(chunks.some((chunk) => chunk.imports.includes('lodash')))
      const manifest = JSON.parse(
        readFileSync(path.join(runtimeDirectory, 'package.json'), 'utf8')
      )

      assert.equal(typeof manifest.peerDependencies.lodash, 'string')
      assert.equal(manifest.peerDependenciesMeta.lodash.optional, true)
    }

    if (specifier === '@asyra/ai-agent-runtime') {
      assert.deepEqual(
        chunks.flatMap((chunk) => chunk.imports),
        []
      )
    }
  })
}

test('the public batch runner loads without Core, rendering or AI Runtime', async () => {
  const entry = fileURLToPath(
    import.meta.resolve('@asyra/preset/batch-actions')
  )
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    ssr: { noExternal: true },
    build: { ssr: entry, write: false, minify: false }
  })
  const chunks = (Array.isArray(result) ? result : [result])
    .flatMap((item) => item.output)
    .filter((item) => item.type === 'chunk')

  assert.deepEqual(
    chunks.flatMap((chunk) => Object.keys(chunk.modules)),
    [entry]
  )
  assert.deepEqual(
    chunks.flatMap((chunk) => [...chunk.imports, ...chunk.dynamicImports]),
    []
  )
})

test('the public Group bounds entrypoint loads only its canonical pure geometry dependency', async () => {
  const entry = fileURLToPath(import.meta.resolve('@asyra/preset/group-bounds'))
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    ssr: { noExternal: true },
    build: {
      ssr: entry,
      write: false,
      minify: false
    }
  })
  const results = Array.isArray(result) ? result : [result]
  const chunks = results
    .flatMap((item) => item.output)
    .filter((item) => item.type === 'chunk')
  const utilsDirectory = path.dirname(
    fileURLToPath(import.meta.resolve('@asyra/utils'))
  )
  const geometryEntry = path.join(utilsDirectory, 'render/geometry-bounds.js')

  // Exact owner closure: a new dependency must be reviewed, not silently allowed
  // merely because it lives somewhere in Utils. The unused point transform
  // is tree-shaken from this consumer; the ellipse calculation remains shared.
  assert.deepEqual(
    chunks.flatMap((chunk) => Object.keys(chunk.modules)).sort(),
    [entry, geometryEntry].sort()
  )
  assert.equal(
    fileURLToPath(import.meta.resolve('@asyra/utils/geometry-bounds')),
    geometryEntry
  )
  const rootGeometry = await import('@asyra/utils')
  const narrowGeometry = await import('@asyra/utils/geometry-bounds')

  assert.equal(
    narrowGeometry.calculateEllipseBounds,
    rootGeometry.calculateEllipseBounds,
    'Public entries must share one calculation owner'
  )
  assert.deepEqual(
    chunks.flatMap((chunk) => [...chunk.imports, ...chunk.dynamicImports]),
    []
  )
  assert.equal(chunks.length, 1)
  const { deriveGroupBounds } = await import(
    `data:text/javascript;base64,${Buffer.from(chunks[0].code).toString('base64')}`
  )

  assert.deepEqual(deriveGroupBounds([]), { x: 0, y: 0, width: 0, height: 0 })
  assert.deepEqual(
    deriveGroupBounds([{ x: 10, y: 20, width: -15, height: 10 }]),
    { x: -5, y: 20, width: 15, height: 10 }
  )
  assert.throws(
    () => deriveGroupBounds([{ x: 0, y: NaN, width: 5, height: 5 }]),
    /finite/
  )
  const oval = Object.freeze({
    type: 'oval',
    x: 10,
    y: 20,
    width: 20,
    height: 10,
    rotation: Math.PI / 4
  })
  const bounds = deriveGroupBounds([oval])
  const radius = Math.sqrt(62.5)

  for (const [key, expected] of Object.entries({
    x: 10 + 5 / Math.sqrt(2) - radius,
    y: 20 + 15 / Math.sqrt(2) - radius,
    width: 2 * radius,
    height: 2 * radius
  })) {
    assert.ok(Math.abs(bounds[key] - expected) < 1e-10, key)
  }
})

for (const configFileName of [
  'vite.collaboration-server.config.ts',
  'vite.document-backend.config.ts'
]) {
  test(`${configFileName} restricts the backend graph to its independent diagnostic capabilities`, async () => {
    const result = await build({
      root: appDirectory,
      configFile: path.join(appDirectory, configFileName),
      logLevel: 'silent',
      build: {
        emptyOutDir: false,
        write: false
      }
    })
    const buildResults = Array.isArray(result) ? result : [result]
    const chunks = buildResults
      .flatMap((buildResult) => buildResult.output)
      .filter((output) => output.type === 'chunk')
    const moduleIds = chunks.flatMap((chunk) => Object.keys(chunk.modules))
    const frameworkModules = moduleIds
      .filter(
        (moduleId) =>
          /[/\\]packages[/\\][^/\\]+[/\\](?:src|dist)[/\\]/.test(moduleId) ||
          /[/\\]node_modules[/\\]@asyra[/\\]/.test(moduleId)
      )
      .map((moduleId) => path.relative(appDirectory, moduleId))
    let allowedDiagnosticModules = new Set()

    if (configFileName === 'vite.document-backend.config.ts') {
      const diagnosticBuild = await build({
        root: appDirectory,
        configFile: false,
        logLevel: 'silent',
        ssr: { noExternal: true },
        build: {
          ssr: path.join(
            import.meta.dirname,
            'fixtures/backend-diagnostics-entry.mjs'
          ),
          write: false,
          minify: false
        }
      })

      allowedDiagnosticModules = new Set(
        (Array.isArray(diagnosticBuild) ? diagnosticBuild : [diagnosticBuild])
          .flatMap((item) => item.output)
          .filter((item) => item.type === 'chunk')
          .flatMap((chunk) => Object.keys(chunk.modules))
          .map((id) => path.relative(appDirectory, id))
      )
      assert.ok(
        frameworkModules.length > 0,
        'Persistence diagnostics must be included'
      )
    }

    assert.deepEqual(
      frameworkModules.filter((id) => !allowedDiagnosticModules.has(id)),
      [],
      'Backend may only compose the dependency graph of its public diagnostic functions'
    )

    const frameworkTerms = chunks.flatMap((chunk) =>
      ['@asyra/', 'Factory', 'Core'].filter((term) => chunk.code.includes(term))
    )

    assert.deepEqual(
      frameworkTerms,
      [],
      'backend bundles must not expose framework package or runtime terminology'
    )
  })
}

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const manifest = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')
)
const { scripts } = manifest

test('collaboration server entry points build and run the packaged TypeScript server', () => {
  const compiledServerPath = 'dist/collaboration-server/collaboration-server.js'

  assert.equal(manifest.dependencies.vite, undefined)
  assert.equal(typeof manifest.devDependencies.vite, 'string')
  assert.match(
    manifest.scripts['build:collaboration-server'],
    /tsc -p tsconfig\.collaboration-server\.json/
  )
  assert.doesNotMatch(
    manifest.scripts['build:collaboration-server'],
    /build:collaboration|@asyra\/collaboration/
  )
  assert.match(
    manifest.scripts['build:collaboration-server'],
    /vite build --config vite\.collaboration-server\.config\.ts/
  )
  assert.equal(
    manifest.scripts['collaboration:server'],
    `npm run build:collaboration-server && node ${compiledServerPath}`
  )
  assert.equal(
    manifest.scripts['collaboration:server:start'],
    `node ${compiledServerPath}`
  )
})

const [preparation, ...suites] = scripts['test:ci'].split(' && ')

assert.equal(preparation, 'npm run build:collaboration-server')
assert.equal(
  scripts['build:collaboration-server'],
  'tsc -p tsconfig.collaboration-server.json && vite build --config vite.collaboration-server.config.ts'
)
const ordinarySuites = suites.map((call) => {
  assert.match(call, /^npm run (?:test|typecheck):[a-z-]+$/)
  const command = scripts[call.slice(8)]

  assert.ok(command, call)

  return call.slice(8)
})
const ordinary = ordinarySuites.map((name) => scripts[name]).join(' && ')
const appCases = [
  'src/common-apis/__tests__/stroke-transform.integration.test.ts',
  'src/init/__tests__/vector-selection-projection.integration.test.ts',
  'src/init/__tests__/local-computed-derived-state.test.ts'
]
const serverCases = [
  'server/__tests__/document-checkpoint-generation.test.ts',
  'server/__tests__/final-input-delivery.test.ts'
]
const nativeCases = [
  'server/__tests__/native-production-handoff.integration.test.ts',
  'server/__tests__/native-conversation-handoff.integration.test.ts',
  'server/__tests__/native-provider-handoff.integration.test.ts',
  'server/__tests__/native-output-observation.integration.test.ts'
]

const selected = (script, environment) =>
  script
    .split(' && ')
    .map((command) => command.trim().split(/\s+/))
    .filter(
      (tokens) =>
        tokens[0] === 'vitest' &&
        tokens[1] === 'run' &&
        tokens[tokens.indexOf('--environment') + 1] === environment
    )
    .flat()

test('each explicit test selector in ordinary source suites exists', () => {
  const missing = Object.entries(scripts)
    .filter(
      ([name]) =>
        ordinarySuites.includes(name) || name === 'test:server-response-harness'
    )
    .flatMap(([name, command]) =>
      [
        ...command.matchAll(
          /(?:[\w.-]+\/)*[\w.-]+\.(?:test|spec)\.[cm]?[jt]sx?\b/g
        )
      ]
        .map(([file]) => file)
        .filter((file) => !existsSync(resolve(import.meta.dirname, '..', file)))
        .map((file) => ({ script: name, file }))
    )

  assert.deepEqual(
    missing,
    [],
    'Missing selectors must not become partial green runs'
  )
})

test('ordinary verification selects the repaired hover, overlay and hierarchy handoffs', () => {
  const files = selected(ordinary, 'jsdom')

  for (const file of [
    'src/config/__tests__/tool-shortcuts.test.ts',
    'src/features/delete-element/__tests__/index.test.ts',
    'src/render-layers/__tests__/area-selection-render-layer.test.ts',
    'src/controllers/__tests__/canvas-hierarchy-target.test.ts',
    'src/controllers/__tests__/canvas-hierarchy-projection.integration.test.ts'
  ]) {
    assert.ok(files.includes(file), `Missing owner regression: ${file}`)
  }
})

for (const file of [...appCases, ...serverCases]) {
  test(`product entry points select ${file}`, () => {
    assert.ok(
      selected(ordinary, appCases.includes(file) ? 'jsdom' : 'node').includes(
        file
      ),
      `test:local omits ${file}`
    )
    if (serverCases.includes(file)) {
      assert.ok(
        selected(scripts['test:server-response-harness'], 'node').includes(
          file
        ),
        `server harness omits ${file}`
      )
    }
  })
}

test('ordinary CI and local verification compose the same registered source suites', () => {
  assert.equal(scripts['test:ci'], scripts['test:local'])
  assert.ok(
    ordinary.split(/\s+/).includes('__tests__/test-entrypoints.test.mjs')
  )
})

test('ordinary Design checks consume the prepared installation directly', () => {
  // npm can run pre/post hooks even when the main script only invokes a test.
  for (const name of [
    'test:ci',
    'test:local',
    'build:collaboration-server',
    ...ordinarySuites
  ]) {
    for (const hook of ['pre' + name, 'post' + name]) {
      assert.equal(scripts[hook], undefined, hook)
    }
  }

  for (const name of ordinarySuites) {
    assert.match(
      scripts[name],
      /^(?:node --test|vitest run|tsc --noEmit)(?: [\w./:=-]+)+$/,
      name
    )
  }
})

test('ordinary suites cannot preload another runner or fall back to automatic test discovery', () => {
  const explicit = (command) => {
    const [runner, action, ...args] = command.split(/\s+/)

    if (runner === 'tsc') {
      return (
        action === '--noEmit' &&
        args.length === 2 &&
        args[0] === '-p' &&
        /^tsconfig[\w.-]*\.json$/.test(args[1])
      )
    }

    const node = runner === 'node' && action === '--test'

    if (!node && (runner !== 'vitest' || action !== 'run')) {
      return false
    }

    const files = new Set()

    for (let i = 0; i < args.length; i++) {
      const arg = args[i]

      if (node && arg === '--test-isolation=none') {
        continue
      }

      if (
        !node &&
        arg === '--environment' &&
        ['node', 'jsdom'].includes(args[i + 1])
      ) {
        i++
        continue
      }

      if (
        !node &&
        /^--(?:pool=threads|(?:min|max)Workers=\d+|no-file-parallelism)$/.test(
          arg
        )
      ) {
        continue
      }

      if (
        !/^(?:[\w-]+\/)+[\w.-]+\.test\.[cm]?[jt]sx?$/.test(arg) ||
        files.has(arg)
      ) {
        return false
      }

      files.add(arg)
    }

    return files.size > 0
  }

  for (const name of ordinarySuites) {
    assert.ok(explicit(scripts[name]), name)
  }

  for (const call of [
    'node --test --import ./prepare.mjs src/a.test.mjs',
    'node --test --require=./prepare.cjs src/a.test.mjs',
    'node --test --test-isolation=none',
    'vitest run --environment jsdom src',
    'vitest run --config custom.ts src/a.test.ts',
    'vitest run src/a.test.ts src/a.test.ts'
  ]) {
    assert.equal(explicit(call), false, call)
  }
})

test('only the native handoff command selects native provider tests', () => {
  for (const file of nativeCases) {
    assert.ok(!selected(ordinary, 'node').includes(file), file)
    assert.ok(
      !selected(scripts['test:server-response-harness'], 'node').includes(file),
      file
    )
    assert.ok(
      selected(scripts['test:manual:native-handoff'], 'node').includes(file),
      file
    )
  }
})

test('DOM checks run in bounded, isolated workers and bundle assertions share one process', () => {
  assert.match(
    scripts['test:dom'],
    /--pool=threads --maxWorkers=2 --minWorkers=1/
  )
  assert.doesNotMatch(scripts['test:dom'], /--no-isolate|--no-file-parallelism/)
  assert.match(scripts['test:bundles'], /^node --test --test-isolation=none /)
})

test('production output is built once per configuration in each bundle suite', async () => {
  const { createProductionBundles } =
    await import('../scripts/bundle-cache.mjs')
  const calls = []
  const build = createProductionBundles(async (options) => {
    calls.push(options.define)

    return { output: [{}] }
  })
  const [first, second] = await Promise.all([build(), build()])

  assert.equal(first, second)
  await build({ endpoint: undefined })
  await build({ endpoint: 'wss://example.test' })
  await build({ endpoint: undefined })
  assert.deepEqual(calls, [
    undefined,
    { 'import.meta.env.VITE_COLLABORATION_WS_URL': 'undefined' },
    { 'import.meta.env.VITE_COLLABORATION_WS_URL': '"wss://example.test"' }
  ])
  const next = createProductionBundles(async () => ({ output: [{}] }))

  assert.notEqual(await next(), first)
})

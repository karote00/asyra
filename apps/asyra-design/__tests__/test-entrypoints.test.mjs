import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const { scripts } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')
)
const ordinary = scripts['test:ci']
  .split(' && ')
  .map((call) => {
    assert.match(call, /^npm run (?:test|typecheck):[a-z-]+$/)
    const command = scripts[call.slice(8)]

    assert.ok(command, call)

    return command
  })
  .join(' && ')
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

test('every explicit test file in App verification scripts exists', () => {
  const missing = Object.entries(scripts)
    .filter(([name]) => /^(test|verify|typecheck|lint)(:|$)/.test(name))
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

test('only the explicit server harness selects native provider tests', () => {
  for (const file of nativeCases) {
    assert.ok(!selected(ordinary, 'node').includes(file), file)
    assert.ok(
      selected(scripts['test:server-response-harness'], 'node').includes(file),
      file
    )
  }
})

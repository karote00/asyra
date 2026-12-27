import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { runCommands } from '../../ci/execution/test-scheduling.mjs'
import { compileTypes } from '../../ci/execution/compiler.mjs'
import test from 'node:test'
import path from 'node:path'
import assert from 'node:assert/strict'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { fileLinks } from '../../ci/operations/syntax.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'
import { runVitest, verifyVitest } from '../../ci/execution/vitest.mjs'

test('one exact Vitest file proves its cases and rejects hidden work even with a caught exception', async (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const parent = testFolder(t)
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const archive = buildStore()

  const built = new Set()

  function request(file) {
    const operation = graph.operation('test:' + file)

    for (const id of graph.order(operation.needs)) {
      if (!built.has(id)) {
        const dependency = graph.operation(id)

        assert.equal(dependency.tool, 'tsc')
        compileTypes(prepare(dependency))
        built.add(id)
      }
    }

    return prepare(operation)
  }

  function prepare(operation) {
    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)

    return {
      parent,
      tool,
      source,
      archive,
      item: { key: digest(operation), operation, tools: [tool.key] }
    }
  }

  const file = 'packages/utils/src/helpers/__tests__/own-property.test.ts'
  const entry = request(file)

  assert.ok(entry.item.operation.tools.includes('vite'))
  const configs = [
    'apps/asyra-whiteboard/src/init/__tests__/environment.test.ts',
    'apps/asyra-sim/src/init/__tests__/app-environment.test.ts'
  ]
  const targets = configs.map(request)

  const pending = () =>
    readdirSync(parent).filter((name) => name.startsWith('task-'))

  const isolated = [entry, ...targets].map((target) => ({
    runner: target.item.operation.runner,
    items: [target.item],
    target: { ...target, phases: {} }
  }))
  const overlap = []
  const results = await runCommands(isolated, 2, ({ target }) => {
    const running = runVitest(target)

    overlap.push(pending().length)

    return running
  })

  assert.deepEqual(overlap, [1, 2, 1])
  assert.deepEqual(pending(), [])
  for (const {
    target: { phases }
  } of isolated) {
    for (const key of [
      'treeMs',
      'mountMs',
      'childMs',
      'cleanupMs',
      'harnessMs',
      'environmentMs',
      'transformWaitMs',
      'testsMs',
      'closeMs',
      'workerCpuUs',
      'workerPeakKiB',
      'harnessCpuUs'
    ]) {
      assert.ok(Number.isFinite(phases[key]) && phases[key] >= 0, key)
    }
  }

  assert.notEqual(results[0].pid, results[1].pid)
  const [report] = results

  assert.equal(report.observed.finished.length, 1)
  assert.equal(report.observed.fsModuleCache, false)
  assert.ok(
    report.observed.addons.some((name) => name.startsWith('@rolldown/binding-'))
  )
  assert.ok(Number.isSafeInteger(report.observed.watchdog))
  assert.deepEqual(report.observed.files, [file])
  for (const mutate of [
    (r) => r.files.push(file),
    (r) => {
      r.fsModuleCache = true
    },
    (r) => r.workers.push(r.workers[0]),
    (r) => {
      r.addons = []
    },
    (r) => {
      r.watchdog = r.worker
    },
    (r) => r.addons.push('../unverified.node'),
    (r) => r.finished.pop(),
    (r) => {
      r.threads = [
        { threadId: 1, tool: '@visioncortex/vtracer', program: 'unexpected' }
      ]
    },
    (r) => {
      r.environment = 'jsdom'
    },
    (r) => {
      r.errors = 1
    }
  ]) {
    const copy = structuredClone(report)

    mutate(copy.observed)
    assert.throws(() => verifyVitest(entry.item, copy))
  }

  for (const [index, config] of configs.entries()) {
    const result = results[index + 1]
    const target = targets[index]

    assert.ok(
      result.observed.nativeModules.some((name) =>
        name.startsWith('@rolldown/binding-')
      )
    )
    assert.deepEqual(result.observed.files, [config])
    const missing = structuredClone(result)

    missing.observed.nativeModules = []
    assert.throws(() => verifyVitest(target.item, missing))
    result.observed.nativeModules.push('../unverified.node')
    assert.throws(() => verifyVitest(target.item, result))
  }

  assert.deepEqual(report.observed.nativeModules, [])

  function simulate(body) {
    const bytes = Buffer.from(body)

    return runVitest({
      ...entry,
      source: {
        ...source,

        bytes: (key) => (key === file ? bytes : source.bytes(key))
      },
      item: {
        ...entry.item,
        operation: {
          ...entry.item.operation,
          cases: fileLinks(file, body).vitestCases
        }
      }
    })
  }

  const body = inventory.read(file)

  await assert.rejects(
    () =>
      simulate(
        body +
          "\nimport {spawnSync} from 'node:child_process'\ntry { spawnSync(process.execPath,['-e','']) } catch {}"
      ),
    /Denied test effect/
  )
  assert.equal(
    (
      await simulate(
        "import {it} from 'vitest'\nglobalThis.document={}\nit('changes globals',()=>{})"
      )
    ).observed.environment,
    'node'
  )
  // A parent checkout can have built packages that this operation never mounted.
  const outside = path.join(parent, 'node_modules/@asyra/unmounted')

  mkdirSync(outside, { recursive: true })
  writeFileSync(
    path.join(outside, 'package.json'),
    JSON.stringify({
      name: '@asyra/unmounted',
      type: 'module',
      exports: './index.js'
    })
  )
  writeFileSync(path.join(outside, 'index.js'), 'export const value = 42')
  const mocked = await simulate(
    `import {expect, it, vi} from 'vitest'
vi.mock('@asyra/unmounted', () => ({ value: 7 }))
it('uses the registered mock', async () => {
  expect((await import('@asyra/unmounted')).value).toBe(7)
})`
  )

  assert.equal(mocked.observed.finished.length, 1)
  await assert.rejects(
    () =>
      simulate(
        "import {it} from 'vitest'\nit('requires a mounted package', async () => {await import('@asyra/unmounted')})"
      ),
    /Unmounted workspace/
  )

  const rows = await simulate(
    "import {it} from 'vitest'\nconst rows=[1,2,3]\nit.each(rows)('accept %s',()=>{})"
  )

  assert.deepEqual(
    rows.observed.domains.map((d) => d.size),
    [3]
  )

  const generated = (domain) =>
    "import {it} from 'vitest'\nfor(const demo of ['first','second']){const kinds=" +
    domain +
    '\nfor(const kind of kinds){it(demo + kind,()=>{})}}'

  const nested = await simulate(
    generated("new Set(demo === 'first' ? [1,1,2] : [3])")
  )

  assert.deepEqual(
    nested.observed.domains.map(({ size }) => size),
    [2, 1]
  )
  assert.equal(nested.observed.finished.length, 3)
  for (const invalid of [
    'new Set()',
    '{size: 2, *[Symbol.iterator](){yield 1; yield 2}}'
  ]) {
    await assert.rejects(
      () => simulate(generated(invalid)),
      /Invalid case parameters/
    )
  }

  const parameterized = await runVitest(
    request('packages/ai-agent-runtime/src/__tests__/recipe-admission.test.ts')
  )

  assert.ok(parameterized.observed.finished.length > 30)
  const images = request(
    'apps/asyra-design/server/__tests__/ai-domain-prompt.test.ts'
  )
  const loaded = await runVitest(images)

  assert.ok(
    loaded.observed.nativeModules.some((file) => file.startsWith('@img/sharp-'))
  )
  const wrongVersion = structuredClone(loaded)

  wrongVersion.observed.nativeModules[0] =
    wrongVersion.observed.nativeModules[0].replace(
      /-[0-9.]+\.node$/,
      '-0.0.0.node'
    )
  assert.throws(() => verifyVitest(images.item, wrongVersion))
  loaded.observed.nativeModules[0] += '.unverified'
  assert.throws(() => verifyVitest(images.item, loaded))
  const records = request(
    'packages/ai-agent-runtime/src/profiler/__tests__/records.test.ts'
  )

  assert.deepEqual(records.item.operation.scratch, [
    'packages/ai-agent-runtime/tmp'
  ])
  assert.ok((await runVitest(records)).observed.finished.length)
  const forbidden = structuredClone(records.item)

  forbidden.operation.scratch = ['packages/ai-agent-runtime/src']
  await assert.rejects(() => runVitest({ ...records, item: forbidden }))
  const dom = await runVitest(
    request(
      'packages/design-system/src/components/Input/__tests__/Input.test.tsx'
    )
  )

  assert.equal(dom.observed.environment, 'jsdom')
  assert.ok(
    dom.observed.addons.some((file) => file.startsWith('@rolldown/binding-'))
  )
  assert.ok(dom.observed.finished.length > 0)
  t.diagnostic(
    [report, rows, parameterized, dom]
      .map((r) => r.id + ' - ' + r.observed.finished.length)
      .join(', ')
  )
})

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { testCadence } from '../ci-cadence.mjs'
import { browserInvocations } from '../../apps/asyra-bim/scripts/browser-batches.mjs'

const bim = 'apps/asyra-bim'

test('each dedicated landmark selects its own model and rejects unknown models', () => {
  for (const model of ['taipei', 'bridge']) {
    assert.deepEqual(browserInvocations(['--landmark', model]), [
      { files: ['e2e/instance-editing.spec.ts'], model }
    ])
  }

  assert.throws(() => browserInvocations(['--landmark', 'other']))
})

test('BIM browser batches cover the scheduled inventory and allow focused local gestures', async () => {
  const { browserBatches } =
    await import('../../apps/asyra-bim/scripts/browser-batches.mjs')
  const policy = testCadence.browser[bim]
  const expected = [...policy.daily, ...policy.weekly]

  assert.throws(() => browserBatches([]), /Empty/)
  const all = browserBatches(expected)

  assert.deepEqual(all.flat().sort(), expected.sort())
  assert.equal(new Set(expected).size, expected.length)
  for (const file of expected) {
    assert.ok(readFileSync(bim + '/' + file, 'utf8').length > 0)
  }

  assert.deepEqual(browserBatches([bim + '/e2e/move-completion.spec.ts']), [
    ['e2e/move-completion.spec.ts']
  ])
  assert.deepEqual(browserBatches([bim + '/e2e/selection.spec.ts']), [
    ['e2e/selection.spec.ts']
  ])
  assert.throws(() => browserBatches(['--list']))
  assert.throws(() => browserBatches(['e2e/absent.spec.ts']))
  assert.throws(() =>
    browserBatches(['e2e/selection.spec.ts', 'e2e/selection.spec.ts'])
  )
})

test('each model receives an independent functional process and must supply its own passing observation', async () => {
  const { browserInvocations, requireModelResult } =
    await import('../../apps/asyra-bim/scripts/browser-batches.mjs')
  const file = 'e2e/instance-editing.spec.ts'
  const invocations = browserInvocations([file])

  assert.deepEqual(invocations, [
    { files: [file], model: 'taipei' },
    { files: [file], model: 'bridge' }
  ])
  assert.deepEqual(browserInvocations(['e2e/selection.spec.ts']), [
    { files: ['e2e/selection.spec.ts'] }
  ])
  const report = {
    suites: [
      {
        specs: [
          {
            title: 'taipei full App keeps instance identity',
            tests: [{ results: [{ status: 'passed' }] }]
          }
        ]
      }
    ]
  }

  assert.doesNotThrow(() => requireModelResult('taipei', report))
  assert.throws(() => requireModelResult('bridge', report))
  assert.throws(() =>
    requireModelResult('taipei', {
      suites: [...report.suites, ...report.suites]
    })
  )
  report.suites[0].specs[0].tests[0].results[0].status = 'skipped'
  assert.throws(() => requireModelResult('taipei', report))
})

test('BIM Playwright config and both CI producers require literal nonempty spec lists', async () => {
  const source = (file) => readFileSync(bim + '/' + file, 'utf8')

  for (const file of [
    'playwright.ci.config.ts',
    'scripts/browser-shards.mjs',
    'scripts/browser-batches.mjs'
  ]) {
    assert.match(source(file), /selectedBrowserFiles\(/, file)
  }

  assert.match(
    source('scripts/run-e2e-ci.mjs'),
    /browserInvocations\(process\.argv/
  )
  const { selectedBrowserFiles } =
    await import('../../apps/asyra-bim/playwright-selection.ts')
  const file = 'e2e/selection.spec.ts'

  assert.deepEqual(selectedBrowserFiles([bim + '/' + file]), [file])
  for (const inputs of [
    undefined,
    null,
    [],
    {},
    ['**/*.spec.ts'],
    ['e2e/../' + file],
    ['e2e/missing-proof.spec.ts'],
    ['--list'],
    [null],
    [file, bim + '/' + file]
  ]) {
    assert.throws(() => selectedBrowserFiles(inputs), /BIM browser selection/)
  }
})

test('BIM CI never interprets empty input as the combined daily and weekly suite', async () => {
  const { browserInvocations } =
    await import('../../apps/asyra-bim/scripts/browser-batches.mjs')

  assert.throws(() => browserInvocations([]), /Empty/)
})

test('Manual BIM capture requires explicit opt-in', () => {
  assert.match(
    readFileSync(bim + '/e2e/creation-recording.spec.ts', 'utf8'),
    /MODEL_RECORD_CREATION/
  )
})

test('BIM hardware scheduling covers every measured frame budget', () => {
  const prefix = bim + '/e2e/'
  const proofs = readdirSync(prefix)
    .filter(
      (file) =>
        file.endsWith('.spec.ts') &&
        /1000\s*\/\s*60/.test(readFileSync(prefix + file, 'utf8'))
    )
    .map((file) => file.slice(0, -8))

  // Some files check structural costs on software and timing only on a GPU.
  proofs.push(
    'creation-performance',
    'landmark-edit-performance',
    'landmark-performance',
    'multi-101',
    'multi-drag-performance'
  )
  proofs.sort()
  const { hardware, timingOnHardware } = testCadence.browser[bim]

  assert.deepEqual(
    proofs,
    [...hardware, ...timingOnHardware].map((file) => file.slice(4, -8)).sort()
  )
})

test('BIM presentation requires both readback and visible output', async () => {
  const { softwareOptions, verifyDisplay } =
    await import('../../apps/asyra-bim/playwright-display.ts')

  const defaults = softwareOptions()

  assert.equal(defaults.headless, true)
  assert.ok(!defaults.args.includes('--disable-gpu-watchdog'))
  assert.ok(defaults.args.includes('--use-angle=swiftshader'))
  assert.ok(
    !defaults.args.some((arg) => arg.startsWith('--use-webgpu-adapter='))
  )
  assert.throws(() => softwareOptions('unverified'))

  const attempts = []

  const check = async (options) => {
    assert.equal(options.headless, false)
    assert.ok(options.args.includes('--disable-gpu-watchdog'))
    attempts.push(options.args)

    return attempts.length === 1
      ? { read: true, shown: false }
      : { read: true, shown: true }
  }

  const selected = await verifyDisplay(check)

  assert.equal(attempts.length, 2)
  assert.deepEqual(softwareOptions(selected).args, attempts[1])
  await assert.rejects(
    verifyDisplay(async () => ({ read: false, shown: true })),
    /WebGPU/
  )
  await assert.rejects(
    verifyDisplay(async () => ({ read: true, shown: false })),
    /WebGPU/
  )
})

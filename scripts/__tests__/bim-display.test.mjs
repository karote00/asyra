import assert from 'node:assert/strict'
import test from 'node:test'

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

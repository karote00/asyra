import { expect, it, vi } from 'vitest'
import { EtchingRunner } from '../etching/runner'
import { etchingDefaults } from '../etching/model'

function setup() {
  const worker = {
    terminate: vi.fn(),
    postMessage: vi.fn(),
    onmessage: null as null | ((e: { data: unknown }) => void)
  }
  const allocate = vi.fn(() => worker as unknown as Worker)

  return {
    worker,
    allocate,
    runner: new EtchingRunner(allocate),
    abort: new AbortController()
  }
}

it('rejects invalid settings and allocations above the process budget before starting a Worker', async () => {
  const { allocate, runner, abort } = setup()

  for (const patch of [
    { width: NaN },
    { slices: 33 },
    { resolution: 512 },
    { opening: 1 },
    { method: 'unknown' }
  ]) {
    await expect(
      runner.run({ ...etchingDefaults, ...patch }, abort.signal)
    ).rejects.toThrow()
  }

  expect(allocate).not.toHaveBeenCalled()
})
it('isolates the active snapshot from subsequent source edits', async () => {
  const { runner, worker, abort } = setup(),
    source = { ...etchingDefaults, duration: 12 }
  const run = runner.run(source, abort.signal)

  source.duration = 30
  expect(worker.postMessage.mock.calls[0][0].duration).toBe(12)
  abort.abort()
  await expect(run).rejects.toThrow('cancelled')
})
it('settles cancellation, timeout and retired callbacks once', async () => {
  const { runner, worker, abort } = setup()
  const timed = runner.run(etchingDefaults, abort.signal, 1)
  const late = worker.onmessage

  if (!late) {
    throw new Error('Missing Worker handler')
  }

  await expect(timed).rejects.toThrow('timed out')
  const next = runner.run(etchingDefaults, abort.signal)

  late({ data: { kind: 'error', message: 'stale' } })
  expect(runner.running).toBe(true)
  runner.dispose()
  await expect(next).rejects.toThrow('cancelled')
  expect(worker.terminate).toHaveBeenCalledTimes(2)
  await expect(runner.run(etchingDefaults, abort.signal)).rejects.toThrow(
    'unavailable'
  )
})

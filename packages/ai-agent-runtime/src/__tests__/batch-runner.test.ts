import { expect, it, vi } from 'vitest'
import { runConfirmedActions } from '../batch-runner.js'

const signal = new AbortController().signal

const execute = async (actionId: string) => ({
  actionId,
  actionName: 'edit',
  result: actionId
})

it('rejects out-of-order, repeated, overlapping and escaped calls without dispatching them', async () => {
  const run = vi.fn(execute)
  let escaped!: () => Promise<unknown>

  const results = await runConfirmedActions(
    ['a', 'b'],
    run,
    signal,
    async ([first, second]) => {
      escaped = second
      await expect(second()).rejects.toThrow('once in order')
      const started = first()
      const overlap = second()

      await expect(overlap).rejects.toThrow('once in order')
      const result = await started

      await expect(first()).rejects.toThrow('once in order')

      return [result, await second()]
    }
  )

  expect(results.map((value) => value.actionId)).toEqual(['a', 'b'])
  await expect(escaped()).rejects.toThrow('once in order')
  expect(run.mock.calls).toEqual([['a'], ['b']])
})

it('rejects skipped work and forged receipts from an injected runner', async () => {
  const run = vi.fn(execute)

  await expect(
    runConfirmedActions(['a'], run, signal, async () => [])
  ).rejects.toThrow('receipt')
  expect(run).not.toHaveBeenCalled()
  await expect(
    runConfirmedActions(['a'], run, signal, async ([step]) => [
      { ...(await step()) }
    ])
  ).rejects.toThrow('receipt')
  expect(run).toHaveBeenCalledOnce()
})

it('settles admitted work before propagating an early runner failure', async () => {
  const events: string[] = []
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const running = runConfirmedActions(
    ['a'],
    async (id) => {
      await gate
      events.push('settled')

      return execute(id)
    },
    signal,
    async ([step]) => {
      void step()
      throw new Error('Stopped')
    }
  ).finally(() => events.push('exit'))

  await Promise.resolve()
  release()
  await expect(running).rejects.toThrow('Stopped')
  expect(events).toEqual(['settled', 'exit'])
})

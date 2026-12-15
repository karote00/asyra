import { expect, it, vi } from 'vitest'
import { batchActions, executeBatchActions } from '../batch-actions.js'

const actions = [
  { id: 'a', name: 'add', arguments: 2 },
  { id: 'b', name: 'add', arguments: 3 }
]

it('binds one handler per item before dispatch and resolves fresh handlers on the next batch', async () => {
  const next = vi.fn((value: number) => value * 10)
  const handlers = new Map<string, (value: number) => number>()
  const get = vi.fn((name: string) => handlers.get(name))
  const first = vi.fn((value: number) => {
    expect(get).toHaveBeenCalledTimes(2)
    handlers.set('add', next)

    return value + 1
  })

  handlers.set('add', first)
  const results = await batchActions(actions, { get })

  expect(results).toEqual([
    { actionId: 'a', actionName: 'add', result: 3 },
    { actionId: 'b', actionName: 'add', result: 4 }
  ])
  expect(first).toHaveBeenCalledTimes(2)
  expect(next).not.toHaveBeenCalled()
  expect(Object.isFrozen(results)).toBe(true)
  expect(Object.isFrozen(results[0])).toBe(true)
  expect(
    (await batchActions(actions, handlers)).map((entry) => entry.result)
  ).toEqual([20, 30])
  expect(next).toHaveBeenCalledTimes(2)
})

it.each(
  [
    [],
    [actions[0], actions[0]],
    [actions[0], { ...actions[1], name: 'missing' }],
    [actions[0], { ...actions[1], id: ' ' }],
    [actions[0], { ...actions[1], name: '' }]
  ].map((items) => ({ items }))
)('rejects invalid batch $items before any effect', async ({ items }) => {
  const handler = vi.fn()

  await expect(
    batchActions(items, new Map([['add', handler]]))
  ).rejects.toThrow()
  expect(handler).not.toHaveBeenCalled()
})

it('awaits bound work in order and stops at the original rejection without retry', async () => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const first = vi.fn(() => gate)
  const error = new Error('Rejected')
  const second = vi.fn(async () => {
    throw error
  })
  const last = vi.fn()
  const run = executeBatchActions([first, second, last])

  expect(first).toHaveBeenCalledOnce()
  expect(second).not.toHaveBeenCalled()
  release()
  await expect(run).rejects.toBe(error)
  expect(first).toHaveBeenCalledOnce()
  expect(second).toHaveBeenCalledOnce()
  expect(last).not.toHaveBeenCalled()
})

it('passes opaque arguments by identity and observes cancellation between actions', async () => {
  const controller = new AbortController()
  const reason = new Error('Stopped')
  const data = {
    get detail(): never {
      throw new Error('Unexpected deep read')
    }
  }
  const operation = { name: 'inspect', arguments: data }
  const inspect = vi.fn((input: typeof data, signal?: AbortSignal) => {
    expect(input).toBe(data)
    expect(signal).toBe(controller.signal)
    controller.abort(reason)
  })
  const registry = new Map([['inspect', inspect]])
  const items = [
    { ...operation, id: 'a' },
    { ...operation, id: 'b' }
  ]

  await expect(batchActions(items, registry, controller.signal)).rejects.toBe(
    reason
  )
  await expect(batchActions(items, registry, controller.signal)).rejects.toBe(
    reason
  )
  expect(inspect).toHaveBeenCalledOnce()
})

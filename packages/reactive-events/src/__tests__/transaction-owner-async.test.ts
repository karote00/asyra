import { expect, it, vi } from 'vitest'
import { runTransaction, runWithTransactionOwner } from '../index.js'

it('settles overlapping async boundaries against their own injected owners', async () => {
  const owner = () => ({
    startTransaction: vi.fn(),
    endTransaction: vi.fn(),
    updateTransactionBatch: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn()
  })

  const a = owner()
  const b = owner()
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const first = runWithTransactionOwner(a, () => runTransaction(() => pending))
  const second = runWithTransactionOwner(b, () =>
    runTransaction(async () => {
      throw new Error('cancel')
    })
  )

  await expect(second).rejects.toThrow('cancel')
  release()
  await first
  expect(a.endTransaction).toHaveBeenCalledTimes(1)
  expect(b.endTransaction).toHaveBeenCalledWith(
    expect.objectContaining({ outcome: 'rollback' })
  )
})

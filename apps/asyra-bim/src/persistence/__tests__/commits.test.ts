import { it, expect, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { SharedDataChannelNames } from '@asyra/utils'
import { observeDocumentCommits } from '../commits.js'

it('saves a document transaction once at commit and retires cancelled and selection-only actions', () => {
  let publish!: Parameters<Core['subscribeToSharedPublication']>[0]
  let status!: Parameters<Core['subscribeToTransactionStatus']>[0]
  const releasePublication = vi.fn()
  const releaseStatus = vi.fn()
  const core = {
    subscribeToSharedPublication: (fn: typeof publish) => {
      publish = fn

      return releasePublication
    },

    subscribeToTransactionStatus: (fn: typeof status) => {
      status = fn

      return releaseStatus
    }
  } as unknown as Core
  const save = vi.fn()
  const release = observeDocumentCommits(core, save)

  const changed = (
    transactionId: number,
    channel: string = SharedDataChannelNames.PROPS
  ) =>
    publish({
      transactionId,
      slices: [{ batches: [{ channel }] }]
    } as never)

  const finish = (transactionId: number, state = 'committed') =>
    status({ transactionId, status: state } as never)

  for (let i = 0; i < 24; i++) {
    changed(1)
  }

  expect(save).not.toHaveBeenCalled()
  finish(1)
  finish(1)
  expect(save).toHaveBeenCalledTimes(1)
  changed(2)
  finish(2, 'rolled-back')
  finish(2)
  changed(3, SharedDataChannelNames.SELECTION)
  finish(3)
  expect(save).toHaveBeenCalledTimes(1)
  changed(4)
  finish(4)
  changed(5)
  finish(5)
  expect(save).toHaveBeenCalledTimes(3)
  finish(7)
  changed(7)
  expect(save).toHaveBeenCalledTimes(4)
  changed(7)
  expect(save).toHaveBeenCalledTimes(4)
  finish(8, 'rolled-back')
  changed(8)
  expect(save).toHaveBeenCalledTimes(4)
  changed(6)
  release()
  finish(6)
  expect(save).toHaveBeenCalledTimes(4)
  expect(releasePublication).toHaveBeenCalledOnce()
  expect(releaseStatus).toHaveBeenCalledOnce()
})

import { it, expect, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { SharedPublication } from '@asyra/factory'
import { SharedDataChannelNames } from '@asyra/utils'
import { observeDocumentCommits } from '../commits.js'

it('consumes committed document windows once without inferring commit from status events', () => {
  const stop = vi.fn()
  const subscribe = vi.fn(() => stop)
  const core = { subscribeToSharedPublication: subscribe } as unknown as Core
  const save = vi.fn(),
    rejected = vi.fn()
  const release = observeDocumentCommits(core, save, rejected)

  expect(subscribe).toHaveBeenCalledWith(expect.any(Function), {
    scope: 'transaction'
  })
  const send = (
    subscribe.mock.calls[0] as unknown as [(item: SharedPublication) => void]
  )[0]

  const update = (channel: string, eventName = 'updateProperty') =>
    send({
      transactionId: 1,
      publicationId: 'test',
      artifactId: 'source',
      origin: 'action',
      mode: 'atomic',
      slices: [
        {
          sliceId: 'slice',
          orderedIds: ['change'],
          batches: [
            {
              channel,
              batchId: 'batch',
              deliveries: [
                {
                  deliveryId: 'change',
                  orderedIds: ['p'],
                  eventName,
                  payload: { id: 'p', key: 'x', before: 1, after: 2 }
                }
              ]
            }
          ]
        }
      ]
    })

  update(SharedDataChannelNames.SELECTION)
  expect(save).not.toHaveBeenCalled()
  update(SharedDataChannelNames.PROPS)
  expect(save).toHaveBeenCalledOnce()
  expect(save.mock.calls[0][0].publicationId).toBe('test')
  update(SharedDataChannelNames.PROPS, 'unsupported')
  expect(rejected).toHaveBeenCalledOnce()
  expect(save).toHaveBeenCalledOnce()
  release()
  expect(stop).toHaveBeenCalledOnce()
})

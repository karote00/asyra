import { beforeEach, describe, expect, it, vi } from 'vitest'

const { cloneAndDeepFreezeValueSpy } = vi.hoisted(() => ({
  cloneAndDeepFreezeValueSpy: vi.fn()
}))

vi.mock('../value-clone', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../value-clone.js')>()

  cloneAndDeepFreezeValueSpy.mockImplementation(actual.cloneAndDeepFreezeValue)

  return {
    ...actual,
    cloneAndDeepFreezeValue: cloneAndDeepFreezeValueSpy
  }
})

import { EventTypes, TransactionEventTypes } from '@asyra/reactive-events'
import DataTransact from '../data-transact.js'
import {
  LocalSharedDataChannel,
  SharedDataChannelRegistry
} from '../shared-data-channel.js'

describe('Factory shared payload capture budget', () => {
  beforeEach(() => {
    cloneAndDeepFreezeValueSpy.mockClear()
  })

  it('passes canonical and explicit shared values without cloning or freezing', () => {
    const registry = new SharedDataChannelRegistry()

    const channel = new LocalSharedDataChannel()
    const delivered: unknown[] = []

    channel.observe((change) => delivered.push(change))
    registry.register('sceneTree', channel)
    const transact = new DataTransact(registry)

    transact.start()
    const sharedGraph = { value: 1 }

    transact.updateBatch([
      {
        type: TransactionEventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: {
          id: 'canonical-element',
          before: { value: 0 },
          after: sharedGraph
        },
        options: { shared: 'sceneTree' },
        canonicalEvidence: {
          orderedIds: ['canonical-element'],
          sharedRecords: [
            {
              orderedIds: ['canonical-element'],
              payload: {
                id: 'canonical-element',
                before: { value: 0 },
                after: sharedGraph
              }
            }
          ]
        }
      }
    ])
    transact.end()

    expect(cloneAndDeepFreezeValueSpy).not.toHaveBeenCalled()
    expect(delivered).toHaveLength(1)
    expect((delivered[0] as { after: unknown }).after).toBe(sharedGraph)
    expect(Object.isFrozen(sharedGraph)).toBe(false)
  })
})

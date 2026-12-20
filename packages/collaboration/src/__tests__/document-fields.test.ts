import { it, expect, vi } from 'vitest'
import {
  EventTypes,
  SharedDataChannelNames
} from '../document/app-protocol-types.js'
import {
  canonicalChangesFromOrganizedPublication,
  organizeRemotePublication
} from '../document/operations.js'

it('groups field deliveries once per owner while preserving first order, last values and layer boundaries', () => {
  const payloads = [
    { id: 'first', key: 'x', after: 1 },
    { id: 'first', key: 'y', after: 2 },
    { id: 'second', key: 'x', after: 3 },
    { id: 'first', key: 'x', after: 4 },
    { id: 'first', key: 'x', layer: 'override', after: { value: 8 } },
    { id: 'first', key: 'x', after: 6 }
  ]
  const organization = organizeRemotePublication({
    publicationId: 'pub',
    artifactId: 'artifact',
    transactionId: 1,
    origin: 'undo',
    mode: 'atomic',
    slices: [
      {
        sliceId: 's',
        orderedIds: ['first', 'second'],
        batches: [
          {
            batchId: 'b',
            channel: SharedDataChannelNames.PROPS,
            deliveries: payloads.map((payload, i) => ({
              deliveryId: String(i),
              eventName: EventTypes.UPDATE_PROPERTY,
              orderedIds: [payload.id],
              payload
            }))
          }
        ]
      }
    ]
  })
  const set = vi.spyOn(Map.prototype, 'set')
  let changes, writes

  try {
    changes = canonicalChangesFromOrganizedPublication(organization)
    writes = set.mock.calls.filter(
      ([id]) => id === 'first' || id === 'second'
    ).length
  } finally {
    set.mockRestore()
  }

  expect(changes).toMatchObject([
    {
      updates: [
        { propertyId: 'first', values: { x: 4, y: 2 } },
        { propertyId: 'second', values: { x: 3 } }
      ]
    },
    {
      layers: [
        { propertyId: 'first', changes: [{ key: 'x', layer: 'override' }] }
      ]
    },
    { updates: [{ propertyId: 'first', values: { x: 6 } }] }
  ])
  expect(writes).toBe(3)
})

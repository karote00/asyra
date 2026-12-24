import { it, expect, vi } from 'vitest'
import {
  EventTypes,
  SharedDataChannelNames
} from '../document/app-protocol-types.js'
import {
  canonicalChangesFromOrganizedPublication,
  organizeRemotePublication,
  organizeSourceSlice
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

it('organizes property batches without traversing their entries twice before decoding', () => {
  let reads = 0
  const deliveries = new Proxy(
    ['first', 'second'].map((id, i) => ({
      deliveryId: String(i),
      eventName: EventTypes.UPDATE_PROPERTY,
      orderedIds: [id],
      payload: { id, key: 'weight', after: i + 1 }
    })),
    {
      get(items, key, receiver) {
        if (key === '0' || key === '1') {
          reads++
        }

        return Reflect.get(items, key, receiver)
      }
    }
  )
  const batch = {
    batchId: 'batch',
    channel: SharedDataChannelNames.PROPS,
    deliveries
  }
  const slice = {
    sliceId: 'slice',
    orderedIds: ['first', 'second'],
    batches: [batch]
  }
  const publication = {
    publicationId: 'pub',
    artifactId: 'art',
    transactionId: 1,
    origin: 'redo',
    mode: 'atomic',
    slices: [slice]
  } as const
  const organization = organizeRemotePublication(publication)
  const ordered = organizeSourceSlice(slice, organization)

  expect(reads).toBe(0)
  expect(ordered.batches[0]).toBe(batch)
  expect(ordered.sliceByBatch.get(batch)).toBe(slice)
  expect(canonicalChangesFromOrganizedPublication(ordered)).toEqual([
    {
      kind: 'property-components',
      updates: [
        { propertyId: 'first', values: { weight: 1 } },
        { propertyId: 'second', values: { weight: 2 } }
      ]
    }
  ])
  expect(() =>
    organizeRemotePublication({
      ...publication,
      slices: [{ ...slice, batches: [{ ...batch, deliveries: [] }] }]
    })
  ).toThrow(/invalid direct batch/)
})

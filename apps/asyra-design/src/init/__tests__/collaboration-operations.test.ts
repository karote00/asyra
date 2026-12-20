// @vitest-environment node
import { requiredRecord } from '../../__tests__/assert-result'
import { prepareDocumentPublication } from '@asyra/collaboration/document/document-publication'
import { applyCanonicalChangesToDocument } from '@asyra/collaboration/document/document-canonical-reducer'
import { createFormalInitialDocument } from '@asyra/collaboration/document/initial-document'
import type { CanonicalChange } from '@asyra/collaboration/document/app-protocol-types'
import { Buffer } from 'node:buffer'
import type {
  SharedPublication,
  SharedPublicationDelivery
} from '@asyra/factory'
import {
  EventTypes,
  getTransactionReplayMode,
  runInTransactionReplayMode,
  subscribeToEvents,
  type AllEvent
} from '@asyra/reactive-events'
import {
  PROPS_ACTIONS,
  SCENE_TREE_ACTIONS,
  SharedDataChannelNames,
  subscribeToBrowserDragPhases
} from '@asyra/utils'
import { describe, expect, it, vi } from 'vitest'
import {
  applyDocumentSessionBootstrapTail,
  decodeDocumentPublication
} from '@asyra/collaboration/document/operations'
import {
  createPublicationProcessor,
  type DecideRemotePublication
} from '@asyra/collaboration/document/publication-processor'
import {
  CollaborationMessageTypes,
  encodePublicationMessageFrames
} from '@asyra/collaboration/document/protocol'
import {
  createDocumentMaterializationService,
  type DocumentMaterializationStore,
  type MaterializedDocumentRecord
} from '../../../server/document-materializer'

type TestPublicationDelivery = SharedPublicationDelivery & {
  readonly batchId: string
  readonly channel: string
}

const delivery = (
  channel: string,
  eventName: string,
  payload: unknown,
  deliveryId = eventName
): TestPublicationDelivery => ({
  deliveryId,
  batchId: `batch-${deliveryId}`,
  channel,
  eventName,
  orderedIds: [deliveryId],
  payload
})

const publication = (
  deliveries: readonly TestPublicationDelivery[],
  publicationId = 'publication-a',
  origin: SharedPublication['origin'] = 'action'
): SharedPublication => {
  const groupedBatches: {
    batchId: string
    channel: string
    deliveries: SharedPublicationDelivery[]
  }[] = []

  deliveries.forEach(({ batchId, channel, ...item }) => {
    const publicationDelivery =
      origin === 'rollback-compensation'
        ? {
            ...item,
            compensatesDeliveryId: `forward-${item.deliveryId}`
          }
        : item
    const active = groupedBatches[groupedBatches.length - 1]

    if (active?.batchId === batchId) {
      active.deliveries.push(publicationDelivery)

      return
    }

    groupedBatches.push({
      batchId,
      channel,
      deliveries: [publicationDelivery]
    })
  })

  return {
    publicationId,
    artifactId: `artifact-${publicationId}`,
    transactionId: 1,
    origin,
    mode: 'atomic',
    ...(origin === 'rollback-compensation'
      ? { compensatesPublicationId: `forward-${publicationId}` }
      : {}),
    slices: [
      {
        sliceId: `slice-${publicationId}`,
        orderedIds: groupedBatches.flatMap(({ deliveries: batchDeliveries }) =>
          batchDeliveries.map(({ deliveryId }) => deliveryId)
        ),
        batches: groupedBatches
      }
    ]
  }
}

const bootstrapTailItem = (
  sequence: number,
  item: SharedPublication,
  fromActorId: string
) => ({
  sequence,
  publicationId: item.publicationId,
  encodedPublicationFrames: encodePublicationMessageFrames({
    type: CollaborationMessageTypes.PUBLICATION,
    publication: item,
    fromActorId,
    sequence
  }).map((frame) => Buffer.from(frame).toString('base64')),
  fromActorId
})

const withExplicitCanonicalDeliverySequence = (
  source: SharedPublication,
  sliceId: string,
  orderedIds: readonly string[]
): SharedPublication => ({
  ...source,
  mode: 'progressive',
  slices: [
    {
      sliceId,
      orderedIds,
      batches: source.slices.flatMap(({ batches }) => batches)
    }
  ]
})

const canonicalCreationDeliveries = (
  elementIds: readonly string[],
  parentId = 'workspace-a',
  startIndex = 0
): readonly TestPublicationDelivery[] => {
  const properties = elementIds.map((elementId) => ({
    id: `position-${elementId}`,
    type: 'position'
  }))
  const propertiesBatchId = `batch-properties-${elementIds.join('-')}`
  const elementsBatchId = `batch-elements-${elementIds.join('-')}`
  const propertyDelivery = delivery(
    SharedDataChannelNames.PROPS,
    EventTypes.ADD_PROPERTY,
    {
      action: PROPS_ACTIONS.ADD_PROPERTY,
      eventName: EventTypes.ADD_PROPERTY,
      data: properties
    },
    `properties-${elementIds.join('-')}`
  )

  const elementDelivery = delivery(
    SharedDataChannelNames.SCENE_TREE,
    EventTypes.ADD_ELEMENTS,
    {
      action: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
      eventName: EventTypes.ADD_ELEMENTS,
      undoType: EventTypes.REMOVE_ELEMENTS,
      undoAction: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
      entries: elementIds.map((elementId, offset) => ({
        data: {
          id: elementId,
          type: 'rect',
          parentId,
          props: { position: `position-${elementId}` }
        },
        parentId,
        index: startIndex + offset
      }))
    },
    `elements-${elementIds.join('-')}`
  )

  return [
    {
      ...propertyDelivery,
      batchId: propertiesBatchId,
      orderedIds: [...elementIds]
    },
    {
      ...elementDelivery,
      batchId: elementsBatchId,
      orderedIds: [...elementIds]
    }
  ]
}

const canonicalContainerCreationDeliveries = (
  elementId: string,
  parentId = 'workspace-a',
  index = 0
): readonly TestPublicationDelivery[] => {
  const propertyIds = [
    `position-${elementId}`,
    `dimension-${elementId}`,
    `transform-${elementId}`,
    `fill-${elementId}`
  ]
  const propertyDelivery = delivery(
    SharedDataChannelNames.PROPS,
    EventTypes.ADD_PROPERTY,
    {
      action: PROPS_ACTIONS.ADD_PROPERTY,
      eventName: EventTypes.ADD_PROPERTY,
      data: propertyIds.map((id) => ({
        id,
        type: id.slice(0, id.indexOf('-'))
      }))
    },
    `container-properties-${elementId}`
  )
  const elementDelivery = delivery(
    SharedDataChannelNames.SCENE_TREE,
    EventTypes.ADD_ELEMENT,
    {
      action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
      eventName: EventTypes.ADD_ELEMENT,
      data: {
        id: elementId,
        type: 'group',
        parentId,
        props: {
          position: propertyIds[0],
          dimension: propertyIds[1],
          transform: propertyIds[2],
          fill: propertyIds[3]
        },
        children: []
      },
      parentId,
      index
    },
    `container-${elementId}`
  )

  return [
    {
      ...propertyDelivery,
      batchId: `batch-container-properties-${elementId}`,
      orderedIds: [elementId]
    },
    {
      ...elementDelivery,
      batchId: `batch-container-${elementId}`,
      orderedIds: [elementId]
    }
  ]
}

const canonicalRemovalDeliveries = (
  elementIds: readonly string[],
  includePropertyEvidence: boolean
): readonly TestPublicationDelivery[] => {
  const removalIds = [...elementIds].reverse()
  const sceneBatchId = `batch-remove-elements-${elementIds.join('-')}`
  const propsBatchId = `batch-remove-properties-${elementIds.join('-')}`
  const sceneDelivery = delivery(
    SharedDataChannelNames.SCENE_TREE,
    EventTypes.REMOVE_ELEMENTS,
    {
      action: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
      eventName: EventTypes.REMOVE_ELEMENTS,
      undoType: EventTypes.ADD_ELEMENTS,
      undoAction: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
      entries: elementIds.map((elementId, index) => ({
        data: {
          id: elementId,
          type: elementId.startsWith('group') ? 'group' : 'rect',
          parentId: 'workspace-a',
          props: { position: `position-${elementId}` },
          ...(elementId.startsWith('group') ? { children: [] } : {})
        },
        parentId: 'workspace-a',
        index
      }))
    },
    `remove-elements-${elementIds.join('-')}`
  )
  const sceneDeliveries = [
    {
      ...sceneDelivery,
      batchId: sceneBatchId,
      orderedIds: removalIds
    }
  ]

  if (!includePropertyEvidence) {
    return sceneDeliveries
  }

  const propertyDeliveries = removalIds.map((elementId) => {
    const propertyDelivery = delivery(
      SharedDataChannelNames.PROPS,
      EventTypes.REMOVE_PROPERTY,
      {
        action: PROPS_ACTIONS.REMOVE_PROPERTY,
        eventName: EventTypes.REMOVE_PROPERTY,
        data: [{ id: `position-${elementId}`, type: 'position' }]
      },
      `remove-properties-${elementId}`
    )

    return {
      ...propertyDelivery,
      batchId: propsBatchId,
      orderedIds: [elementId]
    }
  })

  return [...sceneDeliveries, ...propertyDeliveries]
}

const propertyUpdateDeliveries = (
  propertyId: string,
  values: Readonly<Record<string, unknown>>
): readonly TestPublicationDelivery[] => {
  const batchId = `batch-update-${propertyId}`

  return Object.entries(values).map(([key, after]) => {
    const item = delivery(
      SharedDataChannelNames.PROPS,
      EventTypes.UPDATE_PROPERTY,
      {
        action: PROPS_ACTIONS.UPDATE_PROPERTY,
        eventName: EventTypes.UPDATE_PROPERTY,
        id: propertyId,
        key,
        before: 0,
        after
      },
      `update-${propertyId}-${key}`
    )

    return { ...item, batchId }
  })
}

const subtreeRemovalDelivery = (): TestPublicationDelivery =>
  delivery(
    SharedDataChannelNames.SCENE_TREE,
    EventTypes.CHANGE_SUBTREE,
    {
      action: SCENE_TREE_ACTIONS.REMOVE_SUBTREE,
      undoAction: SCENE_TREE_ACTIONS.RESTORE_SUBTREE,
      eventName: EventTypes.CHANGE_SUBTREE,
      elementId: 'group-a',
      rootParentChildrenAfter: [],
      removed: [
        {
          elementId: 'rect-a',
          parentId: 'group-a',
          index: 0,
          data: {
            id: 'rect-a',
            type: 'rect',
            parentId: 'group-a'
          }
        },
        {
          elementId: 'group-a',
          parentId: 'workspace-a',
          index: 0,
          data: {
            id: 'group-a',
            type: 'group',
            parentId: 'workspace-a',
            children: ['rect-a']
          }
        }
      ]
    },
    'remove-subtree-group-a'
  )

const restoreDeliveries = (): readonly TestPublicationDelivery[] => [
  delivery(
    SharedDataChannelNames.PROPS,
    EventTypes.ADD_PROPERTY,
    {
      action: PROPS_ACTIONS.ADD_PROPERTY,
      eventName: EventTypes.ADD_PROPERTY,
      data: [
        {
          id: 'position-group-a',
          type: 'position',
          x: 12,
          y: 24
        }
      ]
    },
    'restore-property-group-a'
  ),
  delivery(
    SharedDataChannelNames.SCENE_TREE,
    EventTypes.CHANGE_SUBTREE,
    {
      action: SCENE_TREE_ACTIONS.RESTORE_SUBTREE,
      undoAction: SCENE_TREE_ACTIONS.REMOVE_SUBTREE,
      eventName: EventTypes.CHANGE_SUBTREE,
      elementId: 'group-a',
      rootParentChildrenAfter: [],
      removed: [
        {
          elementId: 'group-a',
          parentId: 'workspace-a',
          index: 0,
          data: {
            id: 'group-a',
            type: 'group',
            parentId: 'workspace-a',
            children: [],
            props: { position: 'position-group-a' }
          }
        }
      ]
    },
    'restore-subtree-group-a'
  )
]

interface HarnessOptions {
  readonly runRemoteTransaction?: (mutate: () => void) => void
  readonly runRemoteTransactionProgressively?: (
    mutateSlices: readonly (() => void)[],
    settleAfterSlice: (completedSliceIndex: number) => Promise<void>
  ) => Promise<void>
  readonly decideRemotePublication?: DecideRemotePublication
  readonly applyCanonicalChanges?: (changes: readonly CanonicalChange[]) => void
  readonly settleRemoteSlice?: () => Promise<void>
}

const createHarness = (options: HarnessOptions = {}) => {
  const runRemoteTransaction = vi.fn<(mutate: () => void) => void>(
    options.runRemoteTransaction ?? ((mutate) => mutate())
  )
  const runRemoteTransactionProgressively = vi.fn<
    (
      mutateSlices: readonly (() => void)[],
      settleAfterSlice: (completedSliceIndex: number) => Promise<void>
    ) => Promise<void>
  >(
    options.runRemoteTransactionProgressively ??
      (async (mutateSlices, settleAfterSlice) => {
        for (let index = 0; index < mutateSlices.length; index += 1) {
          mutateSlices[index]?.()
          if (index < mutateSlices.length - 1) {
            await settleAfterSlice(index)
          }
        }
      })
  )
  const settleRemoteSlice = vi.fn(
    options.settleRemoteSlice ?? (async () => undefined)
  )
  const decideRemotePublication = vi.fn<DecideRemotePublication>(
    options.decideRemotePublication ?? ((item) => item)
  )
  const applyCanonicalChanges = vi.fn<
    (changes: readonly CanonicalChange[]) => void
  >(options.applyCanonicalChanges ?? (() => undefined))
  const applyRemoteCanonicalChangeSlices = vi.fn(
    ({
      origin,
      slices
    }: {
      origin: SharedPublication['origin']
      slices: readonly (readonly CanonicalChange[])[]
    }) => {
      let replayMode: 'redo' | 'rollback' | 'undo' | null = null

      if (origin === 'undo' || origin === 'redo') {
        replayMode = origin
      } else if (origin === 'rollback-compensation') {
        replayMode = 'rollback'
      }

      const mutations = slices.map((changes): (() => void) => () => {
        if (replayMode) {
          runInTransactionReplayMode(replayMode, () =>
            applyCanonicalChanges(changes)
          )

          return
        }

        applyCanonicalChanges(changes)
      })

      if (mutations.length === 1) {
        runRemoteTransaction(mutations[0] as () => void)

        return
      }

      return runRemoteTransactionProgressively(mutations, () =>
        settleRemoteSlice()
      )
    }
  )
  const processPublication = createPublicationProcessor({
    decideRemotePublication,
    applyRemoteCanonicalChangeSlices
  })

  return {
    applyCanonicalChanges,
    applyRemoteCanonicalChangeSlices,
    decideRemotePublication,

    processPublication: (source: SharedPublication) =>
      processPublication(prepareDocumentPublication(source)),

    runRemoteTransaction,
    runRemoteTransactionProgressively,
    settleRemoteSlice
  }
}

describe('Asyra Design app-owned collaboration processing', () => {
  it('applies a gap-free bootstrap tail exactly once in document sequence order', async () => {
    const first = publication(
      propertyUpdateDeliveries('position-a', { x: 10 }),
      'bootstrap-publication-1'
    )
    const second = publication(
      propertyUpdateDeliveries('position-a', { x: 20 }),
      'bootstrap-publication-2'
    )
    const applied: string[] = []

    await expect(
      applyDocumentSessionBootstrapTail({
        bootstrap: {
          documentGeneration: 0,
          checkpoint: { version: '1.0.0' },
          durableSequence: 4,
          headSequence: 6,
          pendingTail: [
            bootstrapTailItem(5, first, 'actor-a'),
            bootstrapTailItem(6, second, 'actor-b')
          ]
        },

        applyPublication: async (item) => {
          applied.push(item.publicationId)
        }
      })
    ).resolves.toBe(6)
    expect(applied).toEqual([
      'bootstrap-publication-1',
      'bootstrap-publication-2'
    ])
  })

  it('rejects bootstrap gaps, duplicate publication identities, and invalid encoded frames before apply', async () => {
    const valid = publication(
      propertyUpdateDeliveries('position-a', { x: 10 }),
      'bootstrap-valid'
    )
    const applyPublication = vi.fn(async () => undefined)

    for (const pendingTail of [
      [
        bootstrapTailItem(2, valid, 'actor-a'),
        bootstrapTailItem(4, valid, 'actor-a')
      ],
      [
        bootstrapTailItem(2, valid, 'actor-a'),
        bootstrapTailItem(3, valid, 'actor-b')
      ],
      [
        bootstrapTailItem(2, valid, 'actor-a'),
        {
          sequence: 3,
          publicationId: 'bootstrap-invalid-frame',
          encodedPublicationFrames: ['AAAA'],
          fromActorId: 'actor-b'
        }
      ]
    ]) {
      await expect(
        applyDocumentSessionBootstrapTail({
          bootstrap: {
            documentGeneration: 0,
            checkpoint: { version: '1.0.0' },
            durableSequence: 1,
            headSequence: 3,
            pendingTail
          },
          applyPublication
        })
      ).rejects.toThrow(/bootstrap|publication frame/)
    }

    expect(applyPublication).not.toHaveBeenCalled()
  })

  it('applies a minimal nested property publication without legacy aliases', () => {
    const harness = createHarness()
    const minimalPublication: SharedPublication = {
      publicationId: 'minimal-property-update',
      artifactId: 'artifact-minimal-property-update',
      transactionId: 1,
      origin: 'action',
      mode: 'atomic',
      slices: [
        {
          sliceId: 'slice-minimal-property-update',
          orderedIds: ['delivery-minimal-property-update'],
          batches: [
            {
              batchId: 'batch-minimal-property-update',
              channel: SharedDataChannelNames.PROPS,
              deliveries: [
                {
                  deliveryId: 'delivery-minimal-property-update',
                  eventName: EventTypes.UPDATE_PROPERTY,
                  orderedIds: ['element-a'],
                  payload: {
                    action: PROPS_ACTIONS.UPDATE_PROPERTY,
                    eventName: EventTypes.UPDATE_PROPERTY,
                    id: 'position-a',
                    key: 'x',
                    before: 0,
                    after: 10
                  }
                }
              ]
            }
          ]
        }
      ]
    }

    expect(harness.processPublication(minimalPublication)).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'property-components',
        updates: [{ propertyId: 'position-a', values: { x: 10 } }]
      }
    ])
  })

  it('rejects a local-only computed route before canonical mutation', () => {
    const harness = createHarness()
    const computed = delivery(
      SharedDataChannelNames.SCENE_TREE,
      EventTypes.UPDATE_COMPUTED_DATA,
      {
        action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
        eventName: EventTypes.UPDATE_COMPUTED_DATA,
        id: 'rect-a',
        changes: [{ owner: 'computed', key: 'x', before: 0, after: 10 }]
      },
      'computed-rect-a'
    )

    expect(() =>
      harness.processPublication(
        publication([computed], 'remote-computed-projection')
      )
    ).toThrow(/unsupported canonical publication batch evidence/i)
    expect(harness.decideRemotePublication).not.toHaveBeenCalled()
    expect(harness.runRemoteTransaction).not.toHaveBeenCalled()
    expect(harness.applyCanonicalChanges).not.toHaveBeenCalled()
  })

  it('coalesces one property batch into one remote transaction and one Core request', () => {
    const harness = createHarness()

    expect(
      harness.processPublication(
        publication(
          propertyUpdateDeliveries('position-a', { x: 10, y: 20 }),
          'remote-property-batch'
        )
      )
    ).toBe(true)

    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'property-components',
        updates: [
          {
            propertyId: 'position-a',
            values: { x: 10, y: 20 }
          }
        ]
      }
    ])
  })

  it.each([
    ['shared', ['existing-fill']],
    ['ordered', ['existing-fill', 'retained-fill']]
  ])(
    'preserves %s relationship values through lifecycle conversion and durable reduction',
    (_name, after) => {
      const document = createFormalInitialDocument()

      Object.assign(document.props, {
        'target-fills': {
          id: 'target-fills',
          type: 'fills',
          fills: ['old-fill', 'retained-fill']
        },
        'old-fill': { id: 'old-fill', type: 'fill', color: '#111111' },
        'existing-fill': {
          id: 'existing-fill',
          type: 'fill',
          color: '#222222'
        },
        'retained-fill': { id: 'retained-fill', type: 'fill', color: '#333333' }
      })
      const before = structuredClone(document)
      const changes = [
        {
          ...delivery(
            SharedDataChannelNames.PROPS,
            EventTypes.UPDATE_PROPERTY,
            {
              action: PROPS_ACTIONS.UPDATE_PROPERTY,
              eventName: EventTypes.UPDATE_PROPERTY,
              id: 'old-fill',
              key: 'color',
              before: '#444444',
              after: '#111111'
            },
            'restore-old-before-removal'
          ),
          batchId: 'material-batch',
          orderedIds: ['target-fills']
        },
        {
          ...delivery(
            SharedDataChannelNames.PROPS,
            EventTypes.REMOVE_PROPERTY,
            {
              action: PROPS_ACTIONS.REMOVE_PROPERTY,
              eventName: EventTypes.REMOVE_PROPERTY,
              data: [document.props['old-fill']]
            },
            'remove-old'
          ),
          batchId: 'material-batch',
          orderedIds: ['target-fills']
        },
        {
          ...delivery(
            SharedDataChannelNames.PROPS,
            EventTypes.UPDATE_PROPERTY,
            {
              action: PROPS_ACTIONS.UPDATE_PROPERTY,
              eventName: EventTypes.UPDATE_PROPERTY,
              id: 'target-fills',
              key: 'fills',
              before: ['old-fill', 'retained-fill'],
              after
            },
            'link-existing'
          ),
          batchId: 'material-batch',
          orderedIds: ['target-fills']
        }
      ]
      const harness = createHarness()

      expect(harness.processPublication(publication(changes))).toBe(true)
      const canonical = harness.applyCanonicalChanges.mock
        .calls[0][0] as readonly CanonicalChange[]
      const reduced = applyCanonicalChangesToDocument(document, canonical)

      expect(reduced.props['target-fills']).toMatchObject({ fills: after })
      expect(reduced.props['existing-fill']).toEqual(
        before.props['existing-fill']
      )
      expect(reduced.props['retained-fill']).toEqual(
        before.props['retained-fill']
      )
      expect(reduced.props['old-fill']).toBeUndefined()
      expect(document).toEqual(before)
      expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    }
  )

  it('preserves exact property record additions before updates in one Core request', () => {
    const harness = createHarness()
    const propertyBatchId = 'batch-vector-topology'
    const pointAddition = {
      ...delivery(
        SharedDataChannelNames.PROPS,
        EventTypes.ADD_PROPERTY,
        {
          action: PROPS_ACTIONS.ADD_PROPERTY,
          eventName: EventTypes.ADD_PROPERTY,
          data: [{ id: 'point-b', type: 'vectorPoint', x: 20, y: 30 }]
        },
        'add-point-b'
      ),
      batchId: propertyBatchId,
      orderedIds: ['points-root']
    }
    const pointRootUpdate = {
      ...delivery(
        SharedDataChannelNames.PROPS,
        EventTypes.UPDATE_PROPERTY,
        {
          action: PROPS_ACTIONS.UPDATE_PROPERTY,
          eventName: EventTypes.UPDATE_PROPERTY,
          id: 'points-root',
          key: 'points',
          before: ['point-a'],
          after: ['point-b', 'point-a']
        },
        'update-points-root'
      ),
      batchId: propertyBatchId,
      orderedIds: ['points-root']
    }

    expect(
      harness.processPublication(
        publication([pointAddition, pointRootUpdate], 'remote-vector-topology')
      )
    ).toBe(true)

    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'property-components',
        creations: requiredRecord(pointAddition.payload).data,
        removals: [],
        updates: []
      },
      {
        kind: 'property-components',
        updates: [
          {
            propertyId: 'points-root',
            values: { points: ['point-b', 'point-a'] }
          }
        ]
      }
    ])
  })

  it('preserves exact relationship updates before record retirement in one Core request', () => {
    const harness = createHarness()
    const propertyBatchId = 'batch-vector-topology-removal'
    const pointRemoval = {
      ...delivery(
        SharedDataChannelNames.PROPS,
        EventTypes.REMOVE_PROPERTY,
        {
          action: PROPS_ACTIONS.REMOVE_PROPERTY,
          eventName: EventTypes.REMOVE_PROPERTY,
          data: [{ id: 'point-b', type: 'vectorPoint', x: 20, y: 30 }]
        },
        'remove-point-b'
      ),
      batchId: propertyBatchId,
      orderedIds: ['points-root']
    }
    const pointRootUpdate = {
      ...delivery(
        SharedDataChannelNames.PROPS,
        EventTypes.UPDATE_PROPERTY,
        {
          action: PROPS_ACTIONS.UPDATE_PROPERTY,
          eventName: EventTypes.UPDATE_PROPERTY,
          id: 'points-root',
          key: 'points',
          before: ['point-a', 'point-b'],
          after: ['point-a']
        },
        'update-points-root-after-removal'
      ),
      batchId: propertyBatchId,
      orderedIds: ['points-root']
    }

    expect(
      harness.processPublication(
        publication(
          [pointRootUpdate, pointRemoval],
          'remote-vector-topology-removal'
        )
      )
    ).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'property-components',
        updates: [
          { propertyId: 'points-root', values: { points: ['point-a'] } }
        ]
      },
      {
        kind: 'property-components',
        removals: requiredRecord(pointRemoval.payload).data,
        updates: []
      }
    ])
  })

  it('preserves one property record replacement with one relationship update', () => {
    const harness = createHarness()
    const propertyBatchId = 'batch-vector-topology-replacement'
    const segmentAddition = {
      ...delivery(
        SharedDataChannelNames.PROPS,
        EventTypes.ADD_PROPERTY,
        {
          action: PROPS_ACTIONS.ADD_PROPERTY,
          eventName: EventTypes.ADD_PROPERTY,
          data: [
            {
              id: 'segment-new',
              type: 'vectorSegment',
              startId: 'point-a',
              endId: 'point-b'
            }
          ]
        },
        'add-segment-new'
      ),
      batchId: propertyBatchId,
      orderedIds: ['segments-root']
    }
    const segmentRootUpdate = {
      ...delivery(
        SharedDataChannelNames.PROPS,
        EventTypes.UPDATE_PROPERTY,
        {
          action: PROPS_ACTIONS.UPDATE_PROPERTY,
          eventName: EventTypes.UPDATE_PROPERTY,
          id: 'segments-root',
          key: 'segments',
          before: ['segment-old'],
          after: ['segment-new']
        },
        'replace-segments-root'
      ),
      batchId: propertyBatchId,
      orderedIds: ['segments-root']
    }
    const segmentRemoval = {
      ...delivery(
        SharedDataChannelNames.PROPS,
        EventTypes.REMOVE_PROPERTY,
        {
          action: PROPS_ACTIONS.REMOVE_PROPERTY,
          eventName: EventTypes.REMOVE_PROPERTY,
          data: [
            {
              id: 'segment-old',
              type: 'vectorSegment',
              startId: 'point-a',
              endId: 'point-b'
            }
          ]
        },
        'remove-segment-old'
      ),
      batchId: propertyBatchId,
      orderedIds: ['segments-root']
    }

    expect(
      harness.processPublication(
        publication(
          [segmentAddition, segmentRootUpdate, segmentRemoval],
          'remote-vector-topology-replacement'
        )
      )
    ).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'property-components',
        creations: requiredRecord(segmentAddition.payload).data,
        removals: [],
        updates: []
      },
      {
        kind: 'property-components',
        updates: [
          { propertyId: 'segments-root', values: { segments: ['segment-new'] } }
        ]
      },
      {
        kind: 'property-components',
        removals: requiredRecord(segmentRemoval.payload).data,
        updates: []
      }
    ])
  })

  it('preserves mixed canonical batch order in one Core request', () => {
    const harness = createHarness()
    const hierarchy = delivery(
      SharedDataChannelNames.SCENE_TREE,
      EventTypes.MOVE_ELEMENTS,
      {
        action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
        eventName: EventTypes.MOVE_ELEMENTS,
        moves: [
          {
            elementId: 'rect-a',
            before: { parentId: 'workspace-a', index: 0 },
            after: { parentId: 'group-a', index: 0 }
          }
        ]
      },
      'move-rect-a'
    )
    const remote = publication(
      [
        ...canonicalContainerCreationDeliveries('group-a'),
        ...canonicalCreationDeliveries(['rect-a', 'rect-b'], 'group-a'),
        ...propertyUpdateDeliveries('position-rect-a', { x: 30 }),
        hierarchy
      ],
      'mixed-canonical-request'
    )

    expect(harness.processPublication(remote)).toBe(true)
    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()

    const changes = harness.applyCanonicalChanges.mock.calls[0]?.[0]

    expect(changes?.map(({ kind }) => kind)).toEqual([
      'element-creation',
      'element-creation',
      'property-components',
      'hierarchy-moves'
    ])
    expect(changes?.[0]).toMatchObject({
      kind: 'element-creation',
      entries: [{ data: { id: 'group-a' }, parentId: 'workspace-a', index: 0 }]
    })
    expect(changes?.[1]).toMatchObject({
      kind: 'element-creation',
      entries: [
        { data: { id: 'rect-a' }, parentId: 'group-a', index: 0 },
        { data: { id: 'rect-b' }, parentId: 'group-a', index: 1 }
      ]
    })
  })

  it('accepts hierarchy moves whose Factory delivery has no canonical ordered IDs', () => {
    const harness = createHarness()
    const hierarchy = {
      ...delivery(
        SharedDataChannelNames.SCENE_TREE,
        EventTypes.MOVE_ELEMENTS,
        {
          action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
          eventName: EventTypes.MOVE_ELEMENTS,
          moves: [
            {
              elementId: 'rect-a',
              before: { parentId: 'workspace-a', index: 0 },
              after: { parentId: 'group-a', index: 0 }
            }
          ]
        },
        'move-rect-a-without-ordered-ids'
      ),
      orderedIds: []
    }

    expect(
      harness.processPublication(
        publication([hierarchy], 'hierarchy-without-ordered-ids')
      )
    ).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'hierarchy-moves',
        moves: [
          {
            elementId: 'rect-a',
            before: { parentId: 'workspace-a', index: 0 },
            after: { parentId: 'group-a', index: 0 }
          }
        ]
      }
    ])
  })

  it('preserves creation before hierarchy moves recorded in the same Scene batch', () => {
    const harness = createHarness()
    const groupCreation = canonicalContainerCreationDeliveries('group-a')
    const sceneCreation = groupCreation[1]

    if (!sceneCreation) {
      throw new Error('Expected Group Scene creation')
    }

    const hierarchy = {
      ...delivery(
        SharedDataChannelNames.SCENE_TREE,
        EventTypes.MOVE_ELEMENTS,
        {
          action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
          eventName: EventTypes.MOVE_ELEMENTS,
          moves: [
            {
              elementId: 'rect-a',
              before: { parentId: 'workspace-a', index: 0 },
              after: { parentId: 'group-a', index: 0 }
            }
          ]
        },
        'move-rect-a-into-created-group'
      ),
      batchId: sceneCreation.batchId,
      orderedIds: []
    }

    expect(
      harness.processPublication(
        publication(
          [...groupCreation, hierarchy],
          'group-creation-with-hierarchy-move'
        )
      )
    ).toBe(true)
    expect(
      harness.applyCanonicalChanges.mock.calls[0]?.[0].map(({ kind }) => kind)
    ).toEqual(['element-creation', 'hierarchy-moves'])
  })

  it('preserves hierarchy moves before removal recorded in the same Scene batch', () => {
    const harness = createHarness()
    const removal = canonicalRemovalDeliveries(['group-a'], true)
    const sceneRemoval = removal[0]

    if (!sceneRemoval) {
      throw new Error('Expected Group Scene removal')
    }

    const hierarchy = {
      ...delivery(
        SharedDataChannelNames.SCENE_TREE,
        EventTypes.MOVE_ELEMENTS,
        {
          action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
          eventName: EventTypes.MOVE_ELEMENTS,
          moves: [
            {
              elementId: 'rect-a',
              before: { parentId: 'group-a', index: 0 },
              after: { parentId: 'workspace-a', index: 0 }
            }
          ]
        },
        'move-rect-a-out-of-removed-group'
      ),
      batchId: sceneRemoval.batchId,
      orderedIds: []
    }

    expect(
      harness.processPublication(
        publication(
          [hierarchy, ...removal],
          'hierarchy-move-before-group-removal'
        )
      )
    ).toBe(true)
    expect(
      harness.applyCanonicalChanges.mock.calls[0]?.[0].map(({ kind }) => kind)
    ).toEqual(['hierarchy-moves', 'element-removal', 'property-components'])
  })

  it('organizes each source publication topology exactly once', () => {
    const source = publication(
      [
        ...canonicalContainerCreationDeliveries('group-a'),
        ...canonicalCreationDeliveries(['rect-a', 'rect-b'], 'group-a'),
        ...propertyUpdateDeliveries('position-rect-a', { x: 30, y: 40 })
      ],
      'single-linear-organization'
    )
    let publicationTopologyReads = 0
    let sliceTopologyReads = 0
    const observedSlices = source.slices.map((slice) => {
      const sourceBatches = slice.batches

      return {
        ...slice,

        get batches() {
          sliceTopologyReads += 1

          return sourceBatches
        }
      }
    })
    const observedPublication: SharedPublication = {
      ...source,

      get slices() {
        publicationTopologyReads += 1

        return observedSlices
      }
    }
    const harness = createHarness()

    expect(harness.processPublication(observedPublication)).toBe(true)
    expect(publicationTopologyReads).toBe(1)
    expect(sliceTopologyReads).toBe(observedSlices.length)
    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
  })

  it('does not republish inbound raw events after Core accepts the request', () => {
    const markerPropertyId = 'raw-republish-marker'
    const observedRawEvents: AllEvent[] = []
    const subscription = subscribeToEvents((event) => {
      if (
        event.type === EventTypes.UPDATE_PROPERTY &&
        'payload' in event &&
        (event.payload as { id?: unknown }).id === markerPropertyId
      ) {
        observedRawEvents.push(event)
      }
    })
    const harness = createHarness()

    try {
      expect(
        harness.processPublication(
          publication(
            propertyUpdateDeliveries(markerPropertyId, { x: 10 }),
            'no-raw-republish'
          )
        )
      ).toBe(true)
    } finally {
      subscription.unsubscribe()
    }

    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
    expect(observedRawEvents).toEqual([])
  })

  it('preserves each creation entry parent and index instead of inferring a contiguous range', () => {
    const deliveries = canonicalCreationDeliveries(['right', 'left'])
    const scene = deliveries.find(
      ({ channel }) => channel === SharedDataChannelNames.SCENE_TREE
    )

    if (!scene) {
      throw new Error('Missing Scene fixture')
    }

    const payload = scene.payload as {
      entries: {
        data: { id: string; parentId: string }
        parentId: string
        index: number
      }[]
    }
    const [right, left] = payload.entries

    if (!right || !left) {
      throw new Error('Missing insertion entries')
    }

    right.index = 2
    left.parentId = 'other-parent'
    left.data.parentId = 'other-parent'
    left.index = 0
    const source = publication(deliveries, 'exact-insertion-evidence', 'undo')
    const decoded = decodeDocumentPublication(source)

    expect(decoded[0]).toMatchObject({
      kind: 'element-creation',
      entries: payload.entries
    })
    expect(decoded[0]).not.toHaveProperty('index')
    const harness = createHarness()

    expect(harness.processPublication(source)).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith(decoded)
  })

  it('preserves work before and after each restore in both persistence and live decoding', () => {
    const second = JSON.parse(
      JSON.stringify(restoreDeliveries()).replaceAll('group-a', 'group-b')
    ) as TestPublicationDelivery[]
    const source = publication(
      [
        ...propertyUpdateDeliveries('existing-position', { x: 3 }),
        ...restoreDeliveries(),
        ...propertyUpdateDeliveries('position-group-a', { x: 40 }),
        ...second,
        ...propertyUpdateDeliveries('position-group-b', { y: 60 })
      ],
      'mixed-restores',
      'undo'
    )
    const expected = [
      'property-components',
      'subtree-restore',
      'property-components',
      'subtree-restore',
      'property-components'
    ]
    const decoded = decodeDocumentPublication(source)

    expect(decoded.map(({ kind }) => kind)).toEqual(expected)
    expect(decoded[1]).toMatchObject({
      propsSnapshot: { components: [{ id: 'position-group-a', x: 12, y: 24 }] }
    })
    const harness = createHarness()

    expect(harness.processPublication(source)).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith(decoded)
  })

  it('does not discard malformed evidence following a restore', () => {
    const source = publication(
      [
        ...restoreDeliveries(),
        delivery(
          SharedDataChannelNames.PROPS,
          'unknownOperation',
          {},
          'unknown-tail'
        )
      ],
      'invalid-restore-tail',
      'undo'
    )

    expect(() => decodeDocumentPublication(source)).toThrow(
      /unsupported canonical|invalid property-component/
    )
    const harness = createHarness()

    expect(() => harness.processPublication(source)).toThrow(
      /unsupported canonical|invalid property-component/
    )
    expect(harness.applyCanonicalChanges).not.toHaveBeenCalled()
  })

  it('preserves exact property creation across semantic slices before a Scene restore', async () => {
    const source = publication(restoreDeliveries(), 'restore-boundary', 'undo')
    const propertyBatch = source.slices[0]?.batches[0]
    const sceneBatch = source.slices[0]?.batches[1]

    if (!propertyBatch || !sceneBatch) {
      throw new Error('Missing restore batches')
    }

    const sceneOnly = publication(
      restoreDeliveries().filter(
        ({ channel }) => channel === SharedDataChannelNames.SCENE_TREE
      ),
      'restore-shared-properties',
      'undo'
    )

    expect(decodeDocumentPublication(sceneOnly)).toMatchObject([
      { kind: 'subtree-restore', propsSnapshot: { components: [] } }
    ])
    const split: SharedPublication = {
      ...source,
      mode: 'progressive',
      slices: [
        { sliceId: 'properties', orderedIds: [], batches: [propertyBatch] },
        { sliceId: 'scene', orderedIds: [], batches: [sceneBatch] }
      ]
    }

    expect(decodeDocumentPublication(split)).toMatchObject([
      {
        kind: 'property-components',
        creations: [{ id: 'position-group-a' }],
        updates: [],
        removals: []
      },
      { kind: 'subtree-restore', propsSnapshot: { components: [] } }
    ])
    const harness = createHarness()

    expect(await harness.processPublication(split)).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledTimes(2)
  })

  it('classifies one restore envelope as one Core canonical change', () => {
    const harness = createHarness()

    expect(
      harness.processPublication(
        publication(restoreDeliveries(), 'restore-group-a', 'undo')
      )
    ).toBe(true)

    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'subtree-restore',
        sceneSnapshot: {
          elementId: 'group-a',
          rootParentChildrenAfter: [],
          removed: [
            expect.objectContaining({
              elementId: 'group-a',
              parentId: 'workspace-a'
            })
          ]
        },
        propsSnapshot: {
          components: [
            expect.objectContaining({
              id: 'position-group-a',
              type: 'position'
            })
          ]
        }
      }
    ])
  })

  it('keeps shared property graphs out of a Scene-only subtree removal request', () => {
    const harness = createHarness()

    expect(
      harness.processPublication(
        publication([subtreeRemovalDelivery()], 'shared-subtree-removal')
      )
    ).toBe(true)

    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'subtree-removal',
        change: expect.objectContaining({ elementId: 'group-a' })
      })
    ])
  })

  it('keeps replay mutation options out of canonical subtree evidence', () => {
    const harness = createHarness()
    const removal = subtreeRemovalDelivery()

    expect(
      harness.processPublication(
        publication(
          [
            {
              ...removal,
              payload: {
                ...(removal.payload as Record<string, unknown>),
                options: {
                  undoable: false,
                  rollbackable: true,
                  sharedDelivery: 'transaction-end'
                }
              }
            }
          ],
          'replayed-subtree-removal'
        )
      )
    ).toBe(true)

    const canonicalChange = harness.applyCanonicalChanges.mock.calls[0]?.[0][0]

    expect(canonicalChange).toMatchObject({
      kind: 'subtree-removal',
      change: expect.objectContaining({ elementId: 'group-a' })
    })
    expect(
      (canonicalChange as { change?: Record<string, unknown> }).change
    ).not.toHaveProperty('options')
  })

  it('classifies the retained Group plus 16-item removal fixture once', () => {
    const harness = createHarness()
    const elementIds = [
      'group-retained',
      ...Array.from({ length: 16 }, (_, index) => `rect-${index + 1}`)
    ]
    const expectedRemovalOrder = [...elementIds].reverse()

    expect(
      harness.processPublication(
        publication(
          canonicalRemovalDeliveries(elementIds, false),
          'retained-16-item-removal',
          'undo'
        )
      )
    ).toBe(true)

    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
    const [change] = harness.applyCanonicalChanges.mock.calls[0]?.[0] ?? []

    expect(change?.kind).toBe('element-removal')
    if (change?.kind !== 'element-removal') {
      throw new Error('Expected one canonical element-removal change')
    }

    expect(change.removals.map(({ data }) => data.id)).toEqual(
      expectedRemovalOrder
    )
  })

  it('accepts complete ordered property evidence for one remote element removal request', () => {
    const harness = createHarness()
    const elementIds = ['rect-a', 'rect-b']

    expect(
      harness.processPublication(
        publication(
          canonicalRemovalDeliveries(elementIds, true),
          'complete-element-removal'
        )
      )
    ).toBe(true)

    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
    const changes = harness.applyCanonicalChanges.mock.calls[0]?.[0]

    expect(changes?.[0]).toMatchObject({
      kind: 'element-removal',
      removals: [...elementIds].reverse().map((id) => ({ data: { id } }))
    })
    expect(changes?.slice(1)).toEqual(
      [...elementIds].reverse().map((id) => ({
        kind: 'property-components',
        updates: [],
        removals: [{ id: `position-${id}`, type: 'position' }]
      }))
    )
  })

  it('preserves property retirement barriers between adjacent Scene removals in one request', () => {
    const harness = createHarness()

    expect(
      harness.processPublication(
        publication(
          [
            ...canonicalRemovalDeliveries(['rect-a', 'rect-b'], true),
            ...canonicalRemovalDeliveries(['rect-c', 'rect-d'], true)
          ],
          'adjacent-element-removals',
          'undo'
        )
      )
    ).toBe(true)
    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
    const changes = harness.applyCanonicalChanges.mock.calls[0]?.[0]

    expect(changes?.map(({ kind }) => kind)).toEqual([
      'element-removal',
      'property-components',
      'property-components',
      'element-removal',
      'property-components',
      'property-components'
    ])
    expect(
      changes?.flatMap((change) =>
        change.kind === 'element-removal'
          ? change.removals.map(({ data }) => data.id)
          : []
      )
    ).toEqual(['rect-b', 'rect-a', 'rect-d', 'rect-c'])
    expect(
      changes?.flatMap((change) =>
        change.kind === 'property-components'
          ? (change.removals?.map(({ id }) => id) ?? [])
          : []
      )
    ).toEqual([
      'position-rect-b',
      'position-rect-a',
      'position-rect-d',
      'position-rect-c'
    ])
  })

  it('preserves a container removal as a canonical batch barrier', () => {
    const harness = createHarness()

    expect(
      harness.processPublication(
        publication(
          [
            ...canonicalRemovalDeliveries(['rect-a'], true),
            ...canonicalRemovalDeliveries(['group-a'], true)
          ],
          'container-removal-barrier',
          'undo'
        )
      )
    ).toBe(true)

    expect(
      harness.applyCanonicalChanges.mock.calls[0]?.[0].map((change) => ({
        ids:
          change.kind === 'element-removal'
            ? change.removals.map(({ data }) => data.id)
            : [],
        kind: change.kind
      }))
    ).toEqual([
      { ids: ['rect-a'], kind: 'element-removal' },
      { ids: [], kind: 'property-components' },
      { ids: ['group-a'], kind: 'element-removal' },
      { ids: [], kind: 'property-components' }
    ])
  })

  it('uses the same one-request boundary for a progressive canonical slice', () => {
    const harness = createHarness()
    const elementIds = ['rect-a', 'rect-b', 'rect-c']
    const progressive = withExplicitCanonicalDeliverySequence(
      publication(
        canonicalCreationDeliveries(elementIds),
        'progressive-creation'
      ),
      'slice-progressive-1',
      elementIds
    )

    expect(harness.processPublication(progressive)).toBe(true)
    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'element-creation',
        entries: elementIds.map((id) =>
          expect.objectContaining({ data: expect.objectContaining({ id }) })
        )
      })
    ])
  })

  it('applies each source slice cooperatively inside one progressive remote transaction', async () => {
    const order: string[] = []
    const harness = createHarness({
      applyCanonicalChanges: (changes) => {
        const elementIds = changes.flatMap((change) =>
          change.kind === 'element-creation'
            ? change.entries.map(({ data }) => data.id)
            : []
        )

        order.push(`apply:${elementIds.join(',')}`)
      },

      settleRemoteSlice: async () => {
        order.push('settle')
      }
    })
    const firstElementIds = ['rect-a', 'rect-b']
    const secondElementIds = ['rect-c', 'rect-d']
    const first = publication(
      canonicalCreationDeliveries(firstElementIds, 'workspace-a', 0),
      'progressive-window-first'
    )
    const second = publication(
      canonicalCreationDeliveries(secondElementIds, 'workspace-a', 2),
      'progressive-window-second'
    )
    const window: SharedPublication = {
      ...first,
      publicationId: 'progressive-window',
      mode: 'progressive',
      slices: [
        {
          sliceId: 'progressive-window-slice-1',
          orderedIds: firstElementIds,
          batches: first.slices.flatMap(({ batches }) => batches)
        },
        {
          sliceId: 'progressive-window-slice-2',
          orderedIds: secondElementIds,
          batches: second.slices.flatMap(({ batches }) => batches)
        }
      ]
    }

    await expect(harness.processPublication(window)).resolves.toBe(true)
    expect(harness.runRemoteTransaction).not.toHaveBeenCalled()
    expect(harness.runRemoteTransactionProgressively).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledTimes(2)
    expect(harness.applyCanonicalChanges).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({
        kind: 'element-creation',
        entries: firstElementIds.map((id) =>
          expect.objectContaining({ data: expect.objectContaining({ id }) })
        )
      })
    ])
    expect(harness.applyCanonicalChanges).toHaveBeenNthCalledWith(2, [
      expect.objectContaining({
        kind: 'element-creation',
        entries: secondElementIds.map((id) =>
          expect.objectContaining({ data: expect.objectContaining({ id }) })
        )
      })
    ])
    expect(order).toEqual([
      'apply:rect-a,rect-b',
      'settle',
      'apply:rect-c,rect-d'
    ])
  })

  it('does not merge different source publications', () => {
    const harness = createHarness()

    expect(
      harness.processPublication(
        publication(
          propertyUpdateDeliveries('position-a', { x: 10 }),
          'publication-one'
        )
      )
    ).toBe(true)
    expect(
      harness.processPublication(
        publication(
          propertyUpdateDeliveries('position-b', { x: 20 }),
          'publication-two'
        )
      )
    ).toBe(true)

    expect(harness.runRemoteTransaction).toHaveBeenCalledTimes(2)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledTimes(2)
  })

  it('lets App policy reject a publication without mutation', () => {
    const harness = createHarness({
      decideRemotePublication: () => false
    })

    expect(
      harness.processPublication(
        publication(
          propertyUpdateDeliveries('position-a', { x: 10 }),
          'policy-rejected'
        )
      )
    ).toBe(false)
    expect(harness.runRemoteTransaction).not.toHaveBeenCalled()
    expect(harness.applyCanonicalChanges).not.toHaveBeenCalled()
  })

  it('revalidates and applies the App-transformed publication', () => {
    const transformed = publication(
      propertyUpdateDeliveries('position-authorized', { x: 40 }),
      'transformed-publication'
    )
    const harness = createHarness({
      decideRemotePublication: () => prepareDocumentPublication(transformed)
    })

    expect(
      harness.processPublication(
        publication(
          propertyUpdateDeliveries('position-inbound', { x: 10 }),
          'inbound-publication'
        )
      )
    ).toBe(true)
    expect(harness.applyCanonicalChanges).toHaveBeenCalledWith([
      {
        kind: 'property-components',
        updates: [
          {
            propertyId: 'position-authorized',
            values: { x: 40 }
          }
        ]
      }
    ])
  })

  it.each([
    ['undo', 'undo'],
    ['redo', 'redo'],
    ['rollback-compensation', 'rollback']
  ] as const)(
    'applies %s through the matching transaction replay mode',
    (origin, expectedReplayMode) => {
      const observedModes: (string | null)[] = []
      const harness = createHarness({
        applyCanonicalChanges: () => {
          observedModes.push(getTransactionReplayMode())
        }
      })

      expect(
        harness.processPublication(
          publication(
            propertyUpdateDeliveries('position-a', { x: 10 }),
            `replay-${origin}`,
            origin
          )
        )
      ).toBe(true)
      expect(observedModes).toEqual([expectedReplayMode])
      expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    }
  )

  it('propagates a Core apply failure through the remote transaction', () => {
    const harness = createHarness({
      applyCanonicalChanges: () => {
        throw new Error('canonical apply failed')
      }
    })

    expect(() =>
      harness.processPublication(
        publication(
          propertyUpdateDeliveries('position-a', { x: 10 }),
          'core-failure'
        )
      )
    ).toThrow('canonical apply failed')
    expect(harness.runRemoteTransaction).toHaveBeenCalledOnce()
    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
  })

  it('isolates diagnostic timing observer failures from canonical settlement', () => {
    const unsubscribe = subscribeToBrowserDragPhases(() => {
      throw new Error('diagnostic sink failed')
    })
    const harness = createHarness()

    try {
      expect(
        harness.processPublication(
          publication(
            propertyUpdateDeliveries('position-a', { x: 10 }),
            'timing-observer-failure'
          )
        )
      ).toBe(true)
    } finally {
      unsubscribe()
    }

    expect(harness.applyCanonicalChanges).toHaveBeenCalledOnce()
  })

  it.each([
    [
      'missing direct Factory batches',
      () => ({
        ...publication(
          propertyUpdateDeliveries('position-a', { x: 10 }),
          'missing-batches'
        ),
        slices: []
      })
    ],
    [
      'split canonical creation kinds',
      () => {
        const source = publication(
          canonicalCreationDeliveries(['rect-a']),
          'split-creation'
        )
        const propertyBatch = source.slices[0]?.batches[0]
        const sceneBatch = source.slices[0]?.batches[1]

        if (!propertyBatch || !sceneBatch) {
          throw new Error('Expected property and Scene batches')
        }

        return {
          ...source,
          mode: 'progressive' as const,
          slices: [
            {
              sliceId: 'property-slice',
              orderedIds: ['rect-a'],
              batches: [propertyBatch]
            },
            {
              sliceId: 'scene-slice',
              orderedIds: ['rect-a'],
              batches: [sceneBatch]
            }
          ]
        }
      }
    ]
  ])('rejects %s before transaction or Core apply', (_name, make) => {
    const harness = createHarness()

    expect(() => harness.processPublication(make())).toThrow()
    expect(harness.decideRemotePublication).not.toHaveBeenCalled()
    expect(harness.runRemoteTransaction).not.toHaveBeenCalled()
    expect(harness.applyCanonicalChanges).not.toHaveBeenCalled()
  })

  it('passes trusted Factory identity and hierarchy evidence to canonical owners without recursive validation', async () => {
    const duplicateSource = publication(
      propertyUpdateDeliveries('position-a', { x: 10 }),
      'trusted-duplicate-artifact'
    )
    const firstSlice = duplicateSource.slices[0]

    if (!firstSlice) {
      throw new Error('Expected publication slice')
    }

    const duplicateHarness = createHarness()

    await expect(
      duplicateHarness.processPublication({
        ...duplicateSource,
        mode: 'progressive',
        slices: [
          firstSlice,
          {
            ...firstSlice,
            sliceId: `${firstSlice.sliceId}:duplicate`
          }
        ]
      })
    ).resolves.toBe(true)
    expect(duplicateHarness.applyCanonicalChanges).toHaveBeenCalledTimes(2)

    const hierarchyHarness = createHarness()

    expect(
      hierarchyHarness.processPublication(
        publication(
          [
            delivery(
              SharedDataChannelNames.SCENE_TREE,
              EventTypes.MOVE_ELEMENTS,
              {
                action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
                eventName: EventTypes.MOVE_ELEMENTS,
                moves: [
                  {
                    elementId: 'rect-a',
                    before: { parentId: 'workspace-a', index: 0 },
                    after: { parentId: 'group-a', index: 0 }
                  },
                  {
                    elementId: 'rect-b',
                    before: { parentId: 'workspace-a', index: 0 },
                    after: { parentId: 'group-a', index: 1 }
                  }
                ]
              },
              'trusted-owner-move'
            )
          ],
          'trusted-hierarchy'
        )
      )
    ).toBe(true)
    expect(hierarchyHarness.applyCanonicalChanges).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'hierarchy-moves'
      })
    ])
  })
})

interface MaterializedTestDocument {
  readonly appliedValues: readonly number[]
}

type MaterializationTestRecord =
  MaterializedDocumentRecord<MaterializedTestDocument>

const createMaterializationHarness = (
  applyCanonicalChanges: (
    document: MaterializedTestDocument,
    changes: readonly CanonicalChange[]
  ) => MaterializedTestDocument = (document, changes) => ({
    appliedValues: [
      ...document.appliedValues,
      ...changes.flatMap((change) =>
        change.kind === 'property-components'
          ? change.updates.flatMap(({ values }) =>
              typeof values.x === 'number' ? [values.x] : []
            )
          : []
      )
    ]
  })
) => {
  let record: MaterializationTestRecord = {
    documentGeneration: 0,
    document: { appliedValues: [] },
    durableSequence: 0,
    publicationSequences: {},
    batches: {}
  }
  const store: DocumentMaterializationStore<MaterializedTestDocument> = {
    async transact<Result>(
      _documentId: string,
      execute: (
        current: MaterializationTestRecord,
        commit: (next: MaterializationTestRecord) => void
      ) => Promise<Result>
    ): Promise<Result> {
      let next: MaterializationTestRecord | undefined
      const result = await execute(record, (candidate) => {
        next = candidate
      })

      if (next) {
        record = next
      }

      return result
    }
  }
  const transact = vi.spyOn(store, 'transact')
  const apply = vi.fn(applyCanonicalChanges)
  const authorize = vi.fn(async () => undefined)
  const service = createDocumentMaterializationService({
    applyCanonicalChanges: apply,
    authorize,
    store
  })

  return {
    apply,
    authorize,

    getRecord: () => record,

    service,
    transact
  }
}

const persistenceBatch = (
  entries: readonly Readonly<{
    sequence: number
    publication: SharedPublication
  }>[],
  options: Readonly<{
    batchId?: string
    documentId?: string
    expectedDurableSequence?: number
    raw?: boolean
  }> = {}
) => ({
  protocolVersion: 1,
  batchId: options.batchId ?? 'persistence-batch-a',
  documentId: options.documentId ?? 'document-a',
  expectedDurableSequence: options.expectedDurableSequence ?? 0,
  firstSequence: entries[0]?.sequence ?? 0,
  lastSequence: entries.at(-1)?.sequence ?? 0,
  entries: entries.map(({ sequence, publication: item }) => {
    const encodedPublicationFrames = encodePublicationMessageFrames({
      type: CollaborationMessageTypes.SEND_PUBLICATION,
      requestId: `persistence-${item.publicationId}`,
      publication: options.raw ? item : prepareDocumentPublication(item)
    }).map((frame) => Buffer.from(frame).toString('base64'))

    return {
      documentId: options.documentId ?? 'document-a',
      sequence,
      publicationId: item.publicationId,
      encodedPublicationFrames
    }
  })
})

describe('Asyra Design backend document materialization', () => {
  it('prepares the real checkpoint maps once per durable batch and keeps exact retries free of work', async () => {
    const document = createFormalInitialDocument()

    document.props['position-a'] = {
      id: 'position-a',
      type: 'position' as never,
      x: 0,
      y: 0
    }
    const propsKeys = vi.fn((target: typeof document.props) =>
      Reflect.ownKeys(target)
    )
    const input = {
      ...document,
      props: new Proxy(document.props, { ownKeys: propsKeys })
    }
    let record: MaterializedDocumentRecord<typeof document> = {
      documentGeneration: 0,
      document: input,
      durableSequence: 0,
      publicationSequences: {},
      batches: {}
    }
    const service = createDocumentMaterializationService<typeof document>({
      authorize: async () => undefined,

      applyCanonicalChanges: (current, changes, observation) => {
        const next = applyCanonicalChangesToDocument(
          current,
          changes,
          observation
        )

        return { ...next, props: new Proxy(next.props, { ownKeys: propsKeys }) }
      },

      store: {
        transact: async (_id, execute) => {
          let next: typeof record | undefined
          const result = await execute(record, (value) => {
            next = value
          })

          if (next) {
            record = next
          }

          return result
        }
      }
    })
    const batch = persistenceBatch(
      [10, 20, 30].map((x, index) => ({
        sequence: index + 1,
        publication: publication(
          propertyUpdateDeliveries('position-a', { x }),
          `publication-${index}`
        )
      }))
    )
    const stages: string[] = []

    await service.materialize(batch, {
      span: (stage) => {
        stages.push(stage)

        return () => undefined
      },

      detail: () => undefined
    })
    expect(
      stages.filter((stage) => stage === 'working-map-preparation')
    ).toHaveLength(1)
    expect(propsKeys).toHaveBeenCalledTimes(1)
    expect(record.document.props['position-a']).toMatchObject({ x: 30 })
    expect(document.props['position-a']).toMatchObject({ x: 0 })
    await service.materialize(batch)
    expect(propsKeys).toHaveBeenCalledTimes(1)
  })

  it('decodes and applies every publication in sequence before acknowledging the contiguous durable sequence', async () => {
    const harness = createMaterializationHarness()
    const batch = persistenceBatch([
      {
        sequence: 1,
        publication: publication(
          propertyUpdateDeliveries('position-a', { x: 10 }),
          'publication-1'
        )
      },
      {
        sequence: 2,
        publication: publication(
          propertyUpdateDeliveries('position-a', { x: 20 }),
          'publication-2'
        )
      }
    ])

    await expect(harness.service.materialize(batch)).resolves.toEqual({
      durableSequence: 2
    })
    expect(harness.apply).toHaveBeenCalledTimes(1)
    expect(harness.getRecord()).toMatchObject({
      document: { appliedValues: [10, 20] },
      durableSequence: 2,
      publicationSequences: {
        'publication-1': 1,
        'publication-2': 2
      }
    })
  })

  it('returns the existing watermark for exact batch and publication retries without applying twice', async () => {
    const harness = createMaterializationHarness()
    const entries = [
      {
        sequence: 1,
        publication: publication(
          propertyUpdateDeliveries('position-a', { x: 10 }),
          'publication-1'
        )
      }
    ]
    const batch = persistenceBatch(entries)

    await harness.service.materialize(batch)
    await expect(harness.service.materialize(batch)).resolves.toEqual({
      durableSequence: 1
    })
    await expect(
      harness.service.materialize(
        persistenceBatch(entries, { batchId: 'publication-retry-batch' })
      )
    ).resolves.toEqual({ durableSequence: 1 })
    expect(harness.apply).toHaveBeenCalledOnce()
  })

  it('treats publication identities as own data keys instead of object prototype members', async () => {
    const harness = createMaterializationHarness()

    await expect(
      harness.service.materialize(
        persistenceBatch([
          {
            sequence: 1,
            publication: publication(
              propertyUpdateDeliveries('position-a', { x: 10 }),
              '__proto__'
            )
          }
        ])
      )
    ).resolves.toEqual({ durableSequence: 1 })
    expect(
      Object.hasOwn(harness.getRecord().publicationSequences, '__proto__')
    ).toBe(true)
    expect(harness.getRecord().publicationSequences.__proto__).toBe(1)
  })

  it('rejects a batch whose expected durable sequence conflicts with the stored checkpoint', async () => {
    const harness = createMaterializationHarness()

    await harness.service.materialize(
      persistenceBatch([
        {
          sequence: 1,
          publication: publication(
            propertyUpdateDeliveries('position-a', { x: 10 }),
            'publication-1'
          )
        }
      ])
    )

    await expect(
      harness.service.materialize(
        persistenceBatch(
          [
            {
              sequence: 1,
              publication: publication(
                propertyUpdateDeliveries('position-a', { x: 20 }),
                'publication-conflict'
              )
            }
          ],
          { batchId: 'conflicting-checkpoint-batch' }
        )
      )
    ).rejects.toThrow('expected durable sequence conflicts')
    expect(harness.getRecord().document.appliedValues).toEqual([10])
    expect(harness.getRecord().durableSequence).toBe(1)
  })

  it('rejects sequence gaps and unsupported channels before opening a storage transaction', async () => {
    const harness = createMaterializationHarness()
    const gapped = persistenceBatch([
      {
        sequence: 1,
        publication: publication(
          propertyUpdateDeliveries('position-a', { x: 10 }),
          'publication-1'
        )
      },
      {
        sequence: 3,
        publication: publication(
          propertyUpdateDeliveries('position-a', { x: 30 }),
          'publication-3'
        )
      }
    ])

    await expect(harness.service.materialize(gapped)).rejects.toThrow(
      'contiguous'
    )
    await expect(
      harness.service.materialize(
        persistenceBatch(
          [
            {
              sequence: 1,
              publication: publication(
                [delivery('selection', 'selection.update', {})],
                'selection-publication'
              )
            }
          ],
          { raw: true }
        )
      )
    ).rejects.toThrow('Invalid canonical operation')
    expect(harness.transact).not.toHaveBeenCalled()
    expect(harness.apply).not.toHaveBeenCalled()
  })

  it('does not commit any publication or advance durability when a later publication fails', async () => {
    const harness = createMaterializationHarness((document, changes) => {
      const nextValues = changes.flatMap((change) =>
        change.kind === 'property-components'
          ? change.updates.flatMap(({ values }) =>
              typeof values.x === 'number' ? [values.x] : []
            )
          : []
      )

      if (nextValues.includes(20)) {
        throw new Error('backend canonical apply failed')
      }

      return {
        appliedValues: [...document.appliedValues, ...nextValues]
      }
    })

    await expect(
      harness.service.materialize(
        persistenceBatch([
          {
            sequence: 1,
            publication: publication(
              propertyUpdateDeliveries('position-a', { x: 10 }),
              'publication-1'
            )
          },
          {
            sequence: 2,
            publication: publication(
              propertyUpdateDeliveries('position-a', { x: 20 }),
              'publication-2'
            )
          }
        ])
      )
    ).rejects.toThrow('backend canonical apply failed')
    expect(harness.getRecord()).toEqual({
      documentGeneration: 0,
      document: { appliedValues: [] },
      durableSequence: 0,
      publicationSequences: {},
      batches: {}
    })
  })
})

import { createComputedBatchCases } from './computed-batch-cases.js'
import { connectPropertyProjection } from '../property-projection.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import propsManager, {
  PropsManager,
  BasePropertyComponent,
  createPropertyComponentFromConfig,
  propertyComponentRegistry,
  registerPropertyComponent
} from '@asyra/props-manager'
import {
  EventTypes,
  publishAppliedEventBatch,
  runTransaction,
  subscribeToEventBatches,
  subscribeToEvents,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import {
  EntityTypes,
  PROPS_ACTIONS,
  PropertyTypes,
  SCENE_TREE_ACTIONS,
  resetIdCounter,
  type ComputedAttrs,
  type ComputedDataPatch,
  type DataTypes,
  type ElementInstanceTypes,
  type ElementRawData,
  type PropertyComponentRawData,
  type Unit
} from '@asyra/utils'
import sceneTree, { SceneTree } from '../sceneTree.js'
import componentRegistry from '../component-registry.js'
import Element from '../components/element.js'
import { createDynamicComponent } from '../create-dynamic-component.js'
import { initSceneTreeSubscribes } from '../subscribes.js'

const LOCAL_COMPUTED_ELEMENT_TYPE = 'local-computed-projection-element'
const SHARED_PROJECTION_ROOT_TYPE = 'shared-projection-root'
const SHARED_PROJECTION_ELEMENT_TYPE = 'shared-projection-element'

const positionDefinition = {
  type: PropertyTypes.POSITION,
  defaults: { x: 0, y: 0 },
  persistKeys: ['x', 'y'],
  valueKeys: ['x', 'y']
}

const dimensionDefinition = {
  type: PropertyTypes.DIMENSION,
  defaults: { width: 100, height: 100 },
  persistKeys: ['width', 'height'],
  valueKeys: ['width', 'height']
}

class LocalComputedElement extends Element {
  static readonly ordinaryPropertyDefinitions = Object.freeze([
    Object.freeze({
      name: PropertyTypes.POSITION,
      type: PropertyTypes.POSITION
    }),
    Object.freeze({
      name: PropertyTypes.DIMENSION,
      type: PropertyTypes.DIMENSION
    })
  ])

  _init(): void {
    super._init()
    this.data.type = LOCAL_COMPUTED_ELEMENT_TYPE
  }
}

interface SharedProjectionRootData {
  id: string
  type: string
  children: string[]
}

class SharedProjectionRootComponent extends BasePropertyComponent<SharedProjectionRootData> {
  data: SharedProjectionRootData = {
    id: '',
    type: SHARED_PROJECTION_ROOT_TYPE,
    children: []
  }

  constructor(data: Partial<SharedProjectionRootData>) {
    super()
    this.load(data)
  }

  load(data: Partial<SharedProjectionRootData>): void {
    this.data = {
      ...this.data,
      ...data,
      type: SHARED_PROJECTION_ROOT_TYPE,
      children: [...(data.children ?? this.data.children)]
    }
  }

  save(): PropertyComponentRawData {
    return {
      ...super.save(),
      children: [...this.data.children]
    } as PropertyComponentRawData
  }

  getValue(): Record<string, DataTypes> {
    const child = this.propertyComponentAccessor.getPropertyById(
      this.data.children[0] ?? ''
    )

    return child?.getValue() ?? {}
  }

  getUnit(): Record<string, Unit> {
    return {}
  }
}

interface LocalComputedValueRequest {
  readonly elementId: string
  readonly values: Readonly<Partial<ComputedAttrs>>
}

interface LocalComputedPatchRequest {
  readonly elementId: string
  readonly patch: ComputedDataPatch
}

type LocalComputedSceneTree = SceneTree & {
  updateLocalComputedData(requests: readonly LocalComputedValueRequest[]): void
  patchLocalComputedData(requests: readonly LocalComputedPatchRequest[]): void
}

interface TestSubscription {
  unsubscribe(): void
}

const subscriptions: TestSubscription[] = []

const isComputedProjectionEvent = (event: { type: EventTypes }): boolean =>
  event.type === EventTypes.UPDATE_COMPUTED_DATA ||
  event.type === EventTypes.UPDATE_COMPUTED_DATA_PATCH

const createElement = (
  id: string,
  props?: ElementRawData['props']
): ElementInstanceTypes => {
  const element = sceneTree.createElement(
    {
      id,
      type: LOCAL_COMPUTED_ELEMENT_TYPE,
      ...(props ? { props } : {})
    },
    false
  )

  if (!element) {
    throw new Error(`Expected local computed fixture "${id}"`)
  }

  sceneTree.addToMap(element)

  return element
}

initSceneTreeSubscribes()

describe('SceneTree local computed projection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetIdCounter()
    sceneTree.reset()
    propsManager.reset()
    propertyComponentRegistry.clear()
    componentRegistry.getAll().forEach((_, type) => {
      componentRegistry.unregister(type)
    })

    registerPropertyComponent(
      PropertyTypes.POSITION,
      createPropertyComponentFromConfig(positionDefinition),
      undefined,
      positionDefinition
    )
    registerPropertyComponent(
      PropertyTypes.DIMENSION,
      createPropertyComponentFromConfig(dimensionDefinition),
      undefined,
      dimensionDefinition
    )
    componentRegistry.register({
      type: LOCAL_COMPUTED_ELEMENT_TYPE,
      idPrefix: LOCAL_COMPUTED_ELEMENT_TYPE,
      namePrefix: 'Local Computed Projection Element',
      constructor: LocalComputedElement,
      properties: [
        {
          name: PropertyTypes.POSITION,
          type: PropertyTypes.POSITION
        },
        {
          name: PropertyTypes.DIMENSION,
          type: PropertyTypes.DIMENSION
        }
      ],
      defaults: {}
    })
    sceneTree.init()
    sceneTree.cleanChanges()
    propsManager.cleanChanges()
  })

  afterEach(() => {
    subscriptions.splice(0).forEach((subscription) => {
      subscription.unsubscribe()
    })
  })

  it('projects identical property IDs only into the originating Scene Tree', () => {
    const first = createElement('same')
    const position = first.save().props?.[PropertyTypes.POSITION]

    if (!position) {
      throw new Error('Missing position')
    }

    const manager = new PropsManager()
    const tree = new SceneTree(manager)
    const detach = connectPropertyProjection(manager, tree)
    const second = tree.createElement(
      { id: 'same', type: LOCAL_COMPUTED_ELEMENT_TYPE },
      false
    )

    if (!second) {
      throw new Error('Missing second element')
    }

    tree.addToMap(second)
    const position2 = second.save().props?.[PropertyTypes.POSITION]

    if (!position2) {
      throw new Error('Missing second position')
    }

    const a = vi.spyOn(sceneTree, 'projectLocalComputedDataFromChanges')
    const b = vi.spyOn(tree, 'projectLocalComputedDataFromChanges')

    try {
      manager.cleanChanges()
      propsManager.cleanChanges()
      runTransaction(() => {
        manager.updatePropertyById(position2, 'x', 42)
        manager.commitChanges()
        expect(b).toHaveBeenCalledTimes(1)
        expect(a).not.toHaveBeenCalled()
        expect(second.computed.get('x')).toBe(42)
        propsManager.updatePropertyById(position, 'x', 55)
        propsManager.commitChanges()
        expect(a).toHaveBeenCalledTimes(1)
        expect(b).toHaveBeenCalledTimes(1)
        expect(first.computed.get('x')).toBe(55)
        expect(second.computed.get('x')).toBe(42)
      })
    } finally {
      detach()
      a.mockRestore()
      b.mockRestore()
    }
  })

  it('reads each accepted property batch inside one transaction without projecting again at commit', () => {
    const element = createElement('transaction-read-your-writes')

    sceneTree.cleanChanges()
    propsManager.cleanChanges()
    const positionId = element.save().props?.[PropertyTypes.POSITION]

    if (typeof positionId !== 'string') {
      throw new Error('Missing position property')
    }

    const project = vi.spyOn(sceneTree, 'projectLocalComputedDataFromChanges')

    try {
      runTransaction(() => {
        propsManager.updatePropertyById(positionId, 'x', 48)
        propsManager.commitChanges()
        expect(propsManager.getPropertyById(positionId)?.getValue().x).toBe(48)
        expect(project).toHaveBeenCalledTimes(1)
        expect(element.computed.get('x')).toBe(48)
        propsManager.updatePropertyById(
          positionId,
          'x',
          Number(element.computed.get('x')) + 12
        )
        propsManager.commitChanges()
        expect(element.computed.get('x')).toBe(60)
        expect(project).toHaveBeenCalledTimes(2)
      })
      expect(element.computed.get('x')).toBe(60)
      expect(project).toHaveBeenCalledTimes(2)
    } finally {
      project.mockRestore()
    }
  })

  it('preserves equivalent replay batches and isolates subsequent contexts', () => {
    const element = createElement('mixed-options')
    const id = element.save().props?.[PropertyTypes.POSITION]

    if (typeof id !== 'string') {
      throw new Error('Missing position')
    }

    const seen: unknown[] = []

    subscriptions.push(
      subscribeToEventBatches((events) => {
        for (const event of events) {
          if (isComputedProjectionEvent(event) && 'payload' in event) {
            seen.push([
              'options' in event ? event.options : undefined,
              event.payload
            ])
          }
        }
      })
    )

    const field = (key: string, after: number, source: string) => ({
      type: EventTypes.UPDATE_PROPERTY,
      payload: {
        id,
        action: PROPS_ACTIONS.UPDATE_PROPERTY,
        eventName: EventTypes.UPDATE_PROPERTY,
        key,
        before: 0,
        after,
        options: { undoable: false, source }
      }
    })

    publishAppliedEventBatch([
      field('x', 31, 'first'),
      field('y', 45, 'first'),
      field('x', 52, 'second')
    ])
    const restoration = { undoable: false, source: 'restore' }

    sceneTree.projectLocalComputedDataFromPropertyIds([id], restoration)

    const row = (source: string, ...keys: string[]) => [
      { undoable: false, source },
      expect.objectContaining({
        changes: keys.map((key) => expect.objectContaining({ key }))
      })
    ]

    expect(seen).toEqual([
      row('first', 'x', 'y'),
      row('second', 'x'),
      row('restore', 'x', 'y')
    ])
  })

  it('keeps local options on listeners and applied events through preview, correction and patch', () => {
    const element = createElement('option-target')
    const elementId = element.get('id')
    const positionId = element.save().props?.[PropertyTypes.POSITION]

    if (typeof positionId !== 'string') {
      throw new Error('Missing position')
    }

    sceneTree.cleanChanges()
    propsManager.cleanChanges()
    const preview = { source: 'preview', undoable: false }
    const correction = { source: 'release', undoable: true }
    const patch = { source: 'resize', undoable: false }
    const seen: unknown[] = []
    const writes: unknown[] = []
    const off = element.computed.on((change) => writes.push(change.options))

    subscriptions.push(
      subscribeToEventBatches((events) => {
        seen.push(
          ...events
            .filter(isComputedProjectionEvent)
            .map((e) => ('options' in e ? e.options : undefined))
        )
      })
    )
    try {
      runTransaction(() => {
        sceneTree.updateLocalComputedData(
          [{ elementId, values: { x: 45 } }],
          preview
        )
        propsManager.updatePropertyById(positionId, 'x', 48, correction)
        propsManager.commitChanges(correction)
        sceneTree.patchLocalComputedData(
          [{ elementId, patch: { values: { width: 150 } } }],
          patch
        )
        sceneTree.updateLocalComputedData(
          [{ elementId, values: { x: 48 } }],
          preview
        )
        expect(seen).toEqual([
          preview,
          expect.objectContaining(correction),
          patch
        ])
      })
      const expected = [preview, expect.objectContaining(correction), patch]

      expect(writes).toEqual(expected)
      expect(seen).toEqual(expected)
      expect(element.computed.get('x')).toBe(48)
      expect(element.computed.get('width')).toBe(150)
    } finally {
      off()
    }
  })

  it('updates only computed state and publishes one ordered ordinary values batch', () => {
    const first = createElement('local-values-first')
    const second = createElement('local-values-second')

    sceneTree.cleanChanges()
    propsManager.cleanChanges()
    const propsBefore = propsManager.save()
    const computedBatches: unknown[][] = []

    subscriptions.push(
      subscribeToEventBatches((events) => {
        const computedEvents = events.filter(isComputedProjectionEvent)

        if (computedEvents.length > 0) {
          computedBatches.push(computedEvents)
        }
      })
    )
    ;(sceneTree as LocalComputedSceneTree).updateLocalComputedData([
      {
        elementId: second.get('id'),
        values: { y: 24 }
      },
      {
        elementId: first.get('id'),
        values: { x: 12, width: 140 }
      }
    ])

    expect(second.computed.get('y')).toBe(24)
    expect(first.computed.get('x')).toBe(12)
    expect(first.computed.get('width')).toBe(140)
    expect(propsManager.save()).toEqual(propsBefore)
    expect(sceneTree.changes).toEqual([])
    expect(computedBatches).toEqual([
      [
        expect.objectContaining({
          type: EventTypes.UPDATE_COMPUTED_DATA,
          payload: expect.objectContaining({
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
            eventName: EventTypes.UPDATE_COMPUTED_DATA,
            id: 'local-values-second',
            changes: [
              {
                owner: 'computed',
                key: 'y',
                before: 0,
                after: 24
              }
            ]
          })
        }),
        expect.objectContaining({
          type: EventTypes.UPDATE_COMPUTED_DATA,
          payload: expect.objectContaining({
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
            eventName: EventTypes.UPDATE_COMPUTED_DATA,
            id: 'local-values-first',
            changes: [
              {
                owner: 'computed',
                key: 'x',
                before: 0,
                after: 12
              },
              {
                owner: 'computed',
                key: 'width',
                before: 100,
                after: 140
              }
            ]
          })
        })
      ]
    ])

    computedBatches.length = 0
    ;(sceneTree as LocalComputedSceneTree).updateLocalComputedData([
      {
        elementId: second.get('id'),
        values: { y: 24 }
      },
      {
        elementId: first.get('id'),
        values: { x: 12, width: 140 }
      }
    ])

    expect(computedBatches).toEqual([])
    expect(propsManager.save()).toEqual(propsBefore)
    expect(sceneTree.changes).toEqual([])
  })

  it('enumerates computed inputs once and rejects invalid tails before applying a prefix', () => {
    const first = createElement('first-admitted')
    const second = createElement('second-admitted')
    const enumerate = vi.fn((source: { x: number; y: number }) =>
      Reflect.ownKeys(source)
    )
    const values = new Proxy({ y: 9, x: 5 }, { ownKeys: enumerate })
    const update = { elementId: first.get('id'), values }
    const read = vi.fn(() => 2)
    const rejected = {
      get x() {
        return read()
      },

      name: 'reserved'
    }

    expect(() =>
      sceneTree.updateLocalComputedData([
        { elementId: first.get('id'), values: rejected }
      ])
    ).toThrow(/canonical key/)
    expect(read).not.toHaveBeenCalled()

    expect(() =>
      sceneTree.updateLocalComputedData([
        update,
        { elementId: second.get('id'), values: { name: 'invalid' } }
      ])
    ).toThrow(/canonical key/)
    expect(first.computed.get('x')).toBe(0)
    expect(() => sceneTree.updateLocalComputedData([update, update])).toThrow(
      /unique/
    )
    expect(first.computed.get('y')).toBe(0)
    enumerate.mockClear()
    sceneTree.updateLocalComputedData([update])
    expect(enumerate).toHaveBeenCalledTimes(1)
    expect(first.computed.get('x')).toBe(5)
    expect(first.computed.get('y')).toBe(9)
  })

  it('validates uniqueness in one set insertion per row with no additional membership lookup', () => {
    const targets = [createElement('alpha'), createElement('beta')]
    const rows = targets.map((item, index) => ({
      elementId: item.get('id'),
      values: { x: index + 1, y: index + 2 }
    }))
    const lookup = vi.spyOn(Set.prototype, 'has')
    let probes = 0

    try {
      sceneTree.updateLocalComputedData(rows)
      probes = lookup.mock.calls.filter(([id]) =>
        rows.some((row) => row.elementId === id)
      ).length
    } finally {
      lookup.mockRestore()
    }

    expect(probes).toBe(0)
    expect(() =>
      sceneTree.updateLocalComputedData([rows[0], rows[1], rows[0]])
    ).toThrow(/unique/)
  })

  it('does not allocate delivery rows for an unchanged sample and admits the first fractional values in order', () => {
    createElement('idle')
    const input = {
      elementIds: ['idle'],
      fields: ['x', 'y'].map((key) => ({ key, values: new Float64Array([0]) }))
    }

    sceneTree.updateLocalComputedData(input)
    const owner = sceneTree as unknown as { preparedBatch: { rows: unknown[] } }

    expect(owner.preparedBatch.rows).toHaveLength(0)
    input.fields[0].values[0] = 1.25
    input.fields[1].values[0] = 2.5
    sceneTree.updateLocalComputedData(input)
    expect(owner.preparedBatch.rows).toMatchObject([
      {
        id: 'idle',
        changes: [
          { key: 'x', before: 0, after: 1.25 },
          { key: 'y', before: 0, after: 2.5 }
        ]
      }
    ])
  })

  it('borrows proven owner uniqueness in either direction without trusting a changed suffix', () => {
    const ids = ['a', 'b', 'c']
    const components = ids.map(
      (id) => createElement(id).save().props?.[PropertyTypes.POSITION] as string
    )
    const changes = components.flatMap((id, i) =>
      ['x', 'y'].map((key) => ({ id, key, before: 0, after: i + 1 }))
    )

    sceneTree.projectLocalComputedDataFromChanges(changes)
    const back = changes
      .slice()
      .reverse()
      .map((c) => ({ ...c, before: c.after, after: 0 }))
    const additions = vi.spyOn(Set.prototype, 'add')
    let owners: unknown[] = []

    try {
      sceneTree.projectLocalComputedDataFromChanges(back)
      sceneTree.projectLocalComputedDataFromChanges(changes)
      owners = additions.mock.calls.flat().filter((id) => ids.includes(id))
    } finally {
      additions.mockRestore()
    }

    expect(owners).toEqual([])
    sceneTree.projectLocalComputedDataFromChanges([
      ...back.slice(0, 4),
      ...back.slice(0, 2)
    ])
    expect(sceneTree.getElementById('a')?.computed.get('x')).toBe(1)
    expect(sceneTree.getElementById('c')?.computed.get('x')).toBe(0)
  })

  it('keeps scalar property projection independent of the current member sequence', () => {
    const target = createElement('single')
    const id = target.props.getPropId(PropertyTypes.POSITION)

    if (!id) {
      throw new Error('Missing registered position')
    }

    const bulk = vi.spyOn(sceneTree, 'updateLocalComputedData')

    try {
      sceneTree.projectLocalComputedDataFromChanges([
        { id, key: 'x', before: 0, after: 4 }
      ])
      sceneTree.projectLocalComputedDataFromChanges([
        { id, key: 'x', before: 4, after: 5 },
        { id, key: 'y', before: 0, after: 6 }
      ])
      expect(target.computed.get('x')).toBe(5)
      expect(target.computed.get('y')).toBe(6)
      expect(bulk).not.toHaveBeenCalled()
    } finally {
      bulk.mockRestore()
    }
  })

  it('copies each caller field only once and retains an independent previous sample', () => {
    const ids = ['first-sample', 'second-sample']
    const members = ids.map((id) => createElement(id))
    const values = Float64Array.of(6, 8)

    const send = () =>
      sceneTree.updateLocalComputedData({
        elementIds: ids,
        fields: [{ key: 'width', values }]
      })

    send()
    values.fill(9)
    const copy = vi.spyOn(Float64Array.prototype, 'set')

    try {
      send()
      expect(
        copy.mock.calls.filter(([source]) => source.length === 2).length
      ).toBeLessThanOrEqual(1)
      copy.mockClear()
      send()
      expect(copy).not.toHaveBeenCalled()
    } finally {
      copy.mockRestore()
    }

    values.fill(100)
    expect(members.map((m) => m.computed.get('width'))).toEqual([9, 9])
  })

  it('does not resubmit already effective fields and still applies an independent change', () => {
    const members = ['live-a', 'live-b'].map((id) => createElement(id))
    const elementIds = members.map((m) => m.get('id'))
    const propertyIds = members.map((member) => {
      const id = member.props.getPropId(PropertyTypes.POSITION)

      if (!id) {
        throw new Error('Missing registered position')
      }

      return id
    })

    sceneTree.updateLocalComputedData({
      elementIds,
      fields: [{ key: 'x', values: Float64Array.of(1, 2) }]
    })
    const submit = vi.spyOn(sceneTree, 'updateLocalComputedData')
    const changes = propertyIds.map((id, i) => ({
      id,
      key: 'x',
      before: 0,
      after: i + 1
    }))

    try {
      sceneTree.projectLocalComputedDataFromChanges(changes)
      expect(submit).not.toHaveBeenCalled()
      members[0].computed.set('x', 15)
      sceneTree.projectLocalComputedDataFromChanges(changes)
      expect(members.map((member) => member.computed.get('x'))).toEqual([1, 2])
      sceneTree.projectLocalComputedDataFromChanges(
        changes.map((c) => ({ ...c, before: c.after, after: c.after + 2 }))
      )
      expect(members.map((m) => m.computed.get('x'))).toEqual([3, 4])
    } finally {
      submit.mockRestore()
    }
  })

  it('reads each field once when only some members change and leaves equal members untouched', () => {
    const members = ['mixed-a', 'mixed-b', 'mixed-c'].map((id) =>
      createElement(id)
    )
    const ids = members.map((m) => m.get('id'))
    const reads = members.map((m) => vi.spyOn(m.computed, 'get'))
    const writes = members.map((m) => vi.spyOn(m.computed, 'set'))
    const initialWidth = members[0].computed.get('width')

    for (const read of reads) {
      read.mockClear()
    }

    try {
      sceneTree.updateLocalComputedData({
        elementIds: ids,
        fields: [
          { key: 'height', values: Float64Array.of(41, 42, 43) },
          {
            key: 'width',
            values: Float64Array.of(initialWidth, 22, initialWidth)
          },
          { key: 'y', values: Float64Array.of(1, 0, 3) }
        ]
      })
      expect(reads.map((read) => read.mock.calls.map(([key]) => key))).toEqual(
        members.map(() => ['height', 'width', 'y'])
      )
      expect(
        writes.map((write) => write.mock.calls.map(([key]) => key))
      ).toEqual([
        ['height', 'y'],
        ['height', 'width'],
        ['height', 'y']
      ])
    } finally {
      for (const spy of [...reads, ...writes]) {
        spy.mockRestore()
      }
    }
  })

  it('recognizes a shared fractional change only when every absolute sample agrees', async () => {
    const { subscribeToAppliedEventBatches } =
      await import('@asyra/reactive-events')
    const elementIds = ['first', 'second']

    for (const id of elementIds) {
      createElement(id)
    }

    const origins = new Float64Array([7, 10000])
    const key = 'width'

    sceneTree.updateLocalComputedData({
      elementIds,
      fields: [{ key, values: origins }]
    })
    const seen: unknown[] = []
    const sub = subscribeToAppliedEventBatches(
      (events) => {
        const applied = sceneTree.getAppliedFieldBatch(events)

        if (applied) {
          seen.push(applied.translation)
        }
      },
      { synchronous: true }
    )

    try {
      const send = (from: number, to: number, extra = 0) => {
        const values = origins.map((origin, i) => origin + to + (i ? extra : 0))
        const field = { key, values, offset: { origins, from, to } }

        sceneTree.updateLocalComputedData({ elementIds, fields: [field] })
      }

      const step = 584.439024390244

      send(0, step)
      send(step, step * 2)
      send(step * 2, step, 1e-10)
      send(step, 0)
      expect(seen).toEqual([[step], [step], undefined, undefined])
    } finally {
      sub.unsubscribe()
    }
  })

  const batchCases = createComputedBatchCases(createElement)

  it(
    'retires evidence after a custom writer and after component swaps',
    batchCases.replaceWriter
  )

  it(
    'retires the previous sample on an independent write or a custom reader',
    batchCases.refreshFieldEvidence
  )
  it(
    'retains admitted owners across arbitrary field shapes without emitting unchanged keys',
    batchCases.varyFields
  )

  it(
    'uses the component getter for each field before applying either representation',
    batchCases.readFieldsBeforeApplying
  )

  it(
    'keeps independent one and three field batches sparse and honors custom setters',
    batchCases.honorSparseCustomSetters
  )

  it(
    'reads numeric origins from the live property slot without traversing target relations',
    batchCases.readLiveOrigins
  )

  it(
    'projects independent property pairs in order without constructing a per-property map',
    batchCases.projectOrderedPairs
  )

  it(
    'reuses numeric targets across samples, preserving delivered fields and rejecting stale membership',
    batchCases.reuseNumericTargets
  )

  it(
    'rejects an invalid tail even when an earlier coordinate is unchanged',
    batchCases.rejectInvalidTail
  )

  it(
    'isolates a nested call during getter admission and hides the prepared writer',
    batchCases.isolateNestedAdmission
  )

  it(
    'keeps listener options and delivery scope separate during nested samples',
    batchCases.scopeNestedDelivery
  )

  it('reuses only ordered uniqueness while rechecking active elements and a mismatched suffix', () => {
    const targets = [
      createElement('first'),
      createElement('second'),
      createElement('third')
    ]
    const rows = targets.map((target) => ({
      elementId: target.get('id'),
      values: { x: 1 }
    }))

    sceneTree.updateLocalComputedData(rows)
    const add = vi.spyOn(Set.prototype, 'add')
    let inserts = 0

    try {
      sceneTree.updateLocalComputedData(
        rows.map((row) => ({ ...row, values: { x: 2 } }))
      )
      inserts = add.mock.calls.filter(([id]) =>
        rows.some((row) => row.elementId === id)
      ).length
    } finally {
      add.mockRestore()
    }

    expect(inserts).toBe(0)
    expect(() =>
      sceneTree.updateLocalComputedData([rows[0], rows[1], rows[0]])
    ).toThrow(/unique/)
    expect(targets[0].computed.get('x')).toBe(2)
    const elements = sceneTree.getAllElements()

    elements.delete(rows[2].elementId)
    try {
      expect(() => sceneTree.updateLocalComputedData(rows)).toThrow(
        /active element/
      )
      expect(targets[0].computed.get('x')).toBe(2)
    } finally {
      elements.set(rows[2].elementId, targets[2])
    }
  })

  it('checks repeated field names once per column but validates every changed key', () => {
    const targets = [createElement('a'), createElement('b'), createElement('c')]
    const rows = targets.map((target, index) => ({
      elementId: target.get('id'),
      values: { x: index + 1, y: index + 2 }
    }))
    const lookup = vi.spyOn(Set.prototype, 'has')
    let probes = 0

    try {
      sceneTree.updateLocalComputedData(rows)
      probes = lookup.mock.calls.filter(
        ([key]) => key === 'x' || key === 'y'
      ).length
    } finally {
      lookup.mockRestore()
    }

    expect(probes).toBe(2)
    expect(() =>
      sceneTree.updateLocalComputedData([
        rows[0],
        { elementId: rows[1].elementId, values: { x: 3, name: 'invalid' } }
      ])
    ).toThrow(/canonical key/)
    expect(targets[1].computed.get('x')).toBe(2)
  })

  it('only compares each structured preview once and preserves listener evidence', () => {
    const target = createElement('computed-structure')
    const writes = vi.fn()
    const read = vi.fn(() => 1)

    const row = (value: object) => ({
      elementId: target.get('id'),
      values: { samples: [value] }
    })

    sceneTree.updateLocalComputedData([row({ magnitude: 0 })])
    const off = target.computed.on(writes)
    const next = {
      get magnitude() {
        return read()
      }
    }

    try {
      sceneTree.updateLocalComputedData([row(next)])
      expect(read).toHaveBeenCalledOnce()
      expect(writes).toHaveBeenCalledOnce()
      expect(writes.mock.calls[0][0].before).toEqual([{ magnitude: 0 }])
      expect(writes.mock.calls[0][0].after[0]).toBe(next)
      sceneTree.updateLocalComputedData([row({ magnitude: 1 })])
      expect(writes).toHaveBeenCalledOnce()
    } finally {
      off()
    }
  })

  it('uses the admitted target and values throughout each local computed row', () => {
    const target = createElement('computed-input')
    const id = vi.fn(() => target.get('id'))
    const fields = vi.fn(() => ({ y: 9, x: 3 }))
    const seen: string[] = []
    const off = target.computed.on(({ key }) => seen.push(key))

    try {
      sceneTree.updateLocalComputedData([
        {
          get elementId() {
            return id()
          },

          get values() {
            return fields()
          }
        }
      ])
    } finally {
      off()
    }

    expect(id).toHaveBeenCalledTimes(1)
    expect(fields).toHaveBeenCalledTimes(1)
    expect(seen).toEqual(['y', 'x'])
    expect(target.computed.get('x')).toBe(3)
    expect(target.computed.get('y')).toBe(9)
  })

  it('preflights the complete local patch batch before applying any prefix', () => {
    const first = createElement('local-patch-first')

    createElement('local-patch-second')
    sceneTree.cleanChanges()
    propsManager.cleanChanges()
    const propsBefore = propsManager.save()
    const computedBatches: unknown[][] = []

    subscriptions.push(
      subscribeToEventBatches((events) => {
        const computedEvents = events.filter(isComputedProjectionEvent)

        if (computedEvents.length > 0) {
          computedBatches.push(computedEvents)
        }
      })
    )

    expect(() =>
      (sceneTree as LocalComputedSceneTree).patchLocalComputedData([
        {
          elementId: first.get('id'),
          patch: {
            values: { width: 180 }
          }
        },
        {
          elementId: 'missing-local-patch-element',
          patch: {
            values: { width: 220 }
          }
        }
      ])
    ).toThrow(/missing.*element/i)

    expect(first.computed.get('width')).toBe(100)
    expect(propsManager.save()).toEqual(propsBefore)
    expect(sceneTree.changes).toEqual([])
    expect(computedBatches).toEqual([])
  })

  it('fans one canonical property batch out to every related element without shared computed evidence', () => {
    const sharedPosition = propsManager.createProperty({
      id: 'shared-position',
      type: PropertyTypes.POSITION,
      x: 0,
      y: 0
    })
    const firstDimension = propsManager.createProperty({
      id: 'shared-first-dimension',
      type: PropertyTypes.DIMENSION,
      width: 100,
      height: 100
    })
    const secondDimension = propsManager.createProperty({
      id: 'shared-second-dimension',
      type: PropertyTypes.DIMENSION,
      width: 100,
      height: 100
    })

    propsManager.addProperty([sharedPosition, firstDimension, secondDimension])
    const first = createElement('shared-owner-first', {
      [PropertyTypes.POSITION]: sharedPosition.get('id'),
      [PropertyTypes.DIMENSION]: firstDimension.get('id')
    } as ElementRawData['props'])
    const second = createElement('shared-owner-second', {
      [PropertyTypes.POSITION]: sharedPosition.get('id'),
      [PropertyTypes.DIMENSION]: secondDimension.get('id')
    } as ElementRawData['props'])

    sceneTree.cleanChanges()
    propsManager.cleanChanges()

    expect(
      sceneTree
        .getElementPropertyRelations(sharedPosition.get('id'))
        .map(({ ownerElementId }) => ownerElementId)
    ).toEqual(['shared-owner-first', 'shared-owner-second'])

    const computedBatches: unknown[][] = []
    const transactionEvents: UpdateTransactionEvent[] = []

    subscriptions.push(
      subscribeToEventBatches((events) => {
        const computedEvents = events.filter(isComputedProjectionEvent)

        if (computedEvents.length > 0) {
          computedBatches.push(computedEvents)
        }
      }),
      subscribeToEvents((event) => {
        if (event.type === EventTypes.UPDATE_TRANSACTION) {
          transactionEvents.push(event as UpdateTransactionEvent)
        }
      })
    )
    transactionEvents.length = 0

    propsManager.updatePropertyById(sharedPosition.get('id'), 'x', 48)
    propsManager.commitChanges()

    expect(first.computed.get('x')).toBe(48)
    expect(second.computed.get('x')).toBe(48)
    expect(computedBatches).toEqual([
      [
        expect.objectContaining({
          type: EventTypes.UPDATE_COMPUTED_DATA,
          payload: expect.objectContaining({
            id: 'shared-owner-first'
          })
        }),
        expect.objectContaining({
          type: EventTypes.UPDATE_COMPUTED_DATA,
          payload: expect.objectContaining({
            id: 'shared-owner-second'
          })
        })
      ]
    ])
    expect(
      transactionEvents.filter(({ payload }) => {
        const action = (
          payload as {
            action?: string
          }
        ).action

        return (
          action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA ||
          action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH ||
          action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH
        )
      })
    ).toEqual([])
  })

  it('projects one shared child update through Props ancestors to every Scene root relation', () => {
    const rootDefinition = {
      type: SHARED_PROJECTION_ROOT_TYPE,
      defaults: { children: [] as string[] },
      persistKeys: ['children'],
      valueKeys: ['children'],
      children: {
        key: 'children',
        childType: PropertyTypes.POSITION,
        mode: 'ids' as const
      }
    }

    registerPropertyComponent(
      SHARED_PROJECTION_ROOT_TYPE,
      SharedProjectionRootComponent,
      undefined,
      rootDefinition
    )
    componentRegistry.register({
      type: SHARED_PROJECTION_ELEMENT_TYPE,
      idPrefix: SHARED_PROJECTION_ELEMENT_TYPE,
      namePrefix: 'Shared Projection Element',
      constructor: createDynamicComponent(
        SHARED_PROJECTION_ELEMENT_TYPE,
        SHARED_PROJECTION_ELEMENT_TYPE,
        'Shared Projection Element',
        [
          {
            name: 'shared',
            type: SHARED_PROJECTION_ROOT_TYPE
          }
        ],
        {}
      ),
      properties: [
        {
          name: 'shared',
          type: SHARED_PROJECTION_ROOT_TYPE
        }
      ],
      defaults: {}
    })

    const child = propsManager.createProperty({
      id: 'shared-projection-child',
      type: PropertyTypes.POSITION,
      x: 0,
      y: 0
    })
    const firstRoot = propsManager.createProperty({
      id: 'shared-projection-root-a',
      type: SHARED_PROJECTION_ROOT_TYPE,
      children: [child.get('id')]
    })
    const secondRoot = propsManager.createProperty({
      id: 'shared-projection-root-b',
      type: SHARED_PROJECTION_ROOT_TYPE,
      children: [child.get('id')]
    })

    propsManager.addProperty([child, firstRoot, secondRoot])

    const createSharedElement = (
      id: string,
      rootPropertyId: string
    ): ElementInstanceTypes => {
      const element = sceneTree.createElement(
        {
          id,
          type: SHARED_PROJECTION_ELEMENT_TYPE,
          props: {
            shared: rootPropertyId
          } as unknown as ElementRawData['props']
        },
        false
      )

      if (!element) {
        throw new Error(`Expected shared projection fixture "${id}"`)
      }

      sceneTree.addToMap(element)

      return element
    }

    const first = createSharedElement(
      'shared-projection-owner-a',
      firstRoot.get('id')
    )
    const second = createSharedElement(
      'shared-projection-owner-b',
      secondRoot.get('id')
    )

    sceneTree.cleanChanges()
    propsManager.cleanChanges()

    const computedBatches: unknown[][] = []

    subscriptions.push(
      subscribeToEventBatches((events) => {
        const computedEvents = events.filter(isComputedProjectionEvent)

        if (computedEvents.length > 0) {
          computedBatches.push(computedEvents)
        }
      })
    )

    expect(propsManager.resolvePropertyAncestorIds([child.get('id')])).toEqual([
      'shared-projection-child',
      'shared-projection-root-a',
      'shared-projection-root-b'
    ])
    expect(
      sceneTree
        .getElementPropertyRelations(firstRoot.get('id'))
        .map(({ ownerElementId }) => ownerElementId)
    ).toEqual(['shared-projection-owner-a'])
    expect(
      sceneTree
        .getElementPropertyRelations(secondRoot.get('id'))
        .map(({ ownerElementId }) => ownerElementId)
    ).toEqual(['shared-projection-owner-b'])

    propsManager.updatePropertyById(child.get('id'), 'x', 73)
    expect(firstRoot.getValue()).toMatchObject({ x: 73 })
    expect(secondRoot.getValue()).toMatchObject({ x: 73 })
    propsManager.commitChanges()

    expect(first.computed.get('x')).toBe(73)
    expect(second.computed.get('x')).toBe(73)
    expect(
      computedBatches[0]?.map(
        (event) =>
          (
            event as {
              payload: { id: string }
            }
          ).payload.id
      )
    ).toEqual(['shared-projection-owner-a', 'shared-projection-owner-b'])
    expect(computedBatches).toHaveLength(1)
    expect(sceneTree.changes).toEqual([])
  })

  it('reprojects canonical load through the ordered local route after replacing Scene relations', () => {
    const workspaceId = 'canonical-load-workspace'
    const elementId = 'canonical-load-element'
    const position = propsManager.createProperty({
      id: 'canonical-load-position',
      type: PropertyTypes.POSITION,
      x: 31,
      y: 47
    })
    const dimension = propsManager.createProperty({
      id: 'canonical-load-dimension',
      type: PropertyTypes.DIMENSION,
      width: 180,
      height: 96
    })

    propsManager.addProperty([position, dimension])
    propsManager.cleanChanges()
    const propsBefore = propsManager.save()
    const transactionEvents: UpdateTransactionEvent[] = []

    subscriptions.push(
      subscribeToEvents((event) => {
        if (event.type === EventTypes.UPDATE_TRANSACTION) {
          transactionEvents.push(event as UpdateTransactionEvent)
        }
      })
    )

    const originalProject =
      sceneTree.projectLocalComputedDataFromPropertyIds.bind(sceneTree)
    const projectionObservations: {
      propertyIds: readonly string[]
      activeElementId?: string
      relationOwnerIds: readonly (readonly string[])[]
    }[] = []
    const projectionSpy = vi
      .spyOn(sceneTree, 'projectLocalComputedDataFromPropertyIds')
      .mockImplementation((propertyIds) => {
        projectionObservations.push({
          propertyIds: [...propertyIds],
          activeElementId: sceneTree.getElementById(elementId)?.get('id'),
          relationOwnerIds: propertyIds.map((propertyId) =>
            sceneTree
              .getElementPropertyRelations(propertyId)
              .map(({ ownerElementId }) => ownerElementId)
          )
        })
        originalProject(propertyIds)
      })

    try {
      sceneTree.load({
        workspace: workspaceId,
        workspaceList: [workspaceId],
        elements: {
          [workspaceId]: {
            id: workspaceId,
            type: EntityTypes.WORKSPACE,
            name: 'Canonical Load Workspace',
            parentId: '',
            visible: true,
            lock: false,
            children: [elementId]
          },
          [elementId]: {
            id: elementId,
            type: LOCAL_COMPUTED_ELEMENT_TYPE,
            name: 'Canonical Load Element',
            parentId: workspaceId,
            visible: true,
            lock: false,
            props: {
              [PropertyTypes.POSITION]: position.get('id'),
              [PropertyTypes.DIMENSION]: dimension.get('id')
            }
          }
        }
      })
    } finally {
      projectionSpy.mockRestore()
    }

    const loadedElement = sceneTree.getElementById(elementId)

    expect(loadedElement?.computed.get('x')).toBe(31)
    expect(loadedElement?.computed.get('y')).toBe(47)
    expect(loadedElement?.computed.get('width')).toBe(180)
    expect(loadedElement?.computed.get('height')).toBe(96)
    expect(propsManager.save()).toEqual(propsBefore)
    expect(sceneTree.changes).toEqual([])
    expect(
      transactionEvents.filter(({ payload }) => {
        const action = (payload as { action?: string }).action

        return (
          action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA ||
          action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH ||
          action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH
        )
      })
    ).toEqual([])
    expect(projectionObservations).toEqual([
      {
        propertyIds: [dimension.get('id'), position.get('id')],
        activeElementId: elementId,
        relationOwnerIds: [[elementId], [elementId]]
      }
    ])
  })
})

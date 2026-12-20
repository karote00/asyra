// @vitest-environment node
import { expect, it } from 'vitest'
import { EventTypes, type AllEvent } from '@asyra/reactive-events'
import {
  SCENE_TREE_ACTIONS as Actions,
  type SceneTreeChange
} from '@asyra/utils'
import {
  spatialSceneChanges,
  createSpatialSceneReader
} from '../subscriptions/spatial-scene-changes.js'

const owner = Symbol('spatial projection')
const field = {
  owner: 'computed' as const,
  key: 'position',
  before: [0, 0, 0],
  after: [1, 2, 3]
}
const variants = [
  {
    action: Actions.UPDATE_ELEMENT_COMPUTED_DATA,
    eventName: EventTypes.UPDATE_COMPUTED_DATA,
    id: 'member',
    ...field
  },
  {
    action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
    eventName: EventTypes.UPDATE_COMPUTED_DATA,
    id: 'member',
    changes: [field]
  },
  {
    action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_PATCH,
    eventName: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
    id: 'member',
    patch: {
      values: { position: { before: field.before, after: field.after } }
    }
  },
  {
    action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_PATCH,
    eventName: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
    id: 'member',
    patch: {
      records: {
        fill: { set: { color: { before: '#000000', after: '#ffffff' } } }
      }
    }
  }
] as const

it.each(variants)(
  'retains canonical $action detail and normalizes public event envelopes',
  (payload) => {
    const event = { type: payload.eventName, payload } as AllEvent
    const result = spatialSceneChanges([event], owner)

    expect(result).toHaveLength(1)
    expect(result[0]).toBe(payload)
    const { action, eventName, ...publicPayload } = payload
    const adapted = spatialSceneChanges(
      [{ type: eventName, payload: publicPayload } as AllEvent],
      owner
    )

    expect(adapted).toEqual([payload])
    expect(adapted[0].action).toBe(action)
    if ('changes' in publicPayload) {
      expect(Reflect.get(adapted[0], 'changes')).toBe(publicPayload.changes)
    } else if ('patch' in publicPayload) {
      expect(Reflect.get(adapted[0], 'patch')).toBe(publicPayload.patch)
    } else {
      expect(Reflect.get(adapted[0], 'after')).toBe(publicPayload.after)
    }
  }
)

it('preserves delivery order and both changes when a value returns to its previous value', () => {
  const first = variants[0]
  const second = { ...first, before: first.after, after: first.before }
  const metadata = {
    action: Actions.UPDATE_ELEMENT_DATA,
    eventName: EventTypes.SCENE_TREE_CHANGED,
    id: 'member',
    changes: [{ key: 'name', before: 'Before', after: 'After' }]
  } as SceneTreeChange
  const events = [
    { type: EventTypes.UPDATE_COMPUTED_DATA, payload: first },
    {
      type: EventTypes.SCENE_TREE_CHANGED,
      payload: { projectionOwner: owner, changes: [metadata, first] }
    },
    {
      type: EventTypes.SCENE_TREE_CHANGED,
      payload: { projectionOwner: Symbol('other'), changes: [metadata] }
    },
    {
      type: EventTypes.UPDATE_COMPUTED_DATA,
      payload: { ...first, owner: 'raw' }
    },
    {
      type: EventTypes.UPDATE_COMPUTED_DATA,
      payload: { ...variants[1], changes: [{ ...field, owner: 'raw' }] }
    },
    { type: EventTypes.UPDATE_COMPUTED_DATA, payload: second }
  ] as AllEvent[]
  const changes = spatialSceneChanges(events, owner)

  expect(changes).toEqual([first, metadata, second])
  expect(changes[0]).toBe(first)
  expect(changes[1]).toBe(metadata)
  expect(changes[2]).toBe(second)
  expect(spatialSceneChanges([], owner)).toEqual([])
})

it('shares one adaptation in registration order across independent spatial lifetimes', () => {
  const source = { projectionOwner: owner }
  const first = createSpatialSceneReader(source)
  const second = createSpatialSceneReader(source)
  const foreign = createSpatialSceneReader({ projectionOwner: Symbol() })
  const events = [
    { type: EventTypes.UPDATE_COMPUTED_DATA, payload: variants[0] }
  ] as AllEvent[]
  const changes = first.read(events)

  expect(second.read(events)).toBe(changes)
  expect(foreign.read(events)).not.toBe(changes)
  events.length = 0
  expect(first.read(events)).toEqual([])
  expect(second.read(events)).toEqual([])
  first.unsubscribe()
  first.unsubscribe()
  const replacement = createSpatialSceneReader(source)

  events.push({
    type: EventTypes.UPDATE_COMPUTED_DATA,
    payload: variants[0]
  } as AllEvent)
  const next = second.read(events)

  expect(next).toHaveLength(1)
  expect(replacement.read(events)).toBe(next)
  replacement.unsubscribe()
  second.unsubscribe()
  foreign.unsubscribe()
})

it('retains local event options on scalar, batch and record scene changes', () => {
  const options = { source: 'edit', undoable: false }
  const events = variants.map((payload) => ({
    type: payload.eventName,
    payload,
    options
  })) as AllEvent[]
  const changes = spatialSceneChanges(events, owner)

  expect(changes.map((c) => c.options)).toEqual(variants.map(() => options))
})

it.each(variants)(
  'isolates $action across editors with identical IDs',
  (payload) => {
    const first = createSpatialSceneReader({ projectionOwner: owner })
    const second = createSpatialSceneReader({
      projectionOwner: Symbol('other')
    })

    try {
      const events = [
        { type: payload.eventName, projectionOwner: owner, payload }
      ] as AllEvent[]

      expect(first.read(events)).toEqual([payload])
      expect(second.read(events)).toEqual([])
    } finally {
      first.unsubscribe()
      second.unsubscribe()
    }
  }
)

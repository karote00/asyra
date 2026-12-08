import { expect, it, vi } from 'vitest'
import {
  EventTypes,
  type Core,
  type DataChannelObserverRegistration,
  type AllEvent
} from '@asyra/core'
import {
  SharedDataChannelNames,
  SCENE_TREE_ACTIONS,
  type SceneTreeChange
} from '@asyra/utils'
import { ModelProjection } from '../model.js'

const events = vi.hoisted(() => ({
  receive: undefined as ((events: readonly AllEvent[]) => void) | undefined,
  unsubscribe: vi.fn()
}))

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),

  subscribeToEventBatches: (receive: (events: readonly AllEvent[]) => void) => {
    events.receive = receive

    return { unsubscribe: events.unsubscribe }
  }
}))

it('observes owner-scoped scene details and properties once and retires both routes', () => {
  const observers = new Map<string, DataChannelObserverRegistration<unknown>>()
  const projectionOwner = Symbol('document')
  const core = {
    getPresetDependencies: () => ({ sceneTree: { projectionOwner } }),

    registerDataChannelObserver: (
      entry: DataChannelObserverRegistration<unknown>
    ) => {
      observers.set(entry.name, entry)
    },

    unregisterDataChannelObserver: vi.fn((name: string) =>
      observers.delete(name)
    )
  } as unknown as Core
  const model = new ModelProjection(core)
  const scene = vi.fn()
  const props = vi.fn()

  model.applySceneChanges = scene
  model.applyPropertyChanges = props
  model.connect()
  const propertyObserver = [...observers.values()].find(
    (entry) => entry.channel === SharedDataChannelNames.PROPS
  )
  const batch: SceneTreeChange[] = [
    {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      id: 'member',
      changes: [{ key: 'name', before: 'Before', after: 'After' }]
    }
  ] as SceneTreeChange[]
  const ownEvent = {
    type: EventTypes.SCENE_TREE_CHANGED,
    payload: { projectionOwner, changes: batch }
  } as AllEvent

  expect(events.receive).toBeDefined()
  events.receive?.([
    {
      ...ownEvent,
      payload: { projectionOwner: Symbol('other'), changes: batch }
    } as AllEvent
  ])
  expect(scene).not.toHaveBeenCalled()
  events.receive?.([ownEvent])
  propertyObserver?.onBatch?.([])
  expect(scene).toHaveBeenCalledExactlyOnceWith(batch)
  expect(props).toHaveBeenCalledTimes(1)
  model.dispose()
  expect(observers.size).toBe(0)
  events.receive?.([ownEvent])
  expect(events.unsubscribe).toHaveBeenCalledOnce()
  propertyObserver?.onBatch?.([])
  expect(scene).toHaveBeenCalledTimes(1)
  expect(props).toHaveBeenCalledTimes(1)
})

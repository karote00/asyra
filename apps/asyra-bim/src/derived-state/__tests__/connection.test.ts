import { expect, it, vi } from 'vitest'
import { EventTypes, type Core, type AllEvent } from '@asyra/core'
import { SCENE_TREE_ACTIONS, type SceneTreeChange } from '@asyra/utils'
import { ModelProjection } from '../model.js'

const events = vi.hoisted(() => ({
  receive: undefined as ((events: readonly AllEvent[]) => void) | undefined,
  applied: undefined as ((events: readonly AllEvent[]) => void) | undefined,
  unsubscribe: vi.fn(),
  retire: vi.fn()
}))

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),

  subscribeToEventBatches: (receive: (events: readonly AllEvent[]) => void) => {
    events.receive = receive

    return { unsubscribe: events.unsubscribe }
  }
}))
vi.mock('@asyra/reactive-events', async (original) => ({
  ...(await original<typeof import('@asyra/reactive-events')>()),

  subscribeToAppliedEventBatches: (
    receive: (events: readonly AllEvent[]) => void
  ) => {
    events.applied = receive

    return { unsubscribe: events.retire }
  }
}))

it('observes applied computed and owner-scoped structure once and retires both routes', () => {
  const projectionOwner = Symbol('document')
  const core = {
    getPresetDependencies: () => ({ sceneTree: { projectionOwner } }),

    registerDataChannelObserver: vi.fn()
  } as unknown as Core
  const model = new ModelProjection(core)
  const scene = vi.fn()
  const computed = vi.fn()

  model.applySceneChanges = scene
  model.applyComputedChanges = computed
  model.connect()
  expect(() => model.connect()).toThrow()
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

  events.receive?.([
    {
      ...ownEvent,
      payload: {
        projectionOwner: Symbol('other'),
        changes: batch
      }
    } as AllEvent
  ])
  expect(scene).not.toHaveBeenCalled()
  events.receive?.([ownEvent])
  events.applied?.([])
  expect(scene).toHaveBeenCalledExactlyOnceWith(batch)
  expect(computed).toHaveBeenCalledExactlyOnceWith([])
  expect(core.registerDataChannelObserver).not.toHaveBeenCalled()
  model.dispose()
  events.receive?.([ownEvent])
  events.applied?.([])
  expect(events.unsubscribe).toHaveBeenCalledOnce()
  expect(events.retire).toHaveBeenCalledOnce()
  expect(scene).toHaveBeenCalledTimes(1)
  expect(computed).toHaveBeenCalledTimes(1)
})

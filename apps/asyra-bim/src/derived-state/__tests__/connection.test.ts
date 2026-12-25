import { expect, it, vi } from 'vitest'
import { EventTypes, type AllEvent } from '@asyra/reactive-events'
import { type Core } from '@asyra/core'
import { SCENE_TREE_ACTIONS, type SceneTreeChange } from '@asyra/utils'
import { HierarchyProjection } from '../hierarchy.js'

const events = vi.hoisted(() => ({
  receive: undefined as ((events: readonly AllEvent[]) => void) | undefined,
  applied: undefined as ((events: readonly AllEvent[]) => void) | undefined,
  unsubscribe: vi.fn(),
  retire: vi.fn()
}))

vi.mock('@asyra/reactive-events', async (original) => ({
  ...(await original<typeof import('@asyra/reactive-events')>()),

  subscribeToEventBatches: (receive: (events: readonly AllEvent[]) => void) => {
    events.receive = receive

    return { unsubscribe: events.unsubscribe }
  }
}))
it('projects owner-scoped structure before Render without waiting for committed delivery', () => {
  const projectionOwner = Symbol('document')
  const core = {
    subscribeToAppliedChanges(receive: (batch: readonly AllEvent[]) => void) {
      events.applied = (batch) =>
        receive(
          batch.filter(
            (event) =>
              event.type !== EventTypes.SCENE_TREE_CHANGED ||
              event.payload.projectionOwner === projectionOwner
          )
        )

      return events.retire
    },

    registerDataChannelObserver: vi.fn()
  } as unknown as Core
  const model = new HierarchyProjection(core)
  const scene = vi.fn()

  model.apply = scene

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

  events.applied?.([
    {
      ...ownEvent,
      payload: {
        projectionOwner: Symbol('other'),
        changes: batch
      }
    } as AllEvent
  ])
  expect(scene).not.toHaveBeenCalled()
  events.applied?.([
    {
      type: EventTypes.UPDATE_COMPUTED_DATA,
      payload: {
        projectionOwner,
        id: 'member',
        key: 'position',
        after: [1, 2, 3]
      }
    } as unknown as AllEvent
  ])
  expect(scene).not.toHaveBeenCalled()
  events.applied?.([ownEvent])
  expect(scene).toHaveBeenCalledExactlyOnceWith(batch)
  expect(scene.mock.calls[0][0]).toBe(batch)

  // Committed observation must neither initiate nor repeat presentation work.
  events.receive?.([ownEvent])
  expect(scene).toHaveBeenCalledTimes(1)

  expect(core.registerDataChannelObserver).not.toHaveBeenCalled()
  model.dispose()
  events.receive?.([ownEvent])
  expect(events.receive).toBeUndefined()
  expect(events.unsubscribe).not.toHaveBeenCalled()
  expect(events.retire).toHaveBeenCalledOnce()
  expect(scene).toHaveBeenCalledTimes(1)
})

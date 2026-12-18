import { expect, it, vi } from 'vitest'
import { EventTypes, type AllEvent } from '@asyra/reactive-events'
import { committedSceneEvents } from '../subscriptions/committed-scene-events.js'

const row = (...keys: string[]) =>
  ({
    type: EventTypes.UPDATE_COMPUTED_DATA,
    payload: {
      id: 'a',
      changes: keys.map((key) => ({
        key,
        owner: 'computed',
        before: 0,
        after: 1
      }))
    }
  }) as AllEvent

it('classifies repeated columns once and retains changed list fields, replay and structure in order', () => {
  const isList = vi.fn((key: string) => key === 'name')
  const gesture = Array.from({ length: 256 }, () => row('x', 'y'))
  const replay = row('x', 'y')
  const structure = { type: EventTypes.SCENE_TREE_CHANGED } as AllEvent
  const renamed = row('x', 'name')
  const patch = {
    type: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
    payload: {
      id: 'a',
      patch: { values: { name: { before: 'a', after: 'b' } } }
    }
  } as AllEvent
  const events = [...gesture, renamed, row('x', 'y'), replay, structure, patch]
  const originals = [...events]
  const fields = new WeakSet([replay])

  expect(committedSceneEvents(events, fields, isList)).toEqual([
    renamed,
    replay,
    structure,
    patch
  ])
  expect(isList.mock.calls.filter(([key]) => key === 'x')).toHaveLength(1)
  expect(fields.has(replay)).toBe(false)
  expect(events).toEqual(originals)
})

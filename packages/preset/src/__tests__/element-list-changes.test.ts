// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { EventTypes, type AllEvent } from '@asyra/reactive-events'
import { elementListChanges } from '../subscriptions/element-list-changes.js'
import { spatialSceneChanges } from '../subscriptions/spatial-scene-changes.js'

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

it('classifies repeated columns once and retains changed list fields and structure in order', () => {
  const isList = vi.fn((key: string) => key === 'name')
  const gesture = Array.from({ length: 256 }, () => row('x', 'y'))
  const replay = row('x', 'y')
  const owner = Symbol()
  const structure = {
    type: EventTypes.SCENE_TREE_CHANGED,
    payload: { projectionOwner: owner, changes: [{ action: 'add' }] }
  } as unknown as AllEvent
  const renamed = row('x', 'name')
  const patch = {
    type: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
    payload: {
      id: 'a',
      patch: { values: { name: { before: 'a', after: 'b' } } }
    }
  } as AllEvent
  const events = [...gesture, renamed, row('x', 'y'), replay, structure, patch]
  const changes = spatialSceneChanges(events, owner)
  const originals = [...changes]

  expect(elementListChanges(changes, isList)).toEqual([
    changes[256],
    changes[259],
    changes[260]
  ])
  expect(isList.mock.calls.filter(([key]) => key === 'x')).toHaveLength(1)
  expect(changes).toEqual(originals)
})

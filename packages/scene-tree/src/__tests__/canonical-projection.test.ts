import { describe, expect, it, vi } from 'vitest'
import {
  EventTypes,
  runTransaction,
  runWithTransactionOwner,
  subscribeToAppliedEventBatches,
  subscribeToEventBatches
} from '@asyra/reactive-events'
import { SCENE_TREE_ACTIONS } from '@asyra/utils'
import sceneTree from '../sceneTree.js'

describe('canonical Scene Tree projection boundary', () => {
  it('delivers each local mutation once before the next call, without replay at the outer end', () => {
    sceneTree.reset()
    sceneTree.init()
    sceneTree.cleanChanges()
    const workspace = sceneTree.currentWorkspace

    if (!workspace) {
      throw new Error('Missing workspace')
    }

    const id = workspace.get('id')
    const applied: unknown[] = []
    const local: unknown[] = []
    const immediate = subscribeToAppliedEventBatches((events) => {
      for (const event of events) {
        if (event.type === EventTypes.SCENE_TREE_CHANGED) {
          applied.push(event)
        }
      }
    })
    const localObserver = subscribeToEventBatches((events) => {
      for (const event of events) {
        if (event.type === EventTypes.SCENE_TREE_CHANGED) {
          local.push(event)
        }
      }
    })
    const owner = {
      startTransaction: vi.fn(),
      endTransaction: vi.fn(),
      updateTransactionBatch: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn()
    }

    const rename = (name: string) =>
      sceneTree.applyPreparedElementMutation(
        sceneTree.prepareElementDataMutation([
          { elementId: id, values: { name } }
        ])
      )

    try {
      runWithTransactionOwner(owner, () =>
        runTransaction(() => {
          rename('First name')
          expect(applied).toHaveLength(1)
          expect(local).toEqual(applied)
          rename('Second name')
          expect(applied).toHaveLength(2)
          expect(local).toEqual(applied)
        })
      )
      expect(applied).toHaveLength(2)
      expect(local).toEqual(applied)
      expect(applied[0]).toMatchObject({
        payload: {
          changes: [{ action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA }]
        }
      })
    } finally {
      immediate.unsubscribe()
      localObserver.unsubscribe()
    }
  })
  it('preserves effective options on local changes without payload options', () => {
    sceneTree.reset()
    sceneTree.init()
    sceneTree.cleanChanges()
    const workspace = sceneTree.currentWorkspace

    if (!workspace) {
      throw new Error('Missing workspace')
    }

    const seen: unknown[] = []
    const subscription = subscribeToEventBatches((events) => {
      seen.push(
        ...events.filter(
          (event) => event.type === EventTypes.SCENE_TREE_CHANGED
        )
      )
    })
    const owner = {
      startTransaction: vi.fn(),
      endTransaction: vi.fn(),
      updateTransactionBatch: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn()
    }

    try {
      runWithTransactionOwner(owner, () =>
        runTransaction(() => {
          sceneTree.changes.push({
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
            eventName: EventTypes.UPDATE_ELEMENT_DATA,
            id: workspace.get('id'),
            changes: [{ key: 'name', before: 'Before', after: 'After' }]
          })
          sceneTree.commitSceneTreeTransaction({ undoable: false })
          expect(seen[0]).toMatchObject({
            payload: { changes: [{ options: { undoable: false } }] }
          })
          expect(seen).toHaveLength(1)
        })
      )
      expect(seen).toHaveLength(1)
    } finally {
      subscription.unsubscribe()
    }
  })

  it('never projects rejected raw preparations and projects accepted failure once', () => {
    sceneTree.reset()
    sceneTree.init()
    sceneTree.cleanChanges()
    const workspace = sceneTree.currentWorkspace

    if (!workspace) {
      throw new Error('Missing workspace')
    }

    const originalName = workspace.get('name')
    const applied: unknown[] = []
    const subscription = subscribeToAppliedEventBatches((events) => {
      for (const event of events) {
        if (event.type === EventTypes.SCENE_TREE_CHANGED) {
          applied.push(event)
        }
      }
    })
    const owner = {
      startTransaction: vi.fn(),
      endTransaction: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
      updateTransactionBatch: vi.fn(() => {
        throw new Error('Rejected before admission')
      })
    }

    const rename = () =>
      sceneTree.applyPreparedElementMutation(
        sceneTree.prepareElementDataMutation([
          { elementId: workspace.get('id'), values: { name: 'Accepted' } }
        ])
      )

    try {
      expect(() =>
        runWithTransactionOwner(owner, () => runTransaction(rename))
      ).toThrow('Rejected before admission')
      expect(workspace.get('name')).toBe(originalName)
      expect(applied).toHaveLength(0)
      owner.updateTransactionBatch = vi.fn(() => {
        throw Object.assign(new Error('Accepted but delivery failed'), {
          batchAccepted: true
        })
      })
      expect(() =>
        runWithTransactionOwner(owner, () => runTransaction(rename))
      ).toThrow('Accepted but delivery failed')
      expect(workspace.get('name')).toBe('Accepted')
      expect(applied).toHaveLength(1)
    } finally {
      subscription.unsubscribe()
    }
  })
})

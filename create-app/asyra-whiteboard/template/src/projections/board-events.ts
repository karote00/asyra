import type { ProjectedNode } from './projected-nodes'
import { measureBrowserDragPhase } from '@asyra/utils'
import { EventTypes, type Core } from '@asyra/core'
import {
  subscribeToAppliedEventBatches,
  type AllEvent,
  type SceneTreeChangedEvent,
  type UpdateComputedDataBatchEvent,
  type UpdateComputedDataEvent,
  type UpdateComputedDataPatchEvent
} from '@asyra/reactive-events'
import { DEFAULT_VALUES, type BoardNode } from '../domain/model'

type Computed =
  | UpdateComputedDataEvent
  | UpdateComputedDataBatchEvent
  | UpdateComputedDataPatchEvent

export interface AppliedFields {
  values: Record<string, unknown>
  records?: Set<string>
}

interface BoardConsumer {
  readonly nodes: ReadonlyMap<string, BoardNode>
  refresh(ids: readonly string[], fields?: Map<string, AppliedFields>): void
  translate(
    ids: ReadonlyMap<string, ProjectedNode>,
    dx: number,
    dy: number
  ): void
}

// A single changed axis and reversed field order are both valid during replay.
// Prove a common translation before reusing world geometry. No container or
// descendant can be moved implicitly by this path.
function translateFields(
  events: readonly AllEvent[],
  board: BoardConsumer,
  rows: ReadonlyMap<string, ProjectedNode>,
  workspace: string,
  projectionOwner: symbol
) {
  const moved = new Map<string, ProjectedNode>()
  let dx = 0,
    dy = 0

  for (const raw of events) {
    if (raw.type !== EventTypes.UPDATE_COMPUTED_DATA) {
      return false
    }

    if (
      'projectionOwner' in raw &&
      raw.projectionOwner !== undefined &&
      raw.projectionOwner !== projectionOwner
    ) {
      return false
    }

    const { payload } = raw as UpdateComputedDataBatchEvent
    const fields = payload.changes

    if (!fields || !fields.length || fields.length > 2) {
      return false
    }

    const first = fields[0],
      second = fields[1]

    if (
      (first.key !== 'x' && first.key !== 'y') ||
      first.owner !== 'computed' ||
      (second &&
        (second.owner !== 'computed' ||
          second.key === first.key ||
          (second.key !== 'x' && second.key !== 'y')))
    ) {
      return false
    }

    const id = payload.id
    const row = rows.get(id)

    if (!row) {
      return false
    }

    const node = row.local

    if (
      node.parentId !== workspace ||
      node.kind === 'group' ||
      node.kind === 'frame' ||
      moved.has(id)
    ) {
      return false
    }

    const x = first.key === 'x' ? first.after : (second?.after ?? node.x)
    const y = first.key === 'y' ? first.after : (second?.after ?? node.y)

    if (typeof x !== 'number' || typeof y !== 'number') {
      return false
    }

    if (moved.size === 0) {
      dx = x - node.x
      dy = y - node.y
    }

    if (
      x !== node.x + dx ||
      y !== node.y + dy ||
      x - node.x !== dx ||
      y - node.y !== dy
    ) {
      return false
    }

    moved.set(id, row)
  }

  if (!moved.size) {
    return false
  }

  if (dx || dy) {
    board.translate(moved, dx, dy)
  }

  return true
}

// Consume effective fields before the next command reads the board. The
// projection's own text, outline and routing outputs are not authored inputs.
export function observeBoard(
  core: Core,
  board: BoardConsumer,
  rows: ReadonlyMap<string, ProjectedNode>
) {
  const { projectionOwner } = core.getPresetDependencies().sceneTree

  const apply = (events: readonly AllEvent[]) => {
    if (
      events[0]?.type === EventTypes.UPDATE_COMPUTED_DATA &&
      translateFields(
        events,
        board,
        rows,
        core.getCurrentWorkspaceId(),
        projectionOwner
      )
    ) {
      return
    }

    const structure = new Set<string>()
    const fields = new Map<string, AppliedFields>()

    for (const event of events) {
      if (event.type === EventTypes.SCENE_TREE_CHANGED) {
        const { payload } = event as SceneTreeChangedEvent

        if (payload.projectionOwner !== projectionOwner) {
          continue
        }

        for (const change of payload.changes) {
          if ('entries' in change) {
            for (const { data } of change.entries) {
              structure.add(data.id)
            }
          } else if ('removed' in change) {
            for (const { elementId } of change.removed) {
              structure.add(elementId)
            }
          } else if ('moves' in change) {
            for (const { elementId } of change.moves) {
              structure.add(elementId)
            }
          } else if ('data' in change) {
            structure.add(change.data.id)
          }
        }

        continue
      }

      if (
        event.type !== EventTypes.UPDATE_COMPUTED_DATA &&
        event.type !== EventTypes.UPDATE_COMPUTED_DATA_PATCH
      ) {
        continue
      }

      if (
        'projectionOwner' in event &&
        event.projectionOwner !== undefined &&
        event.projectionOwner !== projectionOwner
      ) {
        continue
      }

      const { payload } = event as Computed
      const id = payload.id

      if (!board.nodes.has(id)) {
        continue
      }

      const add = (key: string, after: unknown, partial = false) => {
        if (!Object.hasOwn(DEFAULT_VALUES, key)) {
          return
        }

        let detail = fields.get(id)

        if (!detail) {
          detail = { values: {} }
          fields.set(id, detail)
        }

        if (partial) {
          // Record operations contain only the changed members. Resolve
          // that field once from the applied owner, after the entire batch.
          detail.records ??= new Set()
          detail.records.add(key)
        } else {
          detail.values[key] = after
          detail.records?.delete(key)
        }
      }

      if ('patch' in payload) {
        for (const [key, change] of Object.entries(
          payload.patch.values ?? {}
        )) {
          add(key, change.after)
        }

        for (const key of Object.keys(payload.patch.records ?? {})) {
          add(key, undefined, true)
        }
      } else if ('changes' in payload) {
        for (const field of payload.changes) {
          if (field.owner === 'computed') {
            add(field.key, field.after)
          }
        }
      } else if (payload.owner === 'computed') {
        add(payload.key, payload.after)
      }
    }

    if (!structure.size && !fields.size) {
      return
    }

    for (const id of structure) {
      fields.delete(id)
    }

    board.refresh([...structure, ...fields.keys()], fields)
  }

  return subscribeToAppliedEventBatches((events) =>
    measureBrowserDragPhase('board:apply-events', () => apply(events))
  )
}

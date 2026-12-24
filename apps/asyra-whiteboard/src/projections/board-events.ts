import type { BoardReaders } from './board-fields'
import { measureBrowserDragPhase } from '@asyra/utils'
import { EventTypes } from '@asyra/reactive-events'
import { type Core } from '@asyra/core'
import {
  type AllEvent,
  type SceneTreeChangedEvent,
  type UpdateComputedDataBatchEvent,
  type UpdateComputedDataEvent,
  type UpdateComputedDataPatchEvent
} from '@asyra/reactive-events'
import { DEFAULT_VALUES } from '../domain/model'

type Computed =
  | UpdateComputedDataEvent
  | UpdateComputedDataBatchEvent
  | UpdateComputedDataPatchEvent

export type AppliedFields = Set<string>

export interface RootSelection {
  order?: object
  revision: number
  workspace: string
  selection: ReadonlySet<string>
}

interface BoardConsumer {
  rootSelection?: RootSelection
  readonly revision: number
  readonly hasContainers: boolean
  readonly nodes: BoardReaders['nodes']
  refresh(ids: readonly string[], fields: Map<string, AppliedFields>): void
  translate(ids: ReadonlySet<string>, dx: number, dy: number): void
}

// A single changed axis and reversed field order are both valid during replay.
// Prove a common translation before reusing world geometry. No container or
// descendant can be moved implicitly by this path.
function translateFields(
  events: readonly AllEvent[],
  board: BoardConsumer,
  workspace: string,
  selection: ReadonlySet<string> | undefined
) {
  // A matching ordered batch can borrow the Preset selection, including
  // its uniqueness guarantee. Materialize IDs only on an actual mismatch.
  const expected =
    selection?.size === events.length ? selection.values() : undefined
  let independent = expected ? undefined : new Set<string>()
  let count = 0
  let dx = 0,
    dy = 0

  for (const raw of events) {
    if (raw.type !== EventTypes.UPDATE_COMPUTED_DATA) {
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

    // Applied evidence contains both endpoints. Only spatial indexes need
    // the displacement. Never reconstruct an old position from a node copy.
    if (!independent && expected?.next().value !== id) {
      independent = new Set()
      for (let index = 0; index < count; index++) {
        independent.add(
          (events[index] as UpdateComputedDataBatchEvent).payload.id
        )
      }
    }

    if (!board.nodes.isRootShape(id, workspace) || independent?.has(id)) {
      return false
    }

    const x = first.key === 'x' ? first : second
    const y = first.key === 'y' ? first : second

    if (
      (x && (typeof x.before !== 'number' || typeof x.after !== 'number')) ||
      (y && (typeof y.before !== 'number' || typeof y.after !== 'number'))
    ) {
      return false
    }

    const shiftX = x ? Number(x.after) - Number(x.before) : 0
    const shiftY = y ? Number(y.after) - Number(y.before) : 0

    if (!count) {
      dx = shiftX
      dy = shiftY
    } else if (shiftX !== dx || shiftY !== dy) {
      return false
    }

    independent?.add(id)
    count++
  }

  const moved = independent ?? selection

  if (!moved?.size) {
    return false
  }

  if (dx || dy) {
    board.translate(moved, dx, dy)
  }

  return true
}

// Consume effective fields before the next command reads the board. The
// projection's own text, outline and routing outputs are not authored inputs.
export function observeBoard(core: Core, board: BoardConsumer) {
  const selection = core.getUIPropertySubject<Set<string>>('elementSelection')

  const apply: Parameters<Core['subscribeToAppliedChanges']>[0] = (
    events,
    numeric
  ) => {
    if (
      numeric?.translation &&
      numeric.keys.every((key) => key === 'x' || key === 'y')
    ) {
      const selected = selection?.getValue()

      if (selected?.size === events.length) {
        const workspace = core.getCurrentWorkspaceId()
        // History may reverse the occurrence order. The owner proved every
        // ID unique, so equality in either direction identifies the selection.
        // Selection replaces its Set on membership changes. Clear is
        // covered by size. The scene order expires on rebind or reversal.
        const roots = board.rootSelection
        const sameSelection =
          roots !== undefined &&
          roots.revision === board.revision &&
          roots.workspace === workspace &&
          roots.selection === selected
        let matched = sameSelection && roots?.order === numeric.order

        if (!matched) {
          const ids = selected.values()
          const rows = events as readonly UpdateComputedDataBatchEvent[]
          const reverse = rows[0].payload.id !== selected.values().next().value

          matched = rows.every((_, i) => {
            const { id } = rows[reverse ? rows.length - 1 - i : i].payload

            return (
              ids.next().value === id &&
              (sameSelection ||
                !board.hasContainers ||
                board.nodes.isRootShape(id, workspace))
            )
          })
        }

        if (matched) {
          const { keys, translation } = numeric
          const revision = board.revision

          board.translate(
            selected,
            translation[keys.indexOf('x')] ?? 0,
            translation[keys.indexOf('y')] ?? 0
          )
          board.rootSelection = {
            order: numeric.order,
            revision: revision + 1,
            workspace,
            selection: selected
          }

          return
        }
      }
    }

    if (
      events[0]?.type === EventTypes.UPDATE_COMPUTED_DATA &&
      translateFields(
        events,
        board,
        core.getCurrentWorkspaceId(),
        selection?.getValue()
      )
    ) {
      return
    }

    const structure = new Set<string>()
    const fields = new Map<string, AppliedFields>()

    for (const event of events) {
      if (event.type === EventTypes.SCENE_TREE_CHANGED) {
        const { payload } = event as SceneTreeChangedEvent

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

      const { payload } = event as Computed
      const id = payload.id

      const add = (key: string) => {
        if (!Object.hasOwn(DEFAULT_VALUES, key)) {
          return
        }

        let detail = fields.get(id)

        if (!detail) {
          if (!board.nodes.has(id)) {
            return
          }

          detail = new Set()
          fields.set(id, detail)
        }

        detail.add(key)
      }

      if ('patch' in payload) {
        for (const key of Object.keys(payload.patch.values ?? {})) {
          add(key)
        }

        for (const key of Object.keys(payload.patch.records ?? {})) {
          add(key)
        }
      } else if ('changes' in payload) {
        for (const field of payload.changes) {
          if (field.owner === 'computed') {
            add(field.key)
          }
        }
      } else if (payload.owner === 'computed') {
        add(payload.key)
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

  return core.subscribeToAppliedChanges((events, summary) =>
    measureBrowserDragPhase('board:apply-events', () => apply(events, summary))
  )
}

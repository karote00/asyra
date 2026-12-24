import type { Core } from '@asyra/core'
import { EntityTypes } from '@asyra/utils'
import { worldPose } from '../domain/bounds'
import { subtreeIds } from '../common-apis/transforms'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  DEFAULT_VALUES,
  type BoardNode
} from '../domain/model'

const inputs = Object.keys(DEFAULT_VALUES)

type FieldReader = NonNullable<ReturnType<Core['getElementComputedReader']>>
type Metadata = Pick<FieldReader, 'id' | 'parentId' | 'type'>

function isBoardElement<T extends Metadata>(meta?: T): meta is T {
  return (
    meta !== undefined &&
    (meta.type === BOARD_COMPONENT ||
      meta.type === BOARD_FRAME ||
      meta.type === EntityTypes.GROUP)
  )
}

// Geometry asks for individual inputs. Derive readers from the same declared
// field set as snapshots. No element value is retained by this prototype.
class LiveFields {
  readonly id: string

  readonly parentId: string

  readonly #reader: FieldReader

  constructor(reader: FieldReader) {
    this.id = reader.id
    this.parentId = reader.parentId
    this.#reader = reader
  }

  derived<T>(key: string) {
    return this.#reader.get(key) as T | undefined
  }

  static {
    for (const key of inputs) {
      Object.defineProperty(this.prototype, key, {
        get(this: LiveFields) {
          return this.#reader.get(key)
        }
      })
    }
  }
}

export function boardReaders(core: Core) {
  let compositions = 0

  // Only frame containment has candidates that do not come from Render.
  // Walk the canonical siblings for the competing branches, without
  // retaining an alternate hierarchy or stacking order between commands.
  function topCandidate(ids: readonly string[]) {
    if (ids.length < 2) {
      return ids[0]
    }

    const branches = new Set(ids)
    const workspace = core.getCurrentWorkspaceId()

    for (const id of ids) {
      let parent = core.getElementMetadata(id)?.parentId

      while (parent && parent !== workspace && !branches.has(parent)) {
        branches.add(parent)
        parent = core.getElementMetadata(parent)?.parentId
      }
    }

    const candidates = new Set(ids)
    let current = workspace
    let top: string | undefined

    while (current) {
      const count = core.getElementMetadata(current)?.childCount

      if (!count) {
        break
      }

      const next = core
        .getElementChildren(current, 0, count)
        .elementIds.reverse()
        .find((id) => branches.has(id))

      if (!next) {
        break
      }

      current = next
      if (candidates.has(current)) {
        top = current
      }
    }

    return top
  }

  function* keys() {
    for (const id of core.getUIProperty<string[]>('flattenedElementIds') ??
      []) {
      if (isBoardElement(core.getElementMetadata(id))) {
        yield id
      }
    }
  }

  function snapshot(meta: Metadata, world: boolean): BoardNode {
    const { id, parentId, type } = meta
    const node = {
      ...DEFAULT_VALUES,
      ...core.getElementComputedData(id, inputs),
      id,
      parentId
    } as BoardNode

    if (type === EntityTypes.GROUP) {
      node.kind = 'group'
    }

    if (world && parentId !== core.getCurrentWorkspaceId()) {
      compositions++
      Object.assign(node, worldPose(node, read(parentId, true)))
    }

    return node
  }

  function reader(id: string) {
    const meta = core.getElementComputedReader(id)

    return isBoardElement(meta) ? meta : undefined
  }

  function read(id: string, world: boolean) {
    const meta = reader(id)

    if (!meta) {
      return
    }

    return meta.type === EntityTypes.GROUP ||
      (world && meta.parentId !== core.getCurrentWorkspaceId())
      ? snapshot(meta, world)
      : (new LiveFields(meta) as unknown as BoardNode)
  }

  function get(id: string, world: boolean) {
    const meta = core.getElementMetadata(id)

    return isBoardElement(meta) ? snapshot(meta, world) : undefined
  }

  function* values(world: boolean, ids: Iterable<string> = keys()) {
    for (const id of ids) {
      const node = read(id, world)

      if (node) {
        yield node
      }
    }
  }

  const readWorld = (id: string) => read(id, true)

  return {
    nodes: {
      keys,
      topCandidate,

      values: () => values(false),

      has: (id: string) => isBoardElement(core.getElementMetadata(id)),

      reader,

      isRootShape(id: string, workspace: string, meta = reader(id)) {
        return meta?.type === BOARD_COMPONENT && meta.parentId === workspace
      },

      derived<T>(id: string, key: string, node?: BoardNode) {
        if (node instanceof LiveFields && node.id === id) {
          return node.derived<T>(key)
        }

        return core.getElementComputedReader(id)?.get(key) as T | undefined
      },

      get: (id: string) => get(id, false),

      read: (id: string) => read(id, false)
    },
    worldNodes: {
      keys,
      read: readWorld,

      // Cache only references to root readers. Group and transformed child
      // poses are snapshots and must be read again for each new sample.
      isLive: (node: BoardNode) => node instanceof LiveFields,

      lookup: { get: readWorld },

      get: (id: string) => get(id, true),

      get compositions() {
        return compositions
      },

      // Applied changes can run before the Preset publishes the flattened UI
      // list. Seed spatial indexes from the current workspace in SceneTree.
      sceneValues: () =>
        values(true, subtreeIds(core, [core.getCurrentWorkspaceId()])),

      values: () => values(true)
    }
  }
}

export type BoardReaders = ReturnType<typeof boardReaders>

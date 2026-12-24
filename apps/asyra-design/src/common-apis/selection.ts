import { hierarchyApis } from './hierarchy'
import { resolveCanvasMember } from '../controllers/canvas-selection-scope'
import { EntityTypes, type EVENT_OPTIONS, type Rect } from '@asyra/utils'
import {
  SelectionChannels,
  normalizeGroupSelection,
  decodeVectorPointSelectionId,
  decodeVectorSegmentSelectionId,
  encodeVectorPointSelectionId,
  encodeVectorSegmentSelectionId,
  type VectorPointSelectionRef,
  type VectorSegmentSelectionRef
} from '@asyra/preset'

/**
 * Selection APIs - for managing element selection
 * Used in: selection, and future features like delete, copy, paste, move, resize
 */

import core from '../contexts'

export {
  decodeVectorPointSelectionId,
  decodeVectorSegmentSelectionId,
  encodeVectorPointSelectionId,
  encodeVectorSegmentSelectionId
}
export type { VectorPointSelectionRef, VectorSegmentSelectionRef }

const getSelectionIds = (selectionType: string): string[] => {
  const selectionState = core.getSelection(selectionType)

  if (selectionState) {
    return [...selectionState.getSelectedIds()]
  }

  return []
}

export class SelectionTargetUnavailableError extends Error {
  constructor(elementId: string) {
    super(`Selection target does not exist: ${elementId}`)
    this.name = 'SelectionTargetUnavailableError'
  }
}

// A hierarchy command may select its result before the Layers update.
// Share canonical reads only for the duration of this selection.
function selectionRows() {
  const rows = new Map<
    string,
    {
      parentId?: string | null
      type: string
      visible?: boolean
      lock?: boolean
      groupSize?: number
      selectable: boolean
    }
  >()

  return (id: string) => {
    const known = rows.get(id)

    if (known) {
      return known
    }

    const metadata = core.getElementMetadata(id)

    if (!metadata) {
      return
    }

    const row = {
      parentId: metadata.parentId,
      type: metadata.type,
      visible: metadata.visible,
      lock: metadata.lock,
      groupSize:
        metadata.type === EntityTypes.GROUP ? metadata.childCount : undefined,
      selectable: metadata.lock !== true && metadata.visible !== false
    }

    rows.set(id, row)

    return row
  }
}

function requireRow(read: ReturnType<typeof selectionRows>, id: string) {
  const row = read(id)

  if (!row) {
    throw new SelectionTargetUnavailableError(id)
  }

  return row
}

function publishAreaSelection(ids: string[], options?: EVENT_OPTIONS) {
  const current = core.getSelection(SelectionChannels.ELEMENT)?.getSelectedIds()

  if (current && current.size === ids.length) {
    const previous = current.values()
    let changed = false

    for (const id of ids) {
      if (previous.next().value !== id) {
        changed = true
        break
      }
    }

    if (!changed) {
      return
    }
  }

  core.selectElements(ids, options)
}

interface AreaQuery {
  rows: ReturnType<typeof hierarchyApis.getElementDataMap>
  workspace: string
  deep: boolean
  enclose: (id: string) => boolean
  resolve: (id: string) => string | null
}

function areaQuery(
  rows: AreaQuery['rows'],
  scope: ReadonlySet<string>,
  workspace: string,
  deep: boolean
): AreaQuery {
  const parents = deep || !scope.size ? new Set([workspace]) : scope
  const ancestors = new Map<string, string | null>()

  const read = (id: string) => rows[id]

  return {
    rows,
    workspace,
    deep,

    resolve: (id: string) =>
      resolveCanvasMember(id, read, parents, deep, ancestors),

    enclose: (id) => rows[id]?.type === EntityTypes.FRAME
  }
}

export const selectionApis = {
  /** Get currently selected element IDs. */
  getSelectedIds: () => {
    return core.getSelectedElementIds()
  },

  getVectorPointSelectionIds: () => {
    return getSelectionIds(SelectionChannels.VECTOR_POINT)
  },

  getVectorSegmentSelectionIds: () => {
    return getSelectionIds(SelectionChannels.VECTOR_SEGMENT)
  },

  getSelectedVectorPoints: (): VectorPointSelectionRef[] => {
    return selectionApis
      .getVectorPointSelectionIds()
      .map((id) => decodeVectorPointSelectionId(id))
      .filter((item): item is VectorPointSelectionRef => item !== null)
  },

  getSelectedVectorSegments: (): VectorSegmentSelectionRef[] => {
    return selectionApis
      .getVectorSegmentSelectionIds()
      .map((id) => decodeVectorSegmentSelectionId(id))
      .filter((item): item is VectorSegmentSelectionRef => item !== null)
  },

  /**
   * Clear all selections
   */
  clearSelection: (options?: EVENT_OPTIONS) => {
    core.selectElements([], options)
  },

  /**
   * Toggle selection of an element
   */
  toggleSelection: (elementId: string, options?: EVENT_OPTIONS) => {
    const currentIds = core.getSelectedElementIds()
    const newIds = currentIds.includes(elementId)
      ? currentIds.filter((id: string) => id !== elementId)
      : [...currentIds, elementId]

    selectionApis.selectElements(newIds, options, elementId)
  },

  /**
   * Set selected elements (delegates to core)
   */
  selectElements: (
    elementIds: string[],
    options?: EVENT_OPTIONS,
    preferredGroup?: string
  ) => {
    const read = selectionRows()

    for (const id of elementIds) {
      requireRow(read, id)
    }

    core.selectElements(
      normalizeGroupSelection(elementIds, read, preferredGroup),
      options
    )
  },

  beginAreaSelection: (
    initialIds: readonly string[],
    scope: ReadonlySet<string>
  ) => {
    const preview = core.beginSelectionPreview(SelectionChannels.ELEMENT)
    let query: AreaQuery | undefined

    return {
      cancel: preview.cancel,
      commit: preview.commit,

      update(bounds: Rect, deep: boolean) {
        const rows = hierarchyApis.getElementDataMap()
        const workspace = core.getCurrentWorkspaceId()

        if (
          !query ||
          query.rows !== rows ||
          query.deep !== deep ||
          query.workspace !== workspace
        ) {
          for (const id of initialIds) {
            if (!rows[id]) {
              throw new SelectionTargetUnavailableError(id)
            }
          }

          query = areaQuery(rows, scope, workspace, deep)
        }

        const changes = core.getElementChangesInBounds({
          ...bounds,
          purpose: 'interaction',
          sequence: query,
          enclose: query.enclose
        })

        preview.updateRanked(changes, query.resolve, initialIds)
      }
    }
  },

  selectArea: (
    bounds: Rect,
    initialIds: readonly string[],
    options?: EVENT_OPTIONS,
    scope?: ReadonlySet<string>,
    deep = false
  ) =>
    publishAreaSelection(
      selectionApis.getAreaMembers(bounds, initialIds, scope, deep),
      options
    ),

  getAreaMembers: (
    bounds: Rect,
    initialIds: readonly string[],
    scope?: ReadonlySet<string>,
    deep = false
  ): string[] => {
    const rows = scope ? hierarchyApis.getElementDataMap() : undefined
    const read = rows ? (id: string) => rows[id] : selectionRows()
    const hits = core.getElementIdsInBounds({
      ...bounds,
      purpose: 'interaction',

      enclose: (id: string) => read(id)?.type === EntityTypes.FRAME
    })
    const parents =
      deep || !scope?.size ? new Set([core.getCurrentWorkspaceId()]) : scope
    // Region hits are unique and ordered. Only a scoped query can map
    // several hits to the same parent (including a direct parent hit).
    const members: string[] = []
    const scoped = deep ? undefined : new Set<string>()
    const ancestors = new Map<string, string | null>()

    for (const id of hits) {
      const target = resolveCanvasMember(id, read, parents, deep, ancestors)

      if (!target || scoped?.has(target)) {
        continue
      }

      scoped?.add(target)
      members.push(target)
    }

    let result = members

    if (initialIds.length) {
      const toggled = new Set(initialIds)

      for (const id of members) {
        if (!toggled.delete(id)) {
          toggled.add(id)
        }
      }

      for (const id of toggled) {
        if (!read(id)) {
          throw new SelectionTargetUnavailableError(id)
        }
      }

      result = [...toggled]
    }

    return result
  },

  /**
   * Set selected vector points (encoded ids)
   */
  selectVectorPoints: (pointIds: string[], options?: EVENT_OPTIONS) => {
    core.selectVectorPoints(pointIds, options)
  },

  selectVectorPoint: (
    point: VectorPointSelectionRef,
    options?: EVENT_OPTIONS
  ) => {
    selectionApis.selectVectorPoints(
      [encodeVectorPointSelectionId(point)],
      options
    )
  },

  clearVectorPointSelection: (options?: EVENT_OPTIONS) => {
    selectionApis.selectVectorPoints([], options)
  },

  /**
   * Set selected vector segments (encoded ids)
   */
  selectVectorSegments: (segmentIds: string[], options?: EVENT_OPTIONS) => {
    core.selectVectorSegments(segmentIds, options)
  },

  selectVectorSegment: (
    segment: VectorSegmentSelectionRef,
    options?: EVENT_OPTIONS
  ) => {
    selectionApis.selectVectorSegments(
      [encodeVectorSegmentSelectionId(segment)],
      options
    )
  },

  clearVectorSegmentSelection: (options?: EVENT_OPTIONS) => {
    selectionApis.selectVectorSegments([], options)
  }
}

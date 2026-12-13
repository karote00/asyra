import {
  defineDataChannelObserver,
  EventTypes,
  renderSceneTreeStore as defaultRenderSceneTree,
  subscribeToSynchronousEvent,
  subscribeToFileLoadComplete,
  type DataChannelObserverRegistration,
  type SelectElementsEvent,
  type SelectVectorPointsEvent,
  type SelectVectorSegmentsEvent
} from '@asyra/core'
import {
  EntityTypes,
  type EVENT_OPTIONS,
  SCENE_TREE_ACTIONS,
  SharedDataChannelNames,
  type AddRemoveElementChange,
  type AddRemoveElementEntry,
  type AddRemoveElementsChange,
  type ComputedAttrs,
  type Setter,
  type GroupRawData,
  type MoveElementsChange,
  type PropsChange,
  emitDiagnosticCounter,
  measureBrowserDragPhase,
  type SceneTreeChange,
  type SelectionChange,
  type SubtreeChange,
  type UpdateElementBatchChange,
  type UpdateElementChange,
  type UpdateElementDataChange,
  type UpdateElementPropertyBindingsChange,
  type UpdateElementPatchChange,
  type WorkspaceRawData
} from '@asyra/utils'
import type {
  AllEvent,
  FileLoadCompleteEvent,
  SceneTreeChangedEvent,
  UpdateComputedDataBatchEvent,
  UpdateComputedDataEvent,
  UpdateComputedDataPatchEvent
} from '@asyra/reactive-events'
import {
  subscribeToEventBatches,
  subscribeToAppliedEventBatches
} from '@asyra/reactive-events'
import { PresetProfiles } from '../constants.js'
import { createSpatialUIProjection } from './spatial-ui-source.js'
import { createSpatialSceneReader } from './spatial-scene-changes.js'
import type {
  PresetCoreAPIs,
  PresetDependencies,
  PresetProfile
} from '../types.js'
import { createCleanupReporter } from '../cleanup-reporter.js'
import { deriveGroupBounds, type GroupBounds } from '../components/group.js'
import {
  SelectionActions,
  SelectionChannels,
  SelectionEventNames,
  type SelectionChannel
} from '../selection/channels.js'

const ELEMENT_DATA_MAP_COMPUTED_KEYS = new Set([
  'name',
  'type',
  'visible',
  'lock'
])

const shouldUpdateElementDataMapForComputedKey = (key: string): boolean =>
  ELEMENT_DATA_MAP_COMPUTED_KEYS.has(key)

const RENDER_PROJECTION_OUTCOMES = new Set([
  'applied',
  'resynced',
  'removed',
  'failed'
])

const recordRenderProjectionOutcome = (outcome: unknown) => {
  const status =
    outcome && typeof outcome === 'object' && 'status' in outcome
      ? (outcome as { status?: unknown }).status
      : undefined

  if (typeof status === 'string' && RENDER_PROJECTION_OUTCOMES.has(status)) {
    emitDiagnosticCounter(`render-projection-outcome-${status}`)
  } else {
    emitDiagnosticCounter('render-projection-outcome-missing')
  }

  return outcome
}

const getMatchingPropertiesForSceneTreeChange = (
  change: SceneTreeChange,
  propertyRegistry: PresetDependencies['uiContext']['registry']
): string[] => {
  if (change.action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA) {
    const rawChange = change as UpdateElementDataChange

    return Array.from(
      new Set(
        rawChange.changes.flatMap(({ key, before, after }) =>
          propertyRegistry.getMatchingProperties({
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
            eventName: rawChange.eventName,
            id: rawChange.id,
            key,
            before,
            after,
            options: rawChange.options
          } as unknown as SceneTreeChange)
        )
      )
    )
  }

  if (
    change.action !== SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH &&
    change.action !== SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH
  ) {
    return propertyRegistry.getMatchingProperties(change)
  }

  if (change.action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH) {
    const patchChange = change as UpdateElementPatchChange
    const changedKeys = [
      ...Object.keys(patchChange.patch.values ?? {}),
      ...Object.keys(patchChange.patch.records ?? {})
    ]

    return Array.from(
      new Set(
        changedKeys.flatMap((key) =>
          propertyRegistry.getMatchingProperties({
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
            eventName: patchChange.eventName,
            id: patchChange.id,
            owner: 'computed',
            key,
            before: null,
            after: null,
            options: patchChange.options
          })
        )
      )
    )
  }

  const batchChange = change as UpdateElementBatchChange

  return Array.from(
    new Set(
      batchChange.changes.flatMap(({ owner, key, before, after }) =>
        propertyRegistry.getMatchingProperties({
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
          eventName: batchChange.eventName,
          id: batchChange.id,
          owner,
          key,
          before,
          after,
          options: batchChange.options
        })
      )
    )
  )
}

// Render observers keep render-internal stores in sync with shared channel changes.
const updateRenderSceneTree = (
  change: SceneTreeChange,
  renderSceneTreeStore: typeof defaultRenderSceneTree
) => {
  switch (change.action) {
    case SCENE_TREE_ACTIONS.ADD_ELEMENT: {
      const { data, parentId, index } = change as AddRemoveElementChange

      if (
        typeof parentId === 'string' &&
        Number.isInteger(index) &&
        (index as number) >= 0
      ) {
        return recordRenderProjectionOutcome(
          renderSceneTreeStore.addElements([
            { data, parentId, index: index as number }
          ])[0]
        )
      }

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.addElementById(data.id, parentId, index)
      )
    }

    case SCENE_TREE_ACTIONS.REMOVE_ELEMENT: {
      const { parentId, index, data } = change as AddRemoveElementChange

      if (
        typeof parentId === 'string' &&
        Number.isInteger(index) &&
        (index as number) >= 0
      ) {
        return recordRenderProjectionOutcome(
          renderSceneTreeStore.removeElements([
            { data, parentId, index: index as number }
          ])[0]
        )
      }

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.removeElement(data, parentId, index)
      )
    }

    case SCENE_TREE_ACTIONS.ADD_ELEMENTS: {
      const { entries } = change as AddRemoveElementsChange

      return renderSceneTreeStore
        .addElements(entries)
        .map(recordRenderProjectionOutcome)
    }

    case SCENE_TREE_ACTIONS.REMOVE_ELEMENTS: {
      const { entries } = change as AddRemoveElementsChange

      return renderSceneTreeStore
        .removeElements(entries)
        .map(recordRenderProjectionOutcome)
    }

    case SCENE_TREE_ACTIONS.MOVE_ELEMENTS: {
      const { moves } = change as MoveElementsChange

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.moveElements(moves)
      )
    }

    case SCENE_TREE_ACTIONS.REMOVE_SUBTREE:
    case SCENE_TREE_ACTIONS.RESTORE_SUBTREE:
      return recordRenderProjectionOutcome(
        renderSceneTreeStore.applySubtreeChange(change as SubtreeChange)
      )
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_PROPERTY_BINDINGS: {
      const { id, changes } = change as UpdateElementPropertyBindingsChange

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.updateElementPropertyBindings(id, changes)
      )
    }

    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA: {
      const { id, changes, options } = change as UpdateElementDataChange

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.updateElementBatch(
          id,
          changes.map(({ key, before, after }) => ({
            owner: 'raw',
            key,
            before,
            after
          })),
          options
        )
      )
    }

    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA: {
      const { id, owner, key, before, after, options } =
        change as UpdateElementChange

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.updateElement(
          id,
          owner,
          key,
          before,
          after,
          options
        )
      )
    }

    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH: {
      const { id, changes, options } = change as UpdateElementBatchChange

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.updateElementBatch(id, changes, options)
      )
    }

    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH: {
      const { id, patch, options } = change as UpdateElementPatchChange

      return recordRenderProjectionOutcome(
        renderSceneTreeStore.updateElementPatch(id, patch, options)
      )
    }
  }
}

const toRenderElementAddition = (
  change: SceneTreeChange
): AddRemoveElementEntry | undefined => {
  if (change.action !== SCENE_TREE_ACTIONS.ADD_ELEMENT) {
    return
  }

  const { data, parentId, index } = change as AddRemoveElementChange

  if (
    typeof data.id !== 'string' ||
    data.id.length === 0 ||
    typeof parentId !== 'string' ||
    parentId.length === 0 ||
    !Number.isInteger(index) ||
    (index as number) < 0
  ) {
    return
  }

  return {
    data,
    parentId,
    index: index as number
  }
}

const toLocalComputedSceneTreeChange = (
  event:
    | UpdateComputedDataEvent
    | UpdateComputedDataBatchEvent
    | UpdateComputedDataPatchEvent
): SceneTreeChange | undefined => {
  const { payload } = event

  if ('patch' in payload) {
    return {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH,
      eventName: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
      id: payload.id,
      patch: payload.patch
    } as UpdateElementPatchChange
  }

  if ('changes' in payload) {
    if (payload.changes.some(({ owner }) => owner !== 'computed')) {
      return
    }

    return {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
      eventName: EventTypes.UPDATE_COMPUTED_DATA,
      id: payload.id,
      changes: payload.changes
    } as UpdateElementBatchChange
  }

  if (payload.owner !== 'computed') {
    return
  }

  return {
    action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
    eventName: EventTypes.UPDATE_COMPUTED_DATA,
    id: payload.id,
    owner: payload.owner,
    key: payload.key,
    before: payload.before,
    after: payload.after
  } as UpdateElementChange
}

export const projectLocalComputedEventToRender = (
  event:
    | UpdateComputedDataEvent
    | UpdateComputedDataBatchEvent
    | UpdateComputedDataPatchEvent
) => {
  const change = toLocalComputedSceneTreeChange(event)

  if (change) {
    return updateRenderSceneTree(change, defaultRenderSceneTree)
  }
}

const isLocalComputedSceneTreeChange = (change: SceneTreeChange): boolean =>
  change.action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA ||
  change.action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH ||
  change.action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH

const toLocalComputedProjectionEvent = (
  event: AllEvent
):
  | UpdateComputedDataEvent
  | UpdateComputedDataBatchEvent
  | UpdateComputedDataPatchEvent
  | undefined => {
  if (
    event.type !== EventTypes.UPDATE_COMPUTED_DATA &&
    event.type !== EventTypes.UPDATE_COMPUTED_DATA_PATCH
  ) {
    return
  }

  return event as
    | UpdateComputedDataEvent
    | UpdateComputedDataBatchEvent
    | UpdateComputedDataPatchEvent
}

const updateRenderSceneTreeBatch = (
  changes: readonly SceneTreeChange[],
  renderSceneTreeStore: typeof defaultRenderSceneTree
) => {
  let changeIndex = 0

  while (changeIndex < changes.length) {
    const change = changes[changeIndex]
    const firstAddition = toRenderElementAddition(change)

    if (!firstAddition) {
      updateRenderSceneTree(change, renderSceneTreeStore)
      changeIndex += 1
      continue
    }

    const additions = [firstAddition]
    let nextIndex = changeIndex + 1

    while (nextIndex < changes.length) {
      const nextAddition = toRenderElementAddition(changes[nextIndex])

      if (!nextAddition || nextAddition.parentId !== firstAddition.parentId) {
        break
      }

      additions.push(nextAddition)
      nextIndex += 1
    }

    renderSceneTreeStore
      .addElements(additions)
      .forEach(recordRenderProjectionOutcome)
    changeIndex = nextIndex
  }
}

// Render selection mirror used by overlay/render behavior.
const updateRenderSelection = (
  change: SelectionChange,
  renderSelectionStore: PresetDependencies['renderSelectionStore']
) => {
  switch (change.action) {
    case SelectionActions.SELECT_ELEMENTS:
    case SelectionActions.DESELECT_ELEMENTS:
      renderSelectionStore.updateSelection(SelectionChannels.ELEMENT)
      break
    case SelectionActions.SELECT_VECTOR_POINTS:
    case SelectionActions.DESELECT_VECTOR_POINTS:
      renderSelectionStore.updateSelection(SelectionChannels.VECTOR_POINT)
      break
    case SelectionActions.SELECT_VECTOR_SEGMENTS:
    case SelectionActions.DESELECT_VECTOR_SEGMENTS:
      renderSelectionStore.updateSelection(SelectionChannels.VECTOR_SEGMENT)
      break
  }
}

// Read current selected IDs from selection runtime (single source of truth).
const getSelectedIds = (
  core: PresetCoreAPIs,
  type: SelectionChannel
): Set<string> => {
  const selection = core.getSelection(type)

  return selection ? selection.getSelectedIds() : new Set<string>()
}

interface LayoutComputedReader {
  get: (key: string) => unknown
}

const readElementLayoutBounds = (
  deps: PresetDependencies,
  elementId: string,
  visitedIds: Set<string>,
  tree?: Record<string, Partial<GroupRawData>>
): GroupBounds | null => {
  if (visitedIds.has(elementId)) {
    return null
  }

  const element = deps.sceneTree.getElementById(elementId)
  const computed = (element as { computed?: LayoutComputedReader } | undefined)
    ?.computed

  if (!element || !computed) {
    return null
  }

  const x = computed.get('x')
  const y = computed.get('y')

  if (
    typeof x !== 'number' ||
    !Number.isFinite(x) ||
    typeof y !== 'number' ||
    !Number.isFinite(y)
  ) {
    return null
  }

  if (element.get('type') !== EntityTypes.GROUP) {
    const width = computed.get('width')
    const height = computed.get('height')

    if (
      typeof width !== 'number' ||
      !Number.isFinite(width) ||
      typeof height !== 'number' ||
      !Number.isFinite(height)
    ) {
      return null
    }

    return { x, y, width, height }
  }

  const children = tree
    ? tree[elementId]?.children
    : (element.save() as GroupRawData).children

  if (
    !Array.isArray(children) ||
    children.some((childId) => typeof childId !== 'string')
  ) {
    return null
  }

  if (children.length === 0) {
    return { x, y, width: 0, height: 0 }
  }

  const nextVisitedIds = new Set(visitedIds)

  nextVisitedIds.add(elementId)
  const childBounds: GroupBounds[] = []

  for (const childId of children) {
    const bounds = readElementLayoutBounds(deps, childId, nextVisitedIds, tree)

    if (!bounds) {
      return null
    }

    childBounds.push(bounds)
  }

  const contentBounds = deriveGroupBounds(childBounds)

  return {
    x: x + contentBounds.x,
    y: y + contentBounds.y,
    width: contentBounds.width,
    height: contentBounds.height
  }
}

// Build ui-context aggregate compute input from current selection + scene-tree data.
const buildSelectionContext = (
  deps: PresetDependencies,
  selectedIds: Set<string>,
  live = false
) => {
  const elements = [...selectedIds].reduce((acc, elementId) => {
    const element = deps.sceneTree.getElementById(elementId)

    if (!element) {
      return acc
    }

    const elementData = live
      ? (element.computed as Setter<ComputedAttrs>).data
      : (element.getAllComputedData() as ComputedAttrs)

    if (element.get('type') !== EntityTypes.GROUP) {
      acc.push(elementData)

      return acc
    }

    const currentBounds = readElementLayoutBounds(
      deps,
      elementId,
      new Set<string>(),
      live
        ? deps.uiContext.get<Record<string, Partial<GroupRawData>>>(
            'elementDataMap'
          )
        : undefined
    )

    if (currentBounds) {
      acc.push({
        ...elementData,
        ...currentBounds
      })
    }

    return acc
  }, [] as ComputedAttrs[])

  return {
    selectedIds,
    elements
  }
}

// Sync selection-related ui-context properties and run aggregate recompute (x/y/width/...).
const syncElementSelectionAndDerived = (
  core: PresetCoreAPIs,
  deps: PresetDependencies,
  lifetime: UIContextSyncLifetime
) => {
  const selectedIds = getSelectedIds(core, SelectionChannels.ELEMENT)

  deps.uiContext.set('elementSelection', selectedIds)
  if (lifetime.liveComputedUI) {
    // Ordinary shapes retain their computed references. Planar groups use
    // the existing layout projection because their content origin can differ
    // from their own local translation.
    const rows =
      deps.uiContext.get<Record<string, { type?: string }>>('elementDataMap')
    const hasGroup = Array.from(selectedIds).some(
      (id) => rows?.[id]?.type === EntityTypes.GROUP
    )

    if (hasGroup) {
      lifetime.computedProjection?.dispose()
      lifetime.computedProjection = undefined
    } else {
      lifetime.computedProjection ??= deps.uiContext.createComputedProjection({
        resolve: (id) =>
          (
            deps.sceneTree.getElementById(id)?.computed as
              Setter<ComputedAttrs> | undefined
          )?.data
      })
    }
  }

  if (lifetime.computedProjection) {
    lifetime.computedProjection.select(selectedIds)
  } else {
    deps.uiContext.recomputeSelectionProperties(
      buildSelectionContext(deps, selectedIds, lifetime.liveComputedUI)
    )
  }
}

const syncSelectionOnElementRemovals = (
  core: PresetCoreAPIs,
  removedIds: readonly string[],
  deps: PresetDependencies
): boolean => {
  const selection = core.getSelection(SelectionChannels.ELEMENT)

  if (!selection) {
    return false
  }

  const removedIdSet = new Set(
    removedIds.filter(
      (removedId) => typeof removedId === 'string' && removedId.length > 0
    )
  )

  if (removedIdSet.size === 0) {
    return false
  }

  const current = Array.from(selection.getSelectedIds())
  const next = current.filter((id) => !removedIdSet.has(id))

  if (next.length === current.length) {
    return false
  }

  selection.select(next)
  selection.cleanChanges()
  deps.renderSelectionStore.updateSelection(SelectionChannels.ELEMENT)

  return true
}

// Sync vector point/segment selection mirrors for UI consumers.
const syncVectorSelections = (
  core: PresetCoreAPIs,
  deps: PresetDependencies
) => {
  deps.uiContext.set(
    'vectorPointSelection',
    getSelectedIds(core, SelectionChannels.VECTOR_POINT)
  )
  deps.uiContext.set(
    'vectorSegmentSelection',
    getSelectedIds(core, SelectionChannels.VECTOR_SEGMENT)
  )
}

// Published UI lookup map keyed by element id (used by element row rendering).
const getElementDataMap = (
  deps: PresetDependencies
): Record<string, Record<string, unknown>> => {
  const dataMap: Record<string, Record<string, unknown>> = {}

  deps.sceneTree.getAllElements().forEach((element, elementId) => {
    if (element.get('type') === EntityTypes.WORKSPACE) {
      return
    }

    dataMap[elementId] = element.save() as unknown as Record<string, unknown>
  })

  return dataMap
}

const syncHierarchyUIContext = (
  deps: PresetDependencies,
  lifetime: UIContextSyncLifetime
): void => {
  const map = getElementDataMap(deps)
  const flattenedIds: string[] = []
  const parents = new Map<string, string | undefined>()
  const children = new Map<string, string[]>()
  const subtreeSizes = new Map<string, number>()
  const workspace = deps.sceneTree.currentWorkspace?.save() as
    WorkspaceRawData | undefined

  const visit = (elementId: string, parentId: string): void => {
    const row = map[elementId]

    if (!row || parents.has(elementId)) {
      throw new Error('Invalid loaded UI hierarchy')
    }

    const start = flattenedIds.length
    const childIds = Array.isArray(row.children)
      ? ([...row.children] as string[])
      : []

    flattenedIds.push(elementId)
    parents.set(elementId, parentId)
    if (childIds.length) {
      children.set(elementId, childIds)
    }

    childIds.forEach((childId) => visit(childId, elementId))
    subtreeSizes.set(elementId, flattenedIds.length - start)
  }

  if (workspace) {
    children.set(workspace.id, [...workspace.children])
    workspace.children.forEach((id) => visit(id, workspace.id))
  }

  deps.uiContext.set('flattenedElementIds', flattenedIds)
  deps.uiContext.set('elementDataMap', map)
  lifetime.hierarchy = {
    map: deps.uiContext.get<ProjectedElementDataMap>('elementDataMap') ?? map,
    flattenedIds:
      deps.uiContext.get<string[]>('flattenedElementIds') ?? flattenedIds,
    parents,
    children,
    subtreeSizes
  }
}

type ProjectedElementData = Record<string, unknown>
type ProjectedElementDataMap = Record<string, ProjectedElementData>

const PROJECTED_ELEMENT_MAP_BUCKET_COUNT = 256
const PROJECTED_ELEMENT_DELETED = Symbol('projected-element-deleted')

type ProjectedElementBucketValue =
  ProjectedElementData | typeof PROJECTED_ELEMENT_DELETED

interface ProjectedElementDataMapBacking {
  readonly base: ProjectedElementDataMap
  readonly buckets: readonly (
    ReadonlyMap<string, ProjectedElementBucketValue> | undefined
  )[]
  readonly orderedKeys: readonly string[]
}

interface ProjectedElementDataMapMutation {
  readonly value: ProjectedElementDataMap
  commit(orderedKeys: readonly string[]): ProjectedElementDataMap
}

const projectedElementDataMapBackingByView = new WeakMap<
  ProjectedElementDataMap,
  ProjectedElementDataMapBacking
>()

const getProjectedElementBucketIndex = (elementId: string): number => {
  let hash = 0

  for (let index = 0; index < elementId.length; index += 1) {
    hash = (hash * 31 + elementId.charCodeAt(index)) >>> 0
  }

  return hash % PROJECTED_ELEMENT_MAP_BUCKET_COUNT
}

const getProjectedElementFromBacking = (
  backing: ProjectedElementDataMapBacking,
  elementId: string
): ProjectedElementData | undefined => {
  const bucket = backing.buckets[getProjectedElementBucketIndex(elementId)]

  if (bucket?.has(elementId)) {
    const value = bucket.get(elementId)

    return value === PROJECTED_ELEMENT_DELETED ? undefined : value
  }

  return backing.base[elementId]
}

const listProjectedElementBackingKeys = (
  backing: ProjectedElementDataMapBacking,
  staged?: ReadonlyMap<string, ProjectedElementBucketValue>
): string[] => {
  const keys = new Set<string>()

  backing.orderedKeys.forEach((elementId) => {
    if (getProjectedElementFromBacking(backing, elementId) !== undefined) {
      keys.add(elementId)
    }
  })
  Object.keys(backing.base).forEach((elementId) => {
    if (getProjectedElementFromBacking(backing, elementId) !== undefined) {
      keys.add(elementId)
    }
  })
  backing.buckets.forEach((bucket) => {
    bucket?.forEach((value, elementId) => {
      if (value === PROJECTED_ELEMENT_DELETED) {
        keys.delete(elementId)
      } else {
        keys.add(elementId)
      }
    })
  })
  staged?.forEach((value, elementId) => {
    if (value === PROJECTED_ELEMENT_DELETED) {
      keys.delete(elementId)
    } else {
      keys.add(elementId)
    }
  })

  return [...keys]
}

const createProjectedElementDataMapView = (
  backing: ProjectedElementDataMapBacking
): ProjectedElementDataMap => {
  const target: ProjectedElementDataMap = {}
  const view = new Proxy(target, {
    get: (_target, property, receiver) => {
      if (typeof property === 'string') {
        const value = getProjectedElementFromBacking(backing, property)

        if (value !== undefined) {
          return value
        }
      }

      return Reflect.get(target, property, receiver)
    },

    has: (_target, property) =>
      typeof property === 'string'
        ? getProjectedElementFromBacking(backing, property) !== undefined
        : Reflect.has(target, property),

    ownKeys: () => listProjectedElementBackingKeys(backing),

    getOwnPropertyDescriptor: (_target, property) => {
      if (typeof property !== 'string') {
        return Reflect.getOwnPropertyDescriptor(target, property)
      }

      const value = getProjectedElementFromBacking(backing, property)

      return value === undefined
        ? undefined
        : {
            configurable: true,
            enumerable: true,
            value,
            writable: false
          }
    },

    set: () => false,

    deleteProperty: () => false
  })

  projectedElementDataMapBackingByView.set(view, backing)

  return view
}

const createProjectedElementDataMapMutation = (
  current: ProjectedElementDataMap,
  currentOrderedKeys: readonly string[]
): ProjectedElementDataMapMutation => {
  const backing = projectedElementDataMapBackingByView.get(current) ?? {
    base: current,
    buckets: new Array(PROJECTED_ELEMENT_MAP_BUCKET_COUNT),
    orderedKeys: currentOrderedKeys
  }
  const staged = new Map<string, ProjectedElementBucketValue>()

  const read = (elementId: string): ProjectedElementData | undefined => {
    if (staged.has(elementId)) {
      const value = staged.get(elementId)

      return value === PROJECTED_ELEMENT_DELETED ? undefined : value
    }

    return getProjectedElementFromBacking(backing, elementId)
  }

  const target: ProjectedElementDataMap = {}
  const value = new Proxy(target, {
    get: (_target, property, receiver) => {
      if (typeof property === 'string') {
        const projected = read(property)

        if (projected !== undefined) {
          return projected
        }
      }

      return Reflect.get(target, property, receiver)
    },

    set: (_target, property, nextValue) => {
      if (typeof property !== 'string') {
        return false
      }

      staged.set(property, nextValue as ProjectedElementData)

      return true
    },

    deleteProperty: (_target, property) => {
      if (typeof property !== 'string') {
        return false
      }

      staged.set(property, PROJECTED_ELEMENT_DELETED)

      return true
    },

    has: (_target, property) =>
      typeof property === 'string'
        ? read(property) !== undefined
        : Reflect.has(target, property),

    ownKeys: () => listProjectedElementBackingKeys(backing, staged),

    getOwnPropertyDescriptor: (_target, property) => {
      if (typeof property !== 'string') {
        return Reflect.getOwnPropertyDescriptor(target, property)
      }

      const projected = read(property)

      return projected === undefined
        ? undefined
        : {
            configurable: true,
            enumerable: true,
            value: projected,
            writable: true
          }
    }
  })

  return {
    value,

    commit: (orderedKeys) => {
      const buckets = [...backing.buckets]
      const mutableBuckets = new Map<
        number,
        Map<string, ProjectedElementBucketValue>
      >()

      staged.forEach((stagedValue, elementId) => {
        const bucketIndex = getProjectedElementBucketIndex(elementId)
        let bucket = mutableBuckets.get(bucketIndex)

        if (!bucket) {
          bucket = new Map(buckets[bucketIndex])
          mutableBuckets.set(bucketIndex, bucket)
          buckets[bucketIndex] = bucket
        }

        bucket.set(elementId, stagedValue)
      })

      return createProjectedElementDataMapView({
        base: backing.base,
        buckets,
        orderedKeys
      })
    }
  }
}

const cloneProjectedElementData = (
  value: unknown
): ProjectedElementData | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const data = { ...(value as ProjectedElementData) }

  if (Array.isArray(data.children)) {
    data.children = [...data.children]
  }

  return data
}

const getProjectedParentId = (
  data: ProjectedElementData | undefined
): string | undefined =>
  typeof data?.parentId === 'string' && data.parentId.length > 0
    ? data.parentId
    : undefined

const isProjectedHierarchyKey = (key: string): boolean =>
  key === 'parentId' || key === 'children'

const sceneTreeChangeUpdatesProjectedHierarchy = (
  change: SceneTreeChange
): boolean => {
  switch (change.action) {
    case SCENE_TREE_ACTIONS.ADD_ELEMENT:
    case SCENE_TREE_ACTIONS.ADD_ELEMENTS:
    case SCENE_TREE_ACTIONS.REMOVE_ELEMENT:
    case SCENE_TREE_ACTIONS.REMOVE_ELEMENTS:
    case SCENE_TREE_ACTIONS.MOVE_ELEMENTS:
    case SCENE_TREE_ACTIONS.REMOVE_SUBTREE:
    case SCENE_TREE_ACTIONS.RESTORE_SUBTREE:
      return true
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA:
      return isProjectedHierarchyKey((change as UpdateElementChange).key)
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA:
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH:
      return (change as UpdateElementBatchChange).changes.some(({ key }) =>
        isProjectedHierarchyKey(key)
      )
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH:
      return Object.keys(
        (change as UpdateElementPatchChange).patch.values ?? {}
      ).some(isProjectedHierarchyKey)
    default:
      return false
  }
}

interface ProjectedHierarchyPreparation {
  map: ProjectedElementDataMap
  flattenedIds: readonly string[]
  parents: Map<string, string | undefined>
  children: Map<string, string[]>
  subtreeSizes: Map<string, number>
}

// A terminal ancestry proof is local to this publication, never a second tree.
const planProjectedTailAdditions = (
  changes: readonly SceneTreeChange[],
  prepared: ProjectedHierarchyPreparation | undefined
): string[] | undefined => {
  if (
    !prepared ||
    prepared.flattenedIds.length === 0 ||
    changes.some(
      (change) =>
        change.action !== SCENE_TREE_ACTIONS.ADD_ELEMENT &&
        change.action !== SCENE_TREE_ACTIONS.ADD_ELEMENTS
    )
  ) {
    return
  }

  const tail: string[] = []
  const terminalIds = new Set<string>()
  let current: string | undefined =
    prepared.flattenedIds[prepared.flattenedIds.length - 1]

  while (current) {
    if (terminalIds.has(current)) {
      return
    }

    emitDiagnosticCounter('ui-context-hierarchy-tail-visit')
    terminalIds.add(current)
    tail.push(current)
    current = prepared.parents.get(current)
  }

  tail.reverse()
  const appended: string[] = []
  const addedIds = new Set<string>()
  const childCounts = new Map<string, number>()

  for (const change of changes) {
    let entries: readonly {
      data: AddRemoveElementEntry['data'] & { children?: unknown }
      parentId?: string
      index?: number
    }[]

    if (change.action === SCENE_TREE_ACTIONS.ADD_ELEMENTS) {
      entries = (change as AddRemoveElementsChange).entries
    } else if (change.action === SCENE_TREE_ACTIONS.ADD_ELEMENT) {
      entries = [change as AddRemoveElementChange]
    } else {
      return
    }

    for (const { data, parentId, index } of entries) {
      const id = data.id
      const parent = typeof parentId === 'string' ? parentId : data.parentId

      if (
        !id ||
        !parent ||
        prepared.parents.has(id) ||
        prepared.children.has(id) ||
        addedIds.has(id) ||
        !terminalIds.has(parent) ||
        (data.children !== undefined &&
          (!Array.isArray(data.children) || data.children.length !== 0))
      ) {
        return
      }

      const childCount =
        childCounts.get(parent) ?? prepared.children.get(parent)?.length ?? 0

      if (index !== undefined && index !== childCount) {
        return
      }

      if (
        change.action === SCENE_TREE_ACTIONS.ADD_ELEMENTS &&
        index === undefined
      ) {
        return
      }

      while (tail[tail.length - 1] !== parent) {
        const previous = tail.pop()

        if (previous === undefined) {
          return
        }

        terminalIds.delete(previous)
      }

      tail.push(id)
      terminalIds.add(id)
      addedIds.add(id)
      appended.push(id)
      childCounts.set(parent, childCount + 1)
      emitDiagnosticCounter('ui-context-hierarchy-append-entry')
    }
  }

  return appended.length ? appended : undefined
}

// List metadata has a different dependency set from selected computed fields.
const isElementListKey = (key: string) =>
  isProjectedHierarchyKey(key) || shouldUpdateElementDataMapForComputedKey(key)

const updatesElementList = (change: SceneTreeChange): boolean => {
  switch (change.action) {
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA:
      return isElementListKey((change as UpdateElementChange).key)
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA:
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH:
      return (change as UpdateElementBatchChange).changes.some(({ key }) =>
        isElementListKey(key)
      )
    case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH:
      return Object.keys(
        (change as UpdateElementPatchChange).patch.values ?? {}
      ).some(isElementListKey)
    default:
      return true
  }
}

const projectUIContextSceneTreeBatch = (
  changes: readonly SceneTreeChange[],
  deps: PresetDependencies,
  lifetime: UIContextSyncLifetime
): void => {
  if (changes.length === 0) {
    return
  }

  measureBrowserDragPhase('ui-context:project-scene-tree-batch', () => {
    const updatesHierarchy = changes.some(
      sceneTreeChangeUpdatesProjectedHierarchy
    )
    const current =
      deps.uiContext.get<ProjectedElementDataMap>('elementDataMap') ?? {}
    const currentFlattenedIds =
      deps.uiContext.get<string[]>('flattenedElementIds') ?? []
    const retained = lifetime.hierarchy
    const reusable =
      retained?.map === current && retained.flattenedIds === currentFlattenedIds
        ? retained
        : undefined

    // Re-entrant publication or failure must never consume an in-progress index.
    lifetime.hierarchy = undefined
    const tailAdditions = planProjectedTailAdditions(changes, reusable)
    const subtreeSizes = reusable?.subtreeSizes ?? new Map<string, number>()
    const mutation = createProjectedElementDataMapMutation(
      current,
      currentFlattenedIds
    )
    const next = mutation.value
    let mapChanged = false
    const childrenByParent = reusable?.children ?? new Map<string, string[]>()
    const parentIds = reusable?.parents ?? new Map<string, string | undefined>()
    const missingIds = new Set<string>()
    let membershipRowReads = 0
    const dirtyParentIds = new Set<string>()
    const changedElementIds = new Set<string>()

    const ensureMutableMap = (): ProjectedElementDataMap => {
      mapChanged = true

      return next
    }

    if (updatesHierarchy && !reusable) {
      emitDiagnosticCounter('ui-context-membership-prepare')
      currentFlattenedIds.forEach((elementId) => {
        membershipRowReads++
        const row = current[elementId]

        if (!row) {
          missingIds.add(elementId)

          return
        }

        const parentId = getProjectedParentId(row)

        parentIds.set(elementId, parentId)
        if (!parentId) {
          return
        }

        const children = childrenByParent.get(parentId) ?? []

        children.push(elementId)
        childrenByParent.set(parentId, children)
      })
    }

    const removeMembership = (
      parentId: string | undefined,
      elementId: string
    ): void => {
      if (!parentId) {
        return
      }

      const children = childrenByParent.get(parentId)

      if (!children) {
        return
      }

      const index = children.indexOf(elementId)

      if (index >= 0) {
        children.splice(index, 1)
        dirtyParentIds.add(parentId)
      }
    }

    const insertMembership = (
      parentId: string | undefined,
      elementId: string,
      requestedIndex?: number
    ): void => {
      if (!parentId) {
        return
      }

      emitDiagnosticCounter('ui-context-membership-add-scalar')
      const children = childrenByParent.get(parentId) ?? []

      if (tailAdditions) {
        children.push(elementId)
        childrenByParent.set(parentId, children)
        dirtyParentIds.add(parentId)

        return
      }

      const existingIndex = children.indexOf(elementId)

      if (existingIndex >= 0) {
        children.splice(existingIndex, 1)
      }

      const index =
        Number.isInteger(requestedIndex) && (requestedIndex as number) >= 0
          ? Math.min(requestedIndex as number, children.length)
          : children.length

      children.splice(index, 0, elementId)
      childrenByParent.set(parentId, children)
      dirtyParentIds.add(parentId)
    }

    const insertMembershipBatch = (
      entries: readonly {
        parentId: string
        elementId: string
        index: number
      }[]
    ): void => {
      if (entries.length === 0) {
        return
      }

      emitDiagnosticCounter('ui-context-membership-add-batch')
      emitDiagnosticCounter(
        'ui-context-membership-add-batch-entry',
        entries.length
      )
      const entriesByParent = new Map<
        string,
        {
          elementId: string
          index: number
        }[]
      >()

      entries.forEach(({ parentId, elementId, index }) => {
        const parentEntries = entriesByParent.get(parentId) ?? []

        parentEntries.push({ elementId, index })
        entriesByParent.set(parentId, parentEntries)
      })

      entriesByParent.forEach((parentEntries, parentId) => {
        if (tailAdditions) {
          const children = childrenByParent.get(parentId) ?? []

          parentEntries.forEach(({ elementId }) => children.push(elementId))
          childrenByParent.set(parentId, children)
          dirtyParentIds.add(parentId)

          return
        }

        const insertedIds = new Set(
          parentEntries.map(({ elementId }) => elementId)
        )
        const retainedChildren = (childrenByParent.get(parentId) ?? []).filter(
          (childId) => !insertedIds.has(childId)
        )
        const insertionByIndex = new Map(
          parentEntries.map(
            ({ elementId, index }) => [index, elementId] as const
          )
        )
        const children: string[] = []
        let retainedIndex = 0
        const childCount = retainedChildren.length + insertionByIndex.size

        for (let index = 0; index < childCount; index += 1) {
          const insertedId = insertionByIndex.get(index)

          if (insertedId) {
            children.push(insertedId)
          } else {
            const retainedId = retainedChildren[retainedIndex]

            if (retainedId) {
              children.push(retainedId)
              retainedIndex += 1
            }
          }
        }

        childrenByParent.set(parentId, children)
        dirtyParentIds.add(parentId)
      })
    }

    const removeMembershipBatch = (
      entries: readonly {
        parentId: string
        elementId: string
      }[]
    ): void => {
      const removedIdsByParent = new Map<string, Set<string>>()

      entries.forEach(({ parentId, elementId }) => {
        const removedIds = removedIdsByParent.get(parentId) ?? new Set<string>()

        removedIds.add(elementId)
        removedIdsByParent.set(parentId, removedIds)
      })
      removedIdsByParent.forEach((removedIds, parentId) => {
        const children = childrenByParent.get(parentId)

        if (!children) {
          return
        }

        const retainedChildren = children.filter(
          (childId) => !removedIds.has(childId)
        )

        if (retainedChildren.length !== children.length) {
          childrenByParent.set(parentId, retainedChildren)
          dirtyParentIds.add(parentId)
        }
      })
    }

    const setProjectedValue = (
      elementId: string,
      key: string,
      value: unknown
    ): void => {
      const currentData = next[elementId]

      if (!currentData) {
        return
      }

      if (
        !isProjectedHierarchyKey(key) &&
        !shouldUpdateElementDataMapForComputedKey(key)
      ) {
        return
      }

      if (key === 'parentId') {
        const beforeParentId = getProjectedParentId(currentData)
        const afterParentId =
          typeof value === 'string' && value.length > 0 ? value : undefined

        removeMembership(beforeParentId, elementId)
        insertMembership(afterParentId, elementId)
      } else if (key === 'children' && Array.isArray(value)) {
        childrenByParent.set(
          elementId,
          value.filter(
            (childId): childId is string =>
              typeof childId === 'string' && childId.length > 0
          )
        )
        dirtyParentIds.add(elementId)
      }

      ensureMutableMap()[elementId] = {
        ...currentData,
        [key]: Array.isArray(value) ? [...value] : value
      }
      changedElementIds.add(elementId)
    }

    const pendingScalarAdditionMemberships: {
      parentId: string
      elementId: string
      index: number
    }[] = []

    const flushScalarAdditionMemberships = (): void => {
      if (pendingScalarAdditionMemberships.length === 0) {
        return
      }

      insertMembershipBatch(pendingScalarAdditionMemberships)
      pendingScalarAdditionMemberships.length = 0
    }

    changes.forEach((change) => {
      if (change.action !== SCENE_TREE_ACTIONS.ADD_ELEMENT) {
        flushScalarAdditionMemberships()
      }

      switch (change.action) {
        case SCENE_TREE_ACTIONS.ADD_ELEMENT: {
          const { data, parentId, index } = change as AddRemoveElementChange
          const elementData = cloneProjectedElementData(data)
          const elementId =
            typeof elementData?.id === 'string' ? elementData.id : undefined

          if (!elementData || !elementId) {
            return
          }

          const projectedParentId =
            typeof parentId === 'string'
              ? parentId
              : getProjectedParentId(elementData)

          if (projectedParentId) {
            elementData.parentId = projectedParentId
          }

          ensureMutableMap()[elementId] = elementData
          changedElementIds.add(elementId)
          if (Array.isArray(elementData.children)) {
            childrenByParent.set(
              elementId,
              elementData.children.filter(
                (childId): childId is string =>
                  typeof childId === 'string' && childId.length > 0
              )
            )
            dirtyParentIds.add(elementId)
          }

          if (
            projectedParentId &&
            Number.isInteger(index) &&
            (index as number) >= 0
          ) {
            pendingScalarAdditionMemberships.push({
              parentId: projectedParentId,
              elementId,
              index: index as number
            })
          } else {
            if (tailAdditions) {
              flushScalarAdditionMemberships()
            }

            insertMembership(projectedParentId, elementId, index)
          }

          break
        }

        case SCENE_TREE_ACTIONS.ADD_ELEMENTS: {
          const { entries } = change as AddRemoveElementsChange
          const membershipEntries: {
            parentId: string
            elementId: string
            index: number
          }[] = []

          entries.forEach(({ data, parentId, index }) => {
            const elementData = cloneProjectedElementData(data)
            const elementId =
              typeof elementData?.id === 'string' ? elementData.id : undefined

            if (!elementData || !elementId) {
              return
            }

            elementData.parentId = parentId
            ensureMutableMap()[elementId] = elementData
            changedElementIds.add(elementId)
            if (Array.isArray(elementData.children)) {
              childrenByParent.set(
                elementId,
                elementData.children.filter(
                  (childId): childId is string =>
                    typeof childId === 'string' && childId.length > 0
                )
              )
              dirtyParentIds.add(elementId)
            }

            membershipEntries.push({ parentId, elementId, index })
          })
          insertMembershipBatch(membershipEntries)
          break
        }

        case SCENE_TREE_ACTIONS.REMOVE_ELEMENT: {
          const { data, parentId } = change as AddRemoveElementChange
          const elementId = data.id

          removeMembership(
            typeof parentId === 'string'
              ? parentId
              : getProjectedParentId(next[elementId]),
            elementId
          )
          Reflect.deleteProperty(ensureMutableMap(), elementId)
          changedElementIds.add(elementId)
          childrenByParent.delete(elementId)
          break
        }

        case SCENE_TREE_ACTIONS.REMOVE_ELEMENTS: {
          const { entries } = change as AddRemoveElementsChange

          removeMembershipBatch(
            entries.map(({ data, parentId }) => ({
              parentId,
              elementId: data.id
            }))
          )
          entries.forEach(({ data }) => {
            Reflect.deleteProperty(ensureMutableMap(), data.id)
            changedElementIds.add(data.id)
            childrenByParent.delete(data.id)
          })
          break
        }

        case SCENE_TREE_ACTIONS.MOVE_ELEMENTS: {
          const { moves } = change as MoveElementsChange
          const movedIds = new Set(moves.map(({ elementId }) => elementId))
          const affectedParentIds = new Set<string>()

          moves.forEach(({ before, after }) => {
            affectedParentIds.add(before.parentId)
            affectedParentIds.add(after.parentId)
          })
          affectedParentIds.forEach((parentId) => {
            const children = childrenByParent.get(parentId)

            if (!children) {
              return
            }

            const retainedChildren = children.filter(
              (childId) => !movedIds.has(childId)
            )

            if (retainedChildren.length !== children.length) {
              childrenByParent.set(parentId, retainedChildren)
              dirtyParentIds.add(parentId)
            }
          })
          moves
            .slice()
            .sort(
              (left, right) =>
                left.after.parentId.localeCompare(right.after.parentId) ||
                left.after.index - right.after.index
            )
            .forEach(({ elementId, after }) => {
              insertMembership(after.parentId, elementId, after.index)
            })
          moves.forEach(({ elementId, after }) => {
            const elementData = next[elementId]

            if (elementData) {
              ensureMutableMap()[elementId] = {
                ...elementData,
                parentId: after.parentId
              }
              changedElementIds.add(elementId)
            }
          })
          break
        }

        case SCENE_TREE_ACTIONS.REMOVE_SUBTREE:
        case SCENE_TREE_ACTIONS.RESTORE_SUBTREE: {
          const subtree = change as SubtreeChange

          if (change.action === SCENE_TREE_ACTIONS.REMOVE_SUBTREE) {
            subtree.removed.forEach(({ elementId, parentId }) => {
              removeMembership(parentId, elementId)
              Reflect.deleteProperty(ensureMutableMap(), elementId)
              changedElementIds.add(elementId)
              childrenByParent.delete(elementId)
            })
            const root = subtree.removed.find(
              ({ elementId }) => elementId === subtree.elementId
            )

            if (root) {
              childrenByParent.set(root.parentId, [
                ...subtree.rootParentChildrenAfter
              ])
              dirtyParentIds.add(root.parentId)
            }

            break
          }

          subtree.removed.forEach(({ data, elementId }) => {
            const elementData = cloneProjectedElementData(data)

            if (!elementData) {
              return
            }

            ensureMutableMap()[elementId] = elementData
            changedElementIds.add(elementId)
            if (Array.isArray(elementData.children)) {
              childrenByParent.set(elementId, [...elementData.children])
              dirtyParentIds.add(elementId)
            }
          })
          subtree.removed.forEach(({ elementId, parentId, index }) => {
            insertMembership(parentId, elementId, index)
            const elementData = next[elementId]

            if (elementData) {
              ensureMutableMap()[elementId] = {
                ...elementData,
                parentId
              }
              changedElementIds.add(elementId)
            }
          })
          break
        }

        case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_PROPERTY_BINDINGS: {
          const { id, changes: bindings } =
            change as UpdateElementPropertyBindingsChange
          const current = next[id]

          if (!current) {
            break
          }

          const props: Record<string, unknown> = { ...(current.props ?? {}) }

          bindings.forEach(({ key, after }) => {
            props[key] = after
          })
          ensureMutableMap()[id] = { ...current, props }
          changedElementIds.add(id)
          break
        }

        case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA: {
          const { id, changes: updates } = change as UpdateElementDataChange

          updates.forEach(({ key, after }) => {
            setProjectedValue(id, key, after)
          })
          break
        }

        case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA: {
          const { id, key, after } = change as UpdateElementChange

          setProjectedValue(id, key, after)
          break
        }

        case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH: {
          const { id, changes: updates } = change as UpdateElementBatchChange

          updates.forEach(({ key, after }) => {
            setProjectedValue(id, key, after)
          })
          break
        }

        case SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH: {
          const { id, patch } = change as UpdateElementPatchChange

          Object.entries(patch.values ?? {}).forEach(([key, value]) => {
            setProjectedValue(id, key, value.after)
          })
          break
        }
      }
    })
    flushScalarAdditionMemberships()

    dirtyParentIds.forEach((parentId) => {
      const parent = next[parentId]

      if (!parent) {
        return
      }

      ensureMutableMap()[parentId] = {
        ...parent,
        children: [...(childrenByParent.get(parentId) ?? [])]
      }
      changedElementIds.add(parentId)
    })

    let nextFlattenedIds = currentFlattenedIds
    let completeHierarchy = Boolean(reusable)

    if (updatesHierarchy) {
      completeHierarchy = true
      changedElementIds.forEach((elementId) => {
        membershipRowReads++
        const row = next[elementId]

        if (row) {
          parentIds.set(elementId, getProjectedParentId(row))
        } else {
          parentIds.delete(elementId)
          subtreeSizes.delete(elementId)
          missingIds.add(elementId)
        }
      })

      const hasProjectedRow = (elementId: string): boolean => {
        if (parentIds.has(elementId)) {
          return true
        }

        if (missingIds.has(elementId)) {
          return false
        }

        membershipRowReads++
        const row = next[elementId]

        if (!row) {
          missingIds.add(elementId)

          return false
        }

        parentIds.set(elementId, getProjectedParentId(row))

        return true
      }

      if (tailAdditions) {
        emitDiagnosticCounter(
          'ui-context-flattened-identity-copy',
          currentFlattenedIds.length
        )
        nextFlattenedIds = currentFlattenedIds.concat(tailAdditions)
        for (const id of tailAdditions) {
          subtreeSizes.set(id, 1)
          let parent = parentIds.get(id)

          while (parent && parentIds.has(parent)) {
            subtreeSizes.set(parent, (subtreeSizes.get(parent) ?? 1) + 1)
            parent = parentIds.get(parent)
          }
        }
      } else {
        const rootParentIds: string[] = []
        const rootParentIdSet = new Set<string>()
        const changedSubtrees = new Set<string>()

        for (const id of dirtyParentIds) {
          let currentId: string | undefined = id

          while (currentId && !changedSubtrees.has(currentId)) {
            changedSubtrees.add(currentId)
            currentId = parentIds.get(currentId)
          }
        }

        if (reusable) {
          for (const parent of childrenByParent.keys()) {
            if (!parentIds.has(parent)) {
              rootParentIds.push(parent)
            }
          }
        } else {
          const currentFlattenedIdSet = new Set(currentFlattenedIds)
          const orderedCandidates = [
            ...currentFlattenedIds,
            ...[...changedElementIds].filter(
              (id) => !currentFlattenedIdSet.has(id)
            )
          ]

          orderedCandidates.forEach((elementId) => {
            emitDiagnosticCounter('ui-context-hierarchy-root-candidate')
            if (!hasProjectedRow(elementId)) {
              return
            }

            const parentId = parentIds.get(elementId)

            if (
              parentId &&
              !rootParentIdSet.has(parentId) &&
              !hasProjectedRow(parentId)
            ) {
              rootParentIdSet.add(parentId)
              rootParentIds.push(parentId)
            }
          })
        }

        let oldPositions: Map<string, number> | undefined
        const flattenedElementIds: string[] = []
        const visited = new Set<string>()
        let collectedCount = 0

        const collectProjectedChildren = (
          elementId: string,
          parentId: string
        ): void => {
          if (
            !visited.has(elementId) &&
            reusable &&
            !changedSubtrees.has(elementId) &&
            subtreeSizes.has(elementId) &&
            parentIds.get(elementId) === parentId
          ) {
            oldPositions ??= new Map(
              currentFlattenedIds.map((id, index) => [id, index])
            )
            const start = oldPositions.get(elementId)
            const size = subtreeSizes.get(elementId) ?? 0

            if (
              start !== undefined &&
              size > 0 &&
              start + size <= currentFlattenedIds.length
            ) {
              visited.add(elementId)
              for (let index = start; index < start + size; index++) {
                flattenedElementIds.push(currentFlattenedIds[index])
              }

              collectedCount += size
              emitDiagnosticCounter('ui-context-flattened-subtree-copy', size)

              return
            }
          }

          emitDiagnosticCounter('ui-context-hierarchy-node-visit')
          if (visited.has(elementId) || !hasProjectedRow(elementId)) {
            completeHierarchy = false

            return
          }

          if (parentIds.get(elementId) !== parentId) {
            completeHierarchy = false
          }

          visited.add(elementId)
          collectedCount++
          const start = flattenedElementIds.length

          flattenedElementIds.push(elementId)
          ;(childrenByParent.get(elementId) ?? []).forEach((childId) =>
            collectProjectedChildren(childId, elementId)
          )
          subtreeSizes.set(elementId, flattenedElementIds.length - start)
        }

        rootParentIds.forEach((parentId) => {
          ;(childrenByParent.get(parentId) ?? []).forEach((childId) =>
            collectProjectedChildren(childId, parentId)
          )
        })
        if (collectedCount !== parentIds.size) {
          completeHierarchy = false
        }

        nextFlattenedIds = flattenedElementIds
      }

      emitDiagnosticCounter('ui-context-sync-flattened-ids')
      emitDiagnosticCounter(
        'ui-context-flattened-identity-output',
        nextFlattenedIds.length
      )
    }

    emitDiagnosticCounter('ui-context-membership-row-read', membershipRowReads)
    let projected = current

    if (mapChanged) {
      emitDiagnosticCounter(
        'ui-context-sync-element-data-map-entry',
        changedElementIds.size
      )
      const subject =
        deps.uiContext.getSubject<ProjectedElementDataMap>('elementDataMap')

      projected = mutation.commit(nextFlattenedIds)
      if (subject) {
        subject.next(projected)
      } else {
        deps.uiContext.set('elementDataMap', projected)
      }
    }

    if (updatesHierarchy) {
      deps.uiContext.set('flattenedElementIds', nextFlattenedIds)
    }

    const publishedFlattenedIds = deps.uiContext.get<string[]>(
      'flattenedElementIds'
    )

    if (
      completeHierarchy &&
      !lifetime.disposed &&
      deps.uiContext.get('elementDataMap') === projected &&
      // The registry preserves the old array when the new order is value-equal.
      (publishedFlattenedIds === nextFlattenedIds ||
        publishedFlattenedIds === currentFlattenedIds)
    ) {
      lifetime.hierarchy = {
        map: projected,
        flattenedIds: publishedFlattenedIds,
        parents: parentIds,
        children: childrenByParent,
        subtreeSizes
      }
    }
  })
}

interface PendingUIContextSync {
  elementSelectionAndDerived: boolean
  dirtyPropertyKeys: Set<string>
  removedElementIds: Set<string>
  sceneTreeChanges: SceneTreeChange[]
}

const createPendingUIContextSync = (): PendingUIContextSync => ({
  elementSelectionAndDerived: false,
  dirtyPropertyKeys: new Set(),
  removedElementIds: new Set(),
  sceneTreeChanges: []
})

interface UIContextSyncLifetime {
  profile: PresetProfile
  liveComputedUI?: boolean
  computedProjection?: ReturnType<
    PresetDependencies['uiContext']['createComputedProjection']
  >
  disposed: boolean
  pending: PendingUIContextSync
  hierarchy?: ProjectedHierarchyPreparation
}

const createUIContextSyncLifetime = (
  profile: PresetProfile
): UIContextSyncLifetime => ({
  profile,
  disposed: false,
  pending: createPendingUIContextSync()
})

const resetPendingUIContextSync = (lifetime: UIContextSyncLifetime): void => {
  lifetime.pending = createPendingUIContextSync()
}

const hasPendingUIContextSync = (lifetime: UIContextSyncLifetime): boolean =>
  lifetime.pending.elementSelectionAndDerived ||
  lifetime.pending.dirtyPropertyKeys.size > 0 ||
  lifetime.pending.removedElementIds.size > 0 ||
  lifetime.pending.sceneTreeChanges.length > 0

const flushPendingUIContextSync = (
  lifetime: UIContextSyncLifetime,
  core: PresetCoreAPIs,
  deps: PresetDependencies
): void => {
  if (!hasPendingUIContextSync(lifetime)) {
    emitDiagnosticCounter('ui-context-transaction-flush-skip')

    return
  }

  const pending = lifetime.pending

  resetPendingUIContextSync(lifetime)

  measureBrowserDragPhase('ui-context:flush', () => {
    emitDiagnosticCounter('ui-context-transaction-flush')

    projectUIContextSceneTreeBatch(
      lifetime.profile === PresetProfiles['3D']
        ? pending.sceneTreeChanges.filter(updatesElementList)
        : pending.sceneTreeChanges,
      deps,
      lifetime
    )

    if (
      pending.removedElementIds.size > 0 &&
      syncSelectionOnElementRemovals(core, [...pending.removedElementIds], deps)
    ) {
      pending.elementSelectionAndDerived = true
    }

    if (pending.elementSelectionAndDerived) {
      emitDiagnosticCounter('ui-context-sync-element-selection-derived')
      syncElementSelectionAndDerived(core, deps, lifetime)
    }

    if (lifetime.computedProjection && !pending.elementSelectionAndDerived) {
      lifetime.computedProjection.apply(pending.sceneTreeChanges)
    }

    if (pending.dirtyPropertyKeys.size > 0) {
      emitDiagnosticCounter(
        'ui-context-recompute-property-key-count',
        pending.dirtyPropertyKeys.size
      )
      const selectedIds = getSelectedIds(core, SelectionChannels.ELEMENT)

      deps.uiContext.recomputeProperties(
        [...pending.dirtyPropertyKeys],
        buildSelectionContext(deps, selectedIds, lifetime.liveComputedUI)
      )
    }
  })
}

// Selection channel updates only affect selection-derived UI properties.
const updateUIContextElementSelection = (
  change: SelectionChange,
  core: PresetCoreAPIs,
  deps: PresetDependencies,
  lifetime: UIContextSyncLifetime
): void => {
  switch (change.action) {
    case SelectionActions.SELECT_ELEMENTS:
    case SelectionActions.DESELECT_ELEMENTS:
      syncElementSelectionAndDerived(core, deps, lifetime)
      break
  }
}

const updateVectorEditingSelection = (
  change: SelectionChange,
  core: PresetCoreAPIs,
  deps: PresetDependencies
): void => {
  switch (change.action) {
    case SelectionActions.SELECT_VECTOR_POINTS:
    case SelectionActions.DESELECT_VECTOR_POINTS:
      deps.uiContext.set(
        'vectorPointSelection',
        getSelectedIds(core, SelectionChannels.VECTOR_POINT)
      )
      break
    case SelectionActions.SELECT_VECTOR_SEGMENTS:
    case SelectionActions.DESELECT_VECTOR_SEGMENTS:
      deps.uiContext.set(
        'vectorSegmentSelection',
        getSelectedIds(core, SelectionChannels.VECTOR_SEGMENT)
      )
      break
  }
}

// Scene-tree channel updates affect list/map mirrors, and may trigger aggregate recompute.
const handleUIContextSceneTreeChange = (
  change: SceneTreeChange,
  core: PresetCoreAPIs,
  deps: PresetDependencies,
  lifetime: UIContextSyncLifetime
): void => {
  lifetime.pending.sceneTreeChanges.push(change)
  const updatedPropertyKeys = lifetime.computedProjection
    ? []
    : getMatchingPropertiesForSceneTreeChange(change, deps.uiContext.registry)

  updatedPropertyKeys.forEach((key) => {
    lifetime.pending.dirtyPropertyKeys.add(key)
  })

  let removedIds: readonly string[] = []

  if (change.action === SCENE_TREE_ACTIONS.REMOVE_ELEMENT) {
    removedIds = [(change as AddRemoveElementChange).data.id]
  } else if (change.action === SCENE_TREE_ACTIONS.REMOVE_ELEMENTS) {
    removedIds = (change as AddRemoveElementsChange).entries.map(
      ({ data }) => data.id
    )
  }

  removedIds.forEach((removedId) => {
    if (typeof removedId === 'string' && removedId.length > 0) {
      lifetime.pending.removedElementIds.add(removedId)
    }
  })
}

const applySelectionChangeToRuntime = (
  core: PresetCoreAPIs,
  change: SelectionChange
): void => {
  const selection = core.getSelection(change.selectionType)

  if (!selection) {
    return
  }

  selection.select(change.after, change.options)
  selection.cleanChanges()
}

const applySelectionIdsToRuntime = (
  core: PresetCoreAPIs,
  selectionType: SelectionChannel,
  after: string[],
  options?: EVENT_OPTIONS
) => {
  const selection = core.getSelection(selectionType)

  if (!selection) {
    return
  }

  selection.select(after, options)
  selection.cleanChanges()
}

const createSelectionChangeFromDirectEvent = (
  selectionType: SelectionChannel,
  action: string,
  eventName: string,
  payload: unknown,
  options?: EVENT_OPTIONS
): SelectionChange => {
  const raw = (payload ?? {}) as Partial<SelectionChange> & {
    after?: string[]
  }

  return {
    selectionType: raw.selectionType ?? selectionType,
    action: raw.action ?? action,
    eventName: raw.eventName ?? eventName,
    before: Array.isArray(raw.before) ? raw.before : [],
    after: Array.isArray(raw.after) ? raw.after : [],
    options: raw.options ?? options
  } as SelectionChange
}

interface RuntimeSubscription {
  unsubscribe(): void
}

export interface PresetDataChannelObserverOptions {
  readonly propertyProjection?: boolean
  readonly renderScene?: boolean
  readonly selection?: boolean
  readonly vectorEditing?: boolean
  readonly uiContext?: boolean
  readonly liveComputedUI?: boolean
  readonly profile?: PresetProfile
}

// Register preset default shared-channel observers for one preset lifetime.
export const registerDefaultDataChannelObservers = (
  core: PresetCoreAPIs,
  deps: PresetDependencies,
  onCleanupReady?: (dispose: () => void) => void,
  options: PresetDataChannelObserverOptions = {
    propertyProjection: true,
    renderScene: true,
    selection: true,
    vectorEditing: true,
    uiContext: true
  }
): (() => void) => {
  const { renderSceneTreeStore } = deps
  const propertyProjectionEnabled = options.propertyProjection === true
  const renderSceneEnabled = options.renderScene === true
  const selectionEnabled = options.selection === true
  const vectorEditingEnabled = options.vectorEditing === true
  const uiContextEnabled = options.uiContext === true
  const eventSubscriptions: RuntimeSubscription[] = []
  const registeredObserverNames: string[] = []
  const profile = options.profile ?? PresetProfiles['2D']
  const uiContextSyncLifetime = createUIContextSyncLifetime(profile)

  uiContextSyncLifetime.liveComputedUI =
    profile === PresetProfiles['2D'] && options.liveComputedUI === true
  if (uiContextEnabled && profile === PresetProfiles['3D']) {
    uiContextSyncLifetime.computedProjection = createSpatialUIProjection(deps)
  }

  let disposed = false

  const dispose = (): void => {
    if (disposed) {
      return
    }

    disposed = true
    const failures: unknown[] = []

    for (let index = registeredObserverNames.length - 1; index >= 0; index--) {
      const name = registeredObserverNames[index]

      try {
        core.unregisterDataChannelObserver(name)
        registeredObserverNames.splice(index, 1)
      } catch (error) {
        failures.push(error)
      }
    }

    for (let index = eventSubscriptions.length - 1; index >= 0; index--) {
      try {
        eventSubscriptions[index].unsubscribe()
        eventSubscriptions.splice(index, 1)
      } catch (error) {
        failures.push(error)
      }
    }

    if (renderSceneEnabled) {
      try {
        renderSceneTreeStore.clearProjection()
      } catch (error) {
        failures.push(error)
      }
    }

    uiContextSyncLifetime.computedProjection?.dispose()
    uiContextSyncLifetime.disposed = true
    uiContextSyncLifetime.hierarchy = undefined
    resetPendingUIContextSync(uiContextSyncLifetime)

    if (failures.length > 0) {
      throw failures[0]
    }
  }

  const cleanupReporter = createCleanupReporter(onCleanupReady, dispose)

  const registerObserver = <TChange>(
    registration: DataChannelObserverRegistration<TChange>
  ): void => {
    core.registerDataChannelObserver(registration)
    registeredObserverNames.push(registration.name)
    cleanupReporter.report()
  }

  const canonicalPropertyDataChannelObserver = defineDataChannelObserver({
    name: 'preset.sceneTree.props',
    channel: SharedDataChannelNames.PROPS,

    onBatch: (changes: readonly PropsChange[]) => {
      if (disposed) {
        return
      }

      const propertyIds: string[] = []
      const seenPropertyIds = new Set<string>()

      const appendPropertyId = (propertyId: string): void => {
        if (seenPropertyIds.has(propertyId)) {
          return
        }

        seenPropertyIds.add(propertyId)
        propertyIds.push(propertyId)
      }

      changes.forEach((change) => {
        if ('id' in change) {
          appendPropertyId(change.id)

          return
        }

        change.data.forEach(({ id }) => appendPropertyId(id))
      })

      if (propertyIds.length > 0) {
        deps.sceneTree.projectLocalComputedDataFromPropertyIds(propertyIds)
      }
    }
  })

  const uiContextSelectionDataChannelObserver = defineDataChannelObserver({
    name: 'preset.uiContext.selection',
    channel: SharedDataChannelNames.SELECTION,

    onChange: (change: SelectionChange) =>
      updateUIContextElementSelection(change, core, deps, uiContextSyncLifetime)
  })

  const vectorEditingSelectionDataChannelObserver = defineDataChannelObserver({
    name: 'preset.vectorEditing.selection',
    channel: SharedDataChannelNames.SELECTION,

    onChange: (change: SelectionChange) =>
      updateVectorEditingSelection(change, core, deps)
  })

  const selectionRuntimeDataChannelObserver = defineDataChannelObserver({
    name: 'preset.selection.runtime',
    channel: SharedDataChannelNames.SELECTION,

    onChange: (change: SelectionChange) =>
      applySelectionChangeToRuntime(core, change)
  })

  try {
    if (propertyProjectionEnabled) {
      registerObserver(canonicalPropertyDataChannelObserver)
    }

    const sceneReader = () => {
      if (profile === PresetProfiles['3D']) {
        const reader = createSpatialSceneReader(deps.sceneTree)

        eventSubscriptions.push(reader)

        return reader.read
      }

      return (events: readonly AllEvent[]) =>
        events.flatMap((event) => {
          if (event.type === EventTypes.SCENE_TREE_CHANGED) {
            const { projectionOwner, changes } = (
              event as SceneTreeChangedEvent
            ).payload

            return projectionOwner === deps.sceneTree.projectionOwner
              ? changes.filter(
                  (change) => !isLocalComputedSceneTreeChange(change)
                )
              : []
          }

          const computedEvent = toLocalComputedProjectionEvent(event)

          if (!computedEvent) {
            return []
          }

          const change = toLocalComputedSceneTreeChange(computedEvent)

          return change ? [change] : []
        })
    }

    if (renderSceneEnabled) {
      const localSceneChangesFromEvents = sceneReader()

      eventSubscriptions.push(
        subscribeToAppliedEventBatches((events) => {
          if (!disposed) {
            const changes = localSceneChangesFromEvents(events)

            if (
              profile === PresetProfiles['3D'] &&
              changes.length > 1 &&
              changes.every(
                (change) =>
                  change.action ===
                  SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH
              ) &&
              renderSceneTreeStore.tryUpdateFieldRows?.(
                changes as UpdateElementBatchChange[]
              )
            ) {
              emitDiagnosticCounter(
                'render-projection-outcome-applied',
                changes.length
              )
              emitDiagnosticCounter('render-projection-field-submission', 1)

              return
            }

            updateRenderSceneTreeBatch(changes, renderSceneTreeStore)
          }
        })
      )
      cleanupReporter.report()
    }

    if (uiContextEnabled) {
      const localSceneChangesFromEvents = sceneReader()
      const subscribe =
        profile === PresetProfiles['3D']
          ? subscribeToAppliedEventBatches
          : subscribeToEventBatches

      const live = uiContextSyncLifetime.liveComputedUI

      const apply = (changes: readonly SceneTreeChange[]) => {
        if (disposed || !changes.length) {
          return
        }

        for (const change of changes) {
          handleUIContextSceneTreeChange(
            change,
            core,
            deps,
            uiContextSyncLifetime
          )
        }

        flushPendingUIContextSync(uiContextSyncLifetime, core, deps)
      }

      if (live) {
        // Consume derived field updates on application. Canonical structure,
        // list metadata and selection keep their normal delivery boundary.
        eventSubscriptions.push(
          subscribeToAppliedEventBatches((events) => {
            const fields: SceneTreeChange[] = []

            for (const event of events) {
              const computed = toLocalComputedProjectionEvent(event)

              if (!computed) {
                continue
              }

              const change = toLocalComputedSceneTreeChange(computed)

              if (change) {
                fields.push(change)
              }
            }

            if (uiContextSyncLifetime.computedProjection) {
              uiContextSyncLifetime.computedProjection.apply(fields)
            } else {
              apply(fields)
            }
          })
        )
      }

      eventSubscriptions.push(
        subscribe((events) => {
          if (disposed) {
            return
          }

          if (!live) {
            apply(localSceneChangesFromEvents(events))

            return
          }

          // Keep committed list changes without replaying the gesture's fields.
          const remaining = events.filter((event) => {
            const computed = toLocalComputedProjectionEvent(event)

            if (!computed) {
              return true
            }

            const { payload } = computed

            if ('changes' in payload) {
              return payload.changes.some(({ key }) => isElementListKey(key))
            }

            if ('patch' in payload) {
              return Object.keys(payload.patch.values ?? {}).some(
                isElementListKey
              )
            }

            return isElementListKey(payload.key)
          })

          apply(localSceneChangesFromEvents(remaining))
        })
      )
      cleanupReporter.report()
    }

    if (renderSceneEnabled) {
      eventSubscriptions.push(
        subscribeToSynchronousEvent<FileLoadCompleteEvent>(
          EventTypes.FILE_LOAD_COMPLETE,
          (event) => {
            if (
              event.projectionOwner !== undefined &&
              event.projectionOwner !== deps.sceneTree.projectionOwner
            ) {
              return
            }

            renderSceneTreeStore.reload()
          }
        )
      )
      cleanupReporter.report()
    }

    if (uiContextEnabled || vectorEditingEnabled) {
      eventSubscriptions.push(
        subscribeToFileLoadComplete((event) => {
          if (
            event.projectionOwner !== undefined &&
            event.projectionOwner !== deps.sceneTree.projectionOwner
          ) {
            return
          }

          if (uiContextEnabled) {
            resetPendingUIContextSync(uiContextSyncLifetime)
            syncHierarchyUIContext(deps, uiContextSyncLifetime)
            syncElementSelectionAndDerived(core, deps, uiContextSyncLifetime)
          }

          if (vectorEditingEnabled) {
            syncVectorSelections(core, deps)
          }
        })
      )
      cleanupReporter.report()
    }

    // Undo/redo publishes selection events directly from transaction history.
    // Apply those payloads to runtime so selection state is restored correctly.
    if (selectionEnabled || uiContextEnabled) {
      eventSubscriptions.push(
        subscribeToSynchronousEvent<SelectElementsEvent>(
          EventTypes.SELECT_ELEMENTS,
          (event) => {
            const change = createSelectionChangeFromDirectEvent(
              SelectionChannels.ELEMENT,
              SelectionActions.SELECT_ELEMENTS,
              SelectionEventNames.SELECT_ELEMENTS,
              event.payload,
              event.options
            )

            if (selectionEnabled) {
              applySelectionIdsToRuntime(
                core,
                SelectionChannels.ELEMENT,
                change.after,
                change.options
              )

              // Replay events bypass shared channel observers. Mirror them to render.
              updateRenderSelection(change, deps.renderSelectionStore)
            }

            if (uiContextEnabled) {
              updateUIContextElementSelection(
                change,
                core,
                deps,
                uiContextSyncLifetime
              )
            }
          }
        )
      )
      cleanupReporter.report()
    }

    if (selectionEnabled || vectorEditingEnabled) {
      eventSubscriptions.push(
        subscribeToSynchronousEvent<SelectVectorPointsEvent>(
          EventTypes.SELECT_VECTOR_POINTS,
          (event) => {
            const change = createSelectionChangeFromDirectEvent(
              SelectionChannels.VECTOR_POINT,
              SelectionActions.SELECT_VECTOR_POINTS,
              SelectionEventNames.SELECT_VECTOR_POINTS,
              event.payload,
              event.options
            )

            if (selectionEnabled) {
              applySelectionIdsToRuntime(
                core,
                SelectionChannels.VECTOR_POINT,
                change.after,
                change.options
              )
              updateRenderSelection(change, deps.renderSelectionStore)
            }

            if (vectorEditingEnabled) {
              updateVectorEditingSelection(change, core, deps)
            }
          }
        )
      )
      cleanupReporter.report()
      eventSubscriptions.push(
        subscribeToSynchronousEvent<SelectVectorSegmentsEvent>(
          EventTypes.SELECT_VECTOR_SEGMENTS,
          (event) => {
            const change = createSelectionChangeFromDirectEvent(
              SelectionChannels.VECTOR_SEGMENT,
              SelectionActions.SELECT_VECTOR_SEGMENTS,
              SelectionEventNames.SELECT_VECTOR_SEGMENTS,
              event.payload,
              event.options
            )

            if (selectionEnabled) {
              applySelectionIdsToRuntime(
                core,
                SelectionChannels.VECTOR_SEGMENT,
                change.after,
                change.options
              )
              updateRenderSelection(change, deps.renderSelectionStore)
            }

            if (vectorEditingEnabled) {
              updateVectorEditingSelection(change, core, deps)
            }
          }
        )
      )
      cleanupReporter.report()
    }

    if (renderSceneEnabled) {
      renderSceneTreeStore.reload()
    }

    if (selectionEnabled) {
      registerObserver(selectionRuntimeDataChannelObserver)
      registerObserver(
        defineDataChannelObserver({
          name: 'preset.render.selection',
          channel: SharedDataChannelNames.SELECTION,

          onChange: (change: SelectionChange) =>
            updateRenderSelection(change, deps.renderSelectionStore)
        })
      )
    }

    if (uiContextEnabled) {
      registerObserver(uiContextSelectionDataChannelObserver)
      if (
        uiContextSyncLifetime.computedProjection ||
        uiContextSyncLifetime.liveComputedUI
      ) {
        syncElementSelectionAndDerived(core, deps, uiContextSyncLifetime)
      }
    }

    if (vectorEditingEnabled) {
      registerObserver(vectorEditingSelectionDataChannelObserver)
    }
  } catch (error) {
    if (!cleanupReporter.hasReported()) {
      dispose()
    }

    throw error
  }

  return dispose
}

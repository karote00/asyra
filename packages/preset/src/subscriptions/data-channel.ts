import {
  defineDataChannelObserver,
  type DataChannelObserverRegistration
} from '@asyra/core'
import {
  EventTypes,
  subscribeToSynchronousEvent,
  type SelectElementsEvent,
  type SelectVectorPointsEvent,
  type SelectVectorSegmentsEvent
} from '@asyra/reactive-events'
import { renderSceneTreeStore as defaultRenderSceneTree } from '@asyra/render'
import {
  type EVENT_OPTIONS,
  PROPS_ACTIONS,
  SCENE_TREE_ACTIONS,
  SharedDataChannelNames,
  type AddRemoveElementChange,
  type AddRemoveElementEntry,
  type AddRemoveElementsChange,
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
  type UpdateElementPatchChange
} from '@asyra/utils'
import type {
  FileLoadCompleteEvent,
  LocalSelectionChangedEvent,
  UpdateComputedDataBatchEvent,
  UpdateComputedDataEvent,
  UpdateComputedDataPatchEvent
} from '@asyra/reactive-events'
import {
  getTransactionReplayMode,
  getTransactionOwner,
  subscribeToAppliedEventBatches
} from '@asyra/reactive-events'
import { PresetProfiles } from '../constants.js'
import {
  invalidateSelectionOverlay,
  updateSelectionOverlay
} from '../render-layers/selection-overlay.js'
import { observePlanarSelection } from './planar-ui-source.js'
import { createSpatialUIProjection } from './spatial-ui-source.js'
import { createSpatialSceneReader as createAppliedSceneReader } from './spatial-scene-changes.js'
import type {
  PresetCoreAPIs,
  PresetDependencies,
  PresetProfile
} from '../types.js'
import { createCleanupReporter } from '../cleanup-reporter.js'
import {
  SelectionActions,
  SelectionChannels,
  SelectionEventNames,
  type SelectionChannel
} from '../selection/channels.js'
import { elementListChanges } from './element-list-changes.js'
import {
  syncHierarchyUIContext,
  type ProjectedHierarchyPreparation,
  projectUIContextSceneTreeBatch,
  isElementListKey
} from './hierarchy-projection.js'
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
      ...(event.options && { options: event.options }),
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
      ...(event.options && { options: event.options }),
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
    ...(event.options && { options: event.options }),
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
  change: Pick<LocalSelectionChangedEvent, 'action' | 'delta'>,
  renderSelectionStore: PresetDependencies['renderSelectionStore']
) => {
  switch (change.action) {
    case SelectionActions.SELECT_ELEMENTS:
    case SelectionActions.DESELECT_ELEMENTS:
      if (change.delta) {
        renderSelectionStore.updateSelection(
          SelectionChannels.ELEMENT,
          change.delta
        )
      } else {
        renderSelectionStore.updateSelection(SelectionChannels.ELEMENT)
      }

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

  return selection ? selection.getSelectedIds('snapshot') : new Set<string>()
}

const syncElementSelectionAndDerived = (
  core: PresetCoreAPIs,
  deps: PresetDependencies,
  lifetime: UIContextSyncLifetime,
  change?: Pick<LocalSelectionChangedEvent, 'delta' | 'action'>
) => {
  const selectedIds = getSelectedIds(core, SelectionChannels.ELEMENT)
  const delta = change?.delta

  // The local preview already delivered this exact membership. Scene refresh,
  // replay and other clients still bind their own inputs.
  const delivered = change && !delta && lifetime.preview === selectedIds

  lifetime.preview = delta?.current
  if (delivered) {
    return
  }

  const subject =
    delta && deps.uiContext.getSubject<Set<string>>('elementSelection')

  if (
    subject &&
    delta?.previous === subject.value &&
    delta.current === selectedIds
  ) {
    subject.next(selectedIds)
  } else {
    deps.uiContext.set('elementSelection', selectedIds)
  }

  lifetime.selectionUpdates?.select(selectedIds, delta)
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
interface PendingUIContextSync {
  elementSelectionAndDerived: boolean
  removedElementIds: Set<string>
  sceneTreeChanges: SceneTreeChange[]
}

const createPendingUIContextSync = (): PendingUIContextSync => ({
  elementSelectionAndDerived: false,
  removedElementIds: new Set(),
  sceneTreeChanges: []
})

interface UIContextSyncLifetime {
  profile: PresetProfile
  preview?: ReadonlySet<string>
  selectionUpdates?: ReturnType<
    PresetDependencies['uiContext']['observeSelection']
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
        ? elementListChanges(pending.sceneTreeChanges, isElementListKey)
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

    if (lifetime.selectionUpdates && !pending.elementSelectionAndDerived) {
      lifetime.selectionUpdates.apply(pending.sceneTreeChanges)
    }
  })
}

// Selection channel updates only affect selection-derived UI properties.
const updateUIContextElementSelection = (
  change: Pick<LocalSelectionChangedEvent, 'action' | 'delta'>,
  core: PresetCoreAPIs,
  deps: PresetDependencies,
  lifetime: UIContextSyncLifetime
): void => {
  switch (change.action) {
    case SelectionActions.SELECT_ELEMENTS:
    case SelectionActions.DESELECT_ELEMENTS:
      syncElementSelectionAndDerived(core, deps, lifetime, change)
      break
  }
}

const updateVectorEditingSelection = (
  change: Pick<SelectionChange, 'action'>,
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
  lifetime: UIContextSyncLifetime
): void => {
  lifetime.pending.sceneTreeChanges.push(change)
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

  if (uiContextEnabled) {
    uiContextSyncLifetime.selectionUpdates =
      profile === PresetProfiles['3D']
        ? createSpatialUIProjection(deps)
        : observePlanarSelection(deps)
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

    uiContextSyncLifetime.selectionUpdates?.dispose()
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

  // Scene Tree already applied ordinary fields from its own property manager.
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
        if (
          change.action === PROPS_ACTIONS.UPDATE_PROPERTY &&
          change.eventName === EventTypes.UPDATE_PROPERTY
        ) {
          return
        }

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

    // Share the adapted batch only within one applied dispatch.
    const appliedReader = () => {
      const reader = createAppliedSceneReader(deps.sceneTree)

      eventSubscriptions.push(reader)

      return reader.read
    }

    if (renderSceneEnabled) {
      const localSceneChangesFromEvents = appliedReader()

      eventSubscriptions.push(
        subscribeToAppliedEventBatches(
          (events) => {
            if (!disposed) {
              const numeric = deps.sceneTree.getAppliedFieldBatch?.(events)

              const changes =
                numeric?.rows ?? localSceneChangesFromEvents(events)

              if (
                changes.length > 1 &&
                (numeric ||
                  changes.every(
                    (change) =>
                      change.action ===
                      SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH
                  )) &&
                renderSceneTreeStore.tryUpdateFieldRows?.(
                  changes as UpdateElementBatchChange[]
                )
              ) {
                invalidateSelectionOverlay(core, changes, numeric)
                emitDiagnosticCounter(
                  'render-projection-outcome-applied',
                  changes.length
                )
                emitDiagnosticCounter('render-projection-field-submission', 1)

                return
              }

              if (changes.length) {
                invalidateSelectionOverlay(core, changes)
                updateRenderSceneTreeBatch(changes, renderSceneTreeStore)
              }
            }
          },
          { synchronous: true }
        )
      )
      cleanupReporter.report()
    }

    if (uiContextSyncLifetime.selectionUpdates) {
      const read = appliedReader()
      const updates = uiContextSyncLifetime.selectionUpdates
      // Unrelated editors may overlap. Only wait for an owner whose
      // accepted changes reached this subscription.
      const boundaries = new Map<
        ReturnType<typeof getTransactionOwner>,
        boolean
      >()

      eventSubscriptions.push(
        subscribeToSynchronousEvent(EventTypes.START_TRANSACTION, () => {
          boundaries.set(getTransactionOwner(), false)
        }),
        subscribeToAppliedEventBatches(
          (events) => {
            if (disposed) {
              return
            }

            const numeric = deps.sceneTree.getAppliedFieldBatch?.(events)

            const changes = numeric?.rows ?? read(events)

            if (!changes.length) {
              return
            }

            const owner = getTransactionOwner()

            if (boundaries.has(owner)) {
              boundaries.set(owner, true)
            }

            if (numeric || changes.every(isLocalComputedSceneTreeChange)) {
              const listChanges =
                numeric && !numeric.keys.some(isElementListKey)
                  ? []
                  : elementListChanges(changes, isElementListKey)

              if (listChanges.length) {
                projectUIContextSceneTreeBatch(
                  listChanges,
                  deps,
                  uiContextSyncLifetime
                )
              }

              const mode = getTransactionReplayMode()

              const replay = mode === 'undo' || mode === 'redo'

              if (numeric) {
                updates.invalidateUpdateBatch(numeric.rows, numeric.keys)
                if (!replay) {
                  updates.flush()
                }
              } else if (replay) {
                updates.invalidate(changes)
              } else {
                updates.apply(changes)
              }

              return
            }

            for (const change of changes) {
              handleUIContextSceneTreeChange(change, uiContextSyncLifetime)
            }

            if (
              !boundaries.has(owner) ||
              changes.some(
                (change) => change.options?.sharedDelivery === 'immediate'
              )
            ) {
              flushPendingUIContextSync(uiContextSyncLifetime, core, deps)
            }
          },
          { synchronous: true }
        ),
        subscribeToSynchronousEvent(EventTypes.END_TRANSACTION, () => {
          boundaries.delete(getTransactionOwner())
          if (![...boundaries.values()].some(Boolean)) {
            flushPendingUIContextSync(uiContextSyncLifetime, core, deps)
            updates.flush()
          }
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

            invalidateSelectionOverlay(core)
            renderSceneTreeStore.reload()
          }
        )
      )
      cleanupReporter.report()
    }

    if (selectionEnabled || uiContextEnabled || vectorEditingEnabled) {
      eventSubscriptions.push(
        subscribeToAppliedEventBatches(
          (events) => {
            if (deps.sceneTree.getAppliedFieldBatch?.(events)) {
              return
            }

            const localSelection = events[0] as
              LocalSelectionChangedEvent | undefined

            if (localSelection?.type === EventTypes.LOCAL_SELECTION_CHANGED) {
              if (
                localSelection.projectionOwner !==
                deps.sceneTree.projectionOwner
              ) {
                return
              }

              if (selectionEnabled) {
                if (
                  localSelection.delta &&
                  localSelection.action === SelectionActions.SELECT_ELEMENTS
                ) {
                  updateSelectionOverlay(core, localSelection.delta)
                }

                updateRenderSelection(localSelection, deps.renderSelectionStore)
              }

              if (uiContextEnabled) {
                updateUIContextElementSelection(
                  localSelection,
                  core,
                  deps,
                  uiContextSyncLifetime
                )
              }

              if (vectorEditingEnabled) {
                updateVectorEditingSelection(localSelection, core, deps)
              }

              return
            }

            const event = events.find(
              (item): item is FileLoadCompleteEvent =>
                item.type === EventTypes.FILE_LOAD_COMPLETE
            )

            if (!event) {
              return
            }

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
          },
          { synchronous: true }
        )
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
      invalidateSelectionOverlay(core)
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
      syncElementSelectionAndDerived(core, deps, uiContextSyncLifetime)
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

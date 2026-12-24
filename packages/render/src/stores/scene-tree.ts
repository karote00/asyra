import { RetainedFieldTargets } from './retained-field-targets.js'
import type { FieldUpdateBatch } from '../types/render-strategy.js'
import { resolveFieldRowUpdate } from './field-row-update.js'
import { applyComputedFieldChanges } from './computed-field-changes.js'
import type {
  AddRemoveElementEntry,
  ComputedDataPatchChange,
  ComputedDataRecordValue,
  DataTypes,
  ElementRawData,
  HierarchyMove,
  SceneTreeDataOwner,
  SubtreeChange,
  UpdateElementBatchChange,
  UpdateElementPropertyBindingsChange,
  WorkspaceRawData
} from '@asyra/utils'
import {
  EntityTypes,
  SCENE_TREE_ACTIONS,
  emitDiagnosticCounter,
  isRecord,
  measureBrowserDragPhase
} from '@asyra/utils'
import defaultSceneTree from '@asyra/scene-tree'
import { RenderElementData } from '../types.js'

import render from '../render.js'
import type { RenderLayerRegistration } from '../types/render-layer.js'

const DIRECT_RENDER_PROPERTY_KEYS = new Set(['x', 'y', 'rotation'])
const SCENE_TREE_PENDING_RENDER_LAYER = 'render-scene-tree-pending-updates'

interface ComputedDataMirrorEntry {
  /** Each admission uses a fresh identity containing only its diagnostic count. */
  lastAdmission?: { hits: number }
  rawDataSnapshot: Record<string, unknown>
  computedDataSnapshot: Record<string, DataTypes>
  renderDataSnapshot: RenderElementData
}

interface EffectiveTopLevelChange {
  key: string
  before: DataTypes
  after: DataTypes
}

interface TopLevelApplyResult {
  effectiveChanges: readonly EffectiveTopLevelChange[]
}

type ChildMembershipAction = 'add' | 'remove'

type RenderProjectionStatus = 'applied' | 'resynced' | 'removed' | 'failed'

interface RenderProjectionOutcome {
  status: RenderProjectionStatus
  elementId: string
}

const hasOwn = (record: object, key: PropertyKey) =>
  Object.prototype.hasOwnProperty.call(record, key)

const getEnumerableOwnKeys = (value: object): PropertyKey[] =>
  Reflect.ownKeys(value).filter((key) =>
    Object.prototype.propertyIsEnumerable.call(value, key)
  )

const isArrayIndexKey = (key: PropertyKey): key is string => {
  if (typeof key !== 'string' || key === '') {
    return false
  }

  const index = Number(key)

  return (
    Number.isInteger(index) &&
    index >= 0 &&
    index < 2 ** 32 - 1 &&
    String(index) === key
  )
}

const cloneArrayWithEnumerableProperties = <T>(
  value: T[],
  entries: T[] = value.slice()
): T[] => {
  const clone = entries

  getEnumerableOwnKeys(value).forEach((key) => {
    if (isArrayIndexKey(key)) {
      return
    }

    const descriptor = Object.getOwnPropertyDescriptor(value, key)

    if (descriptor) {
      Object.defineProperty(clone, key, descriptor)
    }
  })

  return clone
}

const setOwn = (record: object, key: PropertyKey, value: unknown): void => {
  Object.defineProperty(record, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true
  })
}

// Allocate writable slots independently of the first sample's value type.
// Object.assign streams enumerable fields (including symbols) directly into
// the writer. Only the plain record is retained by the renderer.
const fieldWriter: ProxyHandler<object> = {
  set(target, key, value) {
    if (!hasOwn(target, key)) {
      setOwn(target, key, undefined)
    }

    return Reflect.set(target, key, value)
  }
}

function retainFields(...sources: object[]): Record<string, DataTypes> {
  const fields: Record<string, DataTypes> = {}

  Object.assign(new Proxy(fields, fieldWriter), ...sources)

  return fields
}

const composeCompleteRenderData = (
  elementId: string,
  rawDataSnapshot: Record<string, unknown>,
  computedDataSnapshot: Record<string, DataTypes>
): RenderElementData | null => {
  const renderDataSnapshot = retainFields(rawDataSnapshot, computedDataSnapshot)

  if (
    renderDataSnapshot.id !== elementId ||
    typeof renderDataSnapshot.type !== 'string' ||
    renderDataSnapshot.type.length === 0 ||
    renderDataSnapshot.type === EntityTypes.WORKSPACE
  ) {
    return null
  }

  return renderDataSnapshot as unknown as RenderElementData
}

interface ComparedDataPairs {
  leftToRight: WeakMap<object, object>
  rightToLeft: WeakMap<object, object>
}

const rememberComparedPair = (
  left: object,
  right: object,
  comparedPairs: ComparedDataPairs
): 'new' | 'equal' | 'mismatch' => {
  const mappedRight = comparedPairs.leftToRight.get(left)
  const mappedLeft = comparedPairs.rightToLeft.get(right)

  if (mappedRight !== undefined || mappedLeft !== undefined) {
    return mappedRight === right && mappedLeft === left ? 'equal' : 'mismatch'
  }

  comparedPairs.leftToRight.set(left, right)
  comparedPairs.rightToLeft.set(right, left)

  return 'new'
}

// A differing enumerable scalar proves inequality even for cyclic records.
// Defer accessors and ambiguous key sets to the full graph comparison.
const differsByNumber = (left: unknown, right: unknown) => {
  if (!isRecord(left) || !isRecord(right) || left === right) {
    return false
  }

  for (const key of Object.keys(left)) {
    const a = Object.getOwnPropertyDescriptor(left, key)
    const b = Object.getOwnPropertyDescriptor(right, key)

    if (
      a?.enumerable &&
      b?.enumerable &&
      typeof a.value === 'number' &&
      typeof b.value === 'number' &&
      !Object.is(a.value, b.value)
    ) {
      return true
    }
  }

  return false
}

const isDataEqual = (
  left: unknown,
  right: unknown,
  comparedPairs?: ComparedDataPairs
): boolean => {
  if (Object.is(left, right)) {
    return true
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (
      !Array.isArray(left) ||
      !Array.isArray(right) ||
      left.length !== right.length
    ) {
      return false
    }

    // A differing numeric tuple member proves inequality without allocating a
    // cyclic graph comparison. Preserve non-enumerable array field semantics.
    for (let index = 0; index < left.length; index++) {
      if (
        ((typeof left[index] === 'number' &&
          typeof right[index] === 'number' &&
          !Object.is(left[index], right[index])) ||
          differsByNumber(left[index], right[index])) &&
        (Object.prototype.propertyIsEnumerable.call(left, index) ||
          Object.prototype.propertyIsEnumerable.call(right, index))
      ) {
        return false
      }
    }

    comparedPairs ??= { leftToRight: new WeakMap(), rightToLeft: new WeakMap() }
    const pairStatus = rememberComparedPair(left, right, comparedPairs)

    if (pairStatus !== 'new') {
      return pairStatus === 'equal'
    }

    const leftKeys = getEnumerableOwnKeys(left)
    const rightKeys = getEnumerableOwnKeys(right)

    if (leftKeys.length !== rightKeys.length) {
      return false
    }

    const leftRecord = left as unknown as Record<PropertyKey, unknown>
    const rightRecord = right as unknown as Record<PropertyKey, unknown>

    return leftKeys.every(
      (key) =>
        hasOwn(rightRecord, key) &&
        isDataEqual(leftRecord[key], rightRecord[key], comparedPairs)
    )
  }

  if (!isRecord(left) || !isRecord(right)) {
    return false
  }

  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)

  if (leftKeys.length !== rightKeys.length) {
    return false
  }

  comparedPairs ??= { leftToRight: new WeakMap(), rightToLeft: new WeakMap() }
  const pairStatus = rememberComparedPair(left, right, comparedPairs)

  if (pairStatus !== 'new') {
    return pairStatus === 'equal'
  }

  return leftKeys.every(
    (key) =>
      hasOwn(right, key) && isDataEqual(left[key], right[key], comparedPairs)
  )
}

class ComputedDataMirror {
  constructor(private readonly sceneTree: typeof defaultSceneTree) {}

  private entries = new Map<string, ComputedDataMirrorEntry>()

  // Only retain the resolved order. Changes, field ownership and strategy
  // availability remain live admission checks on every submission.
  private ordered?: {
    ids: string[]
    entries: ComputedDataMirrorEntry[]
    batchOrder?: object
    accepted: Map<string, object>
    inverse?: ComputedDataMirrorEntry[]
    targets?: RetainedFieldTargets
  }

  orderedEntries(rows: readonly { id: string }[], fields?: FieldUpdateBatch) {
    const previous = this.ordered

    if (!previous || rows.length !== previous.ids.length) {
      return
    }

    if (previous.batchOrder && fields) {
      if (previous.batchOrder === fields.order) {
        return previous.entries
      }

      if (previous.batchOrder === fields.inverseOrder) {
        return (previous.inverse ??= previous.entries.slice().reverse())
      }
    }

    const last = rows.length - 1
    const reverse = rows.length > 0 && previous.ids[0] !== rows[0].id

    for (let i = 0; i < rows.length; i++) {
      if (previous.ids[reverse ? last - i : i] !== rows[i].id) {
        return
      }
    }

    // A reversal is a new submission order. Never mutate the retained order
    // or reuse its field admission, even if every element is still present.
    if (!reverse) {
      return previous.entries
    }

    const reversed = previous.entries.slice().reverse()

    this.rememberOrder(rows, reversed, fields?.order)

    return reversed
  }

  hasInverse(
    entries: ComputedDataMirrorEntry[],
    opposite: ComputedDataMirrorEntry[]
  ) {
    return (
      !!this.ordered &&
      ((this.ordered.entries === entries &&
        this.ordered.inverse === opposite) ||
        (this.ordered.entries === opposite && this.ordered.inverse === entries))
    )
  }

  rememberOrder(
    rows: readonly { id: string }[],
    entries: ComputedDataMirrorEntry[],
    batchOrder?: object
  ) {
    this.ordered = {
      ids: rows.map((row) => row.id),
      accepted: new Map(),
      entries,
      batchOrder
    }
  }

  writeSample(entries: ComputedDataMirrorEntry[], sample: FieldUpdateBatch) {
    const order = this.ordered

    if (order && (entries === order.entries || entries === order.inverse)) {
      order.targets ??= new RetainedFieldTargets(order.entries)
      order.targets.write(sample, entries === order.inverse)

      return
    }

    // A synchronous renderer may have replaced the order during submission.
    new RetainedFieldTargets(entries).write(sample, false)
  }

  // Entry replacement retires the whole order. Ordinary writes can also
  // change a value in place, so those retire its delivery evidence.
  get acceptedFields() {
    return this.ordered?.accepted
  }

  private childIdsBySnapshot = new WeakMap<unknown[], Set<string>>()

  clear() {
    const clearedEntryCount = this.entries.size

    this.ordered = undefined
    this.entries.clear()

    return clearedEntryCount
  }

  get size() {
    return this.entries.size
  }

  get elementIds() {
    return [...this.entries.keys()]
  }

  private getChildIdSet(children: unknown[]): Set<string> | null {
    const cached = this.childIdsBySnapshot.get(children)

    if (cached) {
      emitDiagnosticCounter('computed-mirror-child-id-cache-hit')

      return cached
    }

    const childIds = new Set<string>()

    for (const candidate of children) {
      if (typeof candidate !== 'string' || childIds.has(candidate)) {
        return null
      }

      childIds.add(candidate)
    }

    this.childIdsBySnapshot.set(children, childIds)
    emitDiagnosticCounter('computed-mirror-child-id-cache-miss')

    return childIds
  }

  delete(elementId: string) {
    this.ordered = undefined
    this.entries.delete(elementId)
    emitDiagnosticCounter('computed-mirror-invalidate')
  }

  private installSeed(
    elementId: string,
    rawData: unknown,
    computedData: unknown,
    reason: 'reload' | 'add' | 'resync' | 'hierarchy'
  ): ComputedDataMirrorEntry {
    if (!isRecord(rawData) || !isRecord(computedData)) {
      throw new Error('Render snapshot parts must be records')
    }

    const rawDataSnapshot = { ...rawData }
    const computedDataSnapshot = retainFields(computedData)
    const renderDataSnapshot = composeCompleteRenderData(
      elementId,
      rawDataSnapshot,
      computedDataSnapshot
    )

    if (!renderDataSnapshot) {
      throw new Error('Render snapshot identity is incomplete')
    }

    const entry = {
      rawDataSnapshot,
      computedDataSnapshot,
      renderDataSnapshot
    }

    this.ordered = undefined
    this.entries.set(elementId, entry)
    emitDiagnosticCounter('computed-mirror-seed')
    emitDiagnosticCounter(`computed-mirror-seed-${reason}`)

    return entry
  }

  seed(
    elementId: string,
    reason: 'reload' | 'add' | 'resync' | 'hierarchy'
  ): ComputedDataMirrorEntry | null {
    const element = this.sceneTree.getElementById(elementId)

    if (!element) {
      this.delete(elementId)

      return null
    }

    try {
      const { rawData, computedData } = measureBrowserDragPhase(
        'render-scene-tree:mirror-seed',
        () => ({
          rawData: element.save() as unknown,
          computedData: element.getAllComputedData() as unknown
        })
      )

      return this.installSeed(elementId, rawData, computedData, reason)
    } catch (error) {
      this.delete(elementId)
      emitDiagnosticCounter('computed-mirror-seed-failed')
      throw error
    }
  }

  seedFromRawData(
    elementId: string,
    rawData: ElementRawData
  ): ComputedDataMirrorEntry | null {
    const element = this.sceneTree.getElementById(elementId)

    if (!element) {
      this.delete(elementId)

      return null
    }

    try {
      return this.installSeed(
        elementId,
        rawData,
        element.getAllComputedData() as unknown,
        'add'
      )
    } catch (error) {
      this.delete(elementId)
      emitDiagnosticCounter('computed-mirror-seed-failed')
      throw error
    }
  }

  get(
    elementId: string,
    batch?: { hits: number }
  ): ComputedDataMirrorEntry | null {
    const entry = this.entries.get(elementId)

    if (entry) {
      if (batch) {
        batch.hits++
      } else {
        emitDiagnosticCounter('computed-mirror-hit')
      }

      return entry
    }

    emitDiagnosticCounter('computed-mirror-cache-miss')

    return null
  }

  matchesElementParent(elementId: string, parentId: string): boolean {
    return this.entries.get(elementId)?.rawDataSnapshot.parentId === parentId
  }

  matchesParentChild(
    parentId: string,
    childId: string,
    index: number
  ): boolean {
    const children = this.entries.get(parentId)?.rawDataSnapshot.children

    return Array.isArray(children) && children[index] === childId
  }

  private installSnapshot(
    elementId: string,
    rawDataSnapshot: Record<string, unknown>,
    computedDataSnapshot: Record<string, DataTypes>
  ): boolean {
    const renderDataSnapshot = composeCompleteRenderData(
      elementId,
      rawDataSnapshot,
      computedDataSnapshot
    )

    if (!renderDataSnapshot) {
      return false
    }

    const nextEntry: ComputedDataMirrorEntry = {
      rawDataSnapshot,
      computedDataSnapshot,
      renderDataSnapshot
    }

    this.ordered = undefined
    this.entries.set(elementId, nextEntry)

    return true
  }

  applyTopLevelChange(
    elementId: string,
    owner: SceneTreeDataOwner,
    key: string,
    before: DataTypes,
    after: DataTypes
  ): TopLevelApplyResult | null {
    const entry = this.get(elementId)

    if (!entry) {
      return null
    }

    this.acceptedFields?.clear()
    const result = applyComputedFieldChanges(
      elementId,
      entry,
      [{ owner, key, before, after }],
      isDataEqual
    )

    if (result) {
      emitDiagnosticCounter('computed-mirror-staged-change-count')
    }

    return result
  }

  applyTopLevelChanges(
    elementId: string,
    entry: ComputedDataMirrorEntry,
    changes: {
      owner: SceneTreeDataOwner
      key: string
      before: DataTypes
      after: DataTypes
    }[],
    distinctKeys: boolean
  ): TopLevelApplyResult | null {
    this.acceptedFields?.clear()
    const result = applyComputedFieldChanges(
      elementId,
      entry,
      changes,
      isDataEqual,
      distinctKeys
    )

    if (result) {
      emitDiagnosticCounter(
        'computed-mirror-staged-change-count',
        changes.length
      )
      emitDiagnosticCounter('computed-mirror-batch-apply-count')
    }

    return result
  }

  applyComputedPatch(elementId: string, patch: ComputedDataPatchChange) {
    const entry = this.get(elementId)

    if (!entry) {
      return false
    }

    const computedDataSnapshot = retainFields(entry.computedDataSnapshot)
    let changeCount = 0

    for (const [key, change] of Object.entries(patch.values ?? {})) {
      if (
        !hasOwn(computedDataSnapshot, key) ||
        !isDataEqual(computedDataSnapshot[key], change.before)
      ) {
        return false
      }

      setOwn(computedDataSnapshot, key, change.after)
      changeCount += 1
    }

    for (const [key, recordPatch] of Object.entries(patch.records ?? {})) {
      const currentRecord = computedDataSnapshot[key]

      if (!hasOwn(computedDataSnapshot, key) || !isRecord(currentRecord)) {
        return false
      }

      let nextRecord = {
        ...currentRecord
      } as Record<string, ComputedDataRecordValue>

      for (const [recordId, change] of Object.entries(recordPatch.set ?? {})) {
        const recordExists = hasOwn(nextRecord, recordId)
        const hasOwnBefore = Object.prototype.hasOwnProperty.call(
          change,
          'before'
        )

        if (
          (hasOwnBefore &&
            (!recordExists ||
              !isDataEqual(nextRecord[recordId], change.before))) ||
          (!hasOwnBefore && recordExists)
        ) {
          return false
        }

        setOwn(nextRecord, recordId, change.after)
        changeCount += 1
      }

      for (const [recordId, change] of Object.entries(
        recordPatch.remove ?? {}
      )) {
        if (
          !hasOwn(nextRecord, recordId) ||
          !isDataEqual(nextRecord[recordId], change.before)
        ) {
          return false
        }

        const { [recordId]: _removed, ...retainedRecord } = nextRecord

        nextRecord = retainedRecord
        changeCount += 1
      }

      setOwn(computedDataSnapshot, key, nextRecord)
    }

    if (
      !this.installSnapshot(
        elementId,
        entry.rawDataSnapshot,
        computedDataSnapshot
      )
    ) {
      return false
    }

    emitDiagnosticCounter('computed-mirror-staged-change-count', changeCount)
    emitDiagnosticCounter('computed-mirror-patch-apply-count')

    return true
  }

  applyChildMembershipChange(
    elementId: string,
    childId: string,
    index: number | undefined,
    action: ChildMembershipAction
  ): TopLevelApplyResult | null {
    const entry = this.get(elementId)
    const currentChildren = entry?.rawDataSnapshot.children

    if (
      !entry ||
      !Array.isArray(currentChildren) ||
      index === undefined ||
      !Number.isInteger(index) ||
      index < 0
    ) {
      return null
    }

    const nextChildren = cloneArrayWithEnumerableProperties(currentChildren)

    if (action === 'add') {
      if (index > currentChildren.length || currentChildren.includes(childId)) {
        return null
      }

      nextChildren.splice(index, 0, childId)
    } else {
      if (
        index >= currentChildren.length ||
        currentChildren[index] !== childId
      ) {
        return null
      }

      nextChildren.splice(index, 1)
    }

    return this.applyTopLevelChange(
      elementId,
      'raw',
      'children',
      currentChildren,
      nextChildren
    )
  }

  applyChildAdditionBatch(
    elementId: string,
    additions: readonly AddRemoveElementEntry[]
  ): TopLevelApplyResult | null {
    const entry = this.get(elementId)
    const currentChildren = entry?.rawDataSnapshot.children

    if (!entry || !Array.isArray(currentChildren) || additions.length === 0) {
      return null
    }

    const currentChildIdSet = this.getChildIdSet(currentChildren)

    if (!currentChildIdSet) {
      return null
    }

    const insertedIds = new Set<string>()
    const insertionByFinalIndex = new Map<number, string>()
    const finalLength = currentChildren.length + additions.length
    const appendIds = new Array<string>(additions.length)
    let appendCount = 0

    for (const { data, index } of additions) {
      const childId = data.id

      if (
        typeof childId !== 'string' ||
        childId.length === 0 ||
        insertedIds.has(childId) ||
        currentChildIdSet.has(childId) ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= finalLength ||
        insertionByFinalIndex.has(index)
      ) {
        return null
      }

      insertedIds.add(childId)
      insertionByFinalIndex.set(index, childId)
      const appendIndex = index - currentChildren.length

      if (appendIndex >= 0 && appendIndex < additions.length) {
        appendIds[appendIndex] = childId
        appendCount += 1
      }
    }

    let finalChildren: string[]

    if (appendCount === additions.length) {
      finalChildren = currentChildren.concat(appendIds) as string[]
      emitDiagnosticCounter('computed-mirror-child-add-batch-append')
    } else {
      let currentIndex = 0

      finalChildren = []
      for (let index = 0; index < finalLength; index += 1) {
        const insertedId = insertionByFinalIndex.get(index)

        if (insertedId) {
          finalChildren.push(insertedId)
          continue
        }

        const retainedId = currentChildren[currentIndex]

        if (retainedId === undefined) {
          return null
        }

        finalChildren.push(retainedId)
        currentIndex += 1
      }

      if (currentIndex !== currentChildren.length) {
        return null
      }
    }

    const rawDataSnapshot = { ...entry.rawDataSnapshot }

    setOwn(rawDataSnapshot, 'children', finalChildren)
    if (
      !this.installSnapshot(
        elementId,
        rawDataSnapshot,
        entry.computedDataSnapshot
      )
    ) {
      return null
    }

    this.childIdsBySnapshot.delete(currentChildren)
    insertedIds.forEach((childId) => currentChildIdSet.add(childId))
    this.childIdsBySnapshot.set(finalChildren, currentChildIdSet)
    emitDiagnosticCounter('computed-mirror-staged-change-count')
    emitDiagnosticCounter('computed-mirror-child-add-batch-apply')

    return {
      effectiveChanges: hasOwn(entry.computedDataSnapshot, 'children')
        ? []
        : [
            {
              key: 'children',
              before: currentChildren,
              after: finalChildren
            }
          ]
    }
  }

  applyChildRemovalBatch(
    elementId: string,
    removals: readonly AddRemoveElementEntry[]
  ): TopLevelApplyResult | null {
    const entry = this.get(elementId)
    const currentChildren = entry?.rawDataSnapshot.children

    if (
      !entry ||
      !Array.isArray(currentChildren) ||
      removals.length === 0 ||
      currentChildren.some((candidate) => typeof candidate !== 'string')
    ) {
      return null
    }

    const removalIndexes = new Set<number>()
    const removalIds = new Set<string>()

    for (const { data, index } of removals) {
      if (
        typeof data.id !== 'string' ||
        data.id.length === 0 ||
        removalIds.has(data.id) ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= currentChildren.length ||
        currentChildren[index] !== data.id
      ) {
        return null
      }

      removalIds.add(data.id)
      removalIndexes.add(index)
    }

    const retainedChildren = currentChildren.filter(
      (_childId, index) => !removalIndexes.has(index)
    ) as string[]
    const nextChildren = cloneArrayWithEnumerableProperties(
      currentChildren,
      retainedChildren
    )
    const applyResult = this.applyTopLevelChange(
      elementId,
      'raw',
      'children',
      currentChildren,
      nextChildren
    )

    if (applyResult) {
      emitDiagnosticCounter('computed-mirror-child-remove-batch-apply')
    }

    return applyResult
  }

  queueStrategyUpdates(type: string, pending: Set<string>) {
    this.entries.forEach((entry, id) => {
      if (entry.renderDataSnapshot.type === type) {
        pending.add(id)
      }
    })
  }

  composeRenderData(elementId: string): RenderElementData | null {
    const entry = this.get(elementId)

    if (!entry) {
      return null
    }

    return entry.renderDataSnapshot
  }
}

class RenderSceneTree {
  private computedDataMirror: ComputedDataMirror

  private projectedElementIds = new Set<string>()

  private pendingElementUpdates = new Set<string>()

  private pendingFrameFlush = false

  private pendingFlush = false

  private frameAlignedFlush = false

  private flushingPendingChanges = false

  private runtimeGeneration = 0

  private readonly layer: ProjectionLayer

  constructor(
    private readonly renderer = render,
    private readonly sceneTree = defaultSceneTree
  ) {
    this.computedDataMirror = new ComputedDataMirror(sceneTree)
    this.layer = layerFor(renderer)
    this.frameAlignedFlush = installPendingRenderLayer(
      this,
      this.renderer,
      this.layer
    )
  }

  invalidateStrategy(type: string) {
    this.computedDataMirror.queueStrategyUpdates(
      type,
      this.pendingElementUpdates
    )
    this.scheduleFlush()
  }

  private isDirectRenderProperty(
    elementId: string,
    key: string,
    entry?: ComputedDataMirrorEntry
  ): boolean {
    if (key === 'visible' || DIRECT_RENDER_PROPERTY_KEYS.has(key)) {
      return true
    }

    const type = (entry ?? this.computedDataMirror.get(elementId))
      ?.renderDataSnapshot.type

    return (
      typeof type === 'string' &&
      this.renderer.strategies.supportsDirectProperty(type, key)
    )
  }

  private getCanonicalReloadEntries(
    currentWorkspaceData: WorkspaceRawData,
    seededEntries: Map<string, ComputedDataMirrorEntry>
  ): { elementId: string; siblingIndex?: number }[] {
    const visitedElementIds = new Set<string>()
    const entries: { elementId: string; siblingIndex?: number }[] = []

    const visitHierarchy = (
      roots: { elementId: string; siblingIndex?: number }[]
    ) => {
      const pending = [...roots].reverse()

      while (pending.length > 0) {
        const entry = pending.pop()

        if (!entry || visitedElementIds.has(entry.elementId)) {
          continue
        }

        const seededEntry = seededEntries.get(entry.elementId)

        if (!seededEntry) {
          continue
        }

        visitedElementIds.add(entry.elementId)
        entries.push(entry)
        const children = seededEntry.rawDataSnapshot.children

        if (Array.isArray(children)) {
          for (let index = children.length - 1; index >= 0; index -= 1) {
            const childId = children[index]

            if (typeof childId === 'string') {
              pending.push({ elementId: childId, siblingIndex: index })
            }
          }
        }
      }
    }

    if (Array.isArray(currentWorkspaceData.children)) {
      visitHierarchy(
        currentWorkspaceData.children.flatMap((elementId, index) =>
          typeof elementId === 'string'
            ? [{ elementId, siblingIndex: index }]
            : []
        )
      )
    }

    seededEntries.forEach((_entry, elementId) => {
      if (!visitedElementIds.has(elementId)) {
        visitHierarchy([{ elementId }])
      }
    })

    return entries
  }

  reload() {
    this.clearProjection()
    if (!this.sceneTree.currentWorkspace) {
      return
    }

    const currentWorkspaceData =
      this.sceneTree.currentWorkspace.save() as WorkspaceRawData

    // Create root render node
    this.renderer.switchWorkspace({
      label: currentWorkspaceData.id,
      x: 0,
      y: 0
    })

    // Rebuild parents before children and siblings in canonical hierarchy order.
    try {
      const seededEntries = new Map<string, ComputedDataMirrorEntry>()

      this.sceneTree.getAllElements().forEach((element) => {
        const elementId = element.get('id')

        if (element.get('type') === EntityTypes.WORKSPACE) {
          return
        }

        const entry = this.computedDataMirror.seed(elementId, 'reload')

        if (entry) {
          seededEntries.set(elementId, entry)
        }
      })

      this.getCanonicalReloadEntries(
        currentWorkspaceData,
        seededEntries
      ).forEach(({ elementId, siblingIndex }) => {
        const renderElementData =
          seededEntries.get(elementId)?.renderDataSnapshot

        if (renderElementData) {
          this.addElement(renderElementData, siblingIndex)
        }
      })
    } catch (error) {
      emitDiagnosticCounter('computed-mirror-reload-seed-failed')
      this.clearProjection()
      throw error
    }
  }

  private _getRenderData(id: string) {
    return this.computedDataMirror.composeRenderData(id)
  }

  private projectionOutcome(
    elementId: string,
    status: RenderProjectionStatus
  ): RenderProjectionOutcome {
    return { status, elementId }
  }

  private releaseProjectedElement(elementId: string) {
    this.projectedElementIds.add(elementId)
    this.renderer.removeElement(elementId)
    this.projectedElementIds.delete(elementId)
  }

  private resyncElement(elementId: string): RenderProjectionOutcome {
    emitDiagnosticCounter('computed-mirror-projection-mismatch')
    this.pendingElementUpdates.delete(elementId)
    this.computedDataMirror.delete(elementId)

    let entry: ComputedDataMirrorEntry | null

    try {
      entry = this.computedDataMirror.seed(elementId, 'resync')
    } catch {
      emitDiagnosticCounter('computed-mirror-resync-failed')
      this.releaseProjectedElement(elementId)
      this.computedDataMirror.delete(elementId)

      return this.projectionOutcome(elementId, 'failed')
    }

    if (!entry) {
      emitDiagnosticCounter('computed-mirror-resync-removed')
      this.releaseProjectedElement(elementId)

      return this.projectionOutcome(elementId, 'removed')
    }

    try {
      this.addElement(entry.renderDataSnapshot)
    } catch {
      emitDiagnosticCounter('computed-mirror-resync-failed')
      this.releaseProjectedElement(elementId)
      this.computedDataMirror.delete(elementId)

      return this.projectionOutcome(elementId, 'failed')
    }

    emitDiagnosticCounter('computed-mirror-resync-success')

    return this.projectionOutcome(elementId, 'resynced')
  }

  private projectAddedElement(
    id: string,
    index?: number
  ): RenderProjectionOutcome {
    let entry: ComputedDataMirrorEntry | null

    try {
      entry = this.computedDataMirror.seed(id, 'add')
    } catch {
      this.pendingElementUpdates.delete(id)
      emitDiagnosticCounter('computed-mirror-add-seed-failed')
      this.releaseProjectedElement(id)
      this.computedDataMirror.delete(id)

      return this.projectionOutcome(id, 'failed')
    }

    if (!entry) {
      this.pendingElementUpdates.delete(id)
      this.releaseProjectedElement(id)

      return this.projectionOutcome(id, 'removed')
    }

    try {
      this.addElement(entry.renderDataSnapshot, index)

      return this.projectionOutcome(id, 'applied')
    } catch {
      this.pendingElementUpdates.delete(id)
      emitDiagnosticCounter('computed-mirror-add-seed-failed')
      this.releaseProjectedElement(id)
      this.computedDataMirror.delete(id)

      return this.projectionOutcome(id, 'failed')
    }
  }

  private projectAddedElementFromRawData(
    data: ElementRawData,
    index: number
  ): RenderProjectionOutcome {
    const { id } = data
    let entry: ComputedDataMirrorEntry | null

    try {
      entry = this.computedDataMirror.seedFromRawData(id, data)
    } catch {
      this.pendingElementUpdates.delete(id)
      emitDiagnosticCounter('computed-mirror-add-seed-failed')
      this.releaseProjectedElement(id)
      this.computedDataMirror.delete(id)

      return this.projectionOutcome(id, 'failed')
    }

    if (!entry) {
      this.pendingElementUpdates.delete(id)
      this.releaseProjectedElement(id)

      return this.projectionOutcome(id, 'removed')
    }

    try {
      this.addElement(entry.renderDataSnapshot, index)

      return this.projectionOutcome(id, 'applied')
    } catch {
      this.pendingElementUpdates.delete(id)
      emitDiagnosticCounter('computed-mirror-add-seed-failed')
      this.releaseProjectedElement(id)
      this.computedDataMirror.delete(id)

      return this.projectionOutcome(id, 'failed')
    }
  }

  private failProjectedAddition(elementId: string): RenderProjectionOutcome {
    this.pendingElementUpdates.delete(elementId)
    this.releaseProjectedElement(elementId)
    this.computedDataMirror.delete(elementId)

    return this.projectionOutcome(elementId, 'failed')
  }

  private synchronizeAddedElement(
    outcome: RenderProjectionOutcome,
    parentId?: string,
    index?: number
  ): RenderProjectionOutcome {
    if (outcome.status !== 'applied') {
      return outcome
    }

    const parentOutcome = this.synchronizeParentMembership(
      parentId,
      outcome.elementId,
      index,
      'add'
    )

    if (
      parentOutcome?.status !== 'failed' &&
      parentOutcome?.status !== 'removed'
    ) {
      return outcome
    }

    this.pendingElementUpdates.delete(outcome.elementId)
    this.releaseProjectedElement(outcome.elementId)
    this.computedDataMirror.delete(outcome.elementId)

    return this.projectionOutcome(outcome.elementId, 'failed')
  }

  addElementById(id: string, parentId?: string, index?: number) {
    return this.synchronizeAddedElement(
      this.projectAddedElement(id, index),
      parentId,
      index
    )
  }

  addElements(
    entries: readonly AddRemoveElementEntry[]
  ): readonly RenderProjectionOutcome[] {
    if (entries.length === 0) {
      return []
    }

    const elementIds = entries.map(({ data }) => data.id)

    if (
      new Set(elementIds).size !== elementIds.length ||
      entries.some(
        ({ data, parentId, index }) =>
          typeof data.id !== 'string' ||
          data.id.length === 0 ||
          data.parentId !== parentId ||
          typeof parentId !== 'string' ||
          parentId.length === 0 ||
          !Number.isInteger(index) ||
          index < 0
      )
    ) {
      return entries.map(({ data }) =>
        this.projectionOutcome(data.id, 'failed')
      )
    }

    const indexedEntriesByParent = new Map<
      string,
      { entry: AddRemoveElementEntry; inputIndex: number }[]
    >()

    entries.forEach((entry, inputIndex) => {
      const parentEntries = indexedEntriesByParent.get(entry.parentId) ?? []

      parentEntries.push({ entry, inputIndex })
      indexedEntriesByParent.set(entry.parentId, parentEntries)
    })

    const outcomes = entries.map(({ data }) =>
      this.projectionOutcome(data.id, 'failed')
    )

    indexedEntriesByParent.forEach((indexedEntries, parentId) => {
      if (!this.sceneTree.getElementById(parentId)) {
        return
      }

      const sortedEntries = [...indexedEntries].sort(
        (left, right) => left.entry.index - right.entry.index
      )

      sortedEntries.forEach(({ entry, inputIndex }) => {
        outcomes[inputIndex] = this.projectAddedElementFromRawData(
          entry.data,
          entry.index
        )
      })

      const hasProjectionFailure = sortedEntries.some(
        ({ inputIndex }) => outcomes[inputIndex]?.status !== 'applied'
      )
      const parentOutcome = hasProjectionFailure
        ? this.projectionOutcome(parentId, 'failed')
        : this.synchronizeParentMembershipBatch(
            parentId,
            sortedEntries.map(({ entry }) => entry)
          )

      if (
        parentOutcome?.status !== 'failed' &&
        parentOutcome?.status !== 'removed'
      ) {
        return
      }

      sortedEntries.forEach(({ entry, inputIndex }) => {
        if (outcomes[inputIndex]?.status === 'applied') {
          outcomes[inputIndex] = this.failProjectedAddition(entry.data.id)
        }
      })
    })

    return outcomes
  }

  addElement(data: RenderElementData, siblingIndex?: number) {
    this.projectedElementIds.add(data.id)
    const element =
      siblingIndex === undefined
        ? this.renderer.addElement(data)
        : this.renderer.addElement(data, siblingIndex)

    if (!element) {
      throw new Error(`Render failed to rebuild element ${data.id}`)
    }

    return element
  }

  removeElement(data: ElementRawData, parentId?: string, index?: number) {
    this.pendingElementUpdates.delete(data.id)
    this.projectedElementIds.add(data.id)
    this.renderer.removeElement(data.id, parentId)
    this.projectedElementIds.delete(data.id)
    this.computedDataMirror.delete(data.id)
    const parentOutcome = this.synchronizeParentMembership(
      parentId,
      data.id,
      index,
      'remove'
    )

    return parentOutcome?.status === 'failed'
      ? this.projectionOutcome(data.id, 'failed')
      : this.projectionOutcome(data.id, 'removed')
  }

  removeElements(
    entries: readonly AddRemoveElementEntry[]
  ): readonly RenderProjectionOutcome[] {
    if (entries.length === 0) {
      return []
    }

    const elementIds = entries.map(({ data }) => data.id)

    if (
      new Set(elementIds).size !== elementIds.length ||
      entries.some(
        ({ data, parentId, index }) =>
          typeof data.id !== 'string' ||
          data.id.length === 0 ||
          data.parentId !== parentId ||
          typeof parentId !== 'string' ||
          parentId.length === 0 ||
          !Number.isInteger(index) ||
          index < 0
      )
    ) {
      return entries.map(({ data }) =>
        this.projectionOutcome(data.id, 'failed')
      )
    }

    const entriesByParent = new Map<string, AddRemoveElementEntry[]>()

    entries.forEach((entry) => {
      const parentEntries = entriesByParent.get(entry.parentId) ?? []

      parentEntries.push(entry)
      entriesByParent.set(entry.parentId, parentEntries)
    })

    const renderDataByElementId = new Map<string, RenderElementData>()

    for (const { data } of entries) {
      const renderData = this._getRenderData(data.id)

      if (!renderData) {
        return entries.map(({ data: failedData }) =>
          this.projectionOutcome(failedData.id, 'failed')
        )
      }

      renderDataByElementId.set(data.id, renderData)
    }

    const appliedParentRemovals: {
      parentId: string
      entries: readonly AddRemoveElementEntry[]
    }[] = []

    for (const [parentId, parentEntries] of entriesByParent) {
      const parentOutcome = this.synchronizeParentRemovalBatch(
        parentId,
        parentEntries
      )

      if (
        parentOutcome?.status === 'failed' ||
        parentOutcome?.status === 'removed'
      ) {
        for (const applied of [...appliedParentRemovals].reverse()) {
          if (
            !this.compensateParentRemovalBatch(
              applied.parentId,
              applied.entries
            )
          ) {
            throw new Error(
              `Render failed to compensate parent ${applied.parentId}`
            )
          }
        }

        return entries.map(({ data }) =>
          this.projectionOutcome(data.id, 'failed')
        )
      }

      if (parentOutcome?.status === 'applied') {
        appliedParentRemovals.push({
          parentId,
          entries: parentEntries
        })
      }
    }

    const visuallyRemovedEntries: AddRemoveElementEntry[] = []

    try {
      for (const entry of entries) {
        this.pendingElementUpdates.delete(entry.data.id)
        this.renderer.removeElement(entry.data.id, entry.parentId)
        visuallyRemovedEntries.push(entry)
      }
    } catch (error) {
      for (const applied of [...appliedParentRemovals].reverse()) {
        if (
          !this.compensateParentRemovalBatch(applied.parentId, applied.entries)
        ) {
          throw new Error(
            `Render failed to compensate parent ${applied.parentId}`
          )
        }
      }

      const restoreEntriesByParent = new Map<string, AddRemoveElementEntry[]>()

      visuallyRemovedEntries.forEach((entry) => {
        const parentEntries = restoreEntriesByParent.get(entry.parentId) ?? []

        parentEntries.push(entry)
        restoreEntriesByParent.set(entry.parentId, parentEntries)
      })
      for (const parentEntries of restoreEntriesByParent.values()) {
        for (const entry of [...parentEntries].sort(
          (left, right) => left.index - right.index
        )) {
          const renderData = renderDataByElementId.get(entry.data.id)

          if (!renderData) {
            throw new Error(
              `Render lost removal compensation for ${entry.data.id}`
            )
          }

          this.addElement(renderData, entry.index)
        }
      }

      throw error
    }

    entries.forEach(({ data }) => {
      this.pendingElementUpdates.delete(data.id)
      this.projectedElementIds.delete(data.id)
      this.computedDataMirror.delete(data.id)
    })

    return entries.map(({ data }) => this.projectionOutcome(data.id, 'removed'))
  }

  moveElements(moves: readonly HierarchyMove[]): RenderProjectionOutcome {
    const elementId = moves[0]?.elementId ?? ''

    if (
      !Array.isArray(moves) ||
      moves.length === 0 ||
      new Set(moves.map((move) => move.elementId)).size !== moves.length
    ) {
      return this.projectionOutcome(elementId, 'failed')
    }

    const canonicalParents = new Map<string, readonly string[]>()
    const targetParentId = moves[0].after.parentId
    const affectedParentIds = [
      targetParentId,
      ...moves.map((move) => move.before.parentId)
    ].filter(
      (parentId, index, parentIds) => parentIds.indexOf(parentId) === index
    )

    for (const parentId of affectedParentIds) {
      const parent = this.sceneTree.getElementById(parentId)

      if (!parent && parentId !== targetParentId) {
        continue
      }

      const parentData = parent?.save() as
        (ElementRawData & { children?: unknown }) | undefined
      const children = parentData?.children

      if (!parent || !Array.isArray(children)) {
        return this.projectionOutcome(elementId, 'failed')
      }

      canonicalParents.set(parentId, [...children])
    }

    const mirrorsMatchBefore = moves.every((move) => {
      if (
        !this.computedDataMirror.matchesElementParent(
          move.elementId,
          move.before.parentId
        )
      ) {
        return false
      }

      const source = this.sceneTree.getElementById(move.before.parentId)

      return (
        source?.get('type') === EntityTypes.WORKSPACE ||
        this.computedDataMirror.matchesParentChild(
          move.before.parentId,
          move.elementId,
          move.before.index
        )
      )
    })
    const mirrorsMatchAfter = moves.every((move) =>
      this.computedDataMirror.matchesElementParent(
        move.elementId,
        move.after.parentId
      )
    )
    const canonicalMatchesAfter = moves.every(
      (move) =>
        this.sceneTree.getElementById(move.elementId)?.get('parentId') ===
          move.after.parentId &&
        canonicalParents.get(move.after.parentId)?.includes(move.elementId) ===
          true
    )

    if ((!mirrorsMatchBefore && !mirrorsMatchAfter) || !canonicalMatchesAfter) {
      return this.projectionOutcome(elementId, 'failed')
    }

    const affectedElementIds = new Set(moves.map((move) => move.elementId))

    affectedParentIds.forEach((parentId) => {
      const parent = this.sceneTree.getElementById(parentId)

      if (parent && parent.get('type') !== EntityTypes.WORKSPACE) {
        affectedElementIds.add(parentId)
      }
    })

    try {
      affectedElementIds.forEach((affectedElementId) => {
        if (!this.computedDataMirror.seed(affectedElementId, 'hierarchy')) {
          throw new Error(
            `Render hierarchy snapshot is missing for ${affectedElementId}`
          )
        }
      })
      canonicalParents.forEach((childIds, parentId) => {
        this.renderer.projectHierarchy(parentId, childIds)
      })

      return this.projectionOutcome(elementId, 'applied')
    } catch {
      return this.projectionOutcome(elementId, 'failed')
    }
  }

  applySubtreeChange(change: SubtreeChange): RenderProjectionOutcome {
    if (!Array.isArray(change.removed) || change.removed.length === 0) {
      return this.projectionOutcome(change.elementId, 'failed')
    }

    if (change.action === SCENE_TREE_ACTIONS.REMOVE_SUBTREE) {
      let failed = false

      change.removed.forEach(({ data, parentId, index }) => {
        failed ||= this.removeElement(data, parentId, index).status === 'failed'
      })

      return this.projectionOutcome(
        change.elementId,
        failed ? 'failed' : 'removed'
      )
    }

    if (change.action === SCENE_TREE_ACTIONS.RESTORE_SUBTREE) {
      const rootEntry = change.removed.find(
        ({ elementId }) => elementId === change.elementId
      )

      if (!rootEntry) {
        return this.projectionOutcome(change.elementId, 'failed')
      }

      const externalParent = this.sceneTree.getElementById(rootEntry.parentId)

      if (
        externalParent &&
        externalParent.get('type') !== EntityTypes.WORKSPACE &&
        !this.computedDataMirror.seed(rootEntry.parentId, 'hierarchy')
      ) {
        return this.projectionOutcome(change.elementId, 'failed')
      }

      try {
        for (const { elementId, index } of [...change.removed].reverse()) {
          const entry = this.computedDataMirror.seed(elementId, 'hierarchy')

          if (!entry) {
            throw new Error(
              `Render subtree snapshot is missing for ${elementId}`
            )
          }

          this.addElement(entry.renderDataSnapshot, index)
        }

        return this.projectionOutcome(change.elementId, 'applied')
      } catch {
        return this.projectionOutcome(change.elementId, 'failed')
      }
    }

    return this.projectionOutcome(change.elementId, 'failed')
  }

  private synchronizeParentMembership(
    parentId: string | undefined,
    childId: string,
    index: number | undefined,
    action: ChildMembershipAction
  ): RenderProjectionOutcome | null {
    if (!parentId) {
      return null
    }

    const parent = this.sceneTree.getElementById(parentId)

    if (!parent || parent.get('type') === EntityTypes.WORKSPACE) {
      return null
    }

    if (
      action === 'add' &&
      index !== undefined &&
      this.computedDataMirror.matchesElementParent(childId, parentId) &&
      this.computedDataMirror.matchesParentChild(parentId, childId, index)
    ) {
      emitDiagnosticCounter('computed-mirror-add-parent-already-synchronized')

      return this.projectionOutcome(parentId, 'applied')
    }

    const applyResult = this.computedDataMirror.applyChildMembershipChange(
      parentId,
      childId,
      index,
      action
    )

    if (!applyResult) {
      return this.resyncElement(parentId)
    }

    this.recordDirtyChange(
      parentId,
      1,
      this.pendingElementUpdates.has(parentId)
    )
    this.pendingElementUpdates.add(parentId)
    this.scheduleFlush()

    return this.projectionOutcome(parentId, 'applied')
  }

  private synchronizeParentMembershipBatch(
    parentId: string,
    additions: readonly AddRemoveElementEntry[]
  ): RenderProjectionOutcome | null {
    const parent = this.sceneTree.getElementById(parentId)

    if (!parent) {
      return this.projectionOutcome(parentId, 'failed')
    }

    if (parent.get('type') === EntityTypes.WORKSPACE) {
      return null
    }

    const alreadySynchronized = additions.every(
      ({ data, index }) =>
        this.computedDataMirror.matchesElementParent(data.id, parentId) &&
        this.computedDataMirror.matchesParentChild(parentId, data.id, index)
    )

    if (alreadySynchronized) {
      emitDiagnosticCounter(
        'computed-mirror-add-parent-already-synchronized',
        additions.length
      )

      return this.projectionOutcome(parentId, 'applied')
    }

    if (
      additions.some(
        ({ data }) =>
          !this.computedDataMirror.matchesElementParent(data.id, parentId)
      )
    ) {
      return this.projectionOutcome(parentId, 'failed')
    }

    const applyResult = this.computedDataMirror.applyChildAdditionBatch(
      parentId,
      additions
    )

    if (!applyResult) {
      return this.projectionOutcome(parentId, 'failed')
    }

    return this.projectionOutcome(parentId, 'applied')
  }

  private synchronizeParentRemovalBatch(
    parentId: string,
    removals: readonly AddRemoveElementEntry[]
  ): RenderProjectionOutcome | null {
    const parent = this.sceneTree.getElementById(parentId)

    if (parent?.get('type') === EntityTypes.WORKSPACE) {
      return null
    }

    const applyResult = this.computedDataMirror.applyChildRemovalBatch(
      parentId,
      removals
    )

    if (!applyResult) {
      return this.projectionOutcome(parentId, 'failed')
    }

    if (!parent) {
      return this.projectionOutcome(parentId, 'applied')
    }

    this.recordDirtyChange(
      parentId,
      removals.length,
      this.pendingElementUpdates.has(parentId)
    )
    this.pendingElementUpdates.add(parentId)
    this.scheduleFlush()

    return this.projectionOutcome(parentId, 'applied')
  }

  private compensateParentRemovalBatch(
    parentId: string,
    removals: readonly AddRemoveElementEntry[]
  ): boolean {
    const applyResult = this.computedDataMirror.applyChildAdditionBatch(
      parentId,
      removals
    )

    if (!applyResult) {
      emitDiagnosticCounter(
        'computed-mirror-child-remove-batch-compensation-failed'
      )

      return false
    }

    emitDiagnosticCounter('computed-mirror-child-remove-batch-compensated')
    this.recordDirtyChange(
      parentId,
      removals.length,
      this.pendingElementUpdates.has(parentId)
    )
    this.pendingElementUpdates.add(parentId)
    this.scheduleFlush()

    return true
  }

  updateElement(
    elementId: string,
    owner: SceneTreeDataOwner,
    key: string,
    before: DataTypes,
    after: DataTypes,
    _options?: { undoable?: boolean }
  ) {
    const applyResult = this.computedDataMirror.applyTopLevelChange(
      elementId,
      owner,
      key,
      before,
      after
    )

    if (!applyResult) {
      return this.resyncElement(elementId)
    }

    const [effectiveChange] = applyResult.effectiveChanges

    if (!effectiveChange) {
      return this.projectionOutcome(elementId, 'applied')
    }

    if (this.isDirectRenderProperty(elementId, key)) {
      this.recordDirtyChange(elementId, 1, this.pendingFrameFlush)
      measureBrowserDragPhase('render-scene-tree:update-direct-property', () =>
        this.renderer.updateElement(
          elementId,
          key,
          effectiveChange.before,
          effectiveChange.after
        )
      )
      this.pendingFrameFlush = true
      this.scheduleFlush()

      return this.projectionOutcome(elementId, 'applied')
    }

    // Non-direct updates commit through the complete frame snapshot.
    this.recordDirtyChange(
      elementId,
      1,
      this.pendingElementUpdates.has(elementId)
    )
    this.pendingElementUpdates.add(elementId)
    this.scheduleFlush()

    return this.projectionOutcome(elementId, 'applied')
  }

  updateElementPropertyBindings(
    elementId: string,
    changes: UpdateElementPropertyBindingsChange['changes']
  ) {
    const entry = this.computedDataMirror.get(elementId)
    const before = entry?.rawDataSnapshot.props

    if (!isRecord(before)) {
      return this.resyncElement(elementId)
    }

    const after = { ...before }

    for (const change of changes) {
      if (after[change.key] !== change.before) {
        return this.resyncElement(elementId)
      }

      after[change.key] = change.after
    }

    return this.updateElementBatch(elementId, [
      {
        owner: 'raw',
        key: 'props',
        before: before as DataTypes,
        after: after as DataTypes
      }
    ])
  }

  /** An entire homogeneous publication either qualifies up front or uses
   * ordinary ordered dispatch. Never split a reversal or a structural edit. */
  tryUpdateFieldRows(
    rows: readonly Pick<UpdateElementBatchChange, 'id' | 'changes'>[]
  ): boolean {
    if (rows.length < 2) {
      return false
    }

    const batch = { hits: 0 }

    try {
      return this.applyFieldRows(rows, batch)
    } finally {
      // Count the successful lookups even if admission stopped partway.
      if (batch.hits) {
        emitDiagnosticCounter('computed-mirror-hit', batch.hits)
      }
    }
  }

  private readonly batchEntries = new WeakMap<
    object,
    {
      entries: ComputedDataMirrorEntry[]
      type: string
      keys: ReadonlySet<string>
    }
  >()

  private applyFieldRows(
    rows: readonly Pick<UpdateElementBatchChange, 'id' | 'changes'>[],
    batch: { hits: number }
  ): boolean {
    const first = rows[0]
    const numeric = this.sceneTree.getAppliedFieldBatch?.(rows)
    const ordered = this.computedDataMirror.orderedEntries(rows, numeric)
    const head = ordered?.[0] ?? this.computedDataMirror.get(first.id, batch)

    if (ordered) {
      batch.hits++
    }

    const type = head?.renderDataSnapshot.type

    if (!head || typeof type !== 'string' || type === EntityTypes.WORKSPACE) {
      return false
    }

    const signature = first.changes
    const update = resolveFieldRowUpdate(
      this.renderer.strategies,
      type,
      signature
    )

    if (!update) {
      return false
    }

    const entries: ComputedDataMirrorEntry[] = ordered ?? []
    const width = signature.length
    let admitted = numeric && this.batchEntries.get(numeric.order)

    if (numeric && ordered && !admitted) {
      const opposite = this.batchEntries.get(numeric.inverseOrder)

      if (
        opposite &&
        this.computedDataMirror.hasInverse(ordered, opposite.entries)
      ) {
        admitted = { ...opposite, entries: ordered }
        this.batchEntries.set(numeric.order, admitted)
      }
    }

    if (
      numeric &&
      admitted &&
      admitted.entries === ordered &&
      admitted.type === type &&
      numeric.keys.every((key) => admitted.keys.has(key))
    ) {
      batch.hits += rows.length - 1
      const accepted = this.computedDataMirror.acceptedFields

      // A failed submission or a separate write retires the binding. Let
      // ordinary ordered delivery rebind it without inspecting old values.
      if (
        numeric.keys.some(
          (key, j) =>
            numeric.prior[j] !== undefined &&
            accepted?.get(key) !== numeric.prior[j]
        )
      ) {
        this.batchEntries.delete(numeric.order)

        return false
      }
    } else {
      for (let i = 0; i < rows.length; i++) {
        const { id } = rows[i]
        const changes = numeric ? signature : rows[i].changes
        const entry =
          i === 0
            ? head
            : (ordered?.[i] ?? this.computedDataMirror.get(id, batch))

        if (ordered && i !== 0) {
          batch.hits++
        }

        if (
          !entry ||
          changes.length !== width ||
          entry.lastAdmission === batch
        ) {
          return false
        }

        entry.lastAdmission = batch
        const computed = entry.computedDataSnapshot
        const rendered = entry.renderDataSnapshot

        if (
          rendered.type !== type ||
          rendered.id !== id ||
          (hasOwn(computed, 'id') ? computed.id : entry.rawDataSnapshot.id) !==
            id ||
          (hasOwn(computed, 'type')
            ? computed.type
            : entry.rawDataSnapshot.type) !== type
        ) {
          return false
        }

        for (let j = 0; j < width; j++) {
          const { owner, key } = changes[j]

          if (
            owner !== 'computed' ||
            key !== signature[j].key ||
            key === 'id' ||
            key === 'type' ||
            !hasOwn(computed, key) ||
            !hasOwn(rendered, key) ||
            (!numeric &&
              (!Object.is(computed[key], changes[j].before) ||
                isDataEqual(changes[j].before, changes[j].after)))
          ) {
            return false
          }
        }

        if (!ordered) {
          entries.push(entry)
        }
      }
    }

    if (!ordered) {
      this.computedDataMirror.rememberOrder(rows, entries, numeric?.order)
    }

    if (
      numeric &&
      (admitted?.entries !== entries ||
        admitted.type !== type ||
        numeric.keys.some((key) => !admitted.keys.has(key)))
    ) {
      const prior =
        admitted?.entries === entries && admitted.type === type
          ? [...admitted.keys]
          : []

      this.batchEntries.set(numeric.order, {
        entries,
        type,
        keys: new Set([...prior, ...numeric.keys])
      })
    }

    const acknowledgements = this.computedDataMirror.acceptedFields
    const accepted = numeric
      ? this.renderer.updateElementFieldRows(rows, update, {
          keys: numeric.keys,
          after: numeric.after,
          order: numeric.order,
          inverseOrder: numeric.inverseOrder
        })
      : this.renderer.updateElementFieldRows(rows, update)

    if (!accepted) {
      return false
    }

    let dirtyElements = this.pendingElementUpdates.size ? 0 : rows.length

    if (numeric && !this.pendingElementUpdates.size) {
      this.computedDataMirror.writeSample(entries, numeric)
    } else {
      for (let i = 0; i < rows.length; i++) {
        const entry = entries[i]
        const rendered = entry.renderDataSnapshot as unknown as Record<
          string,
          DataTypes
        >

        for (const { key, after } of rows[i].changes) {
          entry.computedDataSnapshot[key] = after
          rendered[key] = after
        }

        if (
          this.pendingElementUpdates.size &&
          !this.pendingElementUpdates.has(rows[i].id)
        ) {
          dirtyElements++
        }
      }
    }

    if (
      numeric &&
      acknowledgements &&
      acknowledgements === this.computedDataMirror.acceptedFields
    ) {
      for (const key of numeric.keys) {
        acknowledgements.set(key, numeric.sample)
      }
    } else {
      this.computedDataMirror.acceptedFields?.clear()
    }

    // Each admitted row has the same width and a unique identity. Preserve
    // the individual field updates and publish only their diagnostic totals.
    const count = rows.length * width

    emitDiagnosticCounter('dirty-change-count', count)
    emitDiagnosticCounter(
      'dirty-change-coalesced-count',
      this.pendingFrameFlush ? count : count - width
    )
    if (dirtyElements) {
      emitDiagnosticCounter('dirty-element-count', dirtyElements)
    }

    emitDiagnosticCounter('computed-mirror-staged-change-count', count)
    emitDiagnosticCounter('computed-mirror-batch-apply-count', rows.length)
    this.pendingFrameFlush = true
    this.scheduleFlush()

    return true
  }

  updateElementBatch(
    elementId: string,
    changes: {
      owner: SceneTreeDataOwner
      key: string
      before: DataTypes
      after: DataTypes
    }[],
    _options?: { undoable?: boolean }
  ) {
    const entry = this.computedDataMirror.get(elementId)

    if (!entry) {
      return this.resyncElement(elementId)
    }

    // Registration proves distinct membership for this exact input only.
    // Re-resolve after shadowing or structural changes alter the effective group.
    const registry = this.renderer.strategies
    const type = entry.renderDataSnapshot.type
    const direct =
      changes.length > 1 && typeof type === 'string'
        ? registry?.resolveDirectBatch?.(type, changes)
        : undefined
    const applyResult = this.computedDataMirror.applyTopLevelChanges(
      elementId,
      entry,
      changes,
      direct !== undefined
    )

    if (!applyResult) {
      return this.resyncElement(elementId)
    }

    const { effectiveChanges } = applyResult

    if (effectiveChanges.length === 0) {
      return this.projectionOutcome(elementId, 'applied')
    }

    const currentType = entry.renderDataSnapshot.type
    let update = direct

    if (effectiveChanges !== changes || type !== currentType) {
      update =
        effectiveChanges.length > 1 && typeof currentType === 'string'
          ? registry?.resolveDirectBatch?.(currentType, effectiveChanges)
          : undefined
    }

    if (
      update &&
      this.renderer.updateElementFields(elementId, effectiveChanges, update)
    ) {
      this.recordDirtyChange(
        elementId,
        effectiveChanges.length,
        this.pendingFrameFlush
      )
      this.pendingFrameFlush = true
      this.scheduleFlush()

      return this.projectionOutcome(elementId, 'applied')
    }

    const hasComputedFullUpdate = effectiveChanges.some(
      ({ key }) => !this.isDirectRenderProperty(elementId, key, entry)
    )

    this.recordDirtyChange(
      elementId,
      effectiveChanges.length,
      hasComputedFullUpdate
        ? this.pendingElementUpdates.has(elementId)
        : this.pendingFrameFlush
    )

    if (hasComputedFullUpdate) {
      this.pendingElementUpdates.add(elementId)
    } else {
      for (const { key, before, after } of effectiveChanges) {
        measureBrowserDragPhase(
          'render-scene-tree:update-direct-property',
          () => this.renderer.updateElement(elementId, key, before, after)
        )
        this.pendingFrameFlush = true
      }
    }

    this.scheduleFlush()

    return this.projectionOutcome(elementId, 'applied')
  }

  updateElementPatch(
    elementId: string,
    patch: ComputedDataPatchChange,
    options?: { undoable?: boolean }
  ) {
    if (options?.undoable !== false) {
      Object.keys(patch.values ?? {}).forEach((key) => {
        emitDiagnosticCounter(`computed-mirror-undoable-refresh-key-${key}`)
      })
    }

    const didStage = measureBrowserDragPhase(
      'render-scene-tree:apply-computed-patch',
      () => this.computedDataMirror.applyComputedPatch(elementId, patch)
    )

    if (!didStage) {
      return this.resyncElement(elementId)
    }

    const directValueChanges = Object.entries(patch.values ?? {}).filter(
      ([key]) => this.isDirectRenderProperty(elementId, key)
    )
    const hasComputedFullUpdate =
      Object.keys(patch.records ?? {}).length > 0 ||
      Object.keys(patch.values ?? {}).some(
        (key) => !this.isDirectRenderProperty(elementId, key)
      )

    const changeCount =
      Object.keys(patch.values ?? {}).length +
      Object.values(patch.records ?? {}).reduce(
        (sum, recordPatch) =>
          sum +
          Object.keys(recordPatch.set ?? {}).length +
          Object.keys(recordPatch.remove ?? {}).length,
        0
      )

    this.recordDirtyChange(
      elementId,
      changeCount,
      hasComputedFullUpdate
        ? this.pendingElementUpdates.has(elementId)
        : this.pendingFrameFlush
    )

    directValueChanges.forEach(([key, change]) => {
      if (!hasComputedFullUpdate) {
        measureBrowserDragPhase(
          'render-scene-tree:update-direct-property',
          () =>
            this.renderer.updateElement(
              elementId,
              key,
              change.before,
              change.after
            )
        )
        this.pendingFrameFlush = true
      }
    })

    if (hasComputedFullUpdate) {
      this.pendingElementUpdates.add(elementId)
    }

    this.scheduleFlush()

    return this.projectionOutcome(elementId, 'applied')
  }

  commitPendingComputedDataChanges() {
    this.scheduleFlush()
  }

  private recordDirtyChange(
    elementId: string,
    changeCount: number,
    didCoalesce: boolean
  ) {
    emitDiagnosticCounter('dirty-change-count', changeCount)
    if (didCoalesce) {
      emitDiagnosticCounter('dirty-change-coalesced-count', changeCount)
    }

    if (!this.pendingElementUpdates.has(elementId)) {
      emitDiagnosticCounter('dirty-element-count')
    }
  }

  private scheduleFlush() {
    if (!this.hasPendingChanges()) {
      return
    }

    if (this.pendingFlush) {
      emitDiagnosticCounter('render-scene-tree-flush-coalesced')

      return
    }

    this.pendingFlush = true
    if (this.frameAlignedFlush) {
      emitDiagnosticCounter('render-scene-tree-frame-aligned-flush')
      this.renderer.requestRender()

      return
    }

    const schedule =
      typeof queueMicrotask === 'function'
        ? queueMicrotask
        : (callback: () => void) => {
            Promise.resolve().then(callback)
          }

    const generation = this.runtimeGeneration

    schedule(() => {
      if (generation !== this.runtimeGeneration) {
        return
      }

      this.flushPendingChanges()
    })
  }

  needsFrameFlush() {
    return this.pendingFlush || this.hasPendingChanges()
  }

  hasPendingChanges() {
    return this.pendingFrameFlush || this.pendingElementUpdates.size > 0
  }

  getProjectionSnapshotCount() {
    return this.computedDataMirror.size
  }

  resetProjection() {
    const clearedEntryCount = this.computedDataMirror.clear()

    this.pendingElementUpdates.clear()
    this.pendingFrameFlush = false
    this.pendingFlush = false
    emitDiagnosticCounter(
      'computed-mirror-reset-entry-count',
      clearedEntryCount
    )
  }

  resetRuntime(): void {
    if (
      this.flushingPendingChanges ||
      this.projectedElementIds.size > 0 ||
      (this.layer.active !== null && this.layer.active !== this)
    ) {
      throw new Error(
        'Shared Render reset requires idle, released projection ownership'
      )
    }

    this.runtimeGeneration += 1
    this.resetProjection()
    this.frameAlignedFlush = false
    this.layer.stopStrategyUpdates?.()
    this.layer.stopStrategyUpdates = undefined
    this.layer.active = null
    this.layer.installed = false
    this.layer.teardownInstalled = false
    this.layer.token = Symbol('render-projection-runtime')
  }

  beginRuntime(): void {
    if (this.layer.active !== null && this.layer.active !== this) {
      throw new Error('Another store owns shared Render projection')
    }

    this.frameAlignedFlush = installPendingRenderLayer(
      this,
      this.renderer,
      this.layer
    )
  }

  clearProjection() {
    const projectedElementIds = new Set([
      ...this.projectedElementIds,
      ...this.computedDataMirror.elementIds
    ])

    this.pendingElementUpdates.clear()
    this.pendingFrameFlush = false
    this.pendingFlush = false
    let releasedEntryCount = 0
    let firstFailure: unknown

    projectedElementIds.forEach((elementId) => {
      try {
        this.releaseProjectedElement(elementId)
        this.computedDataMirror.delete(elementId)
        releasedEntryCount += 1
      } catch (error) {
        firstFailure ??= error
      }
    })
    try {
      this.renderer.switchWorkspace({ label: '', x: 0, y: 0 })
    } catch (error) {
      firstFailure ??= error
    }

    emitDiagnosticCounter(
      'computed-mirror-reset-entry-count',
      releasedEntryCount
    )
    if (firstFailure !== undefined) {
      throw firstFailure
    }
  }

  private flushPendingChanges() {
    if (this.flushingPendingChanges) {
      emitDiagnosticCounter('render-scene-tree-flush-reentrant-skipped')

      return
    }

    const didFlush = this.applyPendingChanges()

    if (didFlush) {
      this.renderer.flushFrame()
    }
  }

  flushPendingChangesForFrame() {
    return this.applyPendingChanges()
  }

  private applyPendingChanges() {
    if (this.flushingPendingChanges) {
      emitDiagnosticCounter('render-scene-tree-flush-reentrant-skipped')

      return false
    }

    if (!this.pendingFrameFlush && this.pendingElementUpdates.size === 0) {
      this.pendingFlush = false

      return false
    }

    return measureBrowserDragPhase('render-scene-tree:flush', () => {
      this.flushingPendingChanges = true
      const hadPendingFrameFlush = this.pendingFrameFlush

      try {
        this.pendingFlush = false
        emitDiagnosticCounter('computed-mirror-commit-count')
        this.pendingFrameFlush = false
        const ids = Array.from(this.pendingElementUpdates)

        emitDiagnosticCounter('product-render-per-render-frame', ids.length)
        ids.forEach((id) => {
          this.pendingElementUpdates.delete(id)
          const data = this._getRenderData(id)

          if (data) {
            try {
              measureBrowserDragPhase('render-scene-tree:update-element', () =>
                this.renderer.updateElement(
                  id,
                  'computed',
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  undefined as any as DataTypes,
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  undefined as any as DataTypes,
                  data
                )
              )
            } catch (error) {
              this.pendingElementUpdates.add(id)
              throw error
            }
          }
        })

        return true
      } catch (error) {
        this.pendingFrameFlush ||= hadPendingFrameFlush
        throw error
      } finally {
        this.flushingPendingChanges = false
      }
    })
  }
}

class ProjectionLayer {
  active: RenderSceneTree | null = null

  stopStrategyUpdates?: () => void

  installed = false

  teardownInstalled = false

  token = Symbol('render-projection-runtime')
}

const layers = new WeakMap<typeof render, ProjectionLayer>()

function layerFor(renderer: typeof render) {
  const current = layers.get(renderer)

  if (current) {
    return current
  }

  const layer = new ProjectionLayer()

  layers.set(renderer, layer)

  return layer
}

const installPendingRenderLayer = (
  store: RenderSceneTree,
  renderer: typeof render,
  layer: ProjectionLayer
) => {
  const token = layer.token

  layer.active = store
  layer.stopStrategyUpdates ??= renderer.strategies?.onChange?.((type) => {
    layer.active?.invalidateStrategy(type)
  })
  const renderWithLayer = renderer as typeof render & {
    registerLayer?: (
      registration: RenderLayerRegistration,
      options?: { override?: boolean }
    ) => void
  }

  if (typeof renderWithLayer.registerLayer !== 'function') {
    return false
  }

  const renderWithLifecycle = renderer as typeof render & {
    registerTeardownCleanup?: (cleanup: () => void) => () => void
  }

  if (
    !layer.teardownInstalled &&
    typeof renderWithLifecycle.registerTeardownCleanup === 'function'
  ) {
    renderWithLifecycle.registerTeardownCleanup(() => {
      if (token !== layer.token) {
        return
      }

      layer.active?.clearProjection()
    })
    layer.teardownInstalled = true
  }

  if (!layer.installed) {
    renderWithLayer.registerLayer({
      name: SCENE_TREE_PENDING_RENDER_LAYER,
      layer: {},

      shouldUpdate: () =>
        token === layer.token && (layer.active?.needsFrameFlush() ?? false),

      update: () =>
        token === layer.token &&
        (layer.active?.flushPendingChangesForFrame() ?? false)
    })
    layer.installed = true
  }

  return true
}

export { RenderSceneTree }

const renderSceneTree = new RenderSceneTree()

export default renderSceneTree

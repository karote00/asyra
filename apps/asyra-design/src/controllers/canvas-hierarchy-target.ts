import {
  EntityTypes,
  type ElementRawData,
  type PositionData,
  type SystemContextSnapshot
} from '@asyra/utils'
import { elementApis, hierarchyApis } from '../common-apis'
import { selectedElements } from './element-selection'
import core from '../contexts'

export type CanvasHierarchyElementDataMap = Record<
  string,
  Partial<ElementRawData>
>

export interface ResolveCanvasHierarchyTargetInput {
  hitElementId: string | null
  selectedElementIds: readonly string[]
  bypassParentScope: boolean
  flattenedIds: readonly string[]
  elementDataMap: CanvasHierarchyElementDataMap
}

export interface ResolveCreateElementParentInput extends ResolveCanvasHierarchyTargetInput {
  workspaceId: string
}

interface ValidHierarchyProjection {
  selection?: {
    members: ReadonlySet<string>
    size: number
    parents: ReadonlySet<string> | null
  }
  flattenedIdSet: ReadonlySet<string>
  workspaceId: string
}

const validateHierarchyProjection = (
  flattenedIds: readonly string[],
  elementDataMap: CanvasHierarchyElementDataMap,
  expectedWorkspaceId?: string
): ValidHierarchyProjection | null => {
  const flattenedIdSet = new Set(flattenedIds)
  const projectedIds = Object.keys(elementDataMap)
  const hasExpectedWorkspace =
    typeof expectedWorkspaceId === 'string' && expectedWorkspaceId.length > 0

  if (flattenedIds.length === 0) {
    if (projectedIds.length !== 0 || !hasExpectedWorkspace) {
      return null
    }

    return {
      flattenedIdSet,
      workspaceId: expectedWorkspaceId
    }
  }

  if (
    flattenedIdSet.size !== flattenedIds.length ||
    projectedIds.length !== flattenedIds.length
  ) {
    return null
  }

  const flattenedIndexes = new Map(
    flattenedIds.map((elementId, index) => [elementId, index])
  )
  const rootParentIds = new Set<string>()

  for (const elementId of flattenedIds) {
    const element = elementDataMap[elementId]
    const parentId = element?.parentId

    if (
      element?.id !== elementId ||
      element.type === EntityTypes.WORKSPACE ||
      typeof parentId !== 'string' ||
      parentId.length === 0
    ) {
      return null
    }

    if (!flattenedIdSet.has(parentId)) {
      rootParentIds.add(parentId)
      continue
    }

    const parentIndex = flattenedIndexes.get(parentId)
    const elementIndex = flattenedIndexes.get(elementId)

    if (
      parentIndex === undefined ||
      elementIndex === undefined ||
      parentIndex >= elementIndex
    ) {
      return null
    }
  }

  if (
    projectedIds.some((elementId) => !flattenedIdSet.has(elementId)) ||
    rootParentIds.size !== 1
  ) {
    return null
  }

  const workspaceId = [...rootParentIds][0]

  if (hasExpectedWorkspace && workspaceId !== expectedWorkspaceId) {
    return null
  }

  for (const elementId of flattenedIds) {
    const visited = new Set<string>()
    let currentId = elementId

    while (currentId !== workspaceId) {
      if (visited.has(currentId)) {
        return null
      }

      visited.add(currentId)

      const parentId = elementDataMap[currentId]?.parentId

      if (typeof parentId !== 'string' || parentId.length === 0) {
        return null
      }

      if (parentId !== workspaceId && !flattenedIdSet.has(parentId)) {
        return null
      }

      currentId = parentId
    }
  }

  return {
    flattenedIdSet,
    workspaceId
  }
}

type HierarchyInput = Pick<
  ResolveCanvasHierarchyTargetInput,
  'flattenedIds' | 'elementDataMap'
>

let retainedProjection:
  | {
      input: HierarchyInput
      workspaceId: string | undefined
      projection: ValidHierarchyProjection | null
    }
  | undefined
let releaseProjection: (() => void) | undefined

/** Only owner-published replacement projections may reuse admission. */
const currentHierarchy = () => {
  if (!releaseProjection) {
    releaseProjection = core.registerRuntimeCleanup(
      'canvas-hierarchy-target',
      () => {
        retainedProjection = undefined
        releaseProjection = undefined
      }
    )
  }

  const flattenedIds = hierarchyApis.getFlattenedElementIds()
  const elementDataMap = hierarchyApis.getElementDataMap()
  const workspaceId = hierarchyApis.getWorkspaceId() ?? undefined

  if (
    retainedProjection?.input.flattenedIds === flattenedIds &&
    retainedProjection.input.elementDataMap === elementDataMap &&
    retainedProjection.workspaceId === workspaceId
  ) {
    return retainedProjection
  }

  retainedProjection = {
    input: { flattenedIds, elementDataMap },
    workspaceId,
    projection: validateHierarchyProjection(
      flattenedIds,
      elementDataMap,
      workspaceId
    )
  }

  return retainedProjection
}

export const resolveCanvasHierarchyTarget = (
  input: ResolveCanvasHierarchyTargetInput
): string | null =>
  resolveAdmittedCanvasHierarchyTarget(
    input,
    input.hitElementId
      ? validateHierarchyProjection(input.flattenedIds, input.elementDataMap)
      : null
  )

type AdmittedTarget = Omit<
  ResolveCanvasHierarchyTargetInput,
  'selectedElementIds'
> & {
  selectedElementIds: readonly string[] | ReadonlySet<string>
}

// The Selection owner replaces its Set on add/remove and clears it in place.
// A new workspace, hierarchy map or order retires the entire projection.
// Explicit caller arrays are mutable and never share the resolved scope.
function parentScope(
  projection: ValidHierarchyProjection,
  map: CanvasHierarchyElementDataMap,
  ids: AdmittedTarget['selectedElementIds']
) {
  const live = 'has' in ids
  const last = projection.selection

  if (live && last?.members === ids && last.size === ids.size) {
    return last.parents
  }

  if (!live && new Set(ids).size !== ids.length) {
    return null
  }

  const parents = new Set<string>()

  for (const id of ids) {
    const parent = map[id]?.parentId

    if (
      !projection.flattenedIdSet.has(id) ||
      typeof parent !== 'string' ||
      !parent
    ) {
      return null
    }

    parents.add(parent)
  }

  if (!parents.size) {
    parents.add(projection.workspaceId)
  }

  if (live) {
    projection.selection = { members: ids, size: ids.size, parents }
  }

  return parents
}

const resolveAdmittedCanvasHierarchyTarget = (
  {
    hitElementId,
    selectedElementIds,
    bypassParentScope,
    elementDataMap
  }: AdmittedTarget,
  projection: ValidHierarchyProjection | null
): string | null => {
  if (!hitElementId) {
    return null
  }

  if (!projection?.flattenedIdSet.has(hitElementId)) {
    return null
  }

  if (bypassParentScope) {
    return elementDataMap[hitElementId]?.type === EntityTypes.GROUP
      ? null
      : hitElementId
  }

  const referenceParentIds = parentScope(
    projection,
    elementDataMap,
    selectedElementIds
  )

  if (!referenceParentIds) {
    return null
  }

  let currentId = hitElementId

  while (projection.flattenedIdSet.has(currentId)) {
    const parentId = elementDataMap[currentId]?.parentId

    if (typeof parentId !== 'string' || parentId.length === 0) {
      return null
    }

    if (referenceParentIds.has(parentId)) {
      return currentId
    }

    currentId = parentId
  }

  return null
}

type ContainerChildInput = HierarchyInput & {
  hitElementId: string | null
  containerId: string
}

export const resolveContainerChildTarget = (
  input: ContainerChildInput
): string | null =>
  resolveAdmittedContainerChildTarget(
    input,
    validateHierarchyProjection(input.flattenedIds, input.elementDataMap)
  )

const resolveAdmittedContainerChildTarget = (
  { hitElementId, containerId, elementDataMap }: ContainerChildInput,
  projection: ValidHierarchyProjection | null
): string | null => {
  if (
    !hitElementId ||
    hitElementId === containerId ||
    !projection?.flattenedIdSet.has(hitElementId) ||
    !projection.flattenedIdSet.has(containerId)
  ) {
    return null
  }

  const container = elementDataMap[containerId]

  if (container.lock || container.visible === false) {
    return null
  }

  let currentId = hitElementId

  while (projection.flattenedIdSet.has(currentId)) {
    const element = elementDataMap[currentId]

    if (element.lock || element.visible === false) {
      return null
    }

    if (element.parentId === containerId) {
      return currentId
    }

    // Projection validation already proved parent existence and acyclicity.
    const parentId = element.parentId

    if (typeof parentId !== 'string') {
      return null
    }

    currentId = parentId
  }

  return null
}

export const resolveContainerChildAtClientPos = (
  containerId: string,
  clientPosition: PositionData
): string | null => {
  const { input, projection } = currentHierarchy()

  return resolveAdmittedContainerChildTarget(
    {
      ...input,
      containerId,
      hitElementId: elementApis.getRenderElementIdAtClientPos(clientPosition)
    },
    projection
  )
}

export const resolveCreateElementParent = (
  input: ResolveCreateElementParentInput
): string | null =>
  resolveAdmittedCreateParent(
    input,
    validateHierarchyProjection(
      input.flattenedIds,
      input.elementDataMap,
      input.workspaceId
    )
  )

const resolveAdmittedCreateParent = (
  { workspaceId, ...targetInput }: AdmittedTarget & { workspaceId: string },
  projection: ValidHierarchyProjection | null
): string | null => {
  if (!projection || projection.workspaceId !== workspaceId) {
    return null
  }

  if (!targetInput.hitElementId) {
    return projection.workspaceId
  }

  const targetId = resolveAdmittedCanvasHierarchyTarget(targetInput, projection)

  if (!targetId) {
    return null
  }

  const target = targetInput.elementDataMap[targetId]

  if (target?.type === EntityTypes.GROUP) {
    return targetId
  }

  const parentId = target?.parentId

  if (parentId === projection.workspaceId) {
    return projection.workspaceId
  }

  return typeof parentId === 'string' &&
    targetInput.elementDataMap[parentId]?.type === EntityTypes.GROUP
    ? parentId
    : projection.workspaceId
}

export const resolveCurrentCanvasHierarchyTarget = (
  hitElementId: string | null,
  snapshot: Pick<SystemContextSnapshot, 'keyMeta' | 'keyCtrl'>
): string | null => {
  if (!hitElementId) {
    return null
  }

  const { input, projection } = currentHierarchy()

  return resolveAdmittedCanvasHierarchyTarget(
    {
      ...input,
      hitElementId,
      selectedElementIds: selectedElements(),
      bypassParentScope: snapshot.keyMeta || snapshot.keyCtrl
    },
    projection
  )
}

export const resolveCanvasHierarchyTargetAtClientPos = (
  snapshot: Pick<SystemContextSnapshot, 'mousePosition' | 'keyMeta' | 'keyCtrl'>
): string | null =>
  resolveCurrentCanvasHierarchyTarget(
    elementApis.getRenderElementIdAtClientPos(snapshot.mousePosition),
    snapshot
  )

export const resolveCreateElementParentAtClientPos = (
  snapshot: Pick<SystemContextSnapshot, 'mousePosition' | 'keyMeta' | 'keyCtrl'>
): string | null => {
  const { input, projection, workspaceId } = currentHierarchy()

  if (!workspaceId) {
    return null
  }

  return resolveAdmittedCreateParent(
    {
      ...input,
      hitElementId: elementApis.getRenderElementIdAtClientPos(
        snapshot.mousePosition
      ),
      selectedElementIds: selectedElements(),
      bypassParentScope: snapshot.keyMeta || snapshot.keyCtrl,
      workspaceId
    },
    projection
  )
}

import {
  EntityTypes,
  SCENE_TREE_ACTIONS,
  type AddRemoveElementChange,
  type AddRemoveElementEntry,
  type AddRemoveElementsChange,
  type MoveElementsChange,
  emitDiagnosticCounter,
  measureBrowserDragPhase,
  type SceneTreeChange,
  type SubtreeChange,
  type UpdateElementBatchChange,
  type UpdateElementChange,
  type UpdateElementDataChange,
  type UpdateElementPropertyBindingsChange,
  type UpdateElementPatchChange,
  type WorkspaceRawData
} from '@asyra/utils'
import type { PresetDependencies } from '../types.js'
import {
  createProjectedElementDataMapMutation,
  type ProjectedElementData,
  type ProjectedElementDataMap
} from './projected-element-map.js'
const ELEMENT_DATA_MAP_COMPUTED_KEYS = new Set([
  'name',
  'type',
  'visible',
  'lock'
])

const shouldUpdateElementDataMapForComputedKey = (key: string): boolean =>
  ELEMENT_DATA_MAP_COMPUTED_KEYS.has(key)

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

export const syncHierarchyUIContext = (
  deps: PresetDependencies,
  lifetime: { hierarchy?: ProjectedHierarchyPreparation; disposed: boolean }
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

export interface ProjectedHierarchyPreparation {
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
export const isElementListKey = (key: string) =>
  isProjectedHierarchyKey(key) || shouldUpdateElementDataMapForComputedKey(key)

export const projectUIContextSceneTreeBatch = (
  changes: readonly SceneTreeChange[],
  deps: PresetDependencies,
  lifetime: { hierarchy?: ProjectedHierarchyPreparation; disposed: boolean }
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

import { createNodeRegistry, type NodeRegistry } from '../domain/extensions'
import { canBindArrowTarget } from '../domain/connections'
import { containsNode, worldBounds } from '../domain/bounds'
import { planTransform, subtreeIds } from './transforms'
import {
  groupElements,
  moveElementsWithGroupGeometry,
  ungroupElement
} from '@asyra/preset'
import { EntityTypes } from '@asyra/utils'
import { inversePoint, transformPoint } from '../domain/geometry'
import type { BoardProjection } from '../projections/board'
import { runTransaction, type Core } from '@asyra/core'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  DEFAULT_VALUES,
  createValues,
  validatePatch,
  validateTitle,
  type BoardValues,
  type NodeFields,
  type NodeKind
} from '../domain/model'

export interface ClipboardNode {
  sourceId: string
  parentSourceId: string | null
  values: BoardValues
}

export interface BoardCommands extends Record<string, unknown> {
  createNode(
    type: string,
    patch?: Partial<BoardValues>,
    fields?: NodeFields
  ): string
  updateFields(ids: readonly string[], fields: NodeFields): void
  rename(name: string): void
  align(
    ids: readonly string[],
    alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
  ): void
  order(ids: readonly string[], direction: 'front' | 'back'): void
  group(ids: readonly string[]): string
  ungroup(id: string): readonly string[]
  create(kind: NodeKind, patch?: Partial<BoardValues>): string
  update(ids: readonly string[], patch: Partial<BoardValues>): void
  setFillVisibility(ids: readonly string[], visible: boolean): void
  move(updates: readonly { id: string; x: number; y: number }[]): void
  remove(ids: readonly string[]): void
  select(ids: readonly string[]): readonly string[]
  selectResult(edit: () => readonly string[]): readonly string[]
  preview(
    updates: readonly {
      id: string
      values: Partial<
        Pick<
          BoardValues,
          | 'x'
          | 'y'
          | 'width'
          | 'height'
          | 'rotation'
          | 'labelPosition'
          | 'points'
          | 'waypoints'
          | 'start'
          | 'end'
        >
      >
    }[]
  ): void
  restorePreview(ids: readonly string[]): void
  copy(ids: readonly string[]): ClipboardNode[]
  paste(nodes: readonly ClipboardNode[]): readonly string[]
}

export function createBoardCommands(
  core: Core,
  writable: () => boolean,
  projection: BoardProjection,
  hasAsset: (id: string) => boolean = () => false,
  nodeRegistry: NodeRegistry = createNodeRegistry()
): BoardCommands {
  function admit() {
    if (!writable()) {
      throw new Error('Board is read-only or disposed')
    }
  }

  function admitImage(values: Partial<BoardValues>) {
    if (
      values.kind === 'image' &&
      (!values.assetId || !hasAsset(values.assetId))
    ) {
      throw new Error(
        'Store and decode the image before creating its reference'
      )
    }
  }

  function admitBindings(values: Partial<BoardValues>, id?: string) {
    for (const endpoint of [values.start, values.end]) {
      if (!endpoint) {
        continue
      }

      const target = projection.get(endpoint.targetId)

      if (
        values.kind !== 'arrow' ||
        !target ||
        target.id === id ||
        !canBindArrowTarget(target)
      ) {
        throw new Error('Invalid arrow binding target')
      }
    }
  }

  function select(ids: readonly string[], undoable = false) {
    if (ids.some((id) => !core.getElementMetadata(id))) {
      throw new Error('Unknown board object')
    }

    const requested = new Set(ids)
    const selected = [...requested].filter((id) => {
      let parent = projection.get(id)?.parentId

      while (parent) {
        if (requested.has(parent)) {
          return false
        }

        parent = projection.get(parent)?.parentId
      }

      return true
    })

    core.selectElements(selected, {
      undoable,
      rollbackable: undoable,
      sharedDelivery: 'immediate'
    })

    return selected
  }

  function existing(ids: readonly string[]) {
    if (ids.some((id) => !projection.get(id))) {
      throw new Error('Unknown board object')
    }
  }

  function frameFor(values: BoardValues, id?: string) {
    const forbidden = id ? subtreeIds(core, [id]) : new Set<string>()
    const frames = [...projection.frameIds]
      .flatMap((id) => {
        const node = projection.worldNodes.get(id)

        return node ? [node] : []
      })
      .filter(
        (node) =>
          node.kind === 'frame' &&
          !forbidden.has(node.id) &&
          containsNode(node, values)
      )
    const first = projection.sortForPicking(frames.map((node) => node.id))[0]

    return first ? projection.worldNodes.get(first) : undefined
  }

  const api: BoardCommands = {
    createNode(type, patch = {}, fields = {}) {
      admit()
      const definition = nodeRegistry.require(type)

      if ('kind' in patch || 'nodeType' in patch || 'fields' in patch) {
        throw new Error('Pass custom fields separately from shape properties')
      }

      return api.create(definition.shape ?? 'rectangle', {
        ...definition.style,
        ...patch,
        nodeType: type,
        fields: { ...definition.fields, ...fields }
      })
    },

    updateFields(ids, fields) {
      admit()
      existing(ids)
      validatePatch({ fields })
      const updates = ids.map((id) => {
        const node = projection.get(id)

        if (!node?.nodeType) {
          throw new Error('Select a registered custom node')
        }

        const next = { ...node.fields, ...fields }

        nodeRegistry.validate({ ...node, fields: next })

        return { elementId: id, values: { fields: next } }
      })

      runTransaction(() => core.updateElementProperties(updates), {
        failureKind: 'handler-error'
      })
    },

    rename(name) {
      admit()
      validateTitle(name)
      const id = core.getCurrentWorkspaceId()

      if (!id) {
        throw new Error('Missing workspace')
      }

      if (core.getElementMetadata(id)?.name === name) {
        return
      }

      runTransaction(() => core.updateElementData(id, { name }), {
        failureKind: 'handler-error'
      })
    },

    align(ids, alignment) {
      admit()
      existing(ids)
      if (ids.length < 2) {
        return
      }

      const boxes = ids.map((id) => {
        const node = projection.worldNodes.get(id)

        if (!node) {
          throw new Error('Missing object pose')
        }

        return { id, ...worldBounds(node) }
      })
      const horizontal = ['left', 'center', 'right'].includes(alignment)
      const low = Math.min(...boxes.map((b) => (horizontal ? b.x : b.y))),
        high = Math.max(
          ...boxes.map((b) => (horizontal ? b.x + b.width : b.y + b.height))
        )
      const target = {
        left: low,
        top: low,
        right: high,
        bottom: high,
        center: (low + high) / 2,
        middle: (low + high) / 2
      }[alignment]
      const updates = boxes.map((box) => {
        const local = projection.get(box.id),
          world = projection.worldNodes.get(box.id)

        if (!local || !world) {
          throw new Error('Missing object pose')
        }

        const edge = {
          left: box.x,
          right: box.x + box.width,
          center: box.x + box.width / 2,
          top: box.y,
          bottom: box.y + box.height,
          middle: box.y + box.height / 2
        }[alignment]
        const dx = horizontal ? target - edge : 0,
          dy = horizontal ? 0 : target - edge
        const parent = projection.worldNodes.get(local.parentId),
          point = parent
            ? inversePoint(parent, { x: world.x + dx, y: world.y + dy })
            : { x: world.x + dx, y: world.y + dy }

        return { elementId: box.id, values: point }
      })

      runTransaction(() => core.updateElementProperties(updates), {
        failureKind: 'handler-error'
      })
    },

    order(ids, direction) {
      admit()
      existing(ids)
      const parentId = projection.get(ids[0] ?? '')?.parentId

      if (
        !parentId ||
        ids.some((id) => projection.get(id)?.parentId !== parentId)
      ) {
        throw new Error('Reorder objects in the same container')
      }

      const children = core.getElementChildren(
        parentId,
        0,
        Number.MAX_SAFE_INTEGER
      ).elementIds
      const moving = new Set(ids)
      const ordered = children.filter((id) => moving.has(id))

      runTransaction(
        () =>
          moveElementsWithGroupGeometry(core, {
            elementIds: ordered,
            targetParentId: parentId,
            targetIndex:
              direction === 'front' ? children.length - ordered.length : 0
          }),
        { failureKind: 'handler-error' }
      )
    },

    group(ids) {
      admit()
      existing(ids)

      return groupElements(core, ids).groupId
    },

    ungroup(id) {
      admit()

      return ungroupElement(core, id).elementIds
    },

    select,

    selectResult(edit) {
      admit()

      return runTransaction(() => select(edit(), true), {
        failureKind: 'handler-error'
      })
    },

    preview(updates) {
      admit()
      // A pure position batch cannot resize a group or change a binding.
      // Keep Core's plural projection and validate every row before dispatch.
      const positionsOnly = updates.every(
        ({ values }) =>
          values.x !== undefined &&
          values.y !== undefined &&
          Object.keys(values).length === 2
      )
      const keys = new Set(['x', 'y'])
      const fields = new Map<string, Set<string>>()
      const preview = new Map<string, Partial<BoardValues>>()
      const planned = positionsOnly
        ? updates
        : updates.flatMap(({ id, values }) =>
            planTransform(core, projection, id, values)
          )
      const batch = planned.map(({ id, values }) => {
        if (positionsOnly) {
          if (!projection.get(id)) {
            throw new Error('Unknown board object')
          }

          validatePatch(values)
        } else {
          admitBindings({ ...projection.get(id), ...values }, id)
        }

        fields.set(id, positionsOnly ? keys : new Set(Object.keys(values)))
        preview.set(id, values)

        return { elementId: id, values }
      })

      core.updateLocalComputedData(batch)
      projection.refresh([...preview.keys()], fields, preview)
    },

    restorePreview(ids) {
      ids = [...subtreeIds(core, ids)]
      const properties = ids.flatMap((id) =>
        Object.values(core.getElementData(id)?.props ?? {}).filter(
          (value): value is string => typeof value === 'string'
        )
      )

      core.projectLocalComputedDataFromPropertyIds(properties)
      const fields = new Map(
        ids.map((id) => [id, new Set(Object.keys(DEFAULT_VALUES))])
      )

      projection.refresh(ids, fields)
    },

    copy(ids) {
      existing(ids)
      const copied = subtreeIds(core, ids)

      return [...copied].map((id) => {
        const local = projection.get(id),
          world = projection.worldNodes.get(id)

        if (!local || !world) {
          throw new Error('Missing projected object')
        }

        const parentSourceId = copied.has(local.parentId)
          ? local.parentId
          : null
        const node = parentSourceId ? local : world
        const values = Object.fromEntries(
          Object.keys(DEFAULT_VALUES).map((key) => [
            key,
            node[key as keyof BoardValues]
          ])
        ) as unknown as BoardValues
        const geometry = projection.geometry.get(id)

        if (geometry) {
          values.points = geometry.map((point) => inversePoint(world, point))
        }

        return { sourceId: id, parentSourceId, values: structuredClone(values) }
      })
    },

    paste(nodes) {
      admit()
      const admitted = nodes.map((node) => ({
        ...node,
        values: createValues(node.values.kind, node.values)
      }))

      admitted.forEach((node) => admitImage(node.values))
      admitted.forEach((node) => nodeRegistry.validate(node.values))
      const identities = new Set(admitted.map((node) => node.sourceId))

      if (
        identities.size !== admitted.length ||
        admitted.some(
          (node) => node.parentSourceId && !identities.has(node.parentSourceId)
        )
      ) {
        throw new Error('Invalid clipboard hierarchy')
      }

      return runTransaction(
        () => {
          const mapping = new Map<string, string>()
          const byId = new Map(admitted.map((node) => [node.sourceId, node]))
          const childLists = new Map<string | null, ClipboardNode[]>()

          const component = (kind: NodeKind) => {
            if (kind === 'group') {
              return EntityTypes.GROUP
            }

            if (kind === 'frame') {
              return BOARD_FRAME
            }

            return BOARD_COMPONENT
          }

          for (const node of admitted) {
            const visited = new Set<string>([node.sourceId])
            let parent = node.parentSourceId

            while (parent) {
              if (visited.has(parent) || visited.size > 64) {
                throw new Error('Invalid clipboard hierarchy')
              }

              visited.add(parent)
              const value = byId.get(parent)

              if (
                !value ||
                !core.isContainerType(component(value.values.kind))
              ) {
                throw new Error('Clipboard parent is not a container')
              }

              parent = value.parentSourceId
            }

            const list = childLists.get(node.parentSourceId) ?? []

            list.push(node)
            childLists.set(node.parentSourceId, list)
          }

          const createChildren = (
            sourceParent: string | null,
            parentId: string
          ) => {
            const children = childLists.get(sourceParent) ?? []

            if (!children.length) {
              return
            }

            const ids = core.createElementsInParent(
              children.map((node) => ({
                type: component(node.values.kind),
                ...node.values,
                x: node.values.x + (sourceParent ? 0 : 24),
                y: node.values.y + (sourceParent ? 0 : 24),
                start: null,
                end: null
              })),
              parentId
            )

            children.forEach((node, index) => {
              const id = ids[index]

              if (!id) {
                throw new Error('Missing pasted object')
              }

              mapping.set(node.sourceId, id)
            })
            children.forEach((node) => {
              const id = mapping.get(node.sourceId)

              if (id) {
                createChildren(node.sourceId, id)
              }
            })
          }

          createChildren(null, core.getCurrentWorkspaceId())
          const updates = admitted
            .filter((node) => node.values.kind === 'arrow')
            .map((node) => {
              const elementId = mapping.get(node.sourceId)

              if (!elementId) {
                throw new Error('Missing copied object')
              }

              const rebind = (anchor: BoardValues['start']) => {
                const targetId = anchor
                  ? mapping.get(anchor.targetId)
                  : undefined

                return anchor && targetId ? { ...anchor, targetId } : null
              }

              return {
                elementId,
                values: {
                  start: rebind(node.values.start),
                  end: rebind(node.values.end)
                }
              }
            })

          if (updates.length) {
            core.updateElementProperties(updates)
          }

          return admitted
            .filter((node) => !node.parentSourceId)
            .map((node) => {
              const id = mapping.get(node.sourceId)

              if (!id) {
                throw new Error('Missing pasted root')
              }

              return id
            })
        },
        { failureKind: 'handler-error' }
      )
    },

    create(kind, patch = {}) {
      admit()
      const values = createValues(kind, patch)

      nodeRegistry.validate(values)
      admitImage(values)
      admitBindings(values)

      if (kind === 'group') {
        throw new Error('Use the group command for containers')
      }

      const workspace = core.getCurrentWorkspaceId()
      const frame = kind === 'frame' ? undefined : frameFor(values)
      const parent = frame?.id ?? workspace
      const placement = frame
        ? {
            ...values,
            ...inversePoint(frame, values),
            rotation: values.rotation - frame.rotation
          }
        : values
      const contained =
        kind === 'frame'
          ? [...projection.worldNodes.values()].filter(
              (node) =>
                node.parentId === workspace && containsNode(values, node)
            )
          : []

      return runTransaction(
        () => {
          const id = core.createElementInParent(
            {
              type: kind === 'frame' ? BOARD_FRAME : BOARD_COMPONENT,
              ...placement
            },
            parent,
            kind === 'frame' ? 0 : undefined
          )

          if (contained.length) {
            moveElementsWithGroupGeometry(core, {
              elementIds: contained.map((node) => node.id),
              targetParentId: id,
              targetIndex: 0
            })
            core.updateElementProperties(
              contained.map((node) => ({
                elementId: node.id,
                values: { x: node.x - values.x, y: node.y - values.y }
              }))
            )
          }

          return id
        },
        { failureKind: 'handler-error' }
      )
    },

    setFillVisibility(ids, visible) {
      admit()
      validatePatch({ fillVisible: visible })
      const updates = ids.map((id) => {
        const node = projection.get(id)

        if (!node) {
          throw new Error('Unknown board object')
        }

        return {
          id,
          values: {
            fillVisible: visible,
            ...(visible && node.fill === 'none'
              ? { fill: createValues(node.kind).fill }
              : {})
          }
        }
      })

      runTransaction(
        () => {
          for (const { id, values } of updates) {
            api.update([id], values)
          }
        },
        { failureKind: 'handler-error' }
      )
    },

    update(ids, patch) {
      admit()
      validatePatch(patch)
      if ('kind' in patch || 'nodeType' in patch) {
        throw new Error('Object kind is immutable')
      }

      existing(ids)
      ids.forEach((id) =>
        admitBindings({ ...projection.get(id), ...patch }, id)
      )
      ids.forEach((id) => admitImage({ ...projection.get(id), ...patch }))
      ids.forEach((id) =>
        nodeRegistry.validate({ ...projection.get(id), ...patch })
      )
      if (
        ids.some(
          (id) => core.getElementMetadata(id)?.type === EntityTypes.GROUP
        ) &&
        Object.keys(patch).some(
          (key) => !['x', 'y', 'width', 'height', 'rotation'].includes(key)
        )
      ) {
        throw new Error('Groups expose transform properties only')
      }

      runTransaction(
        () =>
          core.updateElementProperties(
            ids
              .flatMap((id) => planTransform(core, projection, id, patch))
              .map(({ id, values }) => ({ elementId: id, values }))
          ),
        { failureKind: 'handler-error' }
      )
    },

    move(updates) {
      admit()
      updates.forEach(({ x, y }) => validatePatch({ x, y }))
      const workspaceId = core.getCurrentWorkspaceId()

      if (
        !projection.frameIds.size &&
        updates.every(({ id }) => projection.get(id)?.parentId === workspaceId)
      ) {
        const batch = updates.map(({ id, x, y }) => ({
          elementId: id,
          values: { x, y }
        }))

        runTransaction(() => core.updateElementProperties(batch), {
          failureKind: 'handler-error'
        })

        return
      }

      const planned = updates.map(({ id, x, y }) => {
        const node = projection.get(id)

        if (!node) {
          throw new Error('Missing object')
        }

        const parent = projection.worldNodes.get(node.parentId)
        const pose = parent
          ? {
              ...transformPoint(parent, { x, y }),
              rotation: node.rotation + parent.rotation
            }
          : { x, y, rotation: node.rotation }
        let frame

        if (node.kind === 'frame' || parent?.kind === 'group') {
          frame = parent
        } else if (projection.frameIds.size) {
          frame = frameFor({ ...node, ...pose }, id)
        }

        const parentId = frame?.id ?? workspaceId
        const values = frame
          ? {
              ...inversePoint(frame, pose),
              rotation: pose.rotation - frame.rotation
            }
          : pose

        return { id, parentId, values, previous: node.parentId }
      })

      runTransaction(
        () => {
          for (const item of planned) {
            if (item.parentId !== item.previous) {
              const parent = core.getElementMetadata(item.parentId)

              if (!parent) {
                throw new Error('Missing destination container')
              }

              moveElementsWithGroupGeometry(core, {
                elementIds: [item.id],
                targetParentId: item.parentId,
                targetIndex: parent.childCount
              })
            }
          }

          core.updateElementProperties(
            planned.map(({ id, values }) => ({ elementId: id, values }))
          )
        },
        { failureKind: 'handler-error' }
      )
    },

    remove(ids) {
      admit()
      existing(ids)
      const removed = subtreeIds(core, ids)
      const detaching = projection
        .arrowsForTargets(removed)
        .flatMap((id) => {
          const node = projection.get(id)

          return node ? [node] : []
        })
        .filter(
          (node) =>
            !removed.has(node.id) &&
            node.kind === 'arrow' &&
            (removed.has(node.start?.targetId ?? '') ||
              removed.has(node.end?.targetId ?? ''))
        )
        .map((node) => ({
          elementId: node.id,
          values: {
            start: removed.has(node.start?.targetId ?? '') ? null : node.start,
            end: removed.has(node.end?.targetId ?? '') ? null : node.end,
            points: (() => {
              const geometry = projection.geometry.get(node.id),
                world = projection.worldNodes.get(node.id)

              if (!geometry || !world) {
                throw new Error('Missing projected arrow geometry')
              }

              return geometry.map((point) => inversePoint(world, point))
            })()
          }
        }))

      runTransaction(
        () => {
          if (detaching.length) {
            core.updateElementProperties(detaching)
          }

          const selected = core.getSelectedElementIds()
          const remaining = selected.filter((id) => !removed.has(id))

          if (remaining.length !== selected.length) {
            select(remaining, true)
          }

          core.removeSubtrees(ids)
        },
        { failureKind: 'handler-error' }
      )
    }
  }

  return api
}

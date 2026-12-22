import type { ComputedProjectionSource } from '@asyra/ui-context'
import {
  EntityTypes,
  type ComputedAttrs,
  type GroupRawData,
  type Setter
} from '@asyra/utils'
import type { PresetDependencies } from '../types.js'
import {
  deriveGroupBounds,
  transformGroupOffset,
  type GroupBounds
} from '../group-bounds.js'
import {
  layoutKeys,
  selectionBoundsKey,
  transforms,
  type BindSelectionBasis
} from '../ui/selection-bounds.js'

type Track = Parameters<NonNullable<ComputedProjectionSource['project']>>[2]
type Hierarchy = Record<string, Partial<GroupRawData>>

function bindAncestors(
  id: string,
  tree: Hierarchy,
  resolve: ComputedProjectionSource['resolve'],
  track: Track
) {
  const parents: ComputedAttrs[] = []
  let parentId = tree[id]?.parentId

  if (parentId && tree[parentId]) {
    const seen = new Set([id])

    while (parentId && tree[parentId]) {
      if (seen.has(parentId)) {
        throw new Error('Invalid cyclic selection hierarchy')
      }

      seen.add(parentId)
      const parent = resolve(parentId)

      if (!parent) {
        break
      }

      parents.push(parent)
      track(parentId, (key) =>
        transforms.has(key) ? [selectionBoundsKey] : undefined
      )
      parentId = tree[parentId].parentId
    }
  }

  return parents
}

// Content is local to the Group. Translating it only changes the position
// added to the retained offset. Scaling or rotating changes the offset itself.
function groupLayout(
  group: ComputedAttrs,
  children: GroupBounds[],
  invalidateParent?: () => void
) {
  let bounds: GroupBounds | undefined
  let offset: ReturnType<typeof transformGroupOffset> | undefined

  const content = () => (bounds ??= deriveGroupBounds(children))

  const origin = () =>
    (offset ??= transformGroupOffset(group, content(), false))

  const clearBounds = () => {
    if (bounds) {
      bounds = undefined
      offset = undefined
      invalidateParent?.()
    }
  }

  const input = Object.create(group, {
    x: {
      enumerable: true,

      get: () => group.x + origin().x
    },
    y: {
      enumerable: true,

      get: () => group.y + origin().y
    },
    width: {
      enumerable: true,

      get: () => content().width
    },
    height: {
      enumerable: true,

      get: () => content().height
    }
  }) as ComputedAttrs

  return {
    input,
    clearBounds,

    invalidateChild(key: string) {
      if (!transforms.has(key)) {
        return undefined
      }

      clearBounds()

      return layoutKeys
    },

    invalidatePose(key: string) {
      if (key !== 'rotation' && key !== 'scaleX' && key !== 'scaleY') {
        return undefined
      }

      offset = undefined

      return ['x', 'y']
    }
  }
}

function bindGroup(
  id: string,
  value: ComputedAttrs,
  tree: Hierarchy,
  resolve: ComputedProjectionSource['resolve'],
  track: Track
) {
  const seen = new Set<string>()

  function bind(
    groupId: string,
    group: ComputedAttrs,
    invalidateParent?: () => void
  ): ComputedAttrs {
    if (seen.has(groupId)) {
      throw new Error('Invalid cyclic group layout')
    }

    seen.add(groupId)

    const children: GroupBounds[] = []
    const layout = groupLayout(group, children, invalidateParent)

    track(groupId, layout.invalidatePose)
    for (const childId of tree[groupId]?.children ?? []) {
      track(childId, layout.invalidateChild)
      const child = resolve(childId)

      if (!child) {
        continue
      }

      // Geometry can be live without carrying a type. Only the hierarchy
      // owns that metadata.
      const type = tree[childId]?.type

      if (type === EntityTypes.GROUP) {
        children.push(bind(childId, child, layout.clearBounds))
      } else {
        children.push(
          type && !child.type
            ? Object.create(child, { type: { value: type } })
            : child
        )
      }
    }

    return layout.input
  }

  return bind(id, value)
}

/** Selected groups are single inputs. Their children supply local content bounds only. */
export function createPlanarUIProjection(
  deps: PresetDependencies,
  bindBasis?: BindSelectionBasis
) {
  const resolve = (id: string) =>
    (
      deps.sceneTree.getElementById(id)?.computed as
        Setter<ComputedAttrs> | undefined
    )?.data

  return deps.uiContext.createComputedProjection({
    resolve,

    project(id, value, track) {
      const tree = deps.uiContext.get<Hierarchy>('elementDataMap') ?? {}
      const type = tree[id]?.type
      const input =
        type === EntityTypes.GROUP
          ? bindGroup(id, value, tree, resolve, track)
          : value

      bindBasis?.(input, {
        type,
        parents: bindAncestors(id, tree, resolve, track)
      })

      return input
    }
  })
}

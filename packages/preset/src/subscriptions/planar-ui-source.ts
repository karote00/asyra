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

const layoutKeys = ['x', 'y', 'width', 'height'] as const
const transforms = new Set<string>([
  ...layoutKeys,
  'scaleX',
  'scaleY',
  'rotation',
  'skewX',
  'skewY'
])

/** Selected groups are single inputs. Their children supply local content bounds only. */
export function createPlanarUIProjection(deps: PresetDependencies) {
  const resolve = (id: string) =>
    (
      deps.sceneTree.getElementById(id)?.computed as
        Setter<ComputedAttrs> | undefined
    )?.data

  return deps.uiContext.createComputedProjection({
    resolve,

    project(id, value, track) {
      if (value.type && value.type !== EntityTypes.GROUP) {
        return value
      }

      const tree =
        deps.uiContext.get<Record<string, Partial<GroupRawData>>>(
          'elementDataMap'
        )

      if (tree?.[id]?.type !== EntityTypes.GROUP) {
        return value
      }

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
        let bounds: GroupBounds | undefined

        const clearBounds = () => {
          if (!bounds) {
            return
          }

          bounds = undefined
          invalidateParent?.()
        }

        const invalidate = (key: string) => {
          if (!transforms.has(key)) {
            return undefined
          }

          clearBounds()

          return layoutKeys
        }

        const children: GroupBounds[] = []

        for (const childId of tree?.[groupId]?.children ?? []) {
          track(childId, invalidate)
          const child = resolve(childId)

          if (!child) {
            continue
          }

          children.push(
            tree?.[childId]?.type === EntityTypes.GROUP
              ? bind(childId, child, clearBounds)
              : child
          )
        }

        const content = () => (bounds ??= deriveGroupBounds(children))

        // The rectangle is in the group's own basis. Apply the group's
        // linear transform before adding its parent-local translation.
        const offset = () => transformGroupOffset(group, content(), false)

        // Keep non-layout fields on the original computed container. Root
        // translation consumes the existing child union, even during a drag.
        return Object.create(group, {
          x: {
            enumerable: true,

            get: () => group.x + offset().x
          },
          y: {
            enumerable: true,

            get: () => group.y + offset().y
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
      }

      return bind(id, value)
    }
  })
}

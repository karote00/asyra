import { requireNodeFields } from '../../workspace/nodes'
import { CommonApiInputError } from '../common-api-input-error'
import { hasSizeEdit, requireSizeEditTarget } from './geometry-policy'
import { runTransaction, type PropertyMutationReceipt } from '@asyra/core'
import {
  TEXT_COMPONENT_TYPE,
  projectGroupGeometryPropertyUpdates
} from '@asyra/preset'
import {
  EntityTypes,
  measureBrowserDragPhase,
  type DataTypes,
  type EVENT_OPTIONS
} from '@asyra/utils'
import core from '../../contexts'
import { affectsTextLayout, projectTextLayoutUpdate } from '../text-layout'

const GROUP_GEOMETRY_KEYS = new Set(['x', 'y', 'width', 'height'])

export const updateElementProperties = (
  elementIds: readonly string[],
  values: Readonly<Record<string, DataTypes>>,
  options?: EVENT_OPTIONS
): PropertyMutationReceipt => {
  const keys = Object.keys(values ?? {})

  requireNodeFields(elementIds, values)

  if (elementIds.length === 0) {
    return Object.freeze({ acceptedIds: Object.freeze([]), changed: false })
  }

  return measureBrowserDragPhase('canonical:updateElementProperties', () => {
    return runTransaction(() => {
      const size = hasSizeEdit(values)
      const layout = affectsTextLayout(keys)
      const geometry = keys.some((key) => GROUP_GEOMETRY_KEYS.has(key))
      const explicitGroupElementIds: string[] = []
      const directRequest = elementIds.map((elementId) => {
        const type =
          size || layout || geometry
            ? core.getElementMetadata(elementId)?.type
            : undefined

        if (size) {
          requireSizeEditTarget(elementId, type)
        }

        if (geometry && type === EntityTypes.GROUP) {
          explicitGroupElementIds.push(elementId)
        }

        return {
          elementId,
          values:
            layout && type
              ? projectTextLayoutUpdate(elementId, values, type, layout)
              : values
        }
      })
      let request: Parameters<typeof core.updateElementProperties>[0] =
        directRequest

      if (explicitGroupElementIds.length) {
        try {
          request = projectGroupGeometryPropertyUpdates(
            core,
            directRequest,
            explicitGroupElementIds
          )
        } catch (error) {
          if (error instanceof RangeError) {
            throw new CommonApiInputError(error.message, {
              operation: 'resize-group'
            })
          }

          throw error
        }

        if ('width' in values || 'height' in values) {
          request = request.map((update) => {
            const { width, height } = update.values

            if (
              typeof width !== 'number' ||
              typeof height !== 'number' ||
              core.getElementMetadata(update.elementId)?.type !==
                TEXT_COMPONENT_TYPE
            ) {
              return update
            }

            return {
              ...update,
              values: {
                ...update.values,
                ...projectTextLayoutUpdate(
                  update.elementId,
                  { width, height },
                  TEXT_COMPONENT_TYPE
                )
              }
            }
          })
        }
      }

      const result = core.updateElementProperties(request, options)

      return Object.freeze({
        acceptedIds: Object.freeze([...new Set(elementIds)]),
        changed: result.changed
      })
    })
  })
}

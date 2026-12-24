import type { Core } from '@asyra/core'
import { SCENE_TREE_ACTIONS } from '@asyra/utils'
import { supportsSizeEdits } from '../../common-apis/element/geometry-policy'
import { UI_PROPERTIES } from '../../constants/ui-properties'

const ELEMENT_TYPE_LABELS: Record<string, string> = {
  rect: 'rectangle',
  oval: 'oval',
  vector: 'vector path',
  frame: 'frame',
  group: 'group',
  workspace: 'workspace',
  element: 'element'
}

const toSentenceCase = (value: string) => {
  if (!value) {
    return ''
  }

  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()
}

export interface SelectionInspector extends Record<string, unknown> {
  title: string
  dimensionsUnavailable: boolean
  ownerId: string | null
  singleType?: string
}

/** UI Context owns the collector for the lifetime of the selected inputs. */
export function initSelectionInspector(
  define: Core['defineUIProperty'],
  getRows: () => Readonly<Record<string, { type?: string }>>
) {
  define<SelectionInspector | null>(UI_PROPERTIES.SELECTION_INSPECTOR, {
    defaultValue: null,
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      key: 'type',
      onSelectionChange: true
    },

    collect() {
      let rows = getRows()
      let type: string | undefined
      let mixed = false
      let dimensionsUnavailable = false
      let ownerId: string | null = null
      let count = 0

      return {
        canExtend(delta) {
          if (delta.removed.length) {
            if (
              mixed ||
              delta.current.size === 1 ||
              count === delta.removed.length
            ) {
              return false
            }

            count -= delta.removed.length
          }

          if (delta.added.length) {
            rows = getRows()
          }

          return true
        },

        add(_input, id) {
          ownerId = ++count === 1 ? id : null
          const current = rows[id]?.type

          if (!current) {
            return
          }

          type ??= current
          mixed ||= type !== current
          dimensionsUnavailable ||= !supportsSizeEdits(current)
          if (mixed && dimensionsUnavailable) {
            return false
          }
        },

        result() {
          let title = 'Element'

          if (mixed) {
            title = 'Selection'
          } else if (type) {
            title = toSentenceCase(
              ELEMENT_TYPE_LABELS[type] ?? type.replace(/[-_]/g, ' ')
            )
          }

          return {
            title,
            dimensionsUnavailable,
            ownerId,
            singleType: ownerId ? type : undefined
          }
        }
      }
    }
  })
}

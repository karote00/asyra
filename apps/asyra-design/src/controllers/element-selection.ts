import { getFeatureRegistry } from '@asyra/core'
import type { EVENT_OPTIONS, Rect } from '@asyra/utils'
import { SelectionChannels } from '@asyra/preset'
import core from '../contexts'
import { FeatureNames } from '../constants'
import type { selectionFeature } from '../features/selection'

// Internal live membership. Only the snapshot API belongs on the SDK surface.
export const selectedElements = (): ReadonlySet<string> =>
  core.getSelection(SelectionChannels.ELEMENT)?.getSelectedIds() ??
  new Set<string>()

function selectionCommands() {
  return getFeatureRegistry().getAPI(FeatureNames.SELECTION) as Partial<
    typeof selectionFeature.api
  >
}

export function selectElements(
  elementIds: string[],
  options?: EVENT_OPTIONS,
  required = false
) {
  const select = selectionCommands().selectElements

  if (required && !select) {
    throw new Error('Disabled Design feature: select')
  }

  select?.(elementIds, options)
}

export const selectArea = (
  bounds: Rect,
  initialIds: readonly string[],
  options?: EVENT_OPTIONS
) => selectionCommands().selectArea?.(bounds, initialIds, options)

export const toggleElementSelection = (id: string) =>
  selectionCommands().toggleSelection?.(id)

export const clearSelection = () => selectionCommands().clearSelection?.()

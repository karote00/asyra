import { UI_PROPERTIES } from '../constants/ui-properties'
import type { SelectionInspector } from '../init/derived-state/selection-inspector'
import { useProperty } from '../hooks'

export const useElementSelection = (): Set<string> =>
  useProperty<Set<string>>('elementSelection')

export const useSelectionInspector = () =>
  useProperty<SelectionInspector | null>(UI_PROPERTIES.SELECTION_INSPECTOR)

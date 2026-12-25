import { useSyncExternalStore } from 'react'
import type { GroupRawData } from '@asyra/utils'
import {
  groupSelectionRelations,
  PresetSystemPropertyKeys
} from '@asyra/preset'
import core from '../contexts'

export function createRowState(
  read: (id: string) => Partial<GroupRawData> | undefined
) {
  const selection = core.getUIPropertySubject<Set<string>>('elementSelection')
  const hover = core.getUIPropertySubject<string | null>(
    PresetSystemPropertyKeys.HOVERED_ELEMENT_ID
  )
  const empty = new Set<string>()

  const selected = () => selection?.getValue() ?? empty

  const childrenOf = (id: string) => read(id)?.children

  let previous: ReadonlySet<string> | undefined
  let relationFor: ReturnType<typeof groupSelectionRelations>

  return {
    selected,

    subscribeSelection(callback: () => void) {
      const subscription = selection?.subscribe(callback)

      return () => subscription?.unsubscribe()
    },

    subscribeHover(callback: () => void) {
      const subscription = hover?.subscribe(callback)

      return () => subscription?.unsubscribe()
    },

    relation(id: string) {
      const ids = selected()

      if (ids !== previous) {
        relationFor = groupSelectionRelations(ids, read, childrenOf)
        previous = ids
      }

      return relationFor(id)
    },

    hovered: (id: string) => hover?.getValue() === id
  }
}

export type RowState = ReturnType<typeof createRowState>

export function useRowState(rows: RowState, id: string) {
  const isSelected = useSyncExternalStore(rows.subscribeSelection, () =>
    rows.selected().has(id)
  )
  const hovered = useSyncExternalStore(rows.subscribeHover, () =>
    rows.hovered(id)
  )

  return {
    isSelected,
    isHovered: hovered
  }
}

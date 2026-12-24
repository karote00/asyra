import type { EVENT_OPTIONS } from '@asyra/utils'

export interface SelectionPreview {
  /** A reset supplies all current ranks. Subsequent samples contain changes only. */
  updateRanked(
    changes: import('@asyra/utils').RankedChanges,
    resolve: (id: string) => string | null,
    initialIds?: readonly string[]
  ): void
  update(ids: string[]): void
  commit(options?: EVENT_OPTIONS): void
  cancel(): void
}

export interface ElementSelectionActionAPIs {
  beginSelectionPreview: (channel: string) => SelectionPreview
  selectByChannel: (
    channel: string,
    ids: string[],
    options?: EVENT_OPTIONS
  ) => void
  selectElements: (elementIds: string[], options?: EVENT_OPTIONS) => void
  selectVectorPoints: (pointIds: string[], options?: EVENT_OPTIONS) => void
  selectVectorSegments: (segmentIds: string[], options?: EVENT_OPTIONS) => void
}

export type ElementSelectionAPIs = ElementSelectionActionAPIs

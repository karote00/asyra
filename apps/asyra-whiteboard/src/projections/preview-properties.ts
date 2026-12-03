import { uiContext, type Core } from '@asyra/core'
import type { ComputedAttrs } from '@asyra/utils'
import type { BoardProjection } from './board'

import { geometryFields as geometry } from '../init/inspector-properties'

// Preset observers receive the committed batch. During a gesture, feed only
// the scalar geometry aggregates from the already refreshed local rows.
export function projectPreviewProperties(
  core: Core,
  projection: BoardProjection,
  fields: ReadonlyMap<string, ReadonlySet<string>>
) {
  const selectedIds = core.getUIProperty<Set<string>>('elementSelection')

  if (!selectedIds?.size) {
    return
  }

  const keys = new Set<string>()

  for (const [id, changed] of fields) {
    if (selectedIds.has(id)) {
      for (const key of geometry) {
        if (changed.has(key)) {
          keys.add(key)
        }
      }
    }
  }

  if (!keys.size) {
    return
  }

  const elements: Pick<ComputedAttrs, (typeof geometry)[number]>[] = []

  for (const id of selectedIds) {
    const node = projection.get(id)

    if (node) {
      // Scalar aggregates access only the requested geometry fields.
      elements.push(node)
    }
  }

  uiContext.recomputeProperties([...keys], {
    selectedIds,
    elements: elements as ComputedAttrs[]
  })
}

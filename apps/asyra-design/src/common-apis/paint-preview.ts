import type { FillPatch, FillTarget } from './fills'
import type { StrokePatch } from './strokes'
import core from '../contexts'
import { CommonApiInputError } from './common-api-input-error'

const previewPaint = (
  key: 'fills' | 'strokes',
  updates: readonly { elementId: string; id: string; patch: object }[]
) => {
  const rows = updates.map(({ elementId, id, patch }) => {
    const items = core.getElementComputedData(elementId, [key])?.[key]
    const index = Array.isArray(items)
      ? items.findIndex((item) => item.id === id)
      : -1

    if (!Array.isArray(items) || index < 0) {
      throw new CommonApiInputError('Missing paint row for preview', {
        field: key,
        elementId,
        id
      })
    }

    const next = items.slice()

    next[index] = { ...items[index], ...patch }

    return { elementId, values: { [key]: next } }
  })

  core.updateLocalComputedData(rows)
}

export const discardPaintPreview = (ids: readonly string[]) =>
  core.projectLocalComputedDataForElements(ids)

export const previewFill = (
  elementId: string,
  id: string,
  patch: FillPatch
) => {
  previewPaint('fills', [{ elementId, id, patch }])
}

export const previewFills = (
  targets: readonly FillTarget[],
  patch: FillPatch
) => {
  previewPaint(
    'fills',
    targets.map(({ elementId, fillId }) => ({ elementId, id: fillId, patch }))
  )
}

export const previewStroke = (
  elementId: string,
  id: string,
  patch: StrokePatch
) => {
  previewPaint('strokes', [{ elementId, id, patch }])
}

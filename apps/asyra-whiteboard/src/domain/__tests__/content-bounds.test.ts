import { prepareArrowPresentation } from '../arrow-label'
import { expect, it } from 'vitest'
import { DEFAULT_VALUES } from '../model'
import { contentLocalBounds, placedLabel } from '../content-bounds'

it('shares routed path and prepared label extents with rendering without measuring text', () => {
  const data = {
    ...DEFAULT_VALUES,
    kind: 'arrow' as const,
    width: 100,
    height: 80,
    resolvedPoints: [
      { x: -20, y: 0 },
      { x: 100, y: 0 }
    ],
    labelLayout: {
      text: 'A',
      x: 8,
      y: 8,
      width: 200,
      height: 40,
      lineHeight: 26
    }
  }

  const presentation = {
    ...data,
    arrowPresentation: prepareArrowPresentation(
      data.resolvedPoints,
      data.labelLayout,
      0.5,
      data.borderWidth
    )
  }

  expect(placedLabel(presentation)).toMatchObject({ x: -60, y: -20 })
  expect(contentLocalBounds(presentation)).toEqual({
    x: -76,
    y: -34,
    width: 232,
    height: 68
  })
  expect(data.labelLayout).toMatchObject({ x: 8, y: 8 })
  expect(
    placedLabel({
      ...presentation,
      arrowPresentation: { paths: [], head: [] },
      resolvedPoints: []
    })
  ).toBeUndefined()
})

it('preserves rectangle bounds and includes degenerate stroke extents', () => {
  expect(contentLocalBounds(DEFAULT_VALUES)).toEqual({
    x: 0,
    y: 0,
    width: DEFAULT_VALUES.width,
    height: DEFAULT_VALUES.height
  })
  expect(
    contentLocalBounds({
      ...DEFAULT_VALUES,
      kind: 'draw',
      points: [{ x: 0, y: 0 }]
    })
  ).toEqual({
    x: -12,
    y: -12,
    width: 24,
    height: 24
  })
})

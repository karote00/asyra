// @vitest-environment node
import { RenderGraphics } from '@asyra/render'
import { expect, it } from 'vitest'
import { prepareShape } from '../../domain/shape-path'
import { createValues } from '../../domain/model'
import { borderQuads, renderBorder } from '../curved-border'
import { MAX_ZOOM } from '../../config/navigation'

it.each([
  [40, 32],
  [180, 120],
  [480, 240]
])(
  'bounds ellipse chord error and keeps a closed centered stroke on %i by %i',
  (width, height) => {
    const { shapeOutline: outline } = prepareShape(
      createValues('ellipse', { width, height })
    )

    expect(outline.at(-1)).toEqual(outline[0])
    const quads = borderQuads(outline, 2)

    expect(quads).toHaveLength(outline.length - 1)
    quads.forEach((quad, i) => {
      const a = outline[i],
        b = outline[i + 1],
        next = quads[(i + 1) % quads.length]

      if (!a || !b || !quad[0] || !quad[1] || !next) {
        throw new Error('Missing stroke edge')
      }

      const midpointRadius = Math.hypot(
        (a.x + b.x) / width - 1,
        (a.y + b.y) / height - 1
      )

      expect(
        ((Math.abs(1 - midpointRadius) * Math.max(width, height)) / 2) *
          MAX_ZOOM
      ).toBeLessThanOrEqual(0.35)
      expect(quad[2]).toBe(next[1])
      expect(quad[3]).toBe(next[0])
      const dx = b.x - a.x,
        dy = b.y - a.y

      for (const point of [quad[0], quad[1]]) {
        const distance =
          Math.abs(dx * (point.y - a.y) - dy * (point.x - a.x)) /
          Math.hypot(dx, dy)

        expect(distance).toBeCloseTo(1, 7)
      }
    })
  }
)

it('retains a single Core mesh through paint and size changes and removes it when switching stroke style', () => {
  const graphic = new RenderGraphics()
  const shape = createValues('ellipse')
  const data = { ...shape, ...prepareShape(shape) }

  renderBorder(graphic, data)
  expect(graphic.children).toHaveLength(1)
  const mesh = graphic.children[0]

  renderBorder(graphic, { ...data, border: '#ff0000' })
  expect(graphic.children[0]).toBe(mesh)
  const wider = { ...shape, width: 300 }

  renderBorder(graphic, { ...wider, ...prepareShape(wider) })
  expect(graphic.children[0]).toBe(mesh)
  renderBorder(graphic, { ...data, borderStyle: 'dashed' })
  expect(graphic.children).toHaveLength(0)
  renderBorder(graphic, { ...data, borderWidth: 100 })
  expect(graphic.children).toHaveLength(0)
  graphic.destroy({ children: true })
})

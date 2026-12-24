import { expect, it, vi } from 'vitest'
import { createOverlayLayerRegistration, RenderGraphics } from '@asyra/render'
import { type Core } from '@asyra/core'
import { drawGraphics, disposeObject } from '@asyra/preset/spatial-engine'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { createSelectionFeedback } from '../selection-feedback.js'

/** Public adapter contracts; failures remain open until the provider owner is reviewed. */
it('paints each independent overlay line once without repainting earlier styles', () => {
  const registration = createOverlayLayerRegistration({
    name: 'independent-lines',

    update(canvas) {
      canvas.line(
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { width: 1, color: 0xff0000 }
      )
      canvas.line(
        { x: 0, y: 10 },
        { x: 10, y: 10 },
        { width: 1, color: 0x0000ff }
      )

      return true
    }
  })

  registration.update?.()
  const graphics = registration.layer.children[0]

  if (!(graphics instanceof RenderGraphics)) {
    throw new Error('Missing overlay graphics')
  }

  const painted = drawGraphics(graphics.getDrawOperations(), (paint) => ({
    color: typeof paint.color === 'number' ? paint.color : 0,
    alpha: 1
  }))

  try {
    expect(painted.children).toHaveLength(2)
  } finally {
    disposeObject(painted)
    registration.layer.destroy()
  }
})

it('paints the twelve selection edges as twelve provider primitives', () => {
  const feedback = createSelectionFeedback(
    {
      projectSpatialPoint: (point: readonly number[]) => ({
        point: { x: point[0] + point[2] * 0.35, y: point[1] + point[2] * 0.6 },
        depth: 0
      }),

      unregisterRenderLayer: vi.fn()
    } as unknown as Core,
    {
      readBounds: () => ({ min: [0, 0, 0], max: [1, 2, 3] })
    } as unknown as MemberGeometry,
    () => ({ ids: new Set(['selected']), hover: null })
  )

  feedback.registration.update?.()
  expect(feedback.snapshot().edges).toBe(12)
  const graphics = feedback.registration.layer.children[0]

  if (!(graphics instanceof RenderGraphics)) {
    throw new Error('Missing feedback graphics')
  }

  const painted = drawGraphics(graphics.getDrawOperations(), () => ({
    color: 0x2563eb,
    alpha: 1
  }))

  try {
    expect(painted.children).toHaveLength(12)
  } finally {
    disposeObject(painted)
    feedback.dispose()
  }
})

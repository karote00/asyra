// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { RenderGraphics } from '../types/render-object.js'

describe('engine-neutral stroke joins', () => {
  it.each(['round', 'bevel', 'miter'] as const)(
    'preserves an explicit %s join through prepared draw operations',
    (join) => {
      const graphics = new RenderGraphics()

      graphics.moveTo(0, 0).lineTo(10, 20).lineTo(20, 0)
      graphics.stroke({ color: '#334155', width: 2, join })
      expect(graphics.getDrawOperations().at(-1)).toEqual({
        type: 'stroke',
        paint: { color: '#334155' },
        width: 2,
        join
      })
    }
  )

  it('leaves the engine default join unspecified', () => {
    const graphics = new RenderGraphics()

    graphics.stroke({ color: '#334155', width: 2 })
    expect(graphics.getDrawOperations().at(-1)).not.toHaveProperty('join')
  })

  it.each(['rounded', null, 1])('rejects an unsupported join %s', (join) => {
    const graphics = new RenderGraphics()

    expect(() => graphics.stroke({ color: '#334155', width: 2, join })).toThrow(
      'Unsupported stroke join'
    )
    expect(graphics.getDrawOperations()).toHaveLength(0)
  })
})

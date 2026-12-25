import { RenderGraphics } from '@asyra/render'
import type { BoardRenderValues } from '../domain/content-bounds'
import type { ArrowPresentation } from '../domain/arrow-label'

const heads = new WeakMap<
  RenderGraphics,
  { graphic: RenderGraphics; angle: number; color: string; width: number }
>()

// An unclipped, opaque arrowhead is rigid. Retain it in the connector's
// own scene slot while its shaft bends, without adding objects per leg.
export function retainHead(
  g: RenderGraphics,
  data: BoardRenderValues,
  presentation?: ArrowPresentation
) {
  const vertices = presentation?.head[0]?.points
  const tip = vertices?.[1],
    wing = vertices?.[0]
  const { border: color, borderWidth: width } = data
  const active =
    vertices &&
    tip &&
    wing &&
    vertices.length === 3 &&
    presentation?.head.length === 1 &&
    !presentation.label &&
    data.borderStyle === 'solid' &&
    color !== 'none' &&
    width > 0 &&
    data.opacity === 1
  let state = heads.get(g)

  if (state && (!active || state.color !== color || state.width !== width)) {
    g.removeChild(state.graphic)
    state.graphic.destroy()
    heads.delete(g)
    state = undefined
  }

  if (!active) {
    return false
  }

  const angle = Math.atan2(tip.y - wing.y, tip.x - wing.x)

  if (!state) {
    const graphic = new RenderGraphics()

    graphic.batched = true
    graphic.eventMode = 'none'
    graphic
      .poly(
        vertices.map((p) => ({ x: p.x - tip.x, y: p.y - tip.y })),
        false
      )
      .stroke({ color, width, join: 'round' })
    g.addChild(graphic)
    state = { graphic, color, width, angle }
    heads.set(g, state)
  }

  const { graphic } = state

  if (graphic.x !== tip.x || graphic.y !== tip.y) {
    graphic.position.set(tip.x, tip.y)
  }

  if (graphic.rotation !== angle - state.angle) {
    graphic.rotation = angle - state.angle
  }

  return true
}

import { RenderGraphics, type EngineNeutralRenderStrategy } from '@asyra/render'
import { isFiniteNumber } from '@asyra/utils'

// The registry admits subsets of position fields. Keep the ordinary
// finite-number semantics for each field and issue one engine position command.
export const positionBatch: NonNullable<
  EngineNeutralRenderStrategy['directPropertyBatch']
> = {
  keys: ['x', 'y'],

  update(graphic, changes) {
    const x = changes[0].key === 'x' ? changes[0].after : changes[1]?.after
    const y = changes[0].key === 'y' ? changes[0].after : changes[1]?.after

    if (isFiniteNumber(x) && isFiniteNumber(y)) {
      graphic.position.set(x, y)
    } else if (isFiniteNumber(x)) {
      graphic.x = x
    } else if (isFiniteNumber(y)) {
      graphic.y = y
    }
  },

  updateMany(graphics, rows, batch) {
    if (RenderGraphics.updatePositions(graphics, rows, batch)) {
      return true
    }

    for (let i = 0; i < rows.length; i++) {
      positionBatch.update(graphics[i], rows[i].changes)
    }

    return true
  }
}

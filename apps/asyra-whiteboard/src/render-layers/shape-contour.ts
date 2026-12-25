import type { OverlayCanvas, OverlayStrokeStyle } from '@asyra/render'
import type { ShapePath } from '../domain/shape-path'
import type { Point } from '../domain/model'

/** Core owns adaptive screen-space curve sampling, joins and engine dispatch. */
export function drawShapeContour(
  canvas: OverlayCanvas,
  path: ShapePath,
  project: (point: Point) => Point,
  stroke: OverlayStrokeStyle
) {
  for (const segment of path) {
    if (segment.type === 'line') {
      canvas.line(project(segment.from), project(segment.to), stroke)
    } else {
      canvas.bezierCurve(
        project(segment.from),
        project(segment.control1),
        project(segment.control2),
        project(segment.to),
        stroke
      )
    }
  }
}

import type { BoardController } from '../controllers/board'
import { useView } from './hooks'
import { shapeOutline } from '../domain/outline'

export function DrawingPreview({
  controller
}: {
  controller: BoardController
}) {
  const preview = useView(controller, 'preview'),
    camera = useView(controller, 'camera'),
    zoom = useView(controller, 'zoom')

  if (!preview) {
    return null
  }

  const x = Math.min(preview.start.x, preview.end.x),
    y = Math.min(preview.start.y, preview.end.y),
    width = Math.abs(preview.end.x - preview.start.x),
    height = Math.abs(preview.end.y - preview.start.y)
  let points = ['draw', 'arrow'].includes(preview.tool)
    ? preview.points
    : [preview.start, preview.end]

  if (!['draw', 'arrow'].includes(preview.tool)) {
    points = shapeOutline({
      kind: preview.tool === 'ellipse' ? 'ellipse' : 'rectangle',
      width,
      height,
      radius: preview.tool === 'select' ? 0 : 8
    }).map((point) => ({ x: point.x + x, y: point.y + y }))
  }

  return (
    <svg
      data-drawing-preview
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {preview.blocked && (
        <text
          x={camera.x + preview.end.x * zoom + 12}
          y={camera.y + preview.end.y * zoom - 12}
          fill="#b45309"
          fontSize={12}
        >
          Move outside overlapping objects
        </text>
      )}
      <g transform={`translate(${camera.x},${camera.y}) scale(${zoom})`}>
        <polyline
          points={points.map((point) => `${point.x},${point.y}`).join(' ')}
          fill="none"
          stroke="#4f46e5"
          strokeWidth={preview.tool === 'select' ? 1 / zoom : 2}
          strokeDasharray={
            preview.tool === 'select' ? `${4 / zoom} ${3 / zoom}` : undefined
          }
        />
      </g>
    </svg>
  )
}

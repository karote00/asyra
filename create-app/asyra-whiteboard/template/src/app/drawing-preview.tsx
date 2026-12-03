import type { BoardController } from '../controllers/board'
import { useView } from './hooks'

/** Accessible feedback accompanies the registered canvas overlay. */
export function DrawingPreview({
  controller
}: {
  controller: BoardController
}) {
  const preview = useView(controller, 'preview')
  const camera = useView(controller, 'camera')
  const zoom = useView(controller, 'zoom')

  if (!preview) {
    return null
  }

  return (
    <div data-drawing-preview className="pointer-events-none absolute inset-0">
      <span className="sr-only">
        {preview.tool === 'select' ? 'Selecting objects' : 'Drawing preview'}
      </span>
      {preview.blocked && (
        <span
          className="absolute whitespace-nowrap text-xs text-amber-700"
          style={{
            left: camera.x + preview.end.x * zoom + 12,
            top: camera.y + preview.end.y * zoom - 20
          }}
        >
          Move outside overlapping objects
        </span>
      )}
    </div>
  )
}

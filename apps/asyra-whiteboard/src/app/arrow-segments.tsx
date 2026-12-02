import type { Point } from '../domain/model'

export function ArrowSegments({
  points,
  camera,
  zoom
}: {
  points: readonly Point[]
  camera: Point
  zoom: number
}) {
  return points.slice(1).map((b, index) => {
    const a = points[index]

    if (!a) {
      throw new Error('Missing arrow segment start')
    }

    const dx = b.x - a.x,
      dy = b.y - a.y
    const length = Math.hypot(dx, dy)

    if (length < 1e-7) {
      return null
    }

    let cursor = 'move'

    if (Math.abs(dy) < 1e-7) {
      cursor = 'ns-resize'
    } else if (Math.abs(dx) < 1e-7) {
      cursor = 'ew-resize'
    }

    return (
      <button
        key={index}
        type="button"
        aria-label={`Move arrow segment ${index + 1}`}
        title="Drag to adjust this segment; double-click to edit text"
        data-board-pointer="segment"
        data-connection-segment={index}
        // Native focus changes clear Core held keys; the canvas owns drag focus.
        onMouseDown={(event) => event.preventDefault()}
        className="group pointer-events-auto absolute z-[5] flex h-3 items-center justify-center border-0 bg-transparent p-0 focus:outline-none"
        style={{
          left: camera.x + ((a.x + b.x) / 2) * zoom,
          top: camera.y + ((a.y + b.y) / 2) * zoom,
          width: length * zoom,
          cursor,
          transform: `translate(-50%, -50%) rotate(${Math.atan2(dy, dx)}rad)`
        }}
      >
        <span className="h-[5px] w-[5px] shrink-0 border border-blue-500 bg-white group-hover:border-2 group-focus-visible:border-2" />
      </button>
    )
  })
}

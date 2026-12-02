import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { orbitSpatialCamera, type SpatialCamera } from '@asyra/preset/spatial'
import { calculateZoomToCenter, type ViewportState } from '@asyra/utils'
import { wheelDistanceFactor } from '../viewport/viewport-camera'

export const initialCamera: SpatialCamera = {
  kind: 'camera',
  position: [0.53, 0.43, 1],
  target: [0, 0, 0],
  fov: 45,
  near: 0.01,
  far: 10
}
const orbitLimits = { minPolar: Math.PI / 12, maxPolar: Math.PI * 0.46 }

type Point = ViewportState['position']
const homeFrame: ViewportState = { scale: 1, position: { x: 0, y: 0 } }
const viewCenter = { x: 233, y: 130 }
const minScale = 0.5,
  maxScale = 8,
  zoomStep = 1.25
const navigationButton =
  'touch-manipulation border-sim-viewport-divider bg-transparent px-2 py-1 text-sim-viewport-text hover:bg-sim-viewport-divider'

function reframe(
  frame: ViewportState,
  factor: number,
  from: Point,
  to = from
): ViewportState {
  const nextScale = Math.min(maxScale, Math.max(minScale, frame.scale * factor))

  if (nextScale === frame.scale && from.x === to.x && from.y === to.y) {
    return frame
  }

  const { position } = calculateZoomToCenter({
    currentScale: frame.scale,
    currentPosition: frame.position,
    nextScale,
    center: from
  })

  return {
    scale: nextScale,
    position: { x: position.x + to.x - from.x, y: position.y + to.y - from.y }
  }
}

function midpoint(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

// Input coordinates use the fixed outer SVG, including its letterbox margins.
function localPoint(svg: SVGSVGElement, point: Point) {
  const transform = svg.getScreenCTM()

  if (!transform) {
    return null
  }

  return new DOMPoint(point.x, point.y).matrixTransform(transform.inverse())
}

export function OrbitViewport({
  camera,
  setCamera,
  equipment,
  children
}: {
  camera: SpatialCamera
  setCamera: (value: SpatialCamera) => void
  equipment: boolean
  children: ReactNode
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [frame, setFrame] = useState(homeFrame)
  const points = useRef(new Map<number, Point>())
  const orbit = useRef<{
    start: Point
    width: number
    height: number
    camera: SpatialCamera
  } | null>(null)
  const release = useCallback(() => {
    const ids = Array.from(points.current.keys())

    points.current.clear()
    orbit.current = null
    for (const id of ids) {
      if (svg.current?.hasPointerCapture(id)) {
        svg.current.releasePointerCapture(id)
      }
    }
  }, [])

  useLayoutEffect(() => () => release(), [release, equipment])
  useEffect(() => {
    const node = svg.current

    if (!node) {
      return
    }

    const wheel = (event: WheelEvent) => {
      const factor = wheelDistanceFactor(event, node.clientHeight)

      if (factor === 1) {
        return
      }

      const at = localPoint(node, { x: event.clientX, y: event.clientY })

      if (!at) {
        return
      }

      event.preventDefault()
      setFrame((current) => reframe(current, 1 / factor, at))
    }

    node.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('blur', release)

    return () => {
      node.removeEventListener('wheel', wheel)
      window.removeEventListener('blur', release)
      release()
    }
  }, [release])

  function reset() {
    release()
    setFrame(homeFrame)
    setCamera(initialCamera)
  }

  function zoom(factor: number) {
    setFrame((current) => reframe(current, factor, viewCenter))
  }

  function begin(event: ReactPointerEvent<SVGSVGElement>) {
    const active = points.current

    if (
      event.button !== 0 ||
      active.size >= 2 ||
      (!active.size && !event.isPrimary) ||
      (active.size && event.pointerType !== 'touch')
    ) {
      return
    }

    const start = { x: event.clientX, y: event.clientY }
    const node = event.currentTarget
    const box = node.getBoundingClientRect()

    if (!box.width || !box.height) {
      return
    }

    active.set(event.pointerId, start)
    orbit.current =
      active.size === 1 && !event.shiftKey
        ? { start, width: box.width, height: box.height, camera }
        : null
    node.setPointerCapture(event.pointerId)
  }

  function move(event: ReactPointerEvent<SVGSVGElement>) {
    const active = points.current
    const previous = active.get(event.pointerId)

    if (!previous) {
      return
    }

    const node = event.currentTarget

    if (!(event.buttons & 1) || !node.hasPointerCapture(event.pointerId)) {
      release()

      return
    }

    const next = { x: event.clientX, y: event.clientY }

    active.set(event.pointerId, next)
    const start = orbit.current

    if (start) {
      setCamera(
        orbitSpatialCamera(
          start.camera,
          ((start.start.x - next.x) * 2 * Math.PI) / start.width,
          ((start.start.y - next.y) * Math.PI) / start.height,
          orbitLimits
        )
      )

      return
    }

    const other = Array.from(active.entries()).find(
      ([id]) => id !== event.pointerId
    )?.[1]
    let factor = 1,
      from = previous,
      to = next

    if (other) {
      const before = Math.hypot(previous.x - other.x, previous.y - other.y)
      const after = Math.hypot(next.x - other.x, next.y - other.y)

      if (before > 0 && after > 0) {
        factor = after / before
      }

      from = midpoint(previous, other)
      to = midpoint(next, other)
    }

    const a = localPoint(node, from),
      b = localPoint(node, to)

    if (a && b) {
      setFrame((current) => reframe(current, factor, a, b))
    }
  }

  function end(event: ReactPointerEvent<SVGSVGElement>) {
    if (points.current.has(event.pointerId)) {
      release()
    }
  }

  const atHome =
    camera === initialCamera &&
    frame.scale === 1 &&
    Math.abs(frame.position.x) + Math.abs(frame.position.y) < 1e-7

  return (
    <>
      <div className="h-[clamp(160px,min(62vw,30dvh),320px)] sm:h-[clamp(215px,43dvh,440px)] lg:h-[clamp(360px,55dvh,580px)]">
        <svg
          ref={svg}
          viewBox="0 0 466 260"
          role="img"
          aria-label={
            equipment
              ? 'Wafer immersion'
              : 'Three-dimensional material topography'
          }
          tabIndex={0}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown + - Home"
          className="block h-full w-full cursor-grab touch-none select-none active:cursor-grabbing focus-visible:outline focus-visible:outline-2"
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={(event) => {
            if (event.target === event.currentTarget) {
              end(event)
            }
          }}
          onKeyDown={(event) => {
            if (event.ctrlKey || event.metaKey || event.altKey) {
              return
            }

            const axes: Record<string, [number, number]> = {
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
              ArrowUp: [0, -1],
              ArrowDown: [0, 1]
            }
            const delta = axes[event.key]

            if (event.key === 'Home') {
              reset()
            } else if (event.key === '+' || event.key === '=') {
              zoom(zoomStep)
            } else if (event.key === '-') {
              zoom(1 / zoomStep)
            } else if (delta && event.shiftKey) {
              setFrame((current) =>
                reframe(
                  current,
                  1,
                  { x: 0, y: 0 },
                  { x: 20 * delta[0], y: 20 * delta[1] }
                )
              )
            } else if (delta) {
              setCamera(
                orbitSpatialCamera(
                  camera,
                  (delta[0] * Math.PI) / 12,
                  (delta[1] * Math.PI) / 12,
                  orbitLimits
                )
              )
            } else {
              return
            }

            event.preventDefault()
          }}
        >
          <g
            transform={`translate(${frame.position.x} ${frame.position.y}) scale(${frame.scale})`}
          >
            {children}
          </g>
        </svg>
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 border-t border-sim-viewport-divider bg-sim-viewport-bar px-3 py-1 text-[10px] text-sim-viewport-caption">
        <span className="hidden sm:inline">
          Drag to rotate. Shift-drag to pan. Scroll to zoom.
        </span>
        <span className="sm:hidden">
          Drag to rotate. Two fingers to pan or zoom.
        </span>
        <span className="inline-flex items-center gap-1">
          <button
            className={navigationButton}
            aria-label="Zoom out"
            disabled={frame.scale <= minScale}
            onClick={() => zoom(1 / zoomStep)}
          >
            −
          </button>
          <output
            aria-label="View magnification"
            className="min-w-9 text-center tabular-nums"
          >
            {Math.round(frame.scale * 100)}%
          </output>
          <button
            className={navigationButton}
            aria-label="Zoom in"
            disabled={frame.scale >= maxScale}
            onClick={() => zoom(zoomStep)}
          >
            +
          </button>
        </span>
        <button
          className={navigationButton}
          disabled={atHome}
          onPointerUp={(event) => {
            const button = event.currentTarget

            if (
              event.pointerType === 'touch' &&
              event.isPrimary &&
              button.hasPointerCapture(event.pointerId) &&
              button.contains(
                button.ownerDocument.elementFromPoint(
                  event.clientX,
                  event.clientY
                )
              )
            ) {
              reset()
            }
          }}
          onClick={reset}
        >
          Reset view
        </button>
      </div>
    </>
  )
}

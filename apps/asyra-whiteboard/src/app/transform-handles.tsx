import type { PointerEvent } from 'react'
import type { createSession } from '../init/session'
import type { BoardController } from '../controllers/board'
import { transformPoint } from '../domain/geometry'
import { Icon } from './icons'
import {
  CONNECTION_ANCHORS,
  canBindArrowTarget,
  type ConnectionSide
} from '../domain/connections'
import { RESIZE_HANDLES, type ResizeHandle } from '../domain/transform'
import { useNode, useView } from './hooks'

function SelectionOutline({
  session,
  id,
  camera,
  zoom
}: {
  session: ReturnType<typeof createSession>
  id: string
  camera: { x: number; y: number }
  zoom: number
}) {
  const local = useNode(session.projection, id)
  const node = local ? session.projection.worldNodes.get(id) : undefined

  if (!node) {
    return null
  }

  const route = session.projection.routes.get(id)

  if (route) {
    return (
      <svg
        aria-hidden
        className="absolute inset-0 h-full w-full overflow-visible"
      >
        <polyline
          data-selection-outline={id}
          points={route.points
            .map(
              (point) =>
                `${camera.x + point.x * zoom},${camera.y + point.y * zoom}`
            )
            .join(' ')}
          fill="none"
          stroke="#3b82f6"
          strokeWidth={1}
        />
      </svg>
    )
  }

  return (
    <div
      data-selection-outline={id}
      className="absolute border border-blue-500"
      style={{
        left: camera.x + node.x * zoom,
        top: camera.y + node.y * zoom,
        width: node.width * zoom,
        height: node.height * zoom,
        transform: `rotate(${node.rotation}rad)`,
        transformOrigin: '0 0'
      }}
    />
  )
}

export function TransformHandles({
  session,
  controller
}: {
  session: ReturnType<typeof createSession>
  controller: BoardController
}) {
  const selected = useView(controller, 'selected')
  const tool = useView(controller, 'tool')
  const local = useNode(
    session.projection,
    selected.length === 1 ? (selected[0] ?? '') : ''
  )
  const node = local ? session.projection.worldNodes.get(local.id) : undefined
  const camera = useView(controller, 'camera'),
    zoom = useView(controller, 'zoom')

  if (selected.length > 1 && !session.readOnly) {
    return (
      <div
        data-transform-overlay
        className="pointer-events-none absolute inset-0"
      >
        {selected.map((id) => (
          <SelectionOutline
            key={id}
            session={session}
            id={id}
            camera={camera}
            zoom={zoom}
          />
        ))}
      </div>
    )
  }

  if (!node) {
    return null
  }

  const connection = session.projection.routes.get(node.id)
  const notice = connection?.blocked ? (
    <div
      role="status"
      className="pointer-events-none absolute z-30 max-w-60 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
      style={{
        left: camera.x + connection.midpoint.x * zoom + 16,
        top: camera.y + connection.midpoint.y * zoom + 16
      }}
    >
      Connection blocked - move overlapping objects apart.
    </div>
  ) : null

  if (session.readOnly) {
    return notice
  }

  const position = (x: number, y: number) => {
    const point = transformPoint(node, { x, y })

    return { left: camera.x + point.x * zoom, top: camera.y + point.y * zoom }
  }

  const point = (e: PointerEvent<HTMLButtonElement>) => {
    const overlay = e.currentTarget.closest('[data-transform-overlay]')

    if (!overlay) {
      throw new Error('Missing transform overlay')
    }

    const rect = overlay.getBoundingClientRect()

    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const events = (
    kind: 'resize' | 'rotate' | 'start' | 'end' | 'connect',
    handle: ResizeHandle = 'se',
    side: ConnectionSide = 'right'
  ) => ({
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.focus({ preventScroll: true })
      e.currentTarget.setPointerCapture(e.pointerId)
      if (kind === 'connect') {
        controller.beginConnection(side, point(e))
      } else if (kind === 'start' || kind === 'end') {
        controller.beginEndpoint(kind)
      } else {
        controller.beginTransform(kind, point(e), handle)
      }
    },

    onPointerMove(e: PointerEvent<HTMLButtonElement>) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        controller.move(point(e), e.shiftKey)
      }
    },

    onPointerUp(e: PointerEvent<HTMLButtonElement>) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        controller.end(point(e), e.shiftKey)
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    },

    onLostPointerCapture: () => controller.cancel(),

    onPointerCancel: () => controller.cancel()
  })

  const geometry = session.projection.geometry.get(node.id)
  const origin = position(0, 0)

  return (
    <div
      data-transform-overlay
      className="pointer-events-none absolute inset-0"
    >
      {notice}
      {node.kind === 'arrow' ? (
        (['start', 'end'] as const).map((kind, index) => {
          const endpoint = geometry?.[index]

          return (
            endpoint && (
              <button
                key={kind}
                aria-label={`Move arrow ${kind}`}
                {...events(kind)}
                style={{
                  left: camera.x + endpoint.x * zoom,
                  top: camera.y + endpoint.y * zoom
                }}
                className="pointer-events-auto absolute z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-600 bg-white focus:outline-none focus-visible:border-2"
              />
            )
          )
        })
      ) : (
        <>
          <div
            data-selection-outline
            className="absolute border border-blue-500"
            style={{
              ...origin,
              width: node.width * zoom,
              height: node.height * zoom,
              transform: `rotate(${node.rotation}rad)`,
              transformOrigin: '0 0'
            }}
          />
          {(
            Object.entries(RESIZE_HANDLES) as [
              ResizeHandle,
              readonly [number, number]
            ][]
          ).map(([handle, [u, v]]) => {
            const corner = u !== 0.5 && v !== 0.5
            const cursors = [
              'ew-resize',
              'nwse-resize',
              'ns-resize',
              'nesw-resize'
            ]
            const angle = Math.atan2(v - 0.5, u - 0.5) + node.rotation
            const cursor =
              cursors[((Math.round(angle / (Math.PI / 4)) % 4) + 4) % 4]
            const names = {
              nw: 'top left',
              n: 'top',
              ne: 'top right',
              e: 'right',
              se: 'bottom right',
              s: 'bottom',
              sw: 'bottom left',
              w: 'left'
            }

            return (
              <button
                key={handle}
                aria-label={`Resize ${names[handle]}`}
                data-resize-handle={handle}
                {...events('resize', handle)}
                style={{
                  ...position(node.width * u, node.height * v),
                  cursor,
                  transform: `translate(-50%, -50%) rotate(${node.rotation}rad)`
                }}
                className="group pointer-events-auto absolute z-20 flex h-5 w-5 items-center justify-center rounded-none bg-transparent focus:outline-none"
              >
                <span
                  className={`border border-blue-500 bg-white group-focus-visible:border-2 ${corner ? 'h-[7px] w-[7px]' : 'h-[5px] w-[5px] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`}
                />
              </button>
            )
          })}
          {tool === 'select' &&
            canBindArrowTarget(node) &&
            (
              Object.entries(CONNECTION_ANCHORS) as [
                ConnectionSide,
                readonly [number, number]
              ][]
            ).map(([side, [u, v]]) => (
              <button
                key={side}
                type="button"
                aria-label={`Connect from ${side}`}
                title="Drag to connect"
                {...events('connect', 'se', side)}
                style={position(
                  node.width * u + ((u - 0.5) * 44) / zoom,
                  node.height * v + ((v - 0.5) * 44) / zoom
                )}
                className="pointer-events-auto absolute z-20 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-crosshair touch-none items-center justify-center rounded-full border border-blue-300 bg-white text-blue-600 hover:border-blue-600 hover:bg-blue-600 hover:text-white focus:outline-none focus-visible:border-2"
              >
                <Icon name="plus" size={12} />
              </button>
            ))}
          {(['nw', 'ne', 'se', 'sw'] as const).map((handle) => {
            const [u, v] = RESIZE_HANDLES[handle]

            return (
              <button
                key={handle}
                aria-label={`Rotate from ${handle}`}
                data-rotation-handle={handle}
                {...events('rotate', handle)}
                style={{
                  ...position(
                    node.width * u + (u ? 14 : -14) / zoom,
                    node.height * v + (v ? 14 : -14) / zoom
                  ),
                  cursor:
                    'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2724%27 height=%2724%27 viewBox=%270 0 24 24%27%3E%3Cpath d=%27M5 15a8 8 0 0 1 14-7M19 3v5h-5%27 fill=%27none%27 stroke=%27white%27 stroke-width=%274%27/%3E%3Cpath d=%27M5 15a8 8 0 0 1 14-7M19 3v5h-5%27 fill=%27none%27 stroke=%27%2324262b%27 stroke-width=%272%27/%3E%3C/svg%3E") 12 12, crosshair'
                }}
                className="pointer-events-auto absolute z-10 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-none bg-transparent focus:outline-none"
              />
            )
          })}
        </>
      )}
    </div>
  )
}

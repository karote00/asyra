import type { PointerEvent } from 'react'
import type { createSession } from '../init/session'
import type { BoardController } from '../controllers/board'
import { transformPoint } from '../domain/geometry'
import { useNode, useView } from './hooks'

export function TransformHandles({
  session,
  controller
}: {
  session: ReturnType<typeof createSession>
  controller: BoardController
}) {
  const selected = useView(controller, 'selected')
  const localNode = useNode(
    session.projection,
    selected.length === 1 ? (selected[0] ?? '') : ''
  )
  const node = localNode
    ? session.projection.worldNodes.get(localNode.id)
    : undefined
  const camera = useView(controller, 'camera')
  const zoom = useView(controller, 'zoom')

  if (!node) {
    return null
  }

  const position = (x: number, y: number) => {
    const world = transformPoint(node, { x, y })

    return { left: camera.x + world.x * zoom, top: camera.y + world.y * zoom }
  }

  const point = (e: PointerEvent<HTMLButtonElement>) => {
    const bounds = e.currentTarget.parentElement?.getBoundingClientRect()

    return {
      x: e.clientX - (bounds?.left ?? 0),
      y: e.clientY - (bounds?.top ?? 0)
    }
  }

  const endpointPosition = (index: number) => {
    const point = session.projection.geometry.get(node.id)?.[index]

    return point
      ? { left: camera.x + point.x * zoom, top: camera.y + point.y * zoom }
      : undefined
  }

  const positions = {
    resize: position(node.width, node.height),
    rotate: position(node.width / 2, -28 / zoom),
    start: endpointPosition(0),
    end: endpointPosition(1)
  }
  const labels = {
    resize: 'Resize selected object',
    rotate: 'Rotate selected object',
    start: 'Move arrow start',
    end: 'Move arrow end'
  }

  return (
    <div className="pointer-events-none absolute inset-0">
      {(node.kind === 'arrow'
        ? (['start', 'end'] as const)
        : (['resize', 'rotate'] as const)
      ).map((kind) => (
        <button
          key={kind}
          aria-label={labels[kind]}
          className="pointer-events-auto absolute z-10 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded border-2 border-indigo-600 bg-white shadow-sm"
          style={positions[kind]}
          onPointerDown={(e) => {
            e.stopPropagation()
            e.currentTarget.setPointerCapture(e.pointerId)
            if (kind === 'start' || kind === 'end') {
              controller.beginEndpoint(kind)
            } else {
              controller.beginTransform(kind, point(e))
            }
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              controller.move(point(e))
            }
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              controller.end(point(e))
              e.currentTarget.releasePointerCapture(e.pointerId)
            }
          }}
          onLostPointerCapture={() => controller.cancel()}
          onPointerCancel={() => controller.cancel()}
        />
      ))}
    </div>
  )
}

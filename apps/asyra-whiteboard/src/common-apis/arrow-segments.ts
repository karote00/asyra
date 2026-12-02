import type { createSession } from '../init/session'
import type { BoardNode, Point, RouteWaypoint } from '../domain/model'
import { inversePoint } from '../domain/geometry'
import {
  moveRouteSegment,
  moveSegmentIntent,
  prepareSegmentIntent,
  transformRouteWaypoint,
  type SegmentIntent
} from '../domain/route-waypoints'

export interface SegmentDrag {
  id: string
  node: BoardNode
  points: readonly Point[]
  index: number
  normal: Point
  origin: Point
  threshold: number
  distance: number
  value: RouteWaypoint[]
  intent: SegmentIntent | null
}

export function createSegmentDrag(session: ReturnType<typeof createSession>) {
  function move(drag: SegmentDrag, point: Point) {
    const { x: nx, y: ny } = drag.normal
    let distance =
      (point.x - drag.origin.x) * nx + (point.y - drag.origin.y) * ny

    if (Math.abs(distance) <= drag.threshold) {
      distance = 0
    }

    if (distance === drag.distance) {
      return
    }

    let waypoints = drag.node.waypoints

    if (distance !== 0) {
      const delta = { x: nx * distance, y: ny * distance }

      waypoints = drag.intent
        ? moveSegmentIntent(drag.intent, delta).map((p) =>
            transformRouteWaypoint(drag.node, p, true)
          )
        : moveRouteSegment(drag.points, drag.index, delta).map((p) =>
            inversePoint(drag.node, p)
          )
    }

    session.interactionCommands.preview([
      { id: drag.id, values: { waypoints } }
    ])
    drag.distance = distance
    drag.value = waypoints
  }

  return {
    begin(
      id: string,
      index: number,
      point: Point,
      threshold: number
    ): SegmentDrag | null {
      const node = session.projection.worldNodes.get(id)
      const route = session.projection.routes.get(id)
      const a = route?.points[index],
        b = route?.points[index + 1]

      if (
        session.readOnly ||
        node?.kind !== 'arrow' ||
        !route ||
        !Number.isInteger(index) ||
        !a ||
        !b ||
        Math.hypot(b.x - a.x, b.y - a.y) < 1e-7
      ) {
        return null
      }

      const length = Math.hypot(b.x - a.x, b.y - a.y)
      const bound = node.start || node.end
      const intent = bound
        ? prepareSegmentIntent(
            route.points,
            index,
            node.waypoints.map((p) => transformRouteWaypoint(node, p)),
            route.preferences
          )
        : null

      if (bound && !intent) {
        return null
      }

      return {
        normal: { x: -(b.y - a.y) / length, y: (b.x - a.x) / length },
        id,
        node,
        points: route.points,
        index,
        origin: point,
        threshold,
        distance: 0,
        value: node.waypoints,
        intent
      }
    },

    move,

    end(drag: SegmentDrag, point: Point) {
      move(drag, point)
      session.interactionCommands.restorePreview([drag.id])
      if (drag.distance !== 0) {
        session.interactionCommands.update([drag.id], { waypoints: drag.value })
      }
    },

    cancel(drag: SegmentDrag) {
      session.interactionCommands.restorePreview([drag.id])
    }
  }
}

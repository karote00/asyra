import type { Core } from '@asyra/core'
import {
  readSpatialCamera,
  orbitSpatialCamera,
  panSpatialCamera,
  spatialCameraDistance,
  type SpatialCamera
} from '@asyra/preset/spatial'
import { dragPlanePoint } from '../domain/drag.js'
import type { Point } from '../geometry/solids.js'

/** App navigation policy; public Core queries and Preset math own coordinates. */
export function cameraNavigation(
  core: Core,
  host: HTMLElement,
  read: () => SpatialCamera,
  write: (camera: SpatialCamera) => void
) {
  let gestureDepth: number | undefined

  const direction = (camera: SpatialCamera): Point => {
    const distance = spatialCameraDistance(camera)

    return camera.target.map(
      (v, i) => (v - camera.position[i]) / distance
    ) as unknown as Point
  }

  const reference = (point?: { x: number; y: number }) => {
    const camera = read()
    const rect = host.getBoundingClientRect()
    const pointer = point ?? {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    }
    // A pending camera change can precede its rendered frame. Construct the ray
    // with public Preset camera math so it shares the current camera authority.
    const through = panSpatialCamera(
      camera,
      rect.left + rect.width / 2 - pointer.x,
      rect.top + rect.height / 2 - pointer.y,
      rect.height,
      { distance: spatialCameraDistance(camera), fov: camera.fov }
    ).target
    const vector = through.map((v, i) => v - camera.position[i])
    const length = Math.hypot(...vector)
    const ray = {
      origin: camera.position,
      direction: vector.map((v) => v / length) as unknown as Point
    }
    const normal = direction(camera)
    const hit = ray && core.raycastSpatial(ray)[0]
    let depth = spatialCameraDistance(camera)

    if (hit) {
      const visibleDepth = normal.reduce(
        (sum, value, i) => sum + value * (hit.point[i] - camera.position[i]),
        0
      )

      if (visibleDepth > camera.near) {
        depth = visibleDepth
      }
    }

    const target = camera.position.map(
      (v, i) => v + normal[i] * depth
    ) as unknown as Point
    const anchor =
      dragPlanePoint(
        ray,
        normal,
        normal.reduce((sum, v, i) => sum + v * target[i], 0)
      ) ?? target

    return { depth, target, anchor }
  }

  return {
    beginNavigation(point: { x: number; y: number }) {
      gestureDepth = reference(point).depth
    },

    endNavigation() {
      gestureDepth = undefined
    },

    pan(dx: number, dy: number) {
      const camera = read()

      write(
        panSpatialCamera(camera, dx, dy, host.clientHeight, {
          distance: gestureDepth ?? reference().depth,
          fov: camera.fov
        })
      )
    },

    orbit(dx: number, dy: number) {
      let camera = read()

      const depth = gestureDepth

      if (depth !== undefined) {
        const normal = direction(camera)

        camera = readSpatialCamera({
          ...camera,
          target: camera.position.map((v, i) => v + normal[i] * depth)
        })
      }

      write(orbitSpatialCamera(camera, dx, dy))
    },

    zoom(factor: number, point?: { x: number; y: number }) {
      if (!Number.isFinite(factor) || factor <= 0) {
        throw new Error('Invalid camera zoom')
      }

      const camera = read()
      const { depth, target, anchor } = reference(point)
      const ratio = Math.max(0.0001, Math.min(20000, depth * factor)) / depth

      const scale = (value: Point) =>
        value.map((v, i) => anchor[i] + (v - anchor[i]) * ratio)

      write(
        readSpatialCamera({
          ...camera,
          position: scale(camera.position),
          target: scale(target)
        })
      )
    }
  }
}

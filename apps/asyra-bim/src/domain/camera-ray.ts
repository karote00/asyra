import {
  panSpatialCamera,
  spatialCameraDistance,
  type SpatialCamera
} from '@asyra/preset/spatial'
import type { Point } from '../geometry/solids.js'

/** Public Preset math uses current camera and layout, including before a frame. */
export function cameraRay(
  camera: SpatialCamera,
  rect: { left: number; top: number; width: number; height: number },
  point: { x: number; y: number }
) {
  const through = panSpatialCamera(
    camera,
    rect.left + rect.width / 2 - point.x,
    rect.top + rect.height / 2 - point.y,
    rect.height,
    { distance: spatialCameraDistance(camera), fov: camera.fov }
  ).target
  const vector = through.map((value, i) => value - camera.position[i])
  const length = Math.hypot(...vector)

  return {
    origin: camera.position,
    direction: vector.map((value) => value / length) as unknown as Point
  }
}

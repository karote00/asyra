import type { SpatialCamera } from '@asyra/preset/spatial'

/** The die and bath cameras both orbit their local origin. */
export function cameraAxes(camera: SpatialCamera) {
  const [x, height, z] = camera.position
  const horizontal = Math.hypot(x, z)
  const radius = Math.hypot(horizontal, height)

  return {
    sinYaw: x / horizontal,
    cosYaw: z / horizontal,
    sinTilt: height / radius,
    cosTilt: horizontal / radius
  }
}

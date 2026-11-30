import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  createStudioEnvironment,
  usesSoftwareGraphics
} from './studio-environment'
import { release } from './arm-bench-view'
import { stride, type Session, type Point } from '../domain/harvester-session'
import { loadHarvesterRig, type ReviewPart } from './harvester-rig'
export type { ReviewPart } from './harvester-rig'
import { mountHarvestField, type selectHarvestStation } from './harvester-field'
import type { PreparedScene } from '../render-app/site-geometry'
import type { ViewState } from '../render-app/site-projection'

export function createHarvesterView(
  host: HTMLElement,
  farm: PreparedScene,
  layers: ViewState,
  station: ReturnType<typeof selectHarvestStation>,
  ready: () => void,
  error: () => void
) {
  const renderer = new T.WebGLRenderer({ antialias: true })

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  host.append(renderer.domElement)
  const scene = new T.Scene()

  const software = usesSoftwareGraphics(renderer)
  const far = software ? 6 : 11

  scene.background = new T.Color(0xd8e4dd)
  scene.fog = new T.Fog(0xd8e4dd, far * 0.45, far)
  const env = createStudioEnvironment(renderer, software)

  scene.environment = env.texture
  scene.environmentIntensity = 0.43
  scene.add(new T.HemisphereLight(0xfffae7, 0x91a18d, 1.6))
  const sun = new T.DirectionalLight(0xfff0cb, 2.2)

  renderer.shadowMap.enabled = !software
  renderer.shadowMap.type = T.PCFSoftShadowMap
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -2.3,
    right: 2.3,
    top: 2.3,
    bottom: -2.3,
    near: 0.1,
    far: 12
  })
  sun.shadow.normalBias = 0.002
  sun.position.set(-2, 4, -2.5)
  scene.add(sun.target)
  scene.add(sun)
  const cam = new T.PerspectiveCamera(35, 1, 0.015, far),
    orbit = new OrbitControls(cam, renderer.domElement)
  let machine: T.Group | undefined
  let assembled = false
  let disposed = false
  let cropView = false
  const cropCenter = new T.Vector3(
    ...(station.target?.center ?? ([0, 0, 0] as Point))
  )

  const review = new T.Scene()

  review.background = new T.Color(0xf1f0eb)
  review.environment = env.texture
  review.environmentIntensity = 0.55
  review.add(new T.HemisphereLight(0xffffff, 0xb5afa0, 1.5))
  const key = new T.DirectionalLight(0xfff6e4, 2.6)

  key.position.set(-2, 4, 2)
  review.add(key)
  const specimens = new Map<ReviewPart, T.Object3D>()
  let specimen: T.Object3D | undefined

  function draw() {
    if (assembled && !disposed) {
      renderer.render(specimen ? review : scene, cam)
    }
  }

  function cropSightline() {
    // Pick an aisle-side view through the actual foliage, support and tool meshes.
    const ray = new T.Raycaster()

    ray.near = (station.target?.radius ?? 0.015) * 1.65
    ray.far = 0.35
    scene.updateMatrixWorld(true)
    const candidates: T.Mesh[] = []
    const bound = new T.Sphere()

    scene.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.visible) {
        return
      }

      if (o instanceof T.InstancedMesh) {
        if (!o.boundingSphere) {
          o.computeBoundingSphere()
        }

        if (!o.boundingSphere) {
          return
        }

        bound.copy(o.boundingSphere)
      } else {
        if (!o.geometry.boundingSphere) {
          o.geometry.computeBoundingSphere()
        }

        bound.copy(o.geometry.boundingSphere)
      }

      bound.applyMatrix4(o.matrixWorld)
      if (bound.distanceToPoint(cropCenter) < ray.far) {
        candidates.push(o)
      }
    })
    let best = new T.Vector3(-0.14, 0.12, -0.22),
      clearance = -1

    for (const tilt of [0.35, 0.8, -0.18, 1.5]) {
      for (const azimuth of [-2.2, 2.2, -1.6, 1.6, Math.PI, -0.8, 0.8, 0]) {
        const direction = new T.Vector3(
          Math.cos(azimuth),
          tilt,
          Math.sin(azimuth)
        ).normalize()

        ray.set(cropCenter, direction)
        const hit = ray.intersectObjects(candidates, false)[0]

        if (!hit) {
          return direction.multiplyScalar(0.34)
        }

        if (hit.distance > clearance) {
          clearance = hit.distance
          best = direction.multiplyScalar(
            Math.min(0.34, Math.max(0.13, hit.distance - 0.025))
          )
        }
      }
    }

    return best
  }

  function focus(detail: boolean) {
    specimen?.removeFromParent()
    specimen = undefined
    cropView = detail
    const pos = detail
      ? cropCenter
      : new T.Vector3(0.15, 0.55, machine?.position.z ?? 0)

    orbit.target.copy(pos)
    cam.position
      .copy(pos)
      .add(
        detail
          ? cropSightline()
          : new T.Vector3(station.aisleX - pos.x, 1.33, -2.85)
      )
    orbit.update()
    draw()
  }

  focus(false)
  orbit.addEventListener('change', draw)
  const resize = new ResizeObserver(() => {
    if (host.clientWidth && host.clientHeight) {
      renderer.setSize(host.clientWidth, host.clientHeight)
      cam.aspect = host.clientWidth / host.clientHeight
      cam.fov = Math.max(
        35,
        T.MathUtils.radToDeg(2 * Math.atan(0.48 / cam.aspect))
      )
      cam.updateProjectionMatrix()
      draw()
    }
  })

  resize.observe(host)
  const fruit = mountHarvestField(scene, farm, layers, station)

  fruit.position.copy(cropCenter)

  let apply: ((s: Session) => void) | undefined

  loadHarvesterRig(specimens)
    .then((rig) => {
      if (disposed) {
        release(rig.machine)

        return
      }

      machine = rig.machine
      scene.add(machine)
      apply = (s) => {
        const crop = fruit.position
        const shift = cropView
          ? cropCenter
              .set(...s.fruit.position)
              .clone()
              .sub(crop)
          : new T.Vector3(0, 0, s.phase * stride - rig.machine.position.z)

        cam.position.add(shift)
        orbit.target.add(shift)
        cropCenter.set(...s.fruit.position)
        sun.position.z = s.phase * stride - 2.5
        sun.target.position.z = s.phase * stride
        rig.update(s)
        fruit.position.set(...s.fruit.position)
        draw()
      }

      assembled = true
      ready()
    })
    .catch(() => {
      if (!disposed) {
        error()
      }
    })

  return {
    update(s: Session) {
      apply?.(s)
    },

    focus,

    inspect(part: ReviewPart) {
      specimen?.removeFromParent()
      specimen = specimens.get(part)
      if (!specimen) {
        return
      }

      review.add(specimen)
      const bounds = new T.Box3().setFromObject(specimen)

      bounds.getCenter(orbit.target)
      const size = bounds.getSize(new T.Vector3())
      const direction = {
        chassis: [1.24, 0.85, -0.89],
        arm: [0.85, 0.75, 1.5],
        shears: [0.72, 0.7, 1.4],
        gripper: [0.32, 0.78, 1.2],
        leg: [-1, 0.25, 0.38]
      }[part]
      const span = Math.max(size.y, size.z / cam.aspect, size.x / cam.aspect)
      const distance =
        (span * 0.65) / Math.tan((cam.fov * Math.PI) / 360) +
        Math.min(size.x, size.z) * 0.55

      cam.position
        .copy(orbit.target)
        .addScaledVector(new T.Vector3(...direction).normalize(), distance)
      orbit.update()
      draw()
    },

    dispose() {
      disposed = true
      resize.disconnect()
      orbit.dispose()
      release(scene)
      env.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }
}

import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { makeGripper, release } from './arm-bench-view'
import armURL from '../../design/arm-study/arm.glb?url'
import {
  armBase,
  fingerAngle,
  harvestToolScale,
  stride,
  type Session,
  type Point
} from '../domain/harvester-session'
import { assembleChassis } from './harvester-body'
import { mountHarvestField, type selectHarvestStation } from './harvester-field'
import type { PreparedScene } from '../render-app/site-geometry'
import type { ViewState } from '../render-app/site-projection'

export type ReviewPart = 'chassis' | 'arm' | 'shears' | 'gripper' | 'leg'
const rad = Math.PI / 180

function group(parent: T.Object3D, p: Point = [0, 0, 0]) {
  const g = new T.Group()

  g.position.set(...p)
  parent.add(g)

  return g
}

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

  const gl = renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const software =
    debug &&
    /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(
      gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    )
  const far = software ? 6 : 11

  scene.background = new T.Color(0xd8e4dd)
  scene.fog = new T.Fog(0xd8e4dd, far * 0.45, far)
  const studio = new RoomEnvironment(),
    gen = new T.PMREMGenerator(renderer),
    env = gen.fromScene(studio)

  scene.environment = env.texture
  scene.environmentIntensity = 0.43
  studio.dispose()
  gen.dispose()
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
  const machine = group(scene)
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
      : new T.Vector3(0.15, 0.55, machine.position.z)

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
  const { legs, chassis } = assembleChassis(machine)

  specimens.set('chassis', chassis.clone(true))
  const fruit = mountHarvestField(scene, farm, layers, station)

  fruit.position.copy(cropCenter)

  let apply: ((s: Session) => void) | undefined
  const armParts: ((s: Session) => void)[] = []

  new GLTFLoader()
    .loadAsync(armURL)
    .then(({ scene: template }) => {
      if (disposed) {
        release(template)

        return
      }

      for (let i = 0; i < 4; i++) {
        const base = group(machine, armBase(i))

        const turning = group(base),
          arm = i === 3 ? template : template.clone(true)

        turning.add(arm)

        const part = (n: string) => {
          const o = arm.getObjectByName(n)

          if (!o) {
            throw new Error(n)
          }

          return o
        }

        const shoulder = part('Shoulder'),
          elbow = part('Elbow'),
          forearm = part('Forearm'),
          wrist = part('Wrist_roll'),
          socket = part('Tool_socket'),
          shears = part('Detachable_shears'),
          blade = part('Blade_pivot')
        const grip = makeGripper()

        if (i === 0) {
          const bare = arm.clone(true)

          bare.getObjectByName('Detachable_shears')?.removeFromParent()
          specimens.set('arm', bare)
          specimens.set('shears', shears.clone(true))
          const hand = grip.group.clone(true)

          hand.rotation.z = -Math.PI / 2
          specimens.set('gripper', hand)
          const leg = legs[2]

          leg.hip.rotation.x = -0.52
          leg.knee.rotation.x = 1.14
          leg.ankle.rotation.x = -0.62
          const limb = leg.spread.clone(true)

          limb.position.set(0, 0, 0)
          specimens.set('leg', limb)
        }

        grip.group.scale.setScalar(harvestToolScale)
        shears.scale.setScalar(harvestToolScale)
        socket.add(grip.group)
        armParts.push((s) => {
          const a = s.arms[i]

          turning.rotation.y = a.yaw * rad
          shoulder.rotation.z = a.shoulder * rad
          elbow.rotation.z = a.elbow * rad
          forearm.rotation.z = a.forearm * rad
          wrist.rotation.x = a.wrist * rad
          grip.group.visible = a.tool === 'gripper'
          shears.visible = a.tool === 'shears'
          blade.rotation.z = (-15 * rad * a.stroke) / 100
          for (const f of grip.fingers) {
            f.rotation.z = fingerAngle(a.stroke) * rad
          }
        })
      }

      apply = (s) => {
        const crop = fruit.position
        const shift = cropView
          ? cropCenter
              .set(...s.fruit.position)
              .clone()
              .sub(crop)
          : new T.Vector3(0, 0, s.phase * stride - machine.position.z)

        cam.position.add(shift)
        orbit.target.add(shift)
        cropCenter.set(...s.fruit.position)
        sun.position.z = s.phase * stride - 2.5
        sun.target.position.z = s.phase * stride
        machine.position.z = s.phase * stride
        legs.forEach((l, i) => {
          const a = s.legs[i]

          l.spread.rotation.z = a.spread * rad
          l.hip.rotation.x = a.hip * rad
          l.knee.rotation.x = a.knee * rad
          l.ankle.rotation.x = a.ankle * rad
        })
        armParts.forEach((set) => set(s))
        fruit.position.set(...s.fruit.position)
        draw()
      }

      machine.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.castShadow = true
        }
      })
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

import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { makeGripper, release } from './arm-bench-view'
import armURL from '../../design/arm-study/arm.glb?url'
import {
  armBase,
  legBase,
  cutSite,
  fruitHome,
  stations,
  stride,
  type Session,
  type Point
} from '../domain/harvester-session'
import { fruitSkinColor } from '../domain/crop-fruit'

const rad = Math.PI / 180

function group(parent: T.Object3D, p: Point = [0, 0, 0]) {
  const g = new T.Group()

  g.position.set(...p)
  parent.add(g)

  return g
}

export function createHarvesterView(
  host: HTMLElement,
  ready: () => void,
  error: () => void
) {
  const renderer = new T.WebGLRenderer({ antialias: true })

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  host.append(renderer.domElement)
  const scene = new T.Scene()

  scene.background = new T.Color(0xe6ebe2)
  const studio = new RoomEnvironment(),
    gen = new T.PMREMGenerator(renderer),
    env = gen.fromScene(studio)

  scene.environment = env.texture
  scene.environmentIntensity = 0.68
  studio.dispose()
  gen.dispose()
  scene.add(new T.HemisphereLight(0xfffae7, 0x91a18d, 1.6))
  const sun = new T.DirectionalLight(0xfff0cb, 2.2)

  sun.position.set(2, 5, 3)
  scene.add(sun)
  const cam = new T.PerspectiveCamera(35, 1, 0.015, 80),
    orbit = new OrbitControls(cam, renderer.domElement)
  const machine = group(scene)
  let disposed = false
  let cropView = false
  const cropCenter = new T.Vector3(...fruitHome)

  function draw() {
    if (!disposed) {
      renderer.render(scene, cam)
    }
  }

  function focus(detail: boolean) {
    cropView = detail
    const pos = detail
      ? cropCenter
      : new T.Vector3(0.15, 0.55, machine.position.z)

    orbit.target.copy(pos)
    cam.position
      .copy(pos)
      .add(
        detail
          ? new T.Vector3(0.78, 0.32, 0.66)
          : new T.Vector3(2.9, 1.72, 3.55)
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
  const grid = new T.GridHelper(18, 90, 0xacbdaf, 0xc3cfc0)

  scene.add(grid)

  const mat = (c: number, m = 0) =>
    new T.MeshStandardMaterial({ color: c, metalness: m, roughness: 0.46 })

  const cream = mat(0xeae7d9, 0.32),
    graphite = mat(0x323834, 0.46),
    rim = mat(0xa9bb41, 0.4),
    rubber = mat(0x272a27),
    alloy = mat(0x818880, 0.68),
    green = mat(0x397549),
    stem = mat(0x58904b)

  function mesh(
    p: T.Object3D,
    geo: T.BufferGeometry,
    m: T.Material,
    loc: Point
  ) {
    const o = new T.Mesh(geo, m)

    o.position.set(...loc)
    p.add(o)

    return o
  }

  function box(p: T.Object3D, d: Point, loc: Point, m: T.Material) {
    return mesh(p, new T.BoxGeometry(...d), m, loc)
  }

  function rod(
    p: T.Object3D,
    a: Point,
    b: Point,
    r: number,
    m: T.Material,
    r2 = r
  ) {
    const av = new T.Vector3(...a),
      bv = new T.Vector3(...b),
      v = bv.clone().sub(av)
    const o = mesh(
      p,
      new T.CylinderGeometry(r2, r, v.length(), 20),
      m,
      av.addScaledVector(v, 0.5).toArray() as Point
    )

    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize())

    return o
  }

  function ball(
    p: T.Object3D,
    loc: Point,
    r: number,
    m: T.Material,
    scale: Point = [1, 1, 1]
  ) {
    const o = mesh(p, new T.SphereGeometry(r, 28, 18), m, loc)

    o.scale.set(...scale)

    return o
  }

  box(machine, [0.6, 0.2, 1], [0, 0.63, 0], graphite)
  box(machine, [0.59, 0.09, 0.96], [0, 0.68, 0], cream)
  for (const side of [-1, 1]) {
    box(machine, [0.028, 0.073, 0.89], [side * 0.294, 0.624, 0], cream)
    box(machine, [0.035, 0.019, 0.28], [side * 0.309, 0.627, 0], rim)
  }

  box(machine, [0.52, 0.026, 0.79], [0, 0.878, 0], alloy)
  for (const x of [-0.26, 0.26]) {
    for (const y of [0.89, 1]) {
      box(machine, [0.016, 0.016, 0.82], [x, y, 0], graphite)
    }

    for (let z = -0.39; z <= 0.4; z += 0.078) {
      box(machine, [0.012, 0.11, 0.012], [x, 0.95, z], alloy)
    }
  }

  for (const z of [-0.405, 0.405]) {
    for (const y of [0.89, 1]) {
      box(machine, [0.53, 0.016, 0.015], [0, y, z], graphite)
    }
  }

  for (const x of [-0.18, 0.18]) {
    box(machine, [0.05, 0.148, 0.6], [x, 0.806, 0], graphite)
  }

  const legs = stations.map((_, i) => {
    const base = legBase(i),
      sign = i < 2 ? 1 : -1
    const spread = group(machine, base)

    rod(spread, [0, 0, 0], [sign * 0.102, 0, 0], 0.06, graphite)
    const hip = group(spread, [sign * 0.1, 0, 0]),
      knee = group(hip, [0, -0.27, 0]),
      ankle = group(knee, [0, -0.27, 0])

    for (const [joint, scale] of [
      [hip, 1],
      [knee, 0.82]
    ] as const) {
      rod(
        joint,
        [0, -0.022, 0],
        [0, -0.25, 0],
        0.059 * scale,
        cream,
        0.041 * scale
      )
      rod(joint, [-0.059, 0, 0], [0.059, 0, 0], 0.058 * scale, graphite)
      rod(joint, [sign * 0.059, 0, 0], [sign * 0.065, 0, 0], 0.036 * scale, rim)
    }

    rod(ankle, [-0.041, 0, 0], [0.041, 0, 0], 0.043, graphite)
    box(ankle, [0.115, 0.037, 0.164], [0, -0.028, 0], rubber)

    return { spread, hip, knee, ankle }
  })
  const [fx, fy, fz] = fruitHome
  const vine = group(scene)

  rod(
    vine,
    [fx + 0.18, 0, fz - 0.15],
    [fx + 0.18, 1.23, fz - 0.15],
    0.012,
    green,
    0.005
  )
  rod(
    vine,
    [fx + 0.18, 1.1, fz - 0.15],
    [fx, fy + 0.16, fz],
    0.008,
    stem,
    0.004
  )
  rod(vine, [fx, fy + 0.16, fz], cutSite, 0.004, stem)
  for (let i = 0; i < 7; i++) {
    const p: Point = [fx + 0.18, 0.22 + i * 0.13, fz - 0.15],
      side = i % 2 === 0 ? 1 : -1

    rod(vine, p, [p[0] + side * 0.123, p[1] + 0.032, p[2]], 0.004, green)
    const leaf = ball(
      vine,
      [p[0] + side * 0.15, p[1] + 0.034, p[2]],
      0.072,
      green,
      [1.15, 0.13, 0.55]
    )

    leaf.rotation.z = side * 0.35
  }

  const fruit = group(scene, fruitHome),
    skin = fruitSkinColor(0.54, 0, 0.98, false, 0)

  ball(
    fruit,
    [0, 0, 0],
    0.049,
    new T.MeshStandardMaterial({
      color: new T.Color(...skin),
      roughness: 0.45
    }),
    [1, 0.92, 1]
  )
  rod(fruit, [0, 0.04, 0], [0, cutSite[1] - fy, 0], 0.004, stem)
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5

    rod(
      fruit,
      [0, 0.046, 0],
      [Math.cos(a) * 0.027, 0.039, Math.sin(a) * 0.027],
      0.004,
      green,
      0.001
    )
  }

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

        rod(base, [0, -0.059, 0], [0, 0.012, 0], 0.076, graphite)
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
            f.rotation.z = (8 - (25 * a.stroke) / 100) * rad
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

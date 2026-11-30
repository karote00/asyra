import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import armUrl from '../../design/arm-study/arm.glb?url'

export type BenchTool = 'shears' | 'gripper' | 'empty'
export const initialAngles = { shoulder: 34, elbow: -52, forearm: 9, wrist: 0 }

export type JointAngles = typeof initialAngles

function metal(color: number, metalness = 0.36) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.42 })
}

function cylinder(radius: number, length: number, material: THREE.Material) {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 48),
    material
  )
}

export function makeGripper() {
  const group = new THREE.Group()
  const shell = metal(0xeee9dc)
  const pads = metal(0x95bd37, 0.12)
  const graphite = metal(0x303530)
  const palm = cylinder(0.069, 0.09, graphite)

  palm.rotation.z = Math.PI / 2
  palm.position.x = 0.045
  group.add(palm)
  for (const [x, r, l, m] of [
    [0.012, 0.053, 0.018, metal(0x92958a)],
    [0.026, 0.054, 0.008, pads],
    [0.068, 0.07, 0.016, graphite]
  ] as const) {
    const collar = cylinder(r, l, m)

    collar.rotation.z = Math.PI / 2
    collar.position.x = x
    group.add(collar)
  }

  const fingers: THREE.Group[] = []

  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Group()

    ring.rotation.x = (i * Math.PI * 2) / 3
    group.add(ring)
    const finger = new THREE.Group()

    finger.position.set(0.082, 0.054, 0)
    ring.add(finger)
    const bearing = cylinder(0.025, 0.047, graphite)

    bearing.rotation.x = Math.PI / 2
    finger.add(bearing)
    for (const side of [-1, 1]) {
      const rim = cylinder(0.0165, 0.0035, pads)

      rim.rotation.x = Math.PI / 2
      rim.position.z = side * 0.024
      const cap = cylinder(0.013, 0.004, graphite)

      cap.rotation.x = Math.PI / 2
      cap.position.z = side * 0.026
      finger.add(rim, cap)
    }

    const shape = new THREE.Shape()

    shape.moveTo(-0.013, -0.012)
    shape.bezierCurveTo(0.035, -0.002, 0.099, 0.038, 0.169, 0.011)
    shape.quadraticCurveTo(0.186, 0.012, 0.18, 0.029)
    shape.bezierCurveTo(0.134, 0.073, 0.051, 0.062, -0.015, 0.014)
    shape.closePath()
    const body = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, {
        depth: 0.027,
        bevelSize: 0.004,
        bevelThickness: 0.003,
        bevelSegments: 3
      }),
      shell
    )

    body.position.z = -0.0135
    finger.add(body)
    const pad = new THREE.Shape()

    pad.moveTo(0.024, 0.001)
    pad.bezierCurveTo(0.072, 0.02, 0.12, 0.029, 0.167, 0.008)
    pad.quadraticCurveTo(0.177, 0.009, 0.168, 0.017)
    pad.bezierCurveTo(0.116, 0.04, 0.065, 0.028, 0.023, 0.009)
    pad.closePath()
    const contact = new THREE.Mesh(
      new THREE.ExtrudeGeometry(pad, {
        depth: 0.033,
        bevelSize: 0.002,
        bevelThickness: 0.002
      }),
      pads
    )

    contact.position.z = -0.0165
    finger.add(contact)
    fingers.push(finger)
  }

  return { group, fingers }
}

export function release(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>()

  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
      o.geometry.dispose()
      for (const m of [o.material].flat()) {
        materials.add(m)
      }
    }
  })
  materials.forEach((m) => m.dispose())
}

export function createArmBenchView(
  host: HTMLElement,
  ready: () => void,
  failed: () => void
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })

  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.86
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  host.append(renderer.domElement)
  const scene = new THREE.Scene()

  scene.background = new THREE.Color(0xe7eae2)
  const studio = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const reflections = pmrem.fromScene(studio)

  scene.environment = reflections.texture
  scene.environmentIntensity = 0.72
  studio.dispose()
  pmrem.dispose()
  const camera = new THREE.PerspectiveCamera(33, 1, 0.01, 20)
  const controls = new OrbitControls(camera, renderer.domElement)

  controls.target.set(0.71, 0.28, 0)
  camera.position.set(1.35, 0.86, 1.97)
  controls.minDistance = 0.32
  controls.maxDistance = 4
  controls.update()
  scene.add(new THREE.HemisphereLight(0xfffcf2, 0xb4c3af, 2.6))
  const light = new THREE.DirectionalLight(0xfff6dd, 2.6)

  light.position.set(1, 3, 2)
  scene.add(light)
  const grid = new THREE.GridHelper(4, 40, 0xb9c6b5, 0xd2d9cd)

  scene.add(grid)
  const stand = metal(0x506557)

  for (const [radius, height, y] of [
    [0.15, 0.019, 0.012],
    [0.089, 0.043, 0.043],
    [0.051, 0.145, 0.137]
  ]) {
    const base = cylinder(radius, height, stand)

    base.position.y = y
    scene.add(base)
  }

  let disposed = false
  let angles = initialAngles
  let tool: BenchTool = 'shears'
  let stroke = 0
  let socketFrame: THREE.Object3D | undefined
  let apply: (() => void) | undefined

  function draw() {
    if (!disposed) {
      renderer.render(scene, camera)
    }
  }

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host

    if (!w || !h) {
      return
    }

    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.fov = Math.max(
      33,
      THREE.MathUtils.radToDeg(2 * Math.atan(0.48 / camera.aspect))
    )
    camera.updateProjectionMatrix()
    draw()
  })

  resize.observe(host)
  controls.addEventListener('change', draw)
  new GLTFLoader()
    .loadAsync(armUrl)
    .then(({ scene: arm }) => {
      if (disposed) {
        release(arm)

        return
      }

      arm.position.y = 0.21
      scene.add(arm)

      function part(name: string) {
        const object = arm.getObjectByName(name)

        if (!object) {
          throw new Error(name)
        }

        return object
      }

      const joints = [
        part('Shoulder'),
        part('Elbow'),
        part('Forearm'),
        part('Wrist_roll')
      ]
      const socket = part('Tool_socket'),
        shears = part('Detachable_shears'),
        blade = part('Blade_pivot')
      const gripper = makeGripper()

      socketFrame = socket
      const rack = new THREE.Group()

      rack.visible = false
      scene.add(rack)
      rack.add(gripper.group)
      let installed: BenchTool = 'shears'

      apply = () => {
        const rad = THREE.MathUtils.degToRad

        joints[0].rotation.z = rad(angles.shoulder)
        joints[1].rotation.z = rad(angles.elbow)
        joints[2].rotation.z = rad(angles.forearm)
        joints[3].rotation.x = rad(angles.wrist)
        if (tool !== installed) {
          rack.add(shears, gripper.group)
          if (tool === 'shears') {
            socket.add(shears)
          }

          if (tool === 'gripper') {
            socket.add(gripper.group)
          }

          installed = tool
        }

        if (tool === 'shears') {
          blade.rotation.z = rad((-15 * stroke) / 100)
        }

        if (tool === 'gripper') {
          for (const finger of gripper.fingers) {
            finger.rotation.z = rad(8 - (25 * stroke) / 100)
          }
        }

        draw()
      }

      apply()
      ready()
    })
    .catch(() => {
      if (!disposed) {
        failed()
      }
    })

  return {
    focus(close: boolean) {
      if (!socketFrame) {
        return
      }

      if (close) {
        controls.target.copy(
          socketFrame.localToWorld(new THREE.Vector3(0.11, 0, 0))
        )
        camera.position
          .copy(controls.target)
          .add(new THREE.Vector3(0.36, 0.19, 0.53))
      } else {
        controls.target.set(0.71, 0.28, 0)
        camera.position.set(1.35, 0.86, 1.97)
      }

      controls.update()
    },

    pose(value: JointAngles) {
      angles = value
      apply?.()
    },

    equip(value: BenchTool, closure: number) {
      tool = value
      stroke = closure
      apply?.()
    },

    dispose() {
      disposed = true
      resize.disconnect()
      controls.dispose()
      release(scene)
      reflections.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }
}

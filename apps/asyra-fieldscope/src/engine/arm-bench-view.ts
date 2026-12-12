import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  createStudioEnvironment,
  usesSoftwareGraphics
} from '@asyra/fieldscope/studio-environment'
const armUrl = new URL('../../design/arm-study/arm.glb', import.meta.url).href

export function loadArmAsset() {
  return new GLTFLoader().loadAsync(armUrl)
}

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
  const palm = cylinder(0.049, 0.084, graphite)

  palm.rotation.z = Math.PI / 2
  palm.position.x = 0.045
  group.add(palm)
  for (const [x, r, l, m] of [
    [0.012, 0.053, 0.018, metal(0x92958a)],
    [0.026, 0.054, 0.008, pads],
    [0.068, 0.053, 0.016, graphite]
  ] as const) {
    const collar = cylinder(r, l, m)

    collar.rotation.z = Math.PI / 2
    collar.position.x = x
    group.add(collar)
  }

  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const bolt = cylinder(0.004, 0.003, graphite)

    bolt.rotation.z = Math.PI / 2
    bolt.position.set(0.002, 0.041 * Math.cos(a), 0.041 * Math.sin(a))
    group.add(bolt)
  }

  const bore = cylinder(0.019, 0.002, graphite)

  bore.rotation.z = Math.PI / 2
  group.add(bore)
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

    function plate(outline: THREE.Shape, depth: number, mat: THREE.Material) {
      const g = new THREE.ExtrudeGeometry(outline, {
        depth,
        bevelSize: 0.0025,
        bevelThickness: 0.0025,
        bevelSegments: 3,
        curveSegments: 24
      })

      g.translate(0, 0, -depth / 2)
      const mesh = new THREE.Mesh(g, mat)

      finger.add(mesh)

      return mesh
    }

    const spine = new THREE.Shape()

    spine.moveTo(0.002, -0.018)
    spine.bezierCurveTo(0.055, 0.011, 0.112, 0.031, 0.167, -0.006)
    spine.quadraticCurveTo(0.187, -0.013, 0.181, 0.015)
    spine.bezierCurveTo(0.162, 0.066, 0.065, 0.075, -0.011, 0.02)
    spine.quadraticCurveTo(-0.026, 0, 0.002, -0.018)
    plate(spine, 0.052, graphite)
    const cowl = new THREE.Shape()

    cowl.moveTo(0.016, 0.028)
    cowl.bezierCurveTo(0.068, 0.065, 0.145, 0.067, 0.173, 0.024)
    cowl.quadraticCurveTo(0.186, 0.013, 0.179, 0.036)
    cowl.bezierCurveTo(0.143, 0.085, 0.057, 0.078, 0.009, 0.042)
    cowl.quadraticCurveTo(0.003, 0.03, 0.016, 0.028)
    plate(cowl, 0.055, shell)
    const pad = new THREE.Shape()

    pad.moveTo(0.023, -0.007)
    pad.bezierCurveTo(0.063, 0.007, 0.117, 0.031, 0.159, 0.001)
    pad.quadraticCurveTo(0.177, -0.007, 0.173, 0.009)
    pad.bezierCurveTo(0.143, 0.046, 0.069, 0.05, 0.018, 0.013)
    pad.quadraticCurveTo(0.009, -0.001, 0.023, -0.007)
    plate(pad, 0.057, pads).name = 'Contact_pad'
    for (const x of [0.032, 0.156]) {
      for (const side of [-1, 1]) {
        const screw = cylinder(0.0034, 0.002, graphite)

        screw.rotation.x = Math.PI / 2
        screw.position.set(x, x < 0.1 ? 0.05 : 0.046, side * 0.03)
        finger.add(screw)
      }
    }

    fingers.push(finger)
  }

  return { group, fingers }
}

export function release(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>()

  root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) {
      o.dispose()
    }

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
  const reflections = createStudioEnvironment(
    renderer,
    usesSoftwareGraphics(renderer)
  )

  scene.environment = reflections.texture
  scene.environmentIntensity = 0.72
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
  loadArmAsset()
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

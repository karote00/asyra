import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { ReviewPart } from './harvester-rig'
export type { ReviewPart } from './harvester-rig'

/** Isolated design comparison only. Operation always uses the farm viewport. */
export function inspectPart(
  host: HTMLElement,
  part: ReviewPart,
  source: T.Object3D
) {
  const renderer = new T.WebGLRenderer({ antialias: true })
  const scene = new T.Scene()
  const object = source.clone(true)

  scene.background = new T.Color(0xf1f0eb)
  scene.add(object, new T.HemisphereLight(0xffffff, 0xb5afa0, 2))
  const key = new T.DirectionalLight(0xfff6e4, 2.6)

  key.position.set(-2, 4, 2)
  scene.add(key)
  const cam = new T.PerspectiveCamera(35, 1, 0.01, 12)
  const orbit = new OrbitControls(cam, renderer.domElement)
  const bounds = new T.Box3().setFromObject(object)

  bounds.getCenter(orbit.target)
  const size = bounds.getSize(new T.Vector3())
  const direction =
    part === 'gripper'
      ? new T.Vector3(0.32, 0.78, 1.2)
      : new T.Vector3(0.85, 0.75, 1.5)

  const draw = () => renderer.render(scene, cam)

  const resize = () => {
    renderer.setSize(host.clientWidth, host.clientHeight)
    cam.aspect = host.clientWidth / Math.max(1, host.clientHeight)
    const span = Math.max(size.y, size.z / cam.aspect, size.x / cam.aspect)

    cam.position
      .copy(orbit.target)
      .addScaledVector(direction.normalize(), span * 2.45)
    cam.updateProjectionMatrix()
    orbit.update()
    draw()
  }

  const observer = new ResizeObserver(resize)

  orbit.addEventListener('change', draw)
  host.append(renderer.domElement)
  observer.observe(host)
  resize()

  return () => {
    observer.disconnect()
    orbit.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
}

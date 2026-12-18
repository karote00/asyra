import core from '@asyra/core'
import { SpatialLayer, type SpatialCamera } from '@asyra/preset/spatial'
import { ThreeEngine, disposeObject } from '@asyra/preset/spatial-engine'
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  FogExp2,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer
} from 'three'
import { extent } from '../domain/viewport'
import { columns, rows } from '../domain/landscape'
import type { Pose } from '../domain/simulation'
import type { Atlas } from './cartography'
import { configure } from '../runtime/surface'
import type { MonitorOptions, MonitorView } from '../runtime/monitor-contract'

function buildLand(atlas: Atlas) {
  const group = new Group()
  const { width, height } = extent
  const relief = new PlaneGeometry(width, height, columns, rows)
  const { surface, buildings, trees } = atlas.landscape
  const vertices = relief.attributes.position

  relief.rotateX(-Math.PI / 2)
  relief.translate(width / 2, 0, height / 2)
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, surface[i])
  }

  const map = new CanvasTexture(atlas.paint)

  map.colorSpace = SRGBColorSpace
  map.anisotropy = 2
  const tint = new Color().setRGB(2.25, 2.15, 1.65)

  group.add(new Mesh(relief, new MeshBasicMaterial({ map, color: tint })))
  const matrix = new Matrix4()

  function place(
    geometry: BoxGeometry | ConeGeometry,
    items: typeof buildings
  ) {
    const mesh = new InstancedMesh(
      geometry,
      new MeshLambertMaterial(),
      items.length
    )

    items.forEach(({ x, y, z, h, color }, i) => {
      matrix.makeScale(1, h, 1).setPosition(x, z, y)
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new Color(color))
    })
    group.add(mesh)
  }

  place(new BoxGeometry(4, 1, 4), buildings)
  place(new ConeGeometry(1.5, 1, 5), trees)
  group.updateMatrixWorld(true)

  return {
    group,

    dispose() {
      disposeObject(group)
      map.dispose()
    }
  }
}

// As in FieldScope, add app terrain only in the Preset perspective pass.
function driver(group: Group) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: false })
  const render = renderer.render.bind(renderer)

  renderer.render = (scene, camera) => {
    if (
      scene instanceof Scene &&
      'isPerspectiveCamera' in camera &&
      group.parent !== scene
    ) {
      scene.add(group)
      scene.fog = new FogExp2(0xb6d3d8, 0.002)
      group.updateMatrixWorld(true)
    }

    render(scene, camera)
  }

  return renderer
}

export function flightCamera(
  pose: Pose,
  atlas: Atlas,
  overhead: boolean
): SpatialCamera {
  const { x, y, height, heading } = pose
  const range = overhead ? 2 : height * 0.95
  const tx = x + Math.cos(heading) * range,
    ty = y + Math.sin(heading) * range

  return {
    kind: 'camera',
    position: [x, height + atlas.terrain.sample(x, y), y],
    target: [tx, atlas.terrain.sample(tx, ty), ty],
    fov: 54,
    near: 0.5,
    far: 1400
  }
}

export function flightView(options: MonitorOptions): MonitorView {
  const invalidate = configure()
  const layer = new SpatialLayer(invalidate)
  const land = buildLand(options.atlas)

  core.setRenderEngineProvider(
    () => new ThreeEngine({ createDriver: () => driver(land.group) })
  )
  core.registerRenderLayer(layer.registration)
  let initialized = false
  let prior: Pose | undefined
  let previousAngle = false

  return {
    show(frame, angle) {
      if (prior === frame.focus && previousAngle === angle) {
        return
      }

      const camera = flightCamera(frame.focus, options.atlas, angle)

      if (initialized) {
        layer.submitCamera(camera)
      } else {
        layer.submit({ camera, meshes: [] })
      }

      initialized = true
      prior = frame.focus
      previousAngle = angle
    },

    resize() {
      // The Preset engine owns the perspective camera's aspect ratio.
    },

    dispose() {
      layer.dispose()
      land.dispose()
    }
  }
}

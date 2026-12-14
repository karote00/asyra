import {
  Matrix4,
  Vector2,
  HalfFloatType,
  NearestFilter,
  type PerspectiveCamera,
  type Scene
} from 'three'
import {
  NodeMaterial,
  QuadMesh,
  RenderTarget,
  type WebGPURenderer
} from 'three/webgpu'
import { texture, uniform, uv, vec2 } from 'three/tsl'
import { gridTilt, type SamplingDirections } from './sampling-directions.js'

/** Transform clip coordinates into the sample lattice and back into display pixels.
 * NDC uses an upward Y axis. Texture coordinates grow downward on WebGPU.
 */
export function sampleGrid(
  width: number,
  height: number,
  limit: number,
  angle: number
) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const spanX = Math.cos(gridTilt) * width + Math.sin(gridTilt) * height
  const spanY = Math.sin(gridTilt) * width + Math.cos(gridTilt) * height
  const rate = Math.min(Math.SQRT2, (limit - 2) / Math.max(spanX, spanY))
  const w = Math.ceil(spanX * rate) + 2
  const h = Math.ceil(spanY * rate) + 2
  const x = new Vector2((c * rate) / w, (s * rate) / h)
  const y = new Vector2((-s * rate) / w, (c * rate) / h)
  const clip = new Matrix4().set(
    x.x * width,
    y.x * height,
    0,
    0,
    x.y * width,
    y.y * height,
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    1
  )

  return { w, h, x, y, clip }
}

/** One scene submission. No previous-frame input, geometry edits or changes to pick space. */
export function createSpatialSampling(
  renderer: WebGPURenderer,
  directions: SamplingDirections
) {
  const render = renderer.render.bind(renderer)
  let angle = gridTilt
  const limit = (
    renderer.backend as typeof renderer.backend & {
      device: { limits: { maxTextureDimension2D: number } }
    }
  ).device.limits.maxTextureDimension2D
  const target = new RenderTarget(1, 1, {
    samples: 4,
    type: HalfFloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    generateMipmaps: false
  })

  target.texture.name = 'spatial-coverage'
  const source = texture(target.texture)
  const axisX = uniform(new Vector2())
  const axisY = uniform(new Vector2())
  const size = uniform(new Vector2())
  const offset = uv().sub(0.5).mul(size)
  const center = vec2(0.5).add(axisX.mul(offset.x)).add(axisY.mul(offset.y))
  const a = axisX.add(axisY).mul(0.25)
  const b = axisX.sub(axisY).mul(0.25)
  const material = new NodeMaterial()

  material.depthTest = false
  material.depthWrite = false
  material.toneMapped = false
  material.fragmentNode = source
    .sample(center.add(a))
    .add(source.sample(center.sub(a)))
    .add(source.sample(center.add(b)))
    .add(source.sample(center.sub(b)))
    .mul(0.25)
  const quad = new QuadMesh(material)
  const projection = new Matrix4()
  const inverse = new Matrix4()
  const transform = new Matrix4()
  const buffer = new Vector2()

  return {
    target,
    render,

    draw(scene: Scene, camera: PerspectiveCamera) {
      renderer.getDrawingBufferSize(buffer)
      const tilt = directions.angle(camera)

      if (!size.value.equals(buffer) || angle !== tilt) {
        angle = tilt
        const grid = sampleGrid(buffer.x, buffer.y, limit, angle)

        size.value.copy(buffer)
        axisX.value.set(grid.x.x, -grid.x.y)
        axisY.value.set(-grid.y.x, grid.y.y)
        transform.copy(grid.clip)
        target.setSize(grid.w, grid.h)
      }

      if (camera.coordinateSystem !== renderer.coordinateSystem) {
        camera.coordinateSystem = renderer.coordinateSystem
        camera.updateProjectionMatrix()
      }

      projection.copy(camera.projectionMatrix)
      inverse.copy(camera.projectionMatrixInverse)
      const autoClear = renderer.autoClear

      try {
        camera.projectionMatrix.multiplyMatrices(transform, projection)
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        renderer.setRenderTarget(target)
        // Clear on attachment load. A separate pass would store and resolve
        // the empty multisample surface before drawing the same pixels.
        renderer.autoClear = true
        render(scene, camera)
      } finally {
        renderer.autoClear = autoClear
        renderer.setRenderTarget(null)
        camera.projectionMatrix.copy(projection)
        camera.projectionMatrixInverse.copy(inverse)
      }

      render(quad, quad.camera)
    },

    dispose() {
      material.dispose()
      target.dispose()
    }
  }
}

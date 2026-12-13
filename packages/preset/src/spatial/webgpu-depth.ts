import { InstancedMesh } from 'three'
import type { Node, NodeMaterial } from 'three/webgpu'
import {
  attribute,
  cameraProjectionMatrix,
  clamp,
  instanceIndex,
  max,
  min,
  modelViewMatrix,
  modelViewProjection,
  storage,
  varying,
  vec2,
  vec4
} from 'three/tsl'
import { triangleCorners } from './triangle-depth.js'

/** A grazing triangle may cover one MSAA location but miss the pixel center.
 * Interpolate at a covered sample and constrain the result to the same
 * primitive interval as the WebGL path, even on coarse raster grids. */
export function boundTriangleDepth(material: NodeMaterial) {
  if (!material.depthWrite || material.depthNode) {
    return
  }

  const setup = material.setupDepth

  material.setupDepth = function (builder) {
    if (!builder.geometry.hasAttribute(triangleCorners[0])) {
      return setup.call(this, builder)
    }

    const mesh = builder.object
    let transform = cameraProjectionMatrix.mul(modelViewMatrix)

    if (mesh instanceof InstancedMesh) {
      const matrix = mesh.instanceMatrix

      transform = transform.mul(
        storage(matrix, 'mat4', matrix.count).element(instanceIndex)
      )
    }

    const [a, b, c] = triangleCorners.map((key) => {
      const point = attribute(key, 'vec3') as Node<'vec3'>

      return transform.mul(vec4(point, 1))
    })
    const x = a.z.div(a.w)
    const y = b.z.div(b.w)
    const z = c.z.div(c.w)
    const inFront = min(a.w, min(b.w, c.w)).greaterThan(0)
    const interval = vec2(min(x, min(y, z)), max(x, max(y, z)))
    const bounds = varying(
      inFront.select(interval, vec2(0, 1))
    ).setInterpolation('flat')
    const clip = modelViewProjection as Node<'vec4'>
    const covered = varying(clip.zw).setInterpolation('perspective', 'centroid')

    this.depthNode = clamp(covered.x.div(covered.y), bounds.x, bounds.y)
    try {
      setup.call(this, builder)
    } finally {
      this.depthNode = null
    }
  }
}

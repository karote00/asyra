import type { NodeMaterial } from 'three/webgpu'
import { cameraProjectionMatrix, positionView, varying, vec4 } from 'three/tsl'
import { triangleCorners } from './triangle-depth.js'

/** Interpolating clip Z and W independently can reverse the depth order of
 * grazing faces on a software rasterizer. Interpolate only view-space Z at
 * a covered location. Derive both clip components from that same distance. */
export function boundTriangleDepth(material: NodeMaterial) {
  if (!material.depthWrite || material.depthNode) {
    return
  }

  const setup = material.setupDepth

  material.setupDepth = function (builder) {
    if (!builder.geometry.hasAttribute(triangleCorners[0])) {
      return setup.call(this, builder)
    }

    const z = varying(positionView.z).setInterpolation(
      'perspective',
      'centroid'
    )
    const clip = cameraProjectionMatrix.mul(vec4(0, 0, z, 1))

    this.depthNode = clip.z.div(clip.w).clamp(0, 1)
    try {
      setup.call(this, builder)
    } finally {
      this.depthNode = null
    }
  }
}

import * as THREE from 'three'

export const triangleCorners = [
  'triangleCorner0',
  'triangleCorner1',
  'triangleCorner2'
] as const

/** Retain original triangle vertices for a stable depth interval, without changing its surface. */
export function prepareTriangleDepth(
  source: THREE.BufferGeometry
): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source
  const positions = geometry.getAttribute('position')

  for (let corner = 0; corner < triangleCorners.length; corner++) {
    const values = new Float32Array(positions.count * 3)

    for (let triangle = 0; triangle < positions.count; triangle += 3) {
      const vertex = triangle + corner
      const x = positions.getX(vertex),
        y = positions.getY(vertex),
        z = positions.getZ(vertex)

      for (let offset = 0; offset < 3; offset++) {
        const index = (triangle + offset) * 3

        values[index] = x
        values[index + 1] = y
        values[index + 2] = z
      }
    }

    geometry.setAttribute(
      triangleCorners[corner],
      new THREE.BufferAttribute(values, 3)
    )
  }

  return geometry
}

/** Bound extrapolated raster depth by the original triangle, composing with material features. */
export function installTriangleDepth(material: THREE.Material): void {
  const compile = material.onBeforeCompile
  const programKey = material.customProgramCacheKey

  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    const reversed = renderer.capabilities.reversedDepthBuffer

    shader.vertexShader =
      `
      attribute vec3 ${triangleCorners.join(', ')};
      flat varying vec2 triangleDepthInterval;
      centroid varying vec2 triangleClipDepth;
    ` +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      // Compose the same local-to-view transform for the vertex and its
      // depth bounds before projecting. Do not round an intermediate world
      // position or project the parent before applying the instance pose.
      mat4 triangleView = modelViewMatrix;
      #ifdef USE_INSTANCING
        triangleView *= instanceMatrix;
      #endif
      #ifdef USE_BATCHING
        triangleView *= batchingMatrix;
      #endif
      vec4 mvPosition = triangleView * vec4(transformed, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      mat4 triangleProjection = projectionMatrix * triangleView;
      vec4 triangleA = triangleProjection * vec4(${triangleCorners[0]}, 1.0);
      vec4 triangleB = triangleProjection * vec4(${triangleCorners[1]}, 1.0);
      vec4 triangleC = triangleProjection * vec4(${triangleCorners[2]}, 1.0);
      triangleDepthInterval = vec2(${reversed ? '0.0' : '-1.0'}, 1.0);
      if (min(triangleA.w, min(triangleB.w, triangleC.w)) > 0.0) {
        vec3 depths = vec3(triangleA.z / triangleA.w, triangleB.z / triangleB.w, triangleC.z / triangleC.w);
        triangleDepthInterval = vec2(min(depths.x, min(depths.y, depths.z)), max(depths.x, max(depths.y, depths.z)));
      }
      triangleClipDepth = gl_Position.zw;
    `
      )
    shader.fragmentShader =
      `
      flat varying vec2 triangleDepthInterval;
      centroid varying vec2 triangleClipDepth;
    ` +
      shader.fragmentShader.replace(
        '#include <logdepthbuf_fragment>',
        `
      #include <logdepthbuf_fragment>
      gl_FragDepth = clamp(triangleClipDepth.x / triangleClipDepth.y, triangleDepthInterval.x, triangleDepthInterval.y) ${reversed ? '' : '* 0.5 + 0.5'};
    `
      )
  }

  material.customProgramCacheKey = () =>
    programKey.call(material) + ':triangle-depth-v2'
  material.needsUpdate = true
}

import * as THREE from 'three'
import { boundaryDiagnosticFragment } from './boundary-coverage-shader.js'
import { resolveBoundary } from './boundary-coverage.js'
import { resolveRegions } from './region-coverage.js'
import {
  resolvePixel,
  type ProjectedFace
} from './general-coverage-reference.js'

/** Readback is diagnostic evidence only, outside candidate frame timing. */
export function inspectBoundaryPixel(
  renderer: THREE.WebGLRenderer,
  uniforms: Record<string, THREE.IUniform>,
  pixel: { x: number; y: number }
) {
  const target = new THREE.WebGLRenderTarget(128, 7, {
    type: THREE.FloatType,
    depthBuffer: false
  })
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...uniforms,
      probePixel: { value: new THREE.Vector2(pixel.x, pixel.y) }
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: boundaryDiagnosticFragment,
    depthTest: false,
    depthWrite: false
  })
  const geometry = new THREE.PlaneGeometry(2, 2),
    scene = new THREE.Scene()
  const mesh = new THREE.Mesh(geometry, material)

  mesh.frustumCulled = false
  scene.add(mesh)
  try {
    renderer.setRenderTarget(target)
    renderer.setScissorTest(false)
    renderer.render(scene, new THREE.Camera())
    const data = new Float32Array(128 * 7 * 4)

    renderer.readRenderTargetPixels(target, 0, 0, 128, 7, data)
    const ids = Array.from(
      { length: data[3 * 128 * 4 + 1] },
      (_, i) => data[3 * 128 * 4 + i * 4]
    )
    const faces: ProjectedFace[] = ids.map((id, i) => {
      const a = 4 * 128 * 4 + i * 4,
        b = 5 * 128 * 4 + i * 4,
        c = 6 * 128 * 4 + i * 4

      return {
        id,
        polygon: [
          [data[a], data[a + 1]],
          [data[a + 2], data[a + 3]],
          [data[b], data[b + 1]]
        ],
        depth: [data[b + 2], data[b + 3], data[c]],
        color: [data[c + 1], data[c + 2], data[c + 3]]
      }
    })
    const boundaries = Array.from(
      { length: data[2 * 128 * 4 + 2] },
      (_, i) => ({
        index: i,
        endpoints: Array.from(data.slice(i * 4, i * 4 + 4)),
        contribution: Array.from(
          data.slice(128 * 4 + i * 4, 128 * 4 + i * 4 + 4)
        ),
        owner: Array.from(
          data.slice(2 * 128 * 4 + i * 4, 2 * 128 * 4 + i * 4 + 2)
        )
      })
    )
    let boundary: ReturnType<typeof resolveBoundary> | null = null
    let boundaryError: string | null = null

    try {
      boundary = resolveBoundary(faces, 0, 0, [1, 1, 1])
    } catch (error) {
      boundaryError = error instanceof Error ? error.message : String(error)
    }

    let regions: ReturnType<typeof resolveRegions> | null = null
    let regionError: string | null = null

    try {
      regions = resolveRegions(faces, 0, 0, [1, 1, 1])
    } catch (error) {
      regionError = error instanceof Error ? error.message : String(error)
    }

    return {
      pixel,
      regions,
      regionError,
      faces,
      boundaries,
      reference: resolvePixel(faces, 0, 0, [1, 1, 1]),
      boundary,
      boundaryError
    }
  } finally {
    geometry.dispose()
    material.dispose()
    target.dispose()
  }
}

import * as THREE from 'three'
import { SSAARenderPass } from 'three/examples/jsm/postprocessing/SSAARenderPass.js'
import {
  convexHull,
  coverageErrors,
  coverageImage,
  type PixelPoint
} from './coverage-oracle.js'

/** Finite spatial-sampling admission; source geometry and canonical camera stay exact. */
export async function probeSpatialSampling(
  gridOnly = false,
  rectangular = false
) {
  const size = 256
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })

  renderer.setSize(size, size)
  renderer.setClearColor(0xffffff)
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.info.autoReset = false
  const gl = renderer.getContext()

  if (!(gl instanceof WebGL2RenderingContext)) {
    throw new Error('WebGL2 required')
  }

  if (!gl.getExtension('EXT_color_buffer_float')) {
    throw new Error('Float target required')
  }

  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device = debug
    ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER)
  const sampleCounts = [
    ...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES)
  ] as number[]
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 20)

  camera.position.set(0, 0, 6)
  const geometry = new THREE.BoxGeometry(0.001, 4, 0.001)
  const material = new THREE.MeshBasicMaterial({ color: 0 })
  const mesh = new THREE.Mesh(geometry, material)

  scene.add(mesh)
  const attribute = geometry.getAttribute('position') as THREE.BufferAttribute
  const source = attribute.array.slice()
  const version = attribute.version
  const ssaa = new SSAARenderPass(scene, camera, 0xffffff, 1)

  ssaa.unbiased = false
  const output = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.FloatType
  })
  const sampleTarget = new THREE.WebGLRenderTarget(size, size, { samples: 4 })
  const records = []
  const images: { mode: string; png: string }[] = []
  const gridModes = rectangular
    ? ['grid-2x3', 'grid-3x4', 'grid-4x5', 'grid-5x7']
    : ['grid-2', 'grid-4', 'grid-8']
  const modes = gridOnly
    ? gridModes
    : [
        'msaa',
        ...[1, 2, 3, 4, 5].map((level) => `ssaa-${level}`),
        ...[1, 2, 3, 4, 5].map((level) => `combined-${level}`)
      ]
  let gridTarget: THREE.WebGLRenderTarget | null = null
  let gridBytes = new Uint8Array(0)
  const rgba = new Float32Array(size * size * 4)
  const bytes = new Uint8Array(size * size * 4)
  const ink = new Float64Array(size * size)

  try {
    for (const mode of modes) {
      const dimensions = mode.startsWith('grid-')
        ? mode.split('-')[1].split('x').map(Number)
        : [1]
      const grid = dimensions[0],
        gridY = dimensions[1] ?? grid

      if (grid > 1) {
        gridTarget?.dispose()
        gridTarget = new THREE.WebGLRenderTarget(size * grid, size * gridY, {
          samples: 4
        })
        gridBytes = new Uint8Array(size * grid * size * gridY * 4)
      }

      // Warm allocation only; sampling configuration is a test fixture control.
      ssaa.render(renderer, output, output, 0, false)
      const internal = ssaa as unknown as {
        _sampleRenderTarget: THREE.WebGLRenderTarget
      }

      internal._sampleRenderTarget.samples = mode.startsWith('combined-')
        ? 4
        : 0
      internal._sampleRenderTarget.dispose()
      for (const scenario of ['diagonal', 'oblique', 'sharp']) {
        mesh.rotation.z = scenario === 'oblique' ? 0.37 : Math.PI / 4
        mesh.scale.x = scenario === 'sharp' ? 300 : 1
        mesh.updateMatrixWorld()
        for (let phase = 0; phase < 16; phase++) {
          camera.position.x =
            (phase / 16) * ((12 * Math.tan(Math.PI / 8)) / size)
          camera.updateMatrixWorld()
          const projection = [...camera.projectionMatrix.elements]
          const points: PixelPoint[] = []

          for (let vertex = 0; vertex < attribute.count; vertex++) {
            const p = new THREE.Vector3()
              .fromBufferAttribute(attribute, vertex)
              .applyMatrix4(mesh.matrixWorld)
              .project(camera)

            points.push([((p.x + 1) * size) / 2, ((p.y + 1) * size) / 2])
          }

          const reference = coverageImage(convexHull(points), size, size)
          const before = renderer.info.render.calls

          if (grid > 1 && gridTarget) {
            renderer.setRenderTarget(gridTarget)
            renderer.render(scene, camera)
            renderer.readRenderTargetPixels(
              gridTarget,
              0,
              0,
              size * grid,
              size * gridY,
              gridBytes
            )
            for (let y = 0; y < size; y++) {
              for (let x = 0; x < size; x++) {
                let sum = 0

                for (let sy = 0; sy < gridY; sy++) {
                  for (let sx = 0; sx < grid; sx++) {
                    sum +=
                      1 -
                      gridBytes[
                        ((y * gridY + sy) * size * grid + x * grid + sx) * 4
                      ] /
                        255
                  }
                }

                ink[y * size + x] = sum / (grid * gridY)
              }
            }
          } else if (mode === 'msaa') {
            renderer.setRenderTarget(sampleTarget)
            renderer.render(scene, camera)
            renderer.readRenderTargetPixels(
              sampleTarget,
              0,
              0,
              size,
              size,
              bytes
            )
            for (let pixel = 0; pixel < ink.length; pixel++) {
              ink[pixel] = 1 - bytes[pixel * 4] / 255
            }
          } else {
            ssaa.sampleLevel = Number(mode.split('-')[1])
            ssaa.render(renderer, output, output, 0, false)
            renderer.readRenderTargetPixels(output, 0, 0, size, size, rgba)
            for (let pixel = 0; pixel < ink.length; pixel++) {
              ink[pixel] = 1 - rgba[pixel * 4]
            }
          }

          if (
            camera.projectionMatrix.elements.some((v, i) => v !== projection[i])
          ) {
            throw new Error('Canonical projection changed')
          }

          records.push({
            mode,
            scenario,
            phase,
            draws: renderer.info.render.calls - before,
            ...coverageErrors(ink, reference)
          })
          if (scenario === 'diagonal' && phase === 8) {
            const canvas = document.createElement('canvas')

            canvas.width = size
            canvas.height = size
            const context = canvas.getContext('2d')

            if (!context) {
              throw new Error('Evidence context unavailable')
            }

            const image = context.createImageData(size, size)

            for (let y = 0; y < size; y++) {
              for (let x = 0; x < size; x++) {
                const from = y * size + x,
                  to = ((size - y - 1) * size + x) * 4

                image.data[to] =
                  image.data[to + 1] =
                  image.data[to + 2] =
                    Math.round((1 - ink[from]) * 255)
                image.data[to + 3] = 255
              }
            }

            context.putImageData(image, 0, 0)
            images.push({ mode, png: canvas.toDataURL('image/png') })
          }
        }
      }
    }

    return {
      device,
      sampleCounts,
      records,
      images,
      sourceUnchanged:
        attribute.version === version &&
        source.every((value, i) => value === attribute.array[i])
    }
  } finally {
    gridTarget?.dispose()
    ssaa.dispose()
    output.dispose()
    sampleTarget.dispose()
    geometry.dispose()
    material.dispose()
    renderer.dispose()
  }
}

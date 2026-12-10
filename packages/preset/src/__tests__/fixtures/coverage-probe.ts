import * as THREE from 'three'
import { coverageVertex, coverageFragment } from './coverage-shader.js'
import { coverageErrors, type PixelPoint } from './coverage-oracle.js'
import { visibleCoverage, type CoverageFace } from './visible-coverage.js'

const corners = Array.from(
  { length: 8 },
  (_, i) =>
    new THREE.Vector3(
      i & 1 ? 0.5 : -0.5,
      i & 2 ? 0.5 : -0.5,
      i & 4 ? 0.5 : -0.5
    )
)
const faces = [
  [1, 3, 7, 5],
  [0, 4, 6, 2],
  [2, 6, 7, 3],
  [0, 1, 5, 4],
  [4, 5, 7, 6],
  [0, 2, 3, 1]
]

function referenceFaces(
  meshes: THREE.Mesh[],
  camera: THREE.Camera,
  width: number,
  height: number
) {
  const result: CoverageFace[] = []

  for (const [solid, mesh] of meshes.entries()) {
    if (!mesh.visible) {
      continue
    }

    const matrix = new THREE.Matrix4()
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(mesh.matrixWorld)
    const points = corners.map((p) =>
      new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(matrix)
    )

    if (points.some((p) => p.w <= 0)) {
      throw new Error('Eye-plane crossing is outside this bounded candidate')
    }

    const projected = points.map(
      (p) =>
        new THREE.Vector3(
          ((p.x / p.w + 1) * width) / 2,
          ((p.y / p.w + 1) * height) / 2,
          p.z / p.w
        )
    )

    for (const indices of faces) {
      const polygon = indices.map((i) => projected[i])
      const a = polygon[0],
        b = polygon[1],
        c = polygon[2]
      const ab = b.clone().sub(a),
        ac = c.clone().sub(a)
      const normal = ab.clone().cross(ac)

      if (normal.z <= 0) {
        continue
      }

      const dx = -normal.x / normal.z,
        dy = -normal.y / normal.z

      result.push({
        polygon: polygon.map((p) => [p.x, p.y] as PixelPoint),
        depth: [dx, dy, a.z - dx * a.x - dy * a.y],
        solid,
        ink: 1 - (mesh.material as THREE.MeshBasicMaterial).color.r
      })
    }
  }

  return result
}

function evidenceImage(ink: ArrayLike<number>, width: number, height: number) {
  const canvas = document.createElement('canvas')

  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Missing evidence canvas')
  }

  const image = context.createImageData(width, height)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = Math.round(
        255 * (1 - Math.max(0, Math.min(1, ink[y * width + x])))
      )

      image.data.set(
        [value, value, value, 255],
        ((height - y - 1) * width + x) * 4
      )
    }
  }

  context.putImageData(image, 0, 0)

  return canvas.toDataURL('image/png')
}

/** Isolated feasibility fixture. No App provider, render loop or source geometry replacement. */
export async function probeCoverage(mode: 'msaa' | 'analytic' = 'analytic') {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })

  renderer.setSize(256, 256)
  renderer.setClearColor(0xffffff)
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.info.autoReset = false
  const gl = renderer.getContext()

  if (!(gl instanceof WebGL2RenderingContext)) {
    throw new Error('WebGL2 required')
  }

  if (!gl.getExtension('EXT_color_buffer_float')) {
    throw new Error('Float coverage attachment required')
  }

  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const pending: {
    query: WebGLQuery
    record: { gpuMilliseconds: number | null }
  }[] = []
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device = debug
    ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER)
  const scene = new THREE.Scene()
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const attribute = geometry.getAttribute('position') as THREE.BufferAttribute
  const initialArray = attribute.array,
    initialVersion = attribute.version
  const initialBytes = [...initialArray]
  const materials = [
    new THREE.MeshBasicMaterial({ color: 0 }),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  ]
  const meshes = materials.map((material) => new THREE.Mesh(geometry, material))

  scene.add(...meshes)
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 20)
  const target = new THREE.WebGLRenderTarget(256, 256, {
    samples: 4,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter
  })
  const analytic = new THREE.WebGLRenderTarget(256, 256, {
    type: THREE.FloatType,
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter
  })
  const uniforms = {
    sourceMatrices: { value: [new THREE.Matrix4(), new THREE.Matrix4()] },
    viewportSize: { value: new THREE.Vector2(256, 256) },
    enabled: { value: new THREE.Vector2() },
    sourceInk: { value: new THREE.Vector2() }
  }
  const coverageMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: coverageVertex,
    fragmentShader: coverageFragment,
    depthTest: false,
    depthWrite: false
  })
  const screenGeometry = new THREE.PlaneGeometry(2, 2)
  const screen = new THREE.Scene()
  const screenQuad = new THREE.Mesh(screenGeometry, coverageMaterial)

  // The shader emits clip-space support; world-camera culling does not apply.
  screenQuad.frustumCulled = false
  screen.add(screenQuad)

  const finishQueries = async () => {
    gl.flush()
    for (let attempt = 0; pending.length && attempt < 120; attempt++) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      )
      if (timer && gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        throw new Error('Disjoint GPU timer; cost evidence invalid')
      }

      for (let i = pending.length - 1; i >= 0; i--) {
        const { query, record } = pending[i]

        if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          record.gpuMilliseconds =
            gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
          gl.deleteQuery(query)
          pending.splice(i, 1)
        }
      }
    }

    if (pending.length) {
      throw new Error('GPU timer results unavailable within bounded wait')
    }
  }

  const records = []
  const costs: {
    width: number
    height: number
    frame: number
    gpuMilliseconds: number | null
  }[] = []

  const timedDraw = (record: { gpuMilliseconds: number | null }) => {
    const query = timer ? gl.createQuery() : null

    if (query) {
      gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
    }

    renderer.render(mode === 'analytic' ? screen : scene, camera)
    if (query) {
      gl.endQuery(timer.TIME_ELAPSED_EXT)
      pending.push({ query, record })
    }
  }

  const images: {
    scenario: string
    frame: number
    kind: string
    png: string
  }[] = []
  let maximumDraws = 0
  let eyePlaneRejected = false
  const released = new Set<object>()
  const owned = [
    target,
    analytic,
    geometry,
    screenGeometry,
    coverageMaterial,
    ...materials
  ]

  owned.forEach((resource) =>
    resource.addEventListener('dispose', () => released.add(resource))
  )
  const scenarios = [
    'pan',
    'orbit',
    'zoom',
    'front-cover',
    'back-cover',
    'intersection',
    'touching',
    'remove',
    'recolor',
    'resize',
    'near-clip',
    'sharp-control',
    'world-offset'
  ]

  try {
    for (const scenario of scenarios) {
      const width = scenario === 'resize' ? 320 : 256,
        height = scenario === 'resize' ? 192 : 256

      target.setSize(width, height)
      analytic.setSize(width, height)
      uniforms.viewportSize.value.set(width, height)
      camera.aspect = width / height
      camera.near = scenario === 'near-clip' ? 1.95 : 0.1
      camera.updateProjectionMatrix()
      for (let frame = 0; frame < 16; frame++) {
        const phase = frame / 16

        meshes[0].position.set(phase / 128, 0, 0)
        meshes[0].scale.set(0.001, 1.5, 0.001)
        meshes[0].rotation.set(0, 0, Math.PI / 4)
        meshes[0].visible = scenario !== 'remove' || frame < 8
        materials[0].color.setRGB(
          scenario === 'recolor' && frame >= 8 ? 0.5 : 0,
          scenario === 'recolor' && frame >= 8 ? 0.5 : 0,
          scenario === 'recolor' && frame >= 8 ? 0.5 : 0
        )
        meshes[1].visible = [
          'front-cover',
          'back-cover',
          'intersection',
          'touching'
        ].includes(scenario)
        meshes[1].position.set(
          -0.25 + phase / 10,
          0,
          scenario === 'back-cover' ? -0.3 : 0.3
        )
        meshes[1].scale.set(0.5, 2, 0.02)
        meshes[1].rotation.set(0, 0, 0)
        materials[1].color.setRGB(1, 1, 1)
        camera.position.set(0, 0, scenario === 'zoom' ? 2 - phase : 2)
        camera.lookAt(0, 0, 0)
        if (scenario === 'orbit') {
          camera.position.set(
            Math.sin(phase) * 2,
            Math.sin(phase * 0.5),
            Math.cos(phase) * 2
          )
          camera.lookAt(0, 0, 0)
        }

        if (scenario === 'intersection') {
          meshes[0].scale.set(0.12, 1.5, 0.04)
          meshes[1].position.set(0, 0, 0)
          meshes[1].scale.set(1.2, 0.4, 0.04)
          meshes[1].rotation.set(0, 0.3 + phase, -0.2)
        }

        if (scenario === 'touching') {
          meshes[0].rotation.set(0, 0, 0)
          meshes[0].scale.set(0.4, 1, 0.2)
          meshes[0].position.set(-0.2, 0, 0)
          meshes[1].rotation.set(0, 0, 0)
          meshes[1].scale.set(0.4, 1, 0.2)
          meshes[1].position.set(0.2, 0, 0)
          materials[1].color.setRGB(0, 0, 0)
        }

        if (scenario === 'near-clip') {
          meshes[0].scale.set(0.002, 1.5, 0.02)
          meshes[0].rotation.set(0.4 + phase * 0.2, 0, Math.PI / 4)
        }

        if (scenario === 'sharp-control') {
          meshes[0].scale.set(0.3, 1.2, 0.2)
          meshes[0].rotation.set(0.2, 0.3, 0.1)
        }

        if (scenario === 'world-offset') {
          const offset = new THREE.Vector3(10000, 329, 20000)

          meshes.forEach((mesh) => mesh.position.add(offset))
          camera.position.add(offset)
          camera.lookAt(offset)
        }

        camera.updateMatrixWorld()
        scene.updateMatrixWorld(true)
        const reference = visibleCoverage(
          referenceFaces(meshes, camera, width, height),
          width,
          height
        )
        const before = renderer.info.render.calls

        for (let solid = 0; solid < 2; solid++) {
          uniforms.sourceMatrices.value[solid]
            .multiplyMatrices(
              camera.projectionMatrix,
              camera.matrixWorldInverse
            )
            .multiply(meshes[solid].matrixWorld)
          uniforms.enabled.value.setComponent(
            solid,
            meshes[solid].visible ? 1 : 0
          )
          uniforms.sourceInk.value.setComponent(
            solid,
            1 - materials[solid].color.r
          )
        }

        renderer.setRenderTarget(mode === 'analytic' ? analytic : target)
        const timing = { gpuMilliseconds: null as number | null }

        timedDraw(timing)
        const pixel =
          mode === 'analytic'
            ? new Float32Array(width * height * 4)
            : new Uint8Array(width * height * 4)

        renderer.readRenderTargetPixels(
          mode === 'analytic' ? analytic : target,
          0,
          0,
          width,
          height,
          pixel
        )
        const actual = Float64Array.from({ length: width * height }, (_, i) =>
          mode === 'analytic' ? pixel[i * 4] : 1 - pixel[i * 4] / 255
        )

        maximumDraws = Math.max(
          maximumDraws,
          renderer.info.render.calls - before
        )
        const record = {
          scenario,
          frame,
          width,
          height,
          ...coverageErrors(actual, reference),
          ...timing
        }

        if (pending.length) {
          pending[pending.length - 1].record = record
        }

        records.push(record)
        if (frame === 8) {
          images.push(
            {
              scenario,
              frame,
              kind: 'actual',
              png: evidenceImage(actual, width, height)
            },
            {
              scenario,
              frame,
              kind: 'reference',
              png: evidenceImage(reference, width, height)
            }
          )
        }
      }
    }

    await finishQueries()
    // Measure intersecting opaque solids, rather than whichever quality case ran last.
    camera.position.set(0, 0, 2)
    camera.lookAt(0, 0, 0)
    camera.near = 0.1
    camera.updateMatrixWorld()
    meshes[0].position.set(0, 0, 0)
    meshes[0].scale.set(0.12, 1.5, 0.04)
    meshes[0].rotation.set(0, 0, Math.PI / 4)
    meshes[1].position.set(0, 0, 0)
    meshes[1].scale.set(1.2, 0.4, 0.04)
    meshes[1].rotation.set(0, 0.8, -0.2)
    scene.updateMatrixWorld(true)
    uniforms.enabled.value.set(1, 1)
    uniforms.sourceInk.value.set(1, 0)
    // Warmed isolated GPU cost, excluding readback and the CPU reference. Not App FPS.
    for (const [width, height] of [
      [256, 256],
      [912, 875],
      [1824, 1750]
    ]) {
      analytic.setSize(width, height)
      target.setSize(width, height)
      uniforms.viewportSize.value.set(width, height)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      for (let solid = 0; solid < 2; solid++) {
        uniforms.sourceMatrices.value[solid]
          .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
          .multiply(meshes[solid].matrixWorld)
      }

      renderer.setRenderTarget(mode === 'analytic' ? analytic : target)
      renderer.render(mode === 'analytic' ? screen : scene, camera)
      for (let frame = 0; frame < 8; frame++) {
        const record = {
          width,
          height,
          frame,
          gpuMilliseconds: null as number | null
        }

        timedDraw(record)
        costs.push(record)
        await finishQueries()
      }

      if (
        costs
          .slice(-8)
          .some(
            (record) =>
              record.gpuMilliseconds !== null &&
              record.gpuMilliseconds > 1000 / 60
          )
      ) {
        break
      }
    }

    await finishQueries()
    meshes[0].position.copy(camera.position)
    meshes[0].scale.set(1, 1, 1)
    meshes[0].updateMatrixWorld()
    try {
      referenceFaces(meshes, camera, 256, 256)
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !error.message.includes('Eye-plane crossing')
      ) {
        throw error
      }

      eyePlaneRejected = true
    }
  } finally {
    pending.forEach(({ query }) => gl.deleteQuery(query))
    analytic.dispose()
    screenGeometry.dispose()
    coverageMaterial.dispose()
    target.dispose()
    geometry.dispose()
    materials.forEach((material) => material.dispose())
    renderer.dispose()
    renderer.forceContextLoss()
  }

  return {
    mode,
    device,
    records,
    costs,
    gpuTimerSupported: !!timer,
    images,
    maximumDraws,
    geometryUnchanged:
      initialArray === attribute.array &&
      initialVersion === attribute.version &&
      initialBytes.every((value, i) => value === attribute.array[i]),
    eyePlaneRejected,
    disposed: owned.every((resource) => released.has(resource)),
    remainingResources: { ...renderer.info.memory }
  }
}

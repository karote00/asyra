import {
  createRasterVisibility,
  withRasterVisibility,
  rasterVisibilityUniforms
} from './raster-visibility.js'
import * as THREE from 'three'
import { regionCoverageFragment } from './region-coverage-shader.js'
import { createCoverageMask } from './coverage-mask.js'
import { inspectBoundaryPixel } from './boundary-diagnostic.js'
import { buildVisibilityHierarchy } from './visibility-hierarchy.js'
import {
  hierarchyCoverageFragment,
  hierarchyQueryFragment
} from './visibility-hierarchy-shader.js'
import { visibilityProjectionFragment } from './visibility-projection-shader.js'
import { boundaryCoverageFragment } from './boundary-coverage-shader.js'
import { generalCoverageFragment } from './general-coverage-shader.js'
import {
  prepareMeshes,
  projectMeshes,
  type TriangleMesh,
  type ProbeCamera
} from './general-mesh.js'
import { resolvePixel } from './general-coverage-reference.js'

export async function probeGeneralCoverage(input: {
  sources: TriangleMesh[]
  views: ProbeCamera[]
  width: number
  height: number
  referenceBudgetMs?: number
  hierarchy?: boolean
  boundary?: boolean
  queryOnly?: boolean
  masked?: boolean
  regions?: boolean
  rasterQuery?: boolean
  measureRasterWork?: boolean
}) {
  const preparationStart = performance.now()
  const prepared = prepareMeshes(input.sources)
  const hierarchy = input.hierarchy
    ? buildVisibilityHierarchy(
        prepared.meshes.map((mesh) => ({
          positions: mesh.world,
          indices: mesh.indices,
          color: mesh.color
        }))
      )
    : null
  const preparationMs = performance.now() - preparationStart
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false })

  renderer.debug.onShaderError = (context, program, vertex, fragment) => {
    throw new Error(
      'Candidate shader failed: ' +
        context.getProgramInfoLog(program) +
        context.getShaderInfoLog(vertex) +
        context.getShaderInfoLog(fragment)
    )
  }

  renderer.setSize(input.width, input.height)
  const gl = renderer.getContext()

  if (
    !(gl instanceof WebGL2RenderingContext) ||
    !gl.getExtension('EXT_color_buffer_float')
  ) {
    throw new Error('Float WebGL2 target required')
  }

  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device = debug
    ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER)
  const target = new THREE.WebGLRenderTarget(input.width, input.height, {
    type: THREE.FloatType,
    depthBuffer: input.masked === true,
    stencilBuffer: input.masked === true,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter
  })
  const uniforms = {
    reciprocalDepth: { value: input.rasterQuery === true },
    cameraNear: { value: 0 },
    cameraFar: { value: 0 },
    queryEven: { value: null as THREE.Texture | null },
    queryOdd: { value: null as THREE.Texture | null },
    triangles: { value: null as THREE.DataTexture | null },
    headers: { value: null as THREE.DataTexture | null },
    references: { value: null as THREE.DataTexture | null },
    triangleWidth: { value: 1024 },
    triangleCount: { value: prepared.triangles },
    rasterPadding: { value: 0.5 + 2 ** -gl.getParameter(gl.SUBPIXEL_BITS) },
    projectedHull0: { value: null as THREE.Texture | null },
    projectedHull1: { value: null as THREE.Texture | null },
    projectedHull2: { value: null as THREE.Texture | null },
    projectedHull3: { value: null as THREE.Texture | null },
    projectedCorners: { value: null as THREE.Texture | null },
    projectedPlane: { value: null as THREE.Texture | null },
    projectedColor: { value: null as THREE.Texture | null },
    referenceWidth: { value: 1024 },
    tileSize: { value: 8 },
    background: { value: new THREE.Vector3(1, 1, 1) },
    nodes: { value: null as THREE.DataTexture | null },
    nodeWidth: { value: 1024 },
    viewport: { value: new THREE.Vector2(input.width, input.height) },
    viewProjection: { value: new THREE.Matrix4() }
  }
  let fragmentShader = hierarchy
    ? hierarchyCoverageFragment
    : generalCoverageFragment

  if (input.boundary) {
    fragmentShader = boundaryCoverageFragment
  }

  if (input.regions) {
    fragmentShader = regionCoverageFragment
  }

  if (input.queryOnly) {
    fragmentShader = hierarchyQueryFragment
  }

  if (input.rasterQuery) {
    fragmentShader = withRasterVisibility(fragmentShader).replace(
      'precision highp float;',
      'precision highp float;\n' + rasterVisibilityUniforms
    )
  }

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    fragmentShader,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
    depthTest: false,
    depthWrite: false,
    stencilWrite: input.masked === true,
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    stencilWriteMask: 0
  })
  const geometry = new THREE.PlaneGeometry(2, 2),
    screen = new THREE.Scene(),
    camera = new THREE.Camera()
  const quad = new THREE.Mesh(geometry, material)

  quad.frustumCulled = false
  screen.add(quad)
  const projectionTarget = hierarchy
    ? new THREE.WebGLRenderTarget(
        1024,
        Math.ceil((prepared.triangles * 3) / 1024),
        {
          count: input.rasterQuery ? 7 : 3,
          type: THREE.FloatType,
          depthBuffer: false,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter
        }
      )
    : null
  const projectionMaterial = hierarchy
    ? new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms,
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
        fragmentShader: visibilityProjectionFragment,
        defines: { RASTER_QUERY: input.rasterQuery ? 1 : 0 },
        depthTest: false,
        depthWrite: false
      })
    : null
  const projectionScene = new THREE.Scene()

  if (projectionTarget && projectionMaterial) {
    const mesh = new THREE.Mesh(geometry, projectionMaterial)

    mesh.frustumCulled = false
    projectionScene.add(mesh)
    if (input.rasterQuery) {
      uniforms.projectedHull0.value = projectionTarget.textures[3]
      uniforms.projectedHull1.value = projectionTarget.textures[4]
      uniforms.projectedHull2.value = projectionTarget.textures[5]
      uniforms.projectedHull3.value = projectionTarget.textures[6]
    }

    uniforms.projectedCorners.value = projectionTarget.textures[0]
    uniforms.projectedPlane.value = projectionTarget.textures[1]
    uniforms.projectedColor.value = projectionTarget.textures[2]
  }

  const rasterQuery = input.rasterQuery
    ? createRasterVisibility(input.width, input.height, uniforms)
    : null

  if (rasterQuery) {
    uniforms.queryEven.value = rasterQuery.even
    uniforms.queryOdd.value = rasterQuery.odd
  }

  const maskPreparationStart = performance.now()
  const coverageMask =
    input.masked && hierarchy
      ? createCoverageMask(hierarchy.triangles, uniforms)
      : null
  const maskPreparationMs = performance.now() - maskPreparationStart
  const frames = [],
    images: { frame: number; kind: string; png: string }[] = []
  let textures: THREE.DataTexture[] = []
  let query: WebGLQuery | null = null
  let failure: string | null = null

  const imageOf = (data: Float32Array | Float64Array) => {
    const canvas = document.createElement('canvas')

    canvas.width = input.width
    canvas.height = input.height
    const context = canvas.getContext('2d')

    if (!context) {
      throw new Error('Evidence context unavailable')
    }

    const image = context.createImageData(input.width, input.height)

    for (let y = 0; y < input.height; y++) {
      for (let x = 0; x < input.width; x++) {
        const from = (y * input.width + x) * 4,
          to = ((input.height - y - 1) * input.width + x) * 4

        for (let c = 0; c < 3; c++) {
          image.data[to + c] = Math.round(
            Math.min(1, Math.max(0, data[from + c])) * 255
          )
        }

        image.data[to + 3] = 255
      }
    }

    context.putImageData(image, 0, 0)

    return canvas.toDataURL('image/png')
  }

  try {
    for (const [frame, view] of input.views.entries()) {
      const projectionStart = performance.now()
      const viewCamera = new THREE.PerspectiveCamera(
        view.fov,
        input.width / input.height,
        view.near,
        view.far
      )

      uniforms.cameraNear.value = view.near
      uniforms.cameraFar.value = view.far
      viewCamera.position.fromArray(view.position)
      viewCamera.up.fromArray(view.up ?? [0, 1, 0])
      viewCamera.lookAt(new THREE.Vector3().fromArray(view.target))
      viewCamera.updateMatrixWorld()
      uniforms.viewProjection.value.multiplyMatrices(
        viewCamera.projectionMatrix,
        viewCamera.matrixWorldInverse
      )
      const renderProjectionMs = performance.now() - projectionStart
      let projected = hierarchy
        ? null
        : projectMeshes(prepared, view, input.width, input.height)
      let uploadedReferences = 0,
        uploadBytes = 0

      if (hierarchy && frame === 0) {
        const pack = (values: Float32Array) => {
          const packed = new Float32Array(
            Math.ceil(values.length / 4096) * 4096
          )

          packed.set(values)
          const texture = new THREE.DataTexture(
            packed,
            1024,
            packed.length / 4096,
            THREE.RGBAFormat,
            THREE.FloatType
          )

          texture.needsUpdate = true
          textures.push(texture)
          uploadBytes += packed.byteLength

          return texture
        }

        uniforms.triangles.value = pack(hierarchy.triangles)
        uniforms.nodes.value = pack(hierarchy.nodes)
      }

      if (projected) {
        textures.forEach((texture) => texture.dispose())
        const triangleData = new Float32Array(
          Math.max(1, Math.ceil((projected.faces.length * 3) / 1024)) * 1024 * 4
        )

        projected.faces.forEach((face, i) =>
          triangleData.set(
            [
              ...face.polygon[0],
              ...face.polygon[1],
              ...face.polygon[2],
              ...face.depth,
              ...face.color
            ],
            i * 12
          )
        )
        const references = projected.tiles.flat()
        const referenceData = new Uint32Array(
          Math.max(1, Math.ceil(references.length / 1024)) * 1024
        )

        referenceData.set(references)
        const headerData = new Uint32Array(projected.tiles.length * 2)
        let offset = 0

        projected.tiles.forEach((tile, i) => {
          headerData[i * 2] = offset
          headerData[i * 2 + 1] = tile.length
          offset += tile.length
        })
        const triTexture = new THREE.DataTexture(
          triangleData,
          1024,
          triangleData.length / 4096,
          THREE.RGBAFormat,
          THREE.FloatType
        )
        const refTexture = new THREE.DataTexture(
          referenceData,
          1024,
          referenceData.length / 1024,
          THREE.RedIntegerFormat,
          THREE.UnsignedIntType
        )
        const headerTexture = new THREE.DataTexture(
          headerData,
          projected.tileWidth,
          projected.tileHeight,
          THREE.RGIntegerFormat,
          THREE.UnsignedIntType
        )

        textures = [triTexture, refTexture, headerTexture]
        textures.forEach((texture) => {
          texture.needsUpdate = true
        })
        uniforms.triangles.value = triTexture
        uniforms.references.value = refTexture
        uniforms.headers.value = headerTexture
        uploadedReferences = references.length
        uploadBytes =
          triangleData.byteLength +
          headerData.byteLength +
          referenceData.byteLength
      }

      let projectionGpuMs: number | null = 0

      if (projectionTarget) {
        renderer.setRenderTarget(projectionTarget)
        renderer.setScissorTest(false)
        renderer.render(projectionScene, camera)
        query = timer ? gl.createQuery() : null
        if (query) {
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
        }

        renderer.render(projectionScene, camera)
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT)
        }

        gl.flush()
        projectionGpuMs = null
        for (let wait = 0; query && wait < 120; wait++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve())
          )
          if (gl.isContextLost() || gl.getParameter(timer.GPU_DISJOINT_EXT)) {
            throw new Error(
              gl.isContextLost()
                ? 'GPU context lost during projection'
                : 'GPU disjoint timing during projection'
            )
          }

          if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
            projectionGpuMs = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
            gl.deleteQuery(query)
            query = null
          }
        }

        if (query) {
          throw new Error('GPU projection exceeded bounded wait')
        }
      }

      let rasterGpuMs: number | null = 0,
        rasterDraws = 0

      if (rasterQuery) {
        rasterQuery.render(renderer)
        query = timer ? gl.createQuery() : null
        if (query) {
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
        }

        rasterDraws = rasterQuery.render(renderer)
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT)
        }

        gl.flush()
        rasterGpuMs = null
        for (let wait = 0; query && wait < 120; wait++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve())
          )
          if (gl.isContextLost() || gl.getParameter(timer.GPU_DISJOINT_EXT)) {
            throw new Error(
              gl.isContextLost()
                ? 'GPU context lost during raster query'
                : 'GPU disjoint timing during raster query'
            )
          }

          if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
            rasterGpuMs = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
            gl.deleteQuery(query)
            query = null
          }
        }

        if (query) {
          throw new Error('GPU raster query exceeded bounded wait')
        }
      }

      const rasterFragmentWork =
        input.measureRasterWork && rasterQuery
          ? rasterQuery.measureWork(renderer)
          : null

      let maskGpuMs: number | null = 0
      let maskDraws = 0

      if (coverageMask) {
        coverageMask.render(renderer, target, viewCamera)
        query = timer ? gl.createQuery() : null
        if (query) {
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
        }

        maskDraws = coverageMask.render(renderer, target, viewCamera)
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT)
        }

        gl.flush()
        maskGpuMs = null
        for (let wait = 0; query && wait < 120; wait++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve())
          )
          if (gl.isContextLost() || gl.getParameter(timer.GPU_DISJOINT_EXT)) {
            throw new Error(
              gl.isContextLost()
                ? 'GPU context lost during coverage mask'
                : 'GPU disjoint timing during coverage mask'
            )
          }

          if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
            maskGpuMs = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
            gl.deleteQuery(query)
            query = null
          }
        }

        if (query) {
          throw new Error('GPU mask exceeded bounded wait')
        }
      }

      renderer.setRenderTarget(target)
      renderer.autoClear = false
      renderer.setScissorTest(true)
      renderer.setScissor(
        0,
        0,
        Math.min(16, input.width),
        Math.min(16, input.height)
      )
      const coldStart = performance.now()

      renderer.render(screen, camera)
      const coldSubmissionMs = performance.now() - coldStart
      const actual = new Float32Array(input.width * input.height * 4)
      const stripHeight =
        input.width > 512 && !(input.rasterQuery && input.queryOnly)
          ? 16
          : input.height
      let gpuMs: number | null =
        timer &&
        projectionGpuMs !== null &&
        maskGpuMs !== null &&
        rasterGpuMs !== null
          ? projectionGpuMs + maskGpuMs + rasterGpuMs
          : null
      let draws = 0

      for (let y = 0; y < input.height; y += stripHeight) {
        const rows = Math.min(stripHeight, input.height - y)

        renderer.setScissor(0, y, input.width, rows)
        query = timer ? gl.createQuery() : null
        if (query) {
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
        }

        renderer.render(screen, camera)
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT)
        }

        gl.flush()
        const strip = new Float32Array(input.width * rows * 4)

        renderer.readRenderTargetPixels(target, 0, y, input.width, rows, strip)
        actual.set(strip, y * input.width * 4)
        draws++
        for (let wait = 0; query && wait < 120; wait++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve())
          )
          if (gl.isContextLost() || gl.getParameter(timer.GPU_DISJOINT_EXT)) {
            throw new Error(
              `${gl.isContextLost() ? 'GPU context lost' : 'GPU disjoint timing'} during resolve - frame ${frame}, strip ${y}, completed ${draws - 1}, accumulated ${gpuMs} ms; full frame not admitted`
            )
          }

          if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
            gpuMs =
              (gpuMs ?? 0) + gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
            gl.deleteQuery(query)
            query = null
            break
          }
        }

        if (query) {
          throw new Error('GPU timing exceeded bounded wait')
        }
      }

      renderer.setScissorTest(false)
      let ownershipFailures = 0
      let overflowPixels = 0
      const failureReasons: Record<string, number> = {}

      for (let i = 3; i < actual.length; i += 4) {
        if (actual[i] > 1) {
          ownershipFailures += actual[i] - 1
        }

        if (actual[i] < 0 || !Number.isFinite(actual[i])) {
          overflowPixels++
          const reason = String(actual[i])

          failureReasons[reason] = (failureReasons[reason] ?? 0) + 1
        }
      }

      const queryHistogram: Record<string, number> = {}

      if (input.queryOnly) {
        for (let i = 0; i < actual.length; i += 4) {
          const count =
            actual[i + 3] < 0 ? 'overflow' : String(Math.round(actual[i] * 128))

          queryHistogram[count] = (queryHistogram[count] ?? 0) + 1
        }
      }

      images.push({ frame, kind: 'candidate', png: imageOf(actual) })
      // CPU projection is an independent oracle only for the resident candidate.
      // It is not part of that candidate's camera-update/render path.
      projected ??= projectMeshes(prepared, view, input.width, input.height)
      const reference = new Float64Array(actual.length)
      const referenceStart = performance.now()
      let maximumErrorAt: {
        x: number
        y: number
        actual: number[]
        expected: number[]
        faces: typeof projected.faces
      } | null = null
      let absoluteError = 0,
        maximumError = 0,
        referenceContrast = 0,
        inspectedPixels = 0,
        referenceComplete = true

      for (let y = 0; y < input.height; y++) {
        if (overflowPixels > 0 && input.width > 512) {
          referenceComplete = false
          break
        }

        for (let x = 0; x < input.width; x++) {
          const tile =
            Math.floor(y / projected.tileSize) * projected.tileWidth +
            Math.floor(x / projected.tileSize)
          const candidates = projected.tiles[tile].map(
            (id) => projected.faces[id]
          )
          const expected = candidates.length
            ? resolvePixel(candidates, x, y, [1, 1, 1]).color
            : [1, 1, 1]
          const base = (y * input.width + x) * 4

          for (let c = 0; c < 3; c++) {
            const error = Math.abs(actual[base + c] - expected[c])

            absoluteError += error
            if (error > maximumError) {
              maximumErrorAt = {
                x,
                y,
                actual: Array.from(actual.slice(base, base + 3)),
                expected,
                faces: candidates
              }
            }

            maximumError = Math.max(maximumError, error)
            referenceContrast += Math.abs(1 - expected[c])
            reference[base + c] = expected[c]
          }

          reference[base + 3] = 1
          inspectedPixels++
        }

        if (y % 16 === 15) {
          if (
            performance.now() - referenceStart >
            (input.referenceBudgetMs ?? 30000)
          ) {
            referenceComplete = false
            break
          }

          await new Promise<void>((resolve) => setTimeout(resolve, 0))
        }
      }

      if (referenceComplete) {
        images.push({ frame, kind: 'reference', png: imageOf(reference) })
      }

      const boundaryDiagnostic =
        input.boundary &&
        maximumError > 0.03 &&
        maximumErrorAt &&
        projectionTarget &&
        input.width <= 96
          ? inspectBoundaryPixel(renderer, uniforms, maximumErrorAt)
          : null

      frames.push({
        frame,
        boundaryDiagnostic,
        queryHistogram,
        visibleTriangles: projected.faces.length,
        sourceTriangles: prepared.triangles,
        projectedReferences: projected.references,
        removedOccluded: projected.removedOccluded,
        uploadedReferences,
        maximumTileCandidates: projected.maximumTileCandidates,
        projectionMs: hierarchy ? renderProjectionMs : projected.projectionMs,
        oracleProjectionMs: hierarchy ? projected.projectionMs : 0,
        uploadBytes,
        coldSubmissionMs,
        gpuMs,
        projectionGpuMs,
        maskGpuMs,
        rasterGpuMs,
        rasterFragmentWork,
        rasterDraws,
        rasterPrimitiveInstances: rasterQuery?.primitiveInstances ?? 0,
        maskDraws,
        draws: draws + maskDraws + rasterDraws + (projectionTarget ? 1 : 0),
        overflowPixels,
        ownershipFailures,
        failureReasons,
        inspectedPixels,
        referenceComplete,
        absoluteError,
        maximumError,
        maximumErrorAt,
        referenceContrast,
        referenceMs: performance.now() - referenceStart
      })
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
  } finally {
    if (query) {
      gl.deleteQuery(query)
    }

    textures.forEach((texture) => texture.dispose())
    geometry.dispose()
    material.dispose()
    coverageMask?.dispose()
    rasterQuery?.dispose()
    projectionMaterial?.dispose()
    projectionTarget?.dispose()
    target.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }

  return {
    failure,
    device,
    members: input.sources.length,
    triangles: prepared.triangles,
    vertices: prepared.vertices,
    width: input.width,
    height: input.height,
    preparationMs: preparationMs + maskPreparationMs,
    frames,
    images,
    remainingResources: { ...renderer.info.memory }
  }
}

export function createGeneralCaseInput() {
  const geometries = [
    new THREE.TorusGeometry(0.5, 0.025, 8, 32),
    new THREE.BoxGeometry(0.001, 1.5, 0.001),
    new THREE.BoxGeometry(0.45, 0.8, 0.04),
    new THREE.BoxGeometry(0.45, 0.8, 0.04)
  ]
  const positions = [
    [0, 0, 0],
    [0.1, 0, 0.1],
    [-0.3, 0.2, 0.2],
    [-0.15, 0.4, 0.3]
  ] as const
  const indices = geometries.map((geometry) => {
    const index = geometry.getIndex()

    if (!index) {
      throw new Error('Indexed general-mesh fixture required')
    }

    return [...index.array]
  })
  const sources: TriangleMesh[] = geometries.map((geometry, i) => ({
    kind: 'mesh',
    shape: {
      kind: 'triangles',
      positions: [...geometry.getAttribute('position').array],
      indices: indices[i]
    },
    position: positions[i],
    rotation: new THREE.Quaternion()
      .setFromEuler(
        new THREE.Euler(0, i === 3 ? 0.4 : 0, i === 1 ? Math.PI / 4 : 0)
      )
      .toArray(),
    color: [0, 0, 0xffffff, 0xff0000][i],
    opacity: 1,
    wireframe: false,
    selectable: true
  }))

  geometries.forEach((geometry) => geometry.dispose())
  const views: ProbeCamera[] = Array.from({ length: 8 }, (_, i) => ({
    kind: 'camera',
    position: [Math.sin(i / 40) * 2, i / 200, Math.cos(i / 40) * 2],
    target: [i / 1024, 0, 0],
    up: [0, 1, 0],
    fov: 45,
    near: i === 7 ? 1.95 : 0.1,
    far: 10
  }))

  return { sources, views, width: 96, height: 96 }
}

export async function probeGeneralCases(
  hierarchy = false,
  boundary = false,
  queryOnly = false,
  masked = false,
  regions = false,
  rasterQuery = false
) {
  return probeGeneralCoverage({
    ...createGeneralCaseInput(),
    hierarchy,
    boundary,
    queryOnly,
    masked,
    regions,
    rasterQuery
  })
}

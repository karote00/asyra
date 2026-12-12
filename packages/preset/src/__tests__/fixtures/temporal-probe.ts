import * as THREE from 'three'
import {
  convexHull,
  coverageErrors,
  coverageImage,
  intersectConvex,
  type PixelPoint
} from './coverage-oracle.js'

// Test-only feasibility candidate. No production renderer imports this module.
const resolveFragment = `
precision highp float;
uniform sampler2D currentColor, currentDepth, history;
uniform mat4 inverseViewProjection, canonicalViewProjection, previousViewProjection;
uniform vec2 size;
uniform float historyWeight;
uniform bool validateNeighborhood, cubicHistory;
varying vec2 vUv;
float cubicWeight(float value) {
  float x = abs(value);
  if (x < 1.0) return 1.5*x*x*x - 2.5*x*x + 1.0;
  if (x < 2.0) return -0.5*x*x*x + 2.5*x*x - 4.0*x + 2.0;
  return 0.0;
}
vec3 historyColor(vec2 p) {
  if (cubicHistory) {
    vec2 q = p * size - 0.5;
    vec2 base = floor(q), f = fract(q);
    vec3 result = vec3(0.0);
    for (int y = -1; y <= 2; y++) {
      for (int x = -1; x <= 2; x++) {
        float weight = cubicWeight(float(x) - f.x) * cubicWeight(float(y) - f.y);
        result += weight * texture2D(history, (base + vec2(float(x), float(y)) + 0.5) / size).rgb;
      }
    }
    return clamp(result, 0.0, 1.0);
  }
  vec2 q = p * size - 0.5;
  vec2 base = floor(q);
  vec2 f = fract(q);
  vec3 a = texture2D(history, (base + vec2(0.5, 0.5)) / size).rgb;
  vec3 b = texture2D(history, (base + vec2(1.5, 0.5)) / size).rgb;
  vec3 c = texture2D(history, (base + vec2(0.5, 1.5)) / size).rgb;
  vec3 d = texture2D(history, (base + vec2(1.5, 1.5)) / size).rgb;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  float depth = texture2D(currentDepth, vUv).r;
  vec3 color = texture2D(currentColor, vUv).rgb;
  vec4 world = inverseViewProjection * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  world /= world.w;
  vec4 oldClip = previousViewProjection * world;
  vec4 nowClip = canonicalViewProjection * world;
  // Motion excludes jitter: history is stored on the canonical pixel grid.
  vec2 oldUV = vUv + (oldClip.xy / oldClip.w - nowClip.xy / nowClip.w) * 0.5;
  float weight = historyWeight;
  if (oldClip.w <= 0.0 || any(lessThan(oldUV, vec2(0.0))) || any(greaterThan(oldUV, vec2(1.0)))) weight = 0.0;
  float oldDepth = texture2D(history, oldUV).a;
  if (abs(oldDepth - (oldClip.z / oldClip.w * 0.5 + 0.5)) > 0.0005) weight = 0.0;
  vec3 previous = historyColor(oldUV);
  if (validateNeighborhood) {
    vec3 low = color, high = color;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 sampleColor = texture2D(currentColor, vUv + vec2(float(x), float(y)) / size).rgb;
        low = min(low, sampleColor); high = max(high, sampleColor);
      }
    }
    previous = clamp(previous, low, high);
  }
  gl_FragColor = vec4(mix(color, previous, weight), depth);
}`

function halton(index: number, base: number) {
  let value = 0,
    fraction = 1

  while (index > 0) {
    fraction /= base
    value += fraction * (index % base)
    index = Math.floor(index / base)
  }

  return value
}

function projectedHull(
  mesh: THREE.Mesh,
  camera: THREE.Camera,
  width: number,
  height: number
) {
  const positions = mesh.geometry.getAttribute('position')
  const points: PixelPoint[] = []

  mesh.updateMatrixWorld()
  for (let i = 0; i < positions.count; i++) {
    const p = new THREE.Vector3()
      .fromBufferAttribute(positions, i)
      .applyMatrix4(mesh.matrixWorld)
      .project(camera)

    points.push([((p.x + 1) * width) / 2, ((p.y + 1) * height) / 2])
  }

  return convexHull(points)
}

export async function probeTemporalSampling() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })

  renderer.setSize(256, 256)
  renderer.setClearColor(0xffffff)
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.info.autoReset = false
  const gl = renderer.getContext()

  if (!(gl instanceof WebGL2RenderingContext)) {
    throw new Error('WebGL2 required by temporal raster fixture')
  }

  if (!gl.getExtension('EXT_color_buffer_float')) {
    throw new Error('Float history attachment unavailable')
  }

  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const gpuTimerSupported = !!timer
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device: string = debug
    ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER)
  const scene = new THREE.Scene(),
    screen = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10),
    drawCamera = camera.clone()
  const geometry = new THREE.BoxGeometry(0.001, 1.5, 0.001)
  const material = new THREE.MeshBasicMaterial({ color: 0 })
  const mesh = new THREE.Mesh(geometry, material)

  scene.add(mesh)
  const coverGeometry = new THREE.BoxGeometry(0.5, 2, 0.01)
  const coverMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const cover = new THREE.Mesh(coverGeometry, coverMaterial)

  cover.position.set(-0.25, 0, 0.5)
  scene.add(cover)
  const attribute = geometry.getAttribute('position')

  if (!(attribute instanceof THREE.BufferAttribute)) {
    throw new Error('Expected retained buffer attribute')
  }

  const version = attribute.version,
    array = attribute.array
  const current = new THREE.WebGLRenderTarget(256, 256, {
    samples: 4,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter
  })

  current.depthTexture = new THREE.DepthTexture(256, 256, THREE.UnsignedIntType)
  const histories = [0, 1].map(
    () =>
      new THREE.WebGLRenderTarget(256, 256, {
        type: THREE.FloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter
      })
  )
  const uniforms = {
    currentColor: { value: current.texture },
    currentDepth: { value: current.depthTexture },
    history: { value: histories[0].texture },
    size: { value: new THREE.Vector2(256, 256) },
    inverseViewProjection: { value: new THREE.Matrix4() },
    canonicalViewProjection: { value: new THREE.Matrix4() },
    previousViewProjection: { value: new THREE.Matrix4() },
    historyWeight: { value: 0 },
    validateNeighborhood: { value: true },
    cubicHistory: { value: false }
  }
  const resolveMaterial = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader:
      'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: resolveFragment
  })
  const fullscreen = new THREE.PlaneGeometry(2, 2)

  screen.add(new THREE.Mesh(fullscreen, resolveMaterial))
  const records = []
  const pendingQueries: {
    query: WebGLQuery
    record: { gpuMilliseconds: number | null }
  }[] = []
  let disjoint = false
  const images: {
    mode: string
    scenario: string
    kind: string
    png: string
  }[] = []

  const imageOf = (ink: ArrayLike<number>, width: number, height: number) => {
    const canvas = document.createElement('canvas')

    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')

    if (!context) {
      throw new Error('Missing evidence canvas')
    }

    const image = context.createImageData(width, height)

    for (let i = 0; i < ink.length; i++) {
      const value = Math.round(Math.max(0, Math.min(1, 1 - ink[i])) * 255)

      image.data.set([value, value, value, 255], i * 4)
    }

    context.putImageData(image, 0, 0)

    return canvas.toDataURL('image/png')
  }

  let canonicalCameraUnchanged = true,
    maximumScenePasses = 0,
    maximumResolvePasses = 0
  const scenarios = [
    'static',
    'pan',
    'orbit',
    'zoom',
    'sharp-pan',
    'disocclusion',
    'move',
    'recolor',
    'remove',
    'resize'
  ]
  const resources = [
    current,
    ...histories,
    geometry,
    material,
    coverGeometry,
    coverMaterial,
    fullscreen,
    resolveMaterial
  ]
  const disposedResources = new Set<object>()

  resources.forEach((resource) =>
    resource.addEventListener('dispose', () => {
      disposedResources.add(resource)
    })
  )
  let scenePasses = 0,
    resolvePasses = 0
  const render = renderer.render.bind(renderer)

  renderer.render = (object, camera) => {
    if (object === scene) {
      scenePasses++
    }

    if (object === screen) {
      resolvePasses++
    }

    render(object, camera)
  }

  const shaderErrors: string[] = []

  renderer.debug.onShaderError = (context, program, vertex, fragment) => {
    shaderErrors.push(
      [
        context.getProgramInfoLog(program),
        context.getShaderInfoLog(vertex),
        context.getShaderInfoLog(fragment)
      ].join('\n')
    )
  }

  try {
    for (const mode of ['msaa', 'depth-only', 'validated', 'validated-cubic']) {
      for (const scenario of scenarios) {
        let frameCount = 0,
          historyIndex = 0
        let width = 256
        const height = 256

        current.setSize(width, height)
        histories.forEach((target) => target.setSize(width, height))
        uniforms.size.value.set(width, height)
        mesh.scale.set(scenario === 'sharp-pan' ? 250 : 1, 1, 1)
        mesh.rotation.set(0, 0, scenario === 'sharp-pan' ? 0.17 : Math.PI / 4)
        mesh.position.set(0, 0, 0)
        mesh.visible = true
        cover.visible = scenario === 'disocclusion'
        material.color.setRGB(0, 0, 0)
        for (let frame = 0; frame < 48; frame++) {
          const movement = Math.max(0, frame - 15)

          camera.position.set(0, 0, 2)
          camera.up.set(0, 1, 0)
          camera.lookAt(0, 0, 0)
          if (scenario === 'pan' || scenario === 'sharp-pan') {
            camera.position.x =
              movement * 0.125 * ((4 * Math.tan(Math.PI / 8)) / width)
          }

          if (scenario === 'orbit') {
            camera.position.set(
              Math.sin(movement * 0.007) * 2,
              Math.sin(movement * 0.003),
              Math.cos(movement * 0.007) * 2
            )
            camera.lookAt(0, 0, 0)
          }

          if (scenario === 'disocclusion') {
            camera.position.x = movement * 0.008
          }

          if (scenario === 'zoom') {
            camera.position.z = 2 * Math.exp(-movement * 0.015)
          }

          if (frame === 24) {
            if (scenario === 'move') {
              mesh.position.x = 0.2
            }

            if (scenario === 'recolor') {
              material.color.setRGB(0.5, 0.5, 0.5)
            }

            if (scenario === 'remove') {
              mesh.visible = false
            }

            if (scenario === 'resize') {
              width = 320
              current.setSize(width, height)
              histories.forEach((target) => target.setSize(width, height))
              uniforms.size.value.set(width, height)
            }

            if (['move', 'recolor', 'remove', 'resize'].includes(scenario)) {
              frameCount = 0
            }
          }

          camera.aspect = width / height
          camera.updateProjectionMatrix()
          camera.updateMatrixWorld()
          const canonicalProjection = [...camera.projectionMatrix.elements]

          uniforms.canonicalViewProjection.value.multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse
          )
          drawCamera.copy(camera)
          if (mode !== 'msaa') {
            drawCamera.setViewOffset(
              width,
              height,
              halton((frame % 16) + 1, 2) - 0.5,
              halton((frame % 16) + 1, 3) - 0.5,
              width,
              height
            )
          }

          uniforms.inverseViewProjection.value
            .multiplyMatrices(
              drawCamera.projectionMatrix,
              drawCamera.matrixWorldInverse
            )
            .invert()
          uniforms.history.value = histories[historyIndex].texture
          uniforms.historyWeight.value =
            mode === 'msaa' || frameCount === 0
              ? 0
              : Math.min(0.875, frameCount / (frameCount + 1))
          uniforms.validateNeighborhood.value = mode.startsWith('validated')
          uniforms.cubicHistory.value = mode === 'validated-cubic'
          const output = histories[1 - historyIndex]

          scenePasses = 0
          resolvePasses = 0
          renderer.info.reset()
          const measured = frame >= 16 && frame % 4 === 0
          const query = measured && timer ? gl.createQuery() : null

          if (query) {
            gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
          }

          const start = performance.now()

          renderer.setRenderTarget(current)
          renderer.render(scene, drawCamera)
          const sceneDraws = renderer.info.render.calls

          maximumScenePasses = Math.max(maximumScenePasses, scenePasses)
          renderer.setRenderTarget(output)
          renderer.render(screen, camera)
          const resolveDraws = renderer.info.render.calls - sceneDraws
          const submissionMilliseconds = performance.now() - start

          if (query) {
            gl.endQuery(timer.TIME_ELAPSED_EXT)
          }

          if (timer && gl.getParameter(timer.GPU_DISJOINT_EXT)) {
            disjoint = true
          }

          maximumResolvePasses = Math.max(maximumResolvePasses, resolvePasses)
          canonicalCameraUnchanged &&= canonicalProjection.every(
            (n, i) => n === camera.projectionMatrix.elements[i]
          )
          uniforms.previousViewProjection.value.copy(
            uniforms.canonicalViewProjection.value
          )
          historyIndex = 1 - historyIndex
          frameCount++
          // Readback and analytic oracle are deliberately outside submission timing.
          if (
            frame === 0 ||
            (frame >= 16 && (frame % 4 === 0 || frame === 25 || frame === 47))
          ) {
            const pixels = new Float32Array(width * height * 4)

            renderer.readRenderTargetPixels(output, 0, 0, width, height, pixels)
            const ink = Float64Array.from(
              { length: width * height },
              (_, i) => 1 - pixels[i * 4]
            )
            const silhouette = mesh.visible
              ? projectedHull(mesh, camera, width, height)
              : []
            const reference = coverageImage(silhouette, width, height)

            if (cover.visible) {
              const occluded = coverageImage(
                intersectConvex(
                  silhouette,
                  projectedHull(cover, camera, width, height)
                ),
                width,
                height
              )

              for (let i = 0; i < reference.length; i++) {
                reference[i] = Math.max(0, reference[i] - occluded[i])
              }
            }

            for (let i = 0; i < reference.length; i++) {
              reference[i] *= 1 - material.color.r
            }

            if (
              frame === 28 &&
              ['static', 'pan', 'sharp-pan', 'disocclusion'].includes(scenario)
            ) {
              images.push({
                mode,
                scenario,
                kind: 'actual',
                png: imageOf(ink, width, height)
              })
              if (mode === 'msaa') {
                images.push({
                  mode: 'oracle',
                  scenario,
                  kind: 'reference',
                  png: imageOf(reference, width, height)
                })
              }
            }

            const record = {
              mode,
              scenario,
              frame,
              ...coverageErrors(ink, reference),
              sceneDraws,
              resolveDraws,
              submissionMilliseconds,
              gpuMilliseconds: null as number | null,
              width,
              height
            }

            records.push(record)
            if (query) {
              pendingQueries.push({ query, record })
            }
          }
        }
      }
    }

    const deadline = performance.now() + 2000

    while (
      pendingQueries.some(
        ({ query }) => !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)
      ) &&
      performance.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 16))
    }

    if (timer && gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      disjoint = true
    }

    for (const { query, record } of pendingQueries) {
      if (!disjoint && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        record.gpuMilliseconds =
          Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6
      }
    }
  } finally {
    pendingQueries.forEach(({ query }) => gl.deleteQuery(query))
    disposedResources.clear()
    resources.forEach((resource) => resource.dispose())
    renderer.dispose()
    renderer.forceContextLoss()
  }

  if (shaderErrors.length) {
    throw new Error(shaderErrors.join('\n'))
  }

  return {
    device,
    records,
    images,
    canonicalCameraUnchanged,
    gpuTimerSupported,
    disjoint,
    geometryUnchanged:
      attribute.version === version && attribute.array === array,
    disposed: disposedResources.size === resources.length,
    disposedResources: disposedResources.size,
    maximumScenePasses,
    maximumResolvePasses,
    // Logical attachments: resolved RGBA8/depth32 + four MSAA color/depth samples + two RGBA32F histories.
    targetBytesPerPixel: 4 + 4 + 4 * (4 + 4) + 2 * 16,
    timing:
      'CPU submission and valid GPU timer queries exclude readback/oracle; includes scene + offscreen resolve only, not final presentation, overlays or BIM FPS'
  }
}

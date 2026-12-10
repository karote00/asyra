import * as THREE from 'three'
import type { SpatialDescriptor } from '../../spatial-contract.js'

/** Diagnostic raster boundary, deliberately independent of App/Framework scheduling. */
export function probeRaster(input: {
  meshes: Extract<SpatialDescriptor, { kind: 'mesh' }>[]
  camera: Extract<SpatialDescriptor, { kind: 'camera' }>
  width: number
  height: number
  pixel: number[]
  inspectPixels?: readonly number[][]
  exposedFace?: readonly (readonly [number, number, number])[]
  mode:
    | 'reverse-bounds-audit'
    | 'bounded'
    | 'reverse-bounded'
    | 'reverse-pixel-plane'
    | 'reverse-plane'
    | 'reverse-fragment'
    | 'reverse-centroid'
    | 'log-centroid'
    | 'fragment-depth'
    | 'centroid-depth'
    | 'ordinary'
    | 'reverse'
    | 'logarithmic'
    | 'single'
    | 'target'
    | 'float-target'
    | 'single-target'
}) {
  const renderer = new THREE.WebGLRenderer({
    antialias: input.mode !== 'single',
    alpha: false,
    reversedDepthBuffer: [
      'reverse',
      'reverse-centroid',
      'reverse-fragment',
      'reverse-plane',
      'reverse-pixel-plane',
      'reverse-bounded',
      'reverse-bounds-audit'
    ].includes(input.mode),
    logarithmicDepthBuffer:
      input.mode === 'logarithmic' || input.mode === 'log-centroid'
  })

  renderer.debug.onShaderError = (context, program, vertex, fragment) => {
    throw new Error(
      'Depth control shader failed: ' +
        context.getProgramInfoLog(program) +
        context.getShaderInfoLog(vertex) +
        context.getShaderInfoLog(fragment)
    )
  }

  renderer.setSize(input.width, input.height)
  const target = input.mode.endsWith('target')
    ? new THREE.WebGLRenderTarget(input.width, input.height, {
        samples: input.mode === 'single-target' ? 0 : 4,
        depthTexture: new THREE.DepthTexture(
          input.width,
          input.height,
          input.mode === 'float-target'
            ? THREE.FloatType
            : THREE.UnsignedIntType
        )
      })
    : null

  renderer.setRenderTarget(target)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(
    input.camera.fov,
    input.width / input.height,
    input.camera.near,
    input.camera.far
  )

  camera.position.fromArray(input.camera.position)
  camera.up.fromArray(input.camera.up ?? [0, 1, 0])
  camera.lookAt(new THREE.Vector3().fromArray(input.camera.target))
  const objects = input.meshes.map((source, index) => {
    if (source.shape.kind !== 'triangles') {
      throw new Error('Triangle fixture required')
    }

    let geometry = new THREE.BufferGeometry()

    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(source.shape.positions, 3)
    )
    geometry.setIndex([...source.shape.indices])
    const material = new THREE.MeshBasicMaterial({
      color: index === 0 ? 0x0000ff : 0xff0000,
      side: THREE.DoubleSide
    })

    if (
      [
        'fragment-depth',
        'centroid-depth',
        'reverse-centroid',
        'reverse-fragment'
      ].includes(input.mode)
    ) {
      const qualifier = input.mode.includes('centroid') ? 'centroid ' : ''

      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          `${qualifier}varying vec2 vCoverageDepth;\n` +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nvCoverageDepth = gl_Position.zw;'
          )
        shader.fragmentShader =
          `${qualifier}varying vec2 vCoverageDepth;\n` +
          shader.fragmentShader.replace(
            '#include <logdepthbuf_fragment>',
            `#include <logdepthbuf_fragment>\ngl_FragDepth = (vCoverageDepth.x / vCoverageDepth.y) ${renderer.capabilities.reversedDepthBuffer ? '' : '* 0.5 + 0.5'};`
          )
      }
    }

    if (
      input.mode === 'bounded' ||
      input.mode === 'reverse-bounded' ||
      input.mode === 'reverse-bounds-audit'
    ) {
      const indexed = geometry

      geometry = geometry.toNonIndexed()
      indexed.dispose()
      const positions = geometry.getAttribute('position')

      for (let corner = 0; corner < 3; corner++) {
        const data = new Float32Array(positions.count * 3)

        for (let triangle = 0; triangle < positions.count; triangle += 3) {
          const source = triangle + corner

          for (let vertex = 0; vertex < 3; vertex++) {
            data.set(
              [
                positions.getX(source),
                positions.getY(source),
                positions.getZ(source)
              ],
              (triangle + vertex) * 3
            )
          }
        }

        geometry.setAttribute(
          `sourceCorner${corner}`,
          new THREE.BufferAttribute(data, 3)
        )
      }

      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          `attribute vec3 sourceCorner0, sourceCorner1, sourceCorner2;
          flat varying vec2 depthBounds;
          centroid varying vec2 boundedDepth;\n` +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
          mat4 projection = projectionMatrix * modelViewMatrix;
          #ifdef USE_INSTANCING
          projection *= instanceMatrix;
          #endif
          vec4 a = projection * vec4(sourceCorner0, 1.0);
          vec4 b = projection * vec4(sourceCorner1, 1.0);
          vec4 c = projection * vec4(sourceCorner2, 1.0);
          vec3 depths = vec3(a.z/a.w, b.z/b.w, c.z/c.w);
          depthBounds = vec2(min(depths.x, min(depths.y, depths.z)), max(depths.x, max(depths.y, depths.z)));
          if (min(a.w, min(b.w,c.w)) <= 0.0) depthBounds = vec2(${renderer.capabilities.reversedDepthBuffer ? '0.0' : '-1.0'}, 1.0);
          boundedDepth = gl_Position.zw;
          `
          )
        shader.fragmentShader =
          'flat varying vec2 depthBounds;\ncentroid varying vec2 boundedDepth;\n' +
          shader.fragmentShader.replace(
            '#include <logdepthbuf_fragment>',
            `#include <logdepthbuf_fragment>
          float rawDepth = boundedDepth.x / boundedDepth.y;
          gl_FragDepth = ${input.mode === 'reverse-bounds-audit' ? 'rawDepth' : 'clamp(rawDepth, depthBounds.x, depthBounds.y)'} ${renderer.capabilities.reversedDepthBuffer ? '' : '* 0.5 + 0.5'};
          `
          )
        if (input.mode === 'reverse-bounds-audit') {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <colorspace_fragment>',
            `#include <colorspace_fragment>
          if (rawDepth < depthBounds.x || rawDepth > depthBounds.y) gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0);
          `
          )
        }
      }
    }

    if (input.mode === 'log-centroid') {
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <logdepthbuf_pars_vertex>',
          THREE.ShaderChunk.logdepthbuf_pars_vertex.replace(
            'varying float vFragDepth;',
            'centroid varying float vFragDepth;'
          )
        )
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <logdepthbuf_pars_fragment>',
          THREE.ShaderChunk.logdepthbuf_pars_fragment.replace(
            'varying float vFragDepth;',
            'centroid varying float vFragDepth;'
          )
        )
      }
    }

    if (
      input.mode === 'reverse-plane' ||
      input.mode === 'reverse-pixel-plane'
    ) {
      const indexed = geometry

      geometry = geometry.toNonIndexed()
      indexed.dispose()
      const positions = geometry.getAttribute('position')
      const planes = new Float32Array(positions.count * 4)
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3()
      const normal = new THREE.Vector3()

      for (let i = 0; i < positions.count; i += 3) {
        a.fromBufferAttribute(positions, i)
        b.fromBufferAttribute(positions, i + 1).sub(a)
        c.fromBufferAttribute(positions, i + 2).sub(a)
        normal.crossVectors(b, c).normalize()
        const distance = -normal.dot(a)

        for (let j = 0; j < 3; j++) {
          planes.set([normal.x, normal.y, normal.z, distance], (i + j) * 4)
        }
      }

      geometry.setAttribute('sourcePlane', new THREE.BufferAttribute(planes, 4))
      material.onBeforeCompile = (shader) => {
        shader.uniforms.rasterSize = {
          value: new THREE.Vector2(input.width, input.height)
        }
        shader.vertexShader =
          'attribute vec4 sourcePlane;\nflat varying vec4 projectedPlane;\ncentroid varying vec3 projectedPoint;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
          mat4 planeTransform = projectionMatrix * modelViewMatrix;
          #ifdef USE_INSTANCING
          planeTransform *= instanceMatrix;
          #endif
          projectedPlane = transpose(inverse(planeTransform)) * sourcePlane;
          projectedPoint = gl_Position.xyw;`
          )
        shader.fragmentShader =
          'uniform vec2 rasterSize;\nflat varying vec4 projectedPlane;\ncentroid varying vec3 projectedPoint;\n' +
          shader.fragmentShader.replace(
            '#include <logdepthbuf_fragment>',
            `#include <logdepthbuf_fragment>
          vec2 samplePoint = ${input.mode === 'reverse-pixel-plane' ? '(gl_FragCoord.xy / rasterSize) * 2.0 - 1.0' : 'projectedPoint.xy / projectedPoint.z'};
          float depth = -(dot(projectedPlane.xy, samplePoint) + projectedPlane.w) / projectedPlane.z;
          gl_FragDepth = depth ${renderer.capabilities.reversedDepthBuffer ? '' : '* 0.5 + 0.5'};`
          )
      }
    }

    const mesh = source.instances
      ? new THREE.InstancedMesh(geometry, material, source.instances.length)
      : new THREE.Mesh(geometry, material)

    if (mesh instanceof THREE.InstancedMesh) {
      source.instances?.forEach((instance, slot) => {
        mesh.setMatrixAt(
          slot,
          new THREE.Matrix4().compose(
            new THREE.Vector3().fromArray(instance.position),
            new THREE.Quaternion().fromArray(instance.rotation),
            new THREE.Vector3().fromArray(instance.scale ?? [1, 1, 1])
          )
        )
      })
      mesh.instanceMatrix.needsUpdate = true
    }

    mesh.scale.fromArray(source.scale ?? [1, 1, 1])
    mesh.position.fromArray(source.position)
    mesh.quaternion.fromArray(source.rotation)
    scene.add(mesh)

    return mesh
  })

  renderer.render(scene, camera)
  const gl = renderer.getContext(),
    pixel = new Uint8Array(4)
  const depthBits = gl.getParameter(gl.DEPTH_BITS),
    samples = gl.getParameter(gl.SAMPLES)

  const readPixels = (
    x: number,
    y: number,
    width: number,
    height: number,
    data: Uint8Array
  ) => {
    if (target) {
      renderer.readRenderTargetPixels(target, x, y, width, height, data)
    } else {
      gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
    }
  }

  readPixels(input.pixel[0], input.pixel[1], 1, 1, pixel)
  let leaked = 0,
    inspected = 0,
    frontPixels = 0
  const leakRays: {
    pixel: number[]
    rgba: number[]
    hits: { source: number; distance: number; depth: number }[]
  }[] = []

  if (input.exposedFace) {
    const quad = input.exposedFace
      .map((p) => new THREE.Vector3().fromArray(p).project(camera))
      .map((p) => [
        ((p.x + 1) * input.width) / 2,
        ((p.y + 1) * input.height) / 2
      ])
    const data = new Uint8Array(input.width * input.height * 4)

    readPixels(0, 0, input.width, input.height, data)
    for (let y = 0; y < input.height; y++) {
      for (let x = 0; x < input.width; x++) {
        let sign = 0,
          inside = true

        for (let e = 0; e < quad.length; e++) {
          const a = quad[e],
            b = quad[(e + 1) % quad.length],
            cross =
              (b[0] - a[0]) * (y + 0.5 - a[1]) -
              (b[1] - a[1]) * (x + 0.5 - a[0])

          if (
            Math.abs(cross) / Math.hypot(b[0] - a[0], b[1] - a[1]) < 2 ||
            (sign && Math.sign(cross) !== sign)
          ) {
            inside = false
            break
          }

          sign = Math.sign(cross)
        }

        if (inside) {
          inspected++
          if (
            data[(y * input.width + x) * 4 + 2] > 250 &&
            data[(y * input.width + x) * 4] < 4
          ) {
            frontPixels++
          }
        }

        if (inside && data[(y * input.width + x) * 4] > 4) {
          leaked++
          if (leakRays.length < 8) {
            const ray = new THREE.Raycaster()

            ray.setFromCamera(
              new THREE.Vector2(
                ((x + 0.5) / input.width) * 2 - 1,
                ((y + 0.5) / input.height) * 2 - 1
              ),
              camera
            )
            leakRays.push({
              pixel: [x, y],
              rgba: [
                ...data.slice(
                  (y * input.width + x) * 4,
                  (y * input.width + x) * 4 + 4
                )
              ],
              hits: ray
                .intersectObjects(objects)
                .slice(0, 4)
                .map((hit) => ({
                  source: objects.indexOf(
                    hit.object as THREE.Mesh<
                      THREE.BufferGeometry,
                      THREE.MeshBasicMaterial
                    >
                  ),
                  distance: hit.distance,
                  depth: hit.point.clone().project(camera).z
                }))
            })
          }
        }
      }
    }
  }

  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const result = {
    mode: input.mode,
    instanceCount: objects.reduce(
      (sum, mesh) =>
        sum + (mesh instanceof THREE.InstancedMesh ? mesh.count : 0),
      0
    ),
    inspectedPixels: (input.inspectPixels ?? []).map(([x, y]) => {
      const value = new Uint8Array(4)

      readPixels(x, y, 1, 1, value)

      return { pixel: [x, y], rgba: [...value] }
    }),
    leaked,
    inspected,
    frontPixels,
    leakRays,
    pixel: [...pixel],
    depth: depthBits,
    samples,
    depthFormat: target ? target.depthTexture?.type : 'default',
    reverse: renderer.capabilities.reversedDepthBuffer,
    renderer: debug
      ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER)
  }

  objects.forEach((mesh) => {
    mesh.geometry.dispose()
    mesh.material.dispose()
  })
  target?.dispose()
  renderer.dispose()
  renderer.forceContextLoss()

  return result
}

/** Compare actual sample coverage and scene-draw cost before choosing a production policy. */
export async function compareThinSampling() {
  const { SSAARenderPass } =
    await import('three/addons/postprocessing/SSAARenderPass.js')
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })

  renderer.setSize(512, 512)
  renderer.setClearColor(0xffffff)
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  const scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)

  camera.position.z = 2
  const geometry = new THREE.BoxGeometry(0.0005, 1.5, 0.0005),
    material = new THREE.MeshBasicMaterial({ color: 0 })
  const mesh = new THREE.Mesh(geometry, material)

  mesh.rotation.z = Math.PI / 4
  scene.add(mesh)
  const pass = new SSAARenderPass(scene, camera, 0xffffff, 1)

  pass.sampleLevel = 5
  pass.unbiased = false
  pass.renderToScreen = true
  const buffer = new THREE.WebGLRenderTarget(512, 512)
  const gl = renderer.getContext(),
    pixels = new Uint8Array(512 * 512 * 4),
    modes = []

  for (const mode of ['msaa', 'ssaa32']) {
    const coverage: number[] = [],
      milliseconds: number[] = [],
      draws: number[] = []

    for (let phase = 0; phase < 16; phase++) {
      camera.position.x = phase / 16 / 256
      camera.updateMatrixWorld()
      renderer.info.autoReset = false
      renderer.info.reset()
      const start = performance.now()

      if (mode === 'msaa') {
        renderer.render(scene, camera)
      } else {
        pass.render(renderer, buffer, buffer, 0, false)
      }

      gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      milliseconds.push(performance.now() - start)
      draws.push(renderer.info.render.calls)
      let ink = 0

      for (let i = 0; i < pixels.length; i += 4) {
        ink += 1 - pixels[i] / 255
      }

      coverage.push(ink)
    }

    modes.push({ mode, coverage, milliseconds, draws })
  }

  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device = debug
    ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER)

  pass.dispose()
  buffer.dispose()
  geometry.dispose()
  material.dispose()
  renderer.dispose()
  renderer.forceContextLoss()

  return { device, modes }
}

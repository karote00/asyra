import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
const { document, devicePixelRatio, ResizeObserver, performance } = globalThis
const data = JSON.parse(document.querySelector('#data').textContent)

const byId = (id) => document.getElementById(id)

const skins = data.shapes.map(({ vertices }) => {
  const points = []

  for (let i = 0; i < vertices.length; i += 3) {
    points.push(new T.Vector3().fromArray(vertices, i))
  }

  const solid = new ConvexGeometry(points)
  const normals = solid.getAttribute('normal'),
    pos = solid.getAttribute('position')

  for (let i = 0; i < normals.count; i++) {
    const n = new T.Vector3(
      pos.getX(i),
      pos.getY(i) * 0.44,
      pos.getZ(i)
    ).normalize()

    normals.setXYZ(i, n.x, n.y, n.z)
  }

  return solid
})
let trial = 0,
  clock = 0,
  playing = false,
  last = 0,
  scheduled = false
const duration = 6.5

function pane(element, model) {
  const canvas = element.querySelector('canvas'),
    status = element.querySelector('output')
  const rend = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true
  })

  rend.setPixelRatio(Math.min(devicePixelRatio, 2))
  rend.shadowMap.enabled = true
  rend.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-28, 28, 22, -22, 0.1, 250)
  const orbit = new OrbitControls(cam, canvas)

  orbit.minZoom = 0.68
  orbit.maxZoom = 4
  orbit.enablePan = false
  orbit.maxPolarAngle = 1.56
  orbit.addEventListener('change', () => schedule())

  function reset(top = false) {
    cam.position.set(...(top ? [0, 80, 0.01] : [-25, 43, 64]))
    orbit.target.set(0, 2, 0)
    cam.zoom = 1
    orbit.update()
    cam.updateProjectionMatrix()
    schedule()
  }

  reset()
  const light = new T.DirectionalLight(0xfff4dc, 2.8)

  light.position.set(-22, 46, 12)
  light.castShadow = true
  light.shadow.mapSize.set(1024, 1024)
  Object.assign(light.shadow.camera, {
    left: -32,
    right: 32,
    bottom: -32,
    top: 32,
    near: 1,
    far: 115
  })
  light.shadow.normalBias = 0.018
  scene.add(light, new T.HemisphereLight(0xfff8eb, 0xe7c6b4, 1.48))
  const { W, D, H } = model

  function box(width, height, depth, x, y, z, color, opacity = 1) {
    const mat = new T.MeshStandardMaterial({
      color,
      roughness: 0.65,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity === 1
    })
    const piece = new T.Mesh(new T.BoxGeometry(width, height, depth), mat)

    piece.position.set(x, y, z)
    piece.receiveShadow = true
    piece.castShadow = opacity === 1
    scene.add(piece)
  }

  box(2 * W + 1.4, 2.8, 2 * D + 1.4, 0, -1.4, 0, 0x394f4e)
  for (const side of [-1, 1]) {
    box(0.7, H, D * 2 + 1.4, side * (W + 0.35), H / 2, 0, 0x668987, 0.34)
    box(W * 2, H, 0.7, 0, H / 2, side * (D + 0.35), 0x668987, 0.34)
    box(0.7, 0.23, D * 2 + 1.4, side * (W + 0.35), H, 0, 0x314f4a)
    box(W * 2, 0.23, 0.7, 0, H, side * (D + 0.35), 0x314f4a)
  }

  const old = skins.map((shape, i) => {
    const mesh = new T.InstancedMesh(
      shape,
      new T.MeshStandardMaterial({
        color: [0xc33020, 0xe54a2a, 0xb62417][i],
        roughness: 0.4
      }),
      model.idx.length
    )

    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)

    return mesh
  })
  const fresh = new T.Mesh(
    skins[0],
    new T.MeshStandardMaterial({
      color: 0xffc436,
      emissive: 0x5d3600,
      roughness: 0.25
    })
  )

  fresh.castShadow = true
  scene.add(fresh)
  const mark = new T.Mesh(
    new T.TorusGeometry(2.55, 0.115, 8, 48),
    new T.MeshBasicMaterial({
      color: 0xffda45,
      depthTest: false,
      transparent: true
    })
  )

  mark.renderOrder = 9
  scene.add(mark)
  const obj = new T.Object3D(),
    rot = new T.Quaternion(),
    vec = new T.Vector3()

  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const hh = Math.max(21, (26.8 * h) / w)

    cam.left = (-hh * w) / h
    cam.right = -cam.left
    cam.top = hh
    cam.bottom = -hh
    cam.updateProjectionMatrix()
    rend.setSize(w, h, false)
    schedule()
  }

  new ResizeObserver(resize).observe(canvas)
  resize()
  for (const set of model.trials) {
    set.frames = new Int16Array(
      Uint8Array.from(globalThis.atob(set.b64), (c) => c.charCodeAt(0)).buffer
    )
    delete set.b64
  }

  function draw() {
    const record = model.trials[trial],
      f = record.frames,
      points = model.idx.length
    const ft = Math.min(156, clock * 24),
      a = Math.floor(ft),
      b = Math.min(156, a + 1),
      t = ft - a

    old.forEach((m) => (m.count = 0))
    for (let i = 0; i < points; i++) {
      const k = (a * points + i) * 7,
        j = (b * points + i) * 7

      obj.position
        .fromArray(f, k)
        .multiplyScalar(0.001)
        .lerp(vec.fromArray(f, j).multiplyScalar(0.001), t)
      obj.quaternion
        .fromArray(f, k + 3)
        .normalize()
        .slerp(rot.fromArray(f, j + 3).normalize(), t)
      if (i === points - 1) {
        fresh.position.copy(obj.position)
        fresh.quaternion.copy(obj.quaternion)
        mark.position.copy(obj.position)
        mark.quaternion.copy(cam.quaternion)
        mark.visible = fresh.visible = fresh.position.y > -15
      } else {
        const m = old[model.idx[i]]

        obj.updateMatrix()
        m.setMatrixAt(m.count++, obj.matrix)
      }
    }

    old.forEach((m) => (m.instanceMatrix.needsUpdate = true))
    const failed = record.lost !== null && clock >= record.lost

    status.className = failed ? 'bad' : ''
    const retained = clock >= duration ? 'Retained through 6.5 s' : 'In view'

    status.textContent = failed
      ? 'Exited at ' + record.lost.toFixed(2) + ' s'
      : retained
    rend.render(scene, cam)
  }

  return { draw, reset }
}

const views = data.models.map((m, i) => pane(byId('panel' + i), m))

function paint() {
  views.forEach((v) => v.draw())
  byId('time').textContent = clock.toFixed(2) + ' s'
  byId('scrub').value = clock
  const button = clock >= duration ? 'Replay' : 'Play'

  byId('play').textContent = playing ? 'Pause' : button
}

function schedule() {
  if (!scheduled) {
    scheduled = true
    globalThis.requestAnimationFrame(frame)
  }
}

function frame(now) {
  scheduled = false
  if (playing) {
    clock = Math.min(
      duration,
      clock + ((now - last) / 1000) * Number(byId('rate').value)
    )
    if (clock >= duration) {
      playing = false
    }
  }

  last = now
  paint()
  if (playing) {
    schedule()
  }
}

function seek(t) {
  clock = +t
  playing = false
  schedule()
}

byId('scrub').oninput = (e) => seek(e.target.value)
byId('play').onclick = () => {
  if (clock >= duration) {
    clock = 0
  }

  playing = !playing
  last = performance.now()
  schedule()
}

byId('jump').onclick = () => seek(0.4)
byId('start').onclick = () => seek(0)
byId('top').onclick = () => views.forEach((v) => v.reset(true))
byId('angle').onclick = () => views.forEach((v) => v.reset())
const chooser = [...document.querySelectorAll('[data-case]')]

function select(i) {
  trial = i
  seek(0)
  chooser.forEach((button, k) =>
    button.setAttribute('aria-pressed', k === i ? 'true' : 'false')
  )
  byId('note').textContent = data.notes[i]
}

chooser.forEach((button, k) => (button.onclick = () => select(k)))
select(0)
seek(0.4)

import assert from 'node:assert/strict'
import { Vector3, Quaternion, Euler } from 'three'

// The experiment uses centimetres. The installed robot and plant use metres.
const scale = 100
const hz = 120
const wall = 0.7
const friction = 0.48
const restitution = 0.08

const vector = (x, y, z) => ({ x, y, z })

function skin({ selected }) {
  const vertices = []
  const centre = selected.source.center
  const axis = new Vector3(0, 1, 0)

  for (const part of selected.model.parts) {
    const geometry = part.shape

    if (geometry.kind !== 'triangles') {
      continue
    }

    const indices = new Set()

    for (const patch of part.patches) {
      if (
        patch.owner !== 'target-fruit' ||
        patch.targetFruitId !== selected.source.id ||
        patch.role !== 'fruit-skin'
      ) {
        continue
      }

      for (const { indexStart, indexCount } of patch.source.ranges) {
        for (let n = indexStart; n < indexStart + indexCount; n++) {
          indices.add(geometry.indices[n])
        }
      }
    }

    for (const i of indices) {
      const point = new Vector3(
        ...centre.map((c, k) => scale * (geometry.positions[3 * i + k] - c))
      )

      vertices.push(...point.applyAxisAngle(axis, selected.plant.yaw).toArray())
    }
  }

  assert(vertices.length > 0, 'Missing indexed skin for ' + selected.id)

  return { id: selected.id, vertices }
}

function readFrame(world, bodies) {
  return bodies.map(({ id, index }) => {
    const body = world.getRigidBody(id)
    const p = body.translation(),
      r = body.rotation()

    return [index, p.x, p.y, p.z, r.x, r.y, r.z, r.w].map((n) =>
      Number(n.toFixed(5))
    )
  })
}

function coated(shape) {
  return shape.setFriction(friction).setRestitution(restitution)
}

export function simulate(R, sources, basket, heightMm) {
  const shapes = sources.map(skin)
  const W = basket.halfWidth * scale,
    D = basket.halfLength * scale,
    H = heightMm / 10
  const world = new R.World(vector(0, -981, 0))
  const bodies = []

  function add(w, index, x, y, z, roll, yaw) {
    const rotation = new Quaternion().setFromEuler(
      new Euler(0, yaw, roll, 'YXZ')
    )
    const body = w.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation(rotation)
        .setLinearDamping(0.5)
        .setAngularDamping(1.5)
        .setCcdEnabled(true)
    )
    const hull = R.ColliderDesc.convexHull(
      Float32Array.from(shapes[index].vertices)
    )

    assert(hull, 'Unable to construct fruit hull')
    w.createCollider(coated(hull).setDensity(0.001), body)

    return { id: body.handle, index }
  }

  function outside({ x, y, z }) {
    return Math.abs(x) > W + wall || Math.abs(z) > D + wall || y < 0
  }

  function preload() {
    world.timestep = 1 / hz
    const tray = world.createRigidBody(R.RigidBodyDesc.fixed())

    const panel = (x, y, z, w, h, d) =>
      world.createCollider(
        coated(R.ColliderDesc.cuboid(w, h, d).setTranslation(x, y, z)),
        tray
      )

    panel(0, -1.4, 0, W + wall, 1.4, D + wall)
    for (const sign of [-1, 1]) {
      panel(sign * (W + wall / 2), H / 2, 0, wall / 2, H / 2, D + wall)
      panel(0, H / 2, sign * (D + wall / 2), W, H / 2, wall / 2)
    }

    let seed = 10731

    function random() {
      seed = (seed * 1664525 + 1013904223) >>> 0

      return seed / 4294967296
    }

    for (const y of [4.7, 10.7, 10.7]) {
      for (let a = -3; a <= 3; a++) {
        for (let b = -5; b <= 5; b++) {
          const index = Math.floor(random() * shapes.length)
          const x = a * 4.43 + (random() - 0.5) * 0.12
          const z = b * 3.02 + (random() - 0.5) * 0.12

          bodies.push(
            add(
              world,
              index,
              x,
              y,
              z,
              Math.PI / 2 + 0.2 * (random() - 0.5),
              0.28 * (random() - 0.5)
            )
          )
        }
      }

      for (let tick = 0; tick < 2 * hz; tick++) {
        world.step()
      }

      assert(
        bodies.every(
          ({ id }) => !outside(world.getRigidBody(id).translation())
        ),
        'Load escaped before release'
      )
    }

    assert.equal(bodies.length, 231)

    return world.takeSnapshot()
  }

  function trial(snapshot, name, x, z, pulse = 75) {
    const w = R.World.restoreSnapshot(snapshot)

    try {
      const observed =
        x === null ? bodies : bodies.concat(add(w, 0, x, 10.7, z, 0, 0))
      const frames = [readFrame(w, observed)]
      const escaped = new Set()
      let escapeTime = null

      for (let tick = 0; tick < 6.5 * hz; tick++) {
        let acceleration = 0

        if (tick >= hz && tick < 1.5 * hz) {
          acceleration = tick < 1.25 * hz ? pulse : -pulse
        }

        w.gravity = vector(0, -981, acceleration)
        w.step()
        if ((tick + 1) % 5 === 0) {
          frames.push(readFrame(w, observed))
        }

        for (const [index, { id }] of observed.entries()) {
          if (outside(w.getRigidBody(id).translation())) {
            escaped.add(index)
            escapeTime ??= (tick + 1) / hz
          }
        }
      }

      // An escape by an earlier fruit is always a failed reproduction.
      const loss = H === 4.4 && (name === 'corner' || name === 'stillCorner')

      assert.deepEqual([...escaped], loss ? [bodies.length] : [], name)
      assert.equal(escapeTime, loss ? 0.4 : null, name)

      return { frames, escapeTime }
    } finally {
      w.free()
    }
  }

  try {
    const snapshot = preload()

    trial(snapshot, 'control', null, null)
    trial(snapshot, 'stillCorner', -14.5, 15.5, 0)
    const corner = trial(snapshot, 'corner', -14.5, 15.5)
    const centre = trial(snapshot, 'centre', 0, 0)
    const offset = trial(snapshot, 'offset', 0, -12)

    return { W, D, H, shapes, corner, centre, offset }
  } finally {
    world.free()
  }
}

import * as T from 'three'
import {
  armBase,
  basket,
  trayHeight,
  legBase,
  thighLength,
  shinLength,
  stations,
  type Point
} from '../domain/harvester-session'

const coat = (color: number, metalness: number, roughness = 0.36) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })

export function assembleChassis(machine: T.Group) {
  const ivory = coat(0xeee7da, 0.25),
    graphite = coat(0x313438, 0.57),
    seam = coat(0x14171a, 0.33),
    lid = coat(0x3a3c3e, 0.17, 0.64),
    lime = coat(0xa8d812, 0.32),
    metal = coat(0x969a94, 0.75),
    rubber = coat(0x262727, 0.05, 0.72)
  const geometry = new Map<string, T.BufferGeometry>()

  function panel(
    parent: T.Object3D,
    pos: Point,
    size: Point,
    corner: number,
    mat: T.Material
  ) {
    const [w, h, d] = size
    const key = [w, h, d, corner].join(',')
    let geo = geometry.get(key)

    if (!geo) {
      const shape = new T.Shape(),
        x = w / 2,
        y = h / 2,
        c = Math.min(corner, x / 2, y / 2)

      shape.moveTo(-x + c, -y)
      for (const [u, v] of [
        [x - c, -y],
        [x, -y + c],
        [x, y - c],
        [x - c, y],
        [-x + c, y],
        [-x, y - c],
        [-x, -y + c]
      ]) {
        shape.lineTo(u, v)
      }

      shape.closePath()
      const bevel = Math.min(c * 0.55, d * 0.18)

      geo = new T.ExtrudeGeometry(shape, {
        depth: d - 2 * bevel,
        bevelEnabled: true,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 2
      })
      geo.translate(0, 0, -d / 2 + bevel)
      geometry.set(key, geo)
    }

    const m = new T.Mesh(geo, mat)

    m.position.set(...pos)
    parent.add(m)

    return m
  }

  const bearings = new Map<string, T.CylinderGeometry>()

  function disc(
    parent: T.Object3D,
    pos: Point,
    r: number,
    depth: number,
    mat: T.Material,
    axis: 'x' | 'y' | 'z' = 'x'
  ) {
    const key = [r, depth].join(',')
    let geo = bearings.get(key)

    if (!geo) {
      geo = new T.CylinderGeometry(r, r, depth, 32)
      bearings.set(key, geo)
    }

    const m = new T.Mesh(geo, mat)

    m.position.set(...pos)
    if (axis === 'x') {
      m.rotation.z = Math.PI / 2
    }

    if (axis === 'z') {
      m.rotation.x = Math.PI / 2
    }

    parent.add(m)

    return m
  }

  function hub(parent: T.Object3D, sign: number, r: number, width: number) {
    disc(parent, [0, 0, 0], r, width, seam)
    for (const [offset, radius, m] of [
      [0, 0.94, graphite],
      [0.004, 0.76, metal],
      [0.007, 0.73, lime],
      [0.01, 0.62, graphite],
      [0.013, 0.42, lid]
    ] as const) {
      disc(parent, [sign * (width / 2 + offset), 0, 0], r * radius, 0.006, m)
    }
  }

  const chassis = new T.Group()

  machine.add(chassis)
  panel(chassis, [0, 0.625, 0], [0.55, 0.169, 0.94], 0.029, graphite).name =
    'chassis-shell'
  for (const end of [-1, 1]) {
    panel(chassis, [0, 0.636, end * 0.461], [0.572, 0.166, 0.079], 0.029, ivory)
    panel(
      chassis,
      [0, 0.636, end * 0.417],
      [0.58, 0.18, 0.032],
      0.027,
      graphite
    )
    panel(chassis, [0, 0.622, end * 0.503], [0.235, 0.035, 0.005], 0.013, seam)
    panel(chassis, [0, 0.622, end * 0.508], [0.183, 0.009, 0.004], 0.003, lime)
  }

  for (const s of [-1, 1]) {
    panel(chassis, [s * 0.281, 0.636, 0], [0.032, 0.16, 0.805], 0.012, ivory)
    for (const z of [-0.36, -0.24, 0, 0.24, 0.36]) {
      for (const y of [0.578, 0.699]) {
        disc(chassis, [s * 0.303, y, z], 0.004, 0.003, graphite)
      }
    }

    for (const end of [-1, 1]) {
      panel(
        chassis,
        [s * 0.289, 0.636, end * 0.406],
        [0.023, 0.173, 0.041],
        0.009,
        graphite
      )
      disc(chassis, [s * 0.304, 0.574, end * 0.406], 0.005, 0.003, metal)
      panel(
        chassis,
        [s * 0.207, 0.741, end * 0.454],
        [0.053, 0.013, 0.059],
        0.004,
        lid
      )
    }

    panel(chassis, [s * 0.208, 0.739, 0], [0.022, 0.019, 0.86], 0.004, metal)
    panel(chassis, [s * 0.208, 0.751, 0], [0.009, 0.004, 0.85], 0.001, seam)
  }

  for (const z of [-0.302, -0.1, 0.1, 0.302]) {
    panel(chassis, [0, 0.731, z], [0.384, 0.021, 0.192], 0.007, lid)
    panel(chassis, [0, 0.744, z], [0.106, 0.003, 0.014], 0.001, seam)
    for (const x of [-0.168, 0.168]) {
      disc(chassis, [x, 0.744, z + 0.071], 0.004, 0.003, graphite, 'y')
    }
  }

  // The deck retains the crop in a shallow channel between the longitudinal rails.
  for (const z of [-0.398, 0.398]) {
    panel(chassis, [0, 0.751, z], [0.39, 0.026, 0.016], 0.004, graphite)
  }

  const receivingTray = new T.Group()

  receivingTray.name = 'receiving-basket'
  chassis.add(receivingTray)
  panel(
    receivingTray,
    [0, trayHeight - 0.014, 0],
    [2 * basket.halfWidth + 0.014, 0.028, 2 * basket.halfLength + 0.014],
    0.009,
    lid
  )
  const wallY = trayHeight + basket.wallHeight / 2

  for (const side of [-1, 1]) {
    panel(
      receivingTray,
      [side * (basket.halfWidth + 0.0035), wallY, 0],
      [0.007, basket.wallHeight, 2 * basket.halfLength + 0.014],
      0.003,
      ivory
    )
    panel(
      receivingTray,
      [0, wallY, side * (basket.halfLength + 0.0035)],
      [2 * basket.halfWidth, basket.wallHeight, 0.007],
      0.003,
      ivory
    )
  }

  function group(p: T.Object3D, pos: Point) {
    const g = new T.Group()

    g.position.set(...pos)
    p.add(g)

    return g
  }

  function link(parent: T.Object3D, end: Point, width: number, depth: number) {
    const vector = new T.Vector3(...end)
    const armor = group(parent, vector.clone().multiplyScalar(0.5).toArray())

    armor.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      vector.clone().normalize()
    )
    const length = vector.length()

    panel(
      armor,
      [0, 0, 0],
      [width * 0.84, length * 0.83, depth * 0.84],
      0.012,
      graphite
    )
    for (const side of [-1, 1]) {
      panel(
        armor,
        [side * width * 0.42, 0, 0],
        [width * 0.2, length * 0.72, depth * 0.93],
        0.009,
        ivory
      )
      for (const y of [-length * 0.27, length * 0.27]) {
        disc(armor, [side * width * 0.56, y, 0], 0.004, 0.003, graphite)
      }
    }

    for (const side of [-1, 1]) {
      panel(
        armor,
        [0, 0, side * depth * 0.46],
        [width * 0.86, length * 0.68, depth * 0.17],
        0.009,
        ivory
      )
    }
  }

  const legs = stations.map((_, i) => {
    const side = i < 2 ? 1 : -1,
      fore = i % 2 === 0 ? -1 : 1
    const mount = armBase(i)

    panel(
      chassis,
      [mount[0], (mount[1] + 0.73) / 2, mount[2]],
      [0.073, mount[1] - 0.73, 0.085],
      0.012,
      graphite
    )
    const port = group(chassis, mount)

    hub(port, side, 0.051, 0.05)
    const spread = group(machine, legBase(i))

    hub(group(chassis, legBase(i)), side, 0.058, 0.065)
    const offset: Point = [side * 0.09, -0.125, fore * 0.19]

    hub(spread, side, 0.049, 0.102)
    link(spread, offset, 0.089, 0.09)
    const hip = group(spread, offset),
      knee = group(hip, [0, -thighLength, 0]),
      ankle = group(knee, [0, -shinLength, 0])

    for (const [joint, r, w, length] of [
      [hip, 0.058, 0.095, thighLength],
      [knee, 0.053, 0.088, shinLength]
    ] as const) {
      hub(joint, side, r, w)
      link(joint, [0, -length, 0], w, 0.082)
    }

    hub(ankle, side, 0.027, 0.068)
    for (const [y, w, d, h, m] of [
      [-0.016, 0.109, 0.147, 0.019, graphite],
      [-0.024, 0.125, 0.164, 0.005, lime],
      [-0.032, 0.132, 0.169, 0.018, lid],
      [-0.043, 0.141, 0.179, 0.01, rubber]
    ] as const) {
      panel(ankle, [0, y, 0], [w, d, h], 0.017, m).rotation.x = Math.PI / 2
    }

    for (const z of [-0.055, 0, 0.055]) {
      panel(ankle, [0, -0.041, z], [0.143, 0.012, 0.008], 0.002, seam)
    }

    return { spread, hip, knee, ankle }
  })

  return { chassis, legs }
}

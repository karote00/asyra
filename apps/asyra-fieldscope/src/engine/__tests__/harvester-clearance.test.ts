import {
  Mesh,
  Box3,
  Matrix4,
  Quaternion,
  Raycaster,
  Triangle,
  Vector3
} from 'three'
import { readFile } from 'node:fs/promises'
import { OBB } from 'three/examples/jsm/math/OBB.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { createLayout } from '@asyra/fieldscope/greenhouse'
import { DEFAULT_CONFIGURATION } from '@asyra/fieldscope/farm-configuration'
import {
  advance,
  aimPoses,
  harvestToolScale,
  trayHeight,
  walkingFootprint,
  type Session,
  initialSession,
  gripX,
  toolPoint
} from '../../domain/harvester-session'
import { SiteGeometry } from '@asyra/fieldscope/site-geometry'
import {
  INITIAL_VIEW,
  buildSiteMeshes
} from '@asyra/fieldscope/site-projection'
import { assembleHarvester } from '../harvester-rig'
import {
  harvestCandidates,
  selectHarvestStation,
  separateHarvestFruit
} from '../harvester-field'
import { separateLeaf } from '../harvester-leaf'
import {
  createHarvestClearance,
  sampleHarvestPath
} from '../harvester-clearance'

async function prepareGreenhouse() {
  const bytes = await readFile(
    new URL('../../../design/arm-study/arm.glb', import.meta.url)
  )
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    ''
  )
  const geometry = new SiteGeometry()
  const site = geometry.prepareScene(
    DEFAULT_CONFIGURATION,
    buildSiteMeshes(DEFAULT_CONFIGURATION, geometry)
  )
  const station = selectHarvestStation(
    site,
    DEFAULT_CONFIGURATION,
    INITIAL_VIEW
  )

  if (!station) {
    throw new Error('Expected in-bay operating station')
  }

  return { scene, site, station }
}

let greenhouse: ReturnType<typeof prepareGreenhouse> | undefined

async function fixture() {
  // Share the authored crop and unloaded model; each case owns its articulated hierarchy.
  const { scene, site, station } = await (greenhouse ??= prepareGreenhouse())

  return { rig: assembleHarvester(scene.clone(true)), site, station }
}

it('keeps blocked crop approaches on their last accepted pose and admits folded travel', async () => {
  const { site, rig, station } = await fixture()
  const guard = createHarvestClearance(site, station, rig)
  const state = initialSession(station.target)
  const walk = structuredClone(state)

  advance(walk, 0.6, station.travel)
  expect(guard.check(state, walk)).toBeNull()
  rig.update(state)
  const start = structuredClone(state)

  expect(guard.plan(state, 0, false)).toBeUndefined()
  expect(state).toEqual(start)
  expect(
    rig.machine.getObjectByName('arm-0')?.getObjectByName('Shoulder')?.rotation
      .z
  ).toBeCloseTo((state.arms[0].shoulder * Math.PI) / 180)
})

it('blocks a thin net crossed between two disjoint walking endpoints in either direction', async () => {
  const { site, rig, station } = await fixture()
  const mesh = site.meshes.find((m) => m.layer === 'net')

  if (!mesh) {
    throw new Error('Missing net geometry')
  }

  const barrier = {
    ...mesh,
    descriptor: {
      ...mesh.descriptor,
      position: station.origin,
      rotation: [0, 0, 0, 1] as const,
      instances: undefined,
      shape: {
        kind: 'triangles' as const,
        positions: [-2, 0, 2, 2, 0, 2, 2, 3, 2, -2, 3, 2],
        indices: [0, 1, 2, 0, 2, 3]
      }
    }
  }
  const guard = createHarvestClearance(
    { ...site, meshes: [barrier] },
    station,
    rig
  )
  const start = initialSession(null)
  const end = structuredClone(start)

  advance(end, 16, station.travel)
  expect(guard.check(start, end)).toBe('net')
  expect(guard.check(end, start)).toBe('net')
})

it('rejects separated source faces before triangle tests and reuses their bounds across probes', async () => {
  const { site, rig, station } = await fixture()
  const net = site.meshes.find((mesh) => mesh.layer === 'net')

  if (!net) {
    throw new Error('Missing net geometry')
  }

  // Both faces share a source leaf. The arm moves through its empty middle.
  const positions = [
    -2, 0, -2, -2, 3, -2, -2, 1, 2, 2, 0, -2, 2, 3, -2, 2, 1, 2
  ]
  const barrier = {
    ...net,
    descriptor: {
      ...net.descriptor,
      position: station.origin,
      rotation: [0, 0, 0, 1] as const,
      instances: undefined,
      shape: {
        kind: 'triangles' as const,
        positions,
        indices: [0, 1, 2, 3, 4, 5]
      }
    }
  }
  const guard = createHarvestClearance(
    { ...site, meshes: [barrier] },
    station,
    rig
  )
  const start = initialSession(null)
  const end = structuredClone(start)

  end.arms[0].wrist += 1
  const read = Vector3.prototype.fromArray
  const intersect = Box3.prototype.intersectsTriangle
  let sourceReads = 0
  let narrowTests = 0

  Vector3.prototype.fromArray = function (array, offset) {
    if (array === positions) {
      sourceReads++
    }

    return read.call(this, array, offset)
  }

  Box3.prototype.intersectsTriangle = function (triangle) {
    narrowTests++

    return intersect.call(this, triangle)
  }

  try {
    expect(guard.check(start, end)).toBeNull()
    const firstReads = sourceReads

    expect(guard.check(start, end)).toBeNull()
    expect({ narrowTests, repeatReads: sourceReads - firstReads }).toEqual({
      narrowTests: 0,
      repeatReads: 0
    })
  } finally {
    Box3.prototype.intersectsTriangle = intersect
    Vector3.prototype.fromArray = read
  }
})

it('withholds the cutter when the reviewed gripper occupies the short-stem cutting corridor', async () => {
  const { rig, site, station } = await fixture()
  const { actuate } = await import('../../domain/harvester-session')
  const source = {
    center: [1.12, 1.06, 0] as [number, number, number],
    cutSite: [1.12, 1.095, 0] as [number, number, number],
    radius: 0.013,
    halfHeight: 0.022
  }
  const guard = createHarvestClearance({ ...site, meshes: [] }, station, rig)
  const held = guard.plan(initialSession(source), 0, false)?.at(-1)

  if (!held) {
    throw new Error('Missing support pose')
  }

  actuate(held, 0, 100)
  expect(held.fruit.holder).toBe(0)
  const before = structuredClone(held)

  expect(guard.plan(held, 1, false)).toBeUndefined()
  expect(held).toEqual(before)
})

it('samples a checked route on one clock when a frame crosses several waypoints', () => {
  const start = initialSession(null)
  const path = [10, 20, 30].map((wrist) => {
    const next = structuredClone(start)

    next.arms[0].wrist = wrist

    return next
  })

  expect(sampleHarvestPath(start, [], 100)).toEqual({ pose: start, done: true })
  expect(sampleHarvestPath(start, path, 0)).toEqual({
    pose: start,
    done: false
  })
  expect(sampleHarvestPath(start, path, 550).pose).toBe(path[0])
  expect(sampleHarvestPath(start, path, 1375).pose.arms[0].wrist).toBe(25)
  expect(sampleHarvestPath(start, path, 1650)).toEqual({
    pose: path[2],
    done: true
  })
  expect(sampleHarvestPath(start, path, 2400).pose).toBe(path[2])
})

it('rejects disjoint basket bounds before running oriented cell tests', async () => {
  const { rig, site, station } = await fixture()
  const basket = rig.machine.getObjectByName('receiving-basket')

  if (!basket) {
    throw new Error('Expected the mounted receiving basket')
  }

  basket.position.x += 20
  const guard = createHarvestClearance({ ...site, meshes: [] }, station, rig)
  const start = initialSession(null)
  const end = structuredClone(start)

  end.arms[0].wrist += 1
  const intersect = OBB.prototype.intersectsOBB
  let distantTests = 0

  OBB.prototype.intersectsOBB = function (other, epsilon) {
    if (other.center.x > 10 && this.center.x < 2) {
      distantTests++
    }

    return intersect.call(this, other, epsilon)
  }

  try {
    expect(guard.check(start, end)).toBeNull()
    expect(distantTests).toBe(0)
  } finally {
    OBB.prototype.intersectsOBB = intersect
  }
})

it('retains the wrist attachment and deposits a supported load in a clear work envelope', async () => {
  const { rig, site, station } = await fixture()
  const { actuate, aim, equip, inBasket, poseArm, trayHeight } =
    await import('../../domain/harvester-session')
  const source = {
    center: [0.18, 1.23, 0.16] as [number, number, number],
    cutSite: [0.18, 1.33, 0.16] as [number, number, number],
    radius: 0.013,
    halfHeight: 0.022
  }
  const guard = createHarvestClearance({ ...site, meshes: [] }, station, rig)
  const initial = initialSession(source)
  const grip = guard.plan(initial, 0, false)?.at(-1)

  expect(grip, 'gripper approach').toBeDefined()
  if (!grip) {
    throw new Error('Missing grip pose')
  }

  const held = structuredClone(grip)

  actuate(held, 0, 100)
  expect(guard.check(grip, held)).toBeNull()
  expect(held.fruit.holder).toBe(0)
  equip(held, 0, 'empty')
  expect(held.arms[0].tool).toBe('gripper')
  const cutter = guard.plan(held, 1, false)?.at(-1)

  expect(cutter, 'separate cutting corridor').toBeDefined()
  if (!cutter) {
    throw new Error('Missing cutter pose')
  }

  const cut = structuredClone(cutter)

  actuate(cut, 1, 100)
  expect(guard.check(cutter, cut)).toBeNull()
  expect(cut.fruit.cut).toBe(true)
  const over = guard.plan(cut, 0, true)?.at(-1)

  expect(over, 'loaded transfer').toBeDefined()
  if (!over) {
    throw new Error('Missing over pose')
  }

  expect(inBasket(over, over.fruit.position)).toBe(true)
  const atRim = structuredClone(over)

  actuate(atRim, 0, 0)
  expect(guard.check(over, atRim)).toBe('basket')

  // Lift the mounted gripper clear of the rim before opening its fingers.
  const lifted = structuredClone(over)

  poseArm(lifted, 0, 'elbow', over.arms[0].elbow + 4)
  expect(guard.check(over, lifted)).toBeNull()
  expect(inBasket(lifted, lifted.fruit.position)).toBe(true)
  const released = structuredClone(lifted)

  actuate(released, 0, 0)
  expect(guard.check(lifted, released)).toBeNull()
  expect(released.fruit.placed).toBe(true)
  expect(released.fruit.position[1]).toBeCloseTo(trayHeight + source.radius)
  expect(released.fruit.holder).toBeNull()
  expect(released.arms[0].tool).toBe('gripper')
  expect(aim(released, 0, true)).toBe(false)
})

it('stops a closing blade inside the other mounted tool even when the pedicel is supported', async () => {
  const { rig, site, station } = await fixture()
  const { actuate, aim } = await import('../../domain/harvester-session')
  const point: [number, number, number] = [1.08, 1.1, 0]
  const state = initialSession({
    center: point,
    cutSite: point,
    radius: 0.013,
    halfHeight: 0.022
  })
  const guard = createHarvestClearance({ ...site, meshes: [] }, station, rig)

  expect(aim(state, 0)).toBe(true)
  actuate(state, 0, 100)
  expect(state.fruit.holder).toBe(0)
  const collision = aim(state, 1, false, (pose) => {
    const command = structuredClone(pose)

    actuate(command, 1, 100)

    return guard.check(pose, command) === 'arm'
  })

  expect(collision).toBe(true)
  expect(state.fruit.cut).toBe(false)
  expect(state.arms[1].stroke).toBe(0)
})

it('locates a rejected approach on the planted triangle intersecting the moving part', async () => {
  const { site, station, rig } = await fixture()
  const start = initialSession(station.target)
  const before = structuredClone(start)
  const result = createHarvestClearance(site, station, rig).approach(start, 0)

  expect(result.path).toBeUndefined()
  const contact = result.contact

  expect(contact).toBeDefined()
  if (!contact) {
    throw new Error('Missing planted obstacle witness')
  }

  const item = site.meshes.find((mesh) => mesh.id === contact.source)

  if (!item || item.descriptor.shape.kind !== 'triangles') {
    throw new Error('Missing authored obstacle triangle')
  }

  const { shape, instances, rotation, position } = item.descriptor
  const frame = new Matrix4().makeRotationFromQuaternion(
    new Quaternion(...rotation)
  )

  frame.setPosition(
    new Vector3(...position).sub(new Vector3(...station.origin))
  )
  if (instances) {
    const instance = instances.find((p) =>
      p.position.every((v, k) => v === contact.instance?.[k])
    )

    if (!instance) {
      throw new Error('Missing obstacle placement')
    }

    frame.multiply(
      new Matrix4()
        .makeRotationY(instance.yaw)
        .setPosition(...instance.position)
    )
  }

  for (const [vertex, reported] of contact.triangle.entries()) {
    const index = shape.indices[contact.triangleIndex * 3 + vertex]
    const source = new Vector3()
      .fromArray(shape.positions, index * 3)
      .applyMatrix4(frame)

    expect(source.distanceTo(new Vector3(...reported))).toBeLessThan(1e-7)
  }

  expect(contact.part.length).toBeGreaterThan(0)
  const triangle = new Triangle(
    ...(contact.triangle.map((p) => new Vector3(...p)) as [
      Vector3,
      Vector3,
      Vector3
    ])
  )
  const point = new Vector3(...contact.point)

  expect(
    triangle.closestPointToPoint(point, new Vector3()).distanceTo(point)
  ).toBeLessThan(1e-7)
  const local = point.applyMatrix4(
    new Matrix4().fromArray(contact.transform).invert()
  )

  expect(
    new Box3(new Vector3(...contact.min), new Vector3(...contact.max))
      .expandByScalar(1e-7)
      .containsPoint(local)
  ).toBe(true)
  expect(start).toEqual(before)
})

async function planPlantedApproach(id: string) {
  const { rig, site } = await fixture()
  const station = selectHarvestStation(
    site,
    DEFAULT_CONFIGURATION,
    INITIAL_VIEW,
    true
  )

  if (!station) {
    throw new Error('Missing entrance station')
  }

  const fruit = harvestCandidates(site, station).find(
    (s) => s.selected.id === id
  )

  if (!fruit) {
    throw new Error('Missing planted target ' + id)
  }

  const start = initialSession(fruit.target)
  const before = structuredClone(start)
  const guard = createHarvestClearance(site, fruit, rig)
  const result = guard.approach(start, 0)

  return { before, start, fruit, guard, result }
}

describe.each([
  { kind: 'reachable', id: 'plant-2-7-left-0/fruit-6', reachable: true },
  { kind: 'obstructed', id: 'plant-2-7-left-0/fruit-2', reachable: false }
])(
  'fixed-stance open-gripper approach to the $kind planted fruit',
  ({ id, reachable }) => {
    let attempt: Awaited<ReturnType<typeof planPlantedApproach>>

    beforeAll(async () => {
      attempt = await planPlantedApproach(id)
    })

    it('independently checks the returned sweep or contact against the source', () => {
      const { before, start, fruit, guard, result } = attempt

      expect(start).toEqual(before)
      if (!reachable) {
        expect(result.contact).toBeDefined()
        expect(result.path).toBeUndefined()

        return
      }

      const path = result.path

      if (!path) {
        throw new Error('Missing supported approach')
      }

      expect(path.length).toBeGreaterThan(1)
      for (const [index, pose] of path.entries()) {
        expect(guard.check(path[index - 1] ?? start, pose)).toBeNull()
        expect(pose.phase).toBe(0)
        expect(pose.legs).toEqual(start.legs)
        expect(pose.arms.slice(1)).toEqual(start.arms.slice(1))
        expect(pose.arms[0].stroke).toBe(0)
        expect(pose.arms[0].tool).toBe('gripper')
        expect(pose.fruit).toEqual(start.fruit)
      }

      expect(result.contact).toBeUndefined()
      const final = path[path.length - 1]
      const beforeEntry = toolPoint(path[path.length - 2], 0, [gripX, 0, 0])

      expect(beforeEntry[1]).toBeLessThan(
        fruit.target.center[1] - fruit.target.halfHeight
      )
      expect(
        new Vector3(...toolPoint(final, 0, [gripX, 0, 0])).distanceTo(
          new Vector3(...fruit.target.center)
        )
      ).toBeLessThan(1e-6)
    })
  }
)

it('admits an anchored source leaf sweep by one open finger in the planted greenhouse', async () => {
  const { site, rig } = await fixture()
  const station = selectHarvestStation(
    site,
    DEFAULT_CONFIGURATION,
    INITIAL_VIEW,
    true
  )

  if (!station) {
    throw new Error('Missing fixed stance')
  }

  const fruit = harvestCandidates(site, station).find((f) =>
    f.selected.id.endsWith('/fruit-6')
  )

  if (!fruit) {
    throw new Error('Missing planted tomato')
  }

  const start = initialSession(fruit.target)
  const guard = createHarvestClearance(site, fruit, rig)
  const search = guard.leafDirections(start, 0)
  let attempt = search.next()

  while (!attempt.done) {
    attempt = search.next()
  }

  const result = attempt.value

  expect(result).toBeDefined()
  if (!result) {
    throw new Error('No admitted leaf contact')
  }

  expect(result.contact.part).toMatch(/^Finger-/)
  expect(result.leaf.weight(result.leaf.base)).toBe(0)
  expect(result.offset.length()).toBeGreaterThan(0.002)
  expect(result.offset.length()).toBeLessThanOrEqual(0.03)
  let from = start

  for (const next of [...result.prepare, result.approach]) {
    expect(guard.check(from, next)).toBeNull()
    from = next
  }

  expect(guard.check(result.approach, result.held)).toBe('tomatoes')
  guard.bendLeaf(result.leaf, result.offset, result.contact, 0)
  expect(guard.check(result.approach, result.held)).toBeNull()
  expect(guard.check(result.held, result.approach)).toBeNull()
  expect(guard.leafDirections(start, 0, 0).next().value).toBeUndefined()
  const projected = separateLeaf(site.meshes, result.leaf)
  const blade = projected.moving.children[0]

  if (!(blade instanceof Mesh)) {
    throw new Error('Missing blade mesh')
  }

  const positions = blade.geometry.attributes.position
  const rest = Array.from(positions.array)
  const tipVertex = Array.from({ length: positions.count }, (_, i) => i).find(
    (i) =>
      result.leaf.weight(new Vector3().fromBufferAttribute(positions, i)) >
      0.999
  )

  if (tipVertex === undefined) {
    throw new Error('Missing distal blade geometry')
  }

  const original = new Vector3().fromBufferAttribute(positions, tipVertex)

  for (const fraction of [1, 0.75, 0.5, 0.25, 0]) {
    projected.update(result.offset.clone().multiplyScalar(fraction))
    expect(
      new Vector3()
        .fromBufferAttribute(positions, tipVertex)
        .distanceTo(original)
    ).toBeCloseTo(result.offset.length() * fraction, 5)
    expect(Array.from(positions.array).slice(0, 3)).toEqual(rest.slice(0, 3))
  }

  expect(Array.from(positions.array)).toEqual(rest)
  guard.releaseLeaf()
  expect(guard.check(result.approach, result.held)).toBe('tomatoes')
}, 90000)

async function plantedCutterFixture() {
  const { site, rig } = await fixture()
  const entrance = selectHarvestStation(
    site,
    DEFAULT_CONFIGURATION,
    INITIAL_VIEW,
    true
  )

  if (!entrance) {
    throw new Error('Missing greenhouse station')
  }

  const fruit = harvestCandidates(site, entrance).find(
    (s) => s.selected.id === 'plant-2-7-left-0/fruit-6'
  )

  if (!fruit) {
    throw new Error('Missing planted tomato')
  }

  const guard = createHarvestClearance(site, fruit, rig)
  const start = initialSession(fruit.target)
  const pad: [number, number, number] = [
    0.332 * harvestToolScale,
    -0.005 * harvestToolScale,
    0.01 * harvestToolScale
  ]
  const poses = aimPoses(start, 1, false, pad)
  const goal = Array.from(poses).find((p) => {
    const a = p.arms[1]

    return (
      a.wrist === 45 &&
      a.tilt === 0 &&
      a.elbow < 0 &&
      Math.abs(a.shoulder + a.elbow + a.forearm + 30) < 1e-8
    )
  })

  if (!goal) {
    throw new Error('Missing distal shear pose')
  }

  return { rig, fruit, guard, start, pad, goal }
}

it('admits the distal shear opening beside the calyx without cutting an unsupported planted fruit', async () => {
  const { fruit, guard, pad, goal } = await plantedCutterFixture()

  toolPoint(goal, 1, pad).forEach((value, axis) =>
    expect(value).toBeCloseTo(fruit.target.cutSite[axis], 8)
  )
  const adjacent = structuredClone(goal)

  adjacent.arms[1].wrist += 0.001
  expect(guard.check(adjacent, goal)).toBeNull()
  const { actuate } = await import('../../domain/harvester-session')

  actuate(goal, 1, 100)
  expect(goal.fruit.cut).toBe(false)
})

it('rejects a same-side pair where the installed fixed jaw intersects the supporting finger at the planted tomato', async () => {
  const { start, rig, guard, goal } = await plantedCutterFixture()
  const support = Array.from(
    aimPoses(start, 0, false, [gripX, 0, -0.01 * harvestToolScale])
  ).find(
    ({ arms: [a] }) =>
      a.wrist === 60 &&
      a.tilt === 80 &&
      a.shoulder > 90 &&
      a.elbow < 0 &&
      Math.abs(a.shoulder + a.elbow + a.forearm + a.tilt - 15) < 1e-8
  )

  if (!support) {
    throw new Error('Missing planted pair')
  }

  const { actuate } = await import('../../domain/harvester-session')

  actuate(support, 0, 100)
  expect(support.fruit.holder).toBe(0)
  const proposed = structuredClone(support)

  proposed.arms[1] = goal.arms[1]
  expect(guard.check(support, proposed)).toBe('arm')
  expect(support.fruit.cut).toBe(false)

  // Independently intersect the rendered jaw edge with the mounted finger surface.
  rig.update(proposed)
  rig.machine.updateWorldMatrix(true, true)
  const jaw = rig.machine
    .getObjectByName('arm-1')
    ?.getObjectByName('Fixed_jaw_grip_panel')
  const finger = rig.machine
    .getObjectByName('arm-0')
    ?.getObjectByName('Finger-2')

  if (!(jaw instanceof Mesh) || !finger) {
    throw new Error('Missing installed jaw or finger')
  }

  const vertex = (i: number) =>
    new Vector3()
      .fromBufferAttribute(
        jaw.geometry.attributes.position,
        jaw.geometry.index?.getX(i) ?? i
      )
      .applyMatrix4(jaw.matrixWorld)

  const a = vertex(154 * 3 + 2)
  const b = vertex(154 * 3)

  const reaches = (from: Vector3, to: Vector3) =>
    new Raycaster(
      from,
      to.clone().sub(from).normalize(),
      0,
      from.distanceTo(to)
    ).intersectObject(finger, true).length > 0

  expect(reaches(a, b) || reaches(b, a)).toBe(true)
})

it('supports the planted tomato with the three installed pads and admits a millimetre of reversible pedicel travel', async () => {
  const { guard, start, fruit } = await plantedCutterFixture()
  const { bendSupportedFruit, harvestCutPoint } =
    await import('../../domain/harvester-session')
  const search = guard.supportDirections(start, 0)
  let stage = search.next()

  while (!stage.done) {
    stage = search.next()
  }

  const path = stage.value.path
  const held = path?.at(-1)

  if (!held || !path) {
    throw new Error('Missing three-pad support')
  }

  expect(held.fruit.holder).toBe(0)
  expect(held.fruit.contactStroke).toBe(held.arms[0].stroke)
  let last = start

  for (const waypoint of path) {
    expect(guard.check(last, waypoint)).toBeNull()
    last = waypoint
  }

  const bent = structuredClone(held)

  expect(bendSupportedFruit(bent, 0, 0.001)).toBe(true)
  expect(guard.check(held, bent)).toBeNull()
  expect(
    new Vector3(...harvestCutPoint(bent)).distanceTo(
      new Vector3(...fruit.target.cutSite)
    )
  ).toBeCloseTo(0.001, 8)
  expect(guard.toolStroke(bent, 0, 0).fruit.holder).toBe(0)
  const restored = structuredClone(bent)

  expect(bendSupportedFruit(restored, 0, 0)).toBe(true)
  expect(guard.check(bent, restored)).toBeNull()
  expect(guard.toolStroke(restored, 0, 0).fruit.holder).toBeNull()
}, 90000)

it('rejects a supported-harvest shoulder posture that puts the upper link through the chassis', async () => {
  const { rig, site, station } = await fixture()
  const guard = createHarvestClearance({ ...site, meshes: [] }, station, rig)
  const start = initialSession(null)
  const pose = structuredClone(start)

  Object.assign(pose.arms[0], {
    yaw: 49.49,
    shoulder: -106.36,
    elbow: 110.94,
    forearm: -9.58,
    tilt: 80,
    wrist: 0
  })
  rig.update(pose)
  const shoulder = rig.machine
    .getObjectByName('arm-0')
    ?.getObjectByName('Shoulder')

  if (!shoulder) {
    throw new Error('Missing shoulder linkage')
  }

  const inside = shoulder.localToWorld(new Vector3(0.16, 0, 0))

  expect(Math.abs(inside.x)).toBeLessThan(0.29)
  expect(Math.abs(inside.z)).toBeLessThan(0.51)
  expect(inside.y).toBeGreaterThan(0.538)
  expect(inside.y).toBeLessThan(0.764)
  const closing = structuredClone(pose)

  closing.arms[0].stroke = 45
  expect(guard.check(pose, closing)).toBe('chassis')
})

it('checks the complete taught route against the selected live crop and rejects an obstructed alternative at the same stance', async () => {
  const { site, rig } = await fixture()
  const station = selectHarvestStation(
    site,
    DEFAULT_CONFIGURATION,
    INITIAL_VIEW,
    true,
    true
  )

  if (!station?.selected || !station.target) {
    throw new Error('Missing paired operating stance')
  }

  expect(station.selected.id).toBe('plant-2-7-left-0/fruit-6')
  const soil = createLayout(
    undefined,
    DEFAULT_CONFIGURATION.strips
  ).strips.find(
    (strip) =>
      strip.kind === 'soil' &&
      strip.x <= station.origin[0] - walkingFootprint.halfWidth &&
      strip.x + strip.width >= station.origin[0] + walkingFootprint.halfWidth
  )

  expect(soil?.bay).toBe(station.bay)
  expect(station.origin[2]).toBeGreaterThanOrEqual(walkingFootprint.halfLength)
  const guard = createHarvestClearance(site, station, rig)
  const start = initialSession(station.target)
  const original = structuredClone(start)
  const sockets = [0, 1].map((i) =>
    rig.machine.getObjectByName('arm-' + i)?.getObjectByName('Tool_socket')
  )
  const tools = sockets.map((socket, i) =>
    socket?.getObjectByName(i === 0 ? 'Gripper' : 'Detachable_shears')
  )

  expect(tools.every(Boolean)).toBe(true)
  const search = guard.rehearse(start)
  let result = search.next()

  const progress = new Set<string>()

  while (!result.done) {
    progress.add(result.value)
    result = search.next()
  }

  expect([...progress]).toEqual(result.value.stages.map(({ stage }) => stage))

  expect(result.value.blocked).toBeNull()
  expect(start).toEqual(original)
  let previous = start
  const states: Session[] = []
  const sharedMotion = new Set<string>()
  let sharedBasketAdvance = false
  const trayCenter = new Vector3(0, trayHeight, 0)

  const socket = (s: Session, i: number) =>
    new Vector3(...toolPoint(s, i, [0, 0, 0]))

  for (const stage of result.value.stages) {
    for (const pose of stage.path) {
      expect(guard.check(previous, pose)).toBeNull()
      const mid = sampleHarvestPath(previous, [pose], 275).pose

      if (
        [0, 1].every(
          (i) => socket(previous, i).distanceTo(socket(mid, i)) > 0.005
        )
      ) {
        if (!mid.fruit.cut && mid.fruit.holder === null) {
          sharedMotion.add('approach')
        }

        if (mid.fruit.cut && mid.fruit.holder === 0) {
          const from = new Vector3(...previous.fruit.position)
          const to = new Vector3(...mid.fruit.position)

          if (from.distanceTo(to) > 0.005) {
            sharedMotion.add('loaded')
          }

          if (from.distanceTo(trayCenter) - to.distanceTo(trayCenter) > 0.01) {
            sharedBasketAdvance = true
          }
        }
      }

      expect(pose.phase).toBe(start.phase)
      rig.update(pose)
      tools.forEach((tool, i) =>
        expect(sockets[i]?.getObjectById(tool?.id ?? -1)).toBe(tool)
      )
      previous = pose
    }

    states.push(previous)
  }

  expect(
    states.map((s) => [s.fruit.holder, s.fruit.cut, s.fruit.placed])
  ).toEqual([
    [null, false, false],
    [0, false, false],
    [0, true, false],
    [0, true, false],
    [0, true, false],
    [null, true, true]
  ])
  expect([...sharedMotion]).toEqual(['approach', 'loaded'])
  expect(sharedBasketAdvance).toBe(true)
  states[1].fruit.position.forEach((v, i) =>
    expect(states[2].fruit.position[i]).toBeCloseTo(v, 9)
  )
  expect(states[1].fruit.contactStroke).toBeGreaterThan(0)
  expect(states[4].arms[1]).not.toEqual(start.arms[1])
  expect(states[5].arms).toEqual(start.arms)
  expect(states[5].fruit.position[1]).toBeCloseTo(
    trayHeight + station.target.radius,
    2
  )
  const deposit = result.value.stages[5].path
  const held = states[4]
  const opening = sampleHarvestPath(held, deposit, 90).pose
  const falling = sampleHarvestPath(held, deposit, 180).pose

  expect(opening.fruit.holder).toBe(0)
  expect(opening.fruit.position).toEqual(held.fruit.position)
  expect(falling.fruit.holder).toBeNull()
  expect(falling.fruit.position[1]).toBeCloseTo(
    held.fruit.position[1] - 0.5 * 9.81 * (0.18 - 0.55 / 4) ** 2,
    8
  )
  expect(falling.fruit.roll).toBe(0)
  const { moving } = separateHarvestFruit(site, station)

  const lowestVertex = (pose: Session) => {
    moving.position.set(...pose.fruit.position)
    moving.rotation.z = pose.fruit.roll
    moving.updateMatrixWorld(true)
    let lowest = Infinity
    const vertex = new Vector3()

    moving.traverse((part) => {
      if (!(part instanceof Mesh)) {
        return
      }

      const vertices = part.geometry.attributes.position

      for (const id of new Set<number>(part.geometry.index.array)) {
        vertex.fromBufferAttribute(vertices, id).applyMatrix4(part.matrixWorld)
        lowest = Math.min(lowest, vertex.y)
      }
    })

    return lowest
  }

  let preceding = falling

  for (const ms of [320, 380, 450, 500, 550]) {
    const pose = sampleHarvestPath(held, deposit, ms).pose

    expect(pose.fruit.position[1]).toBeLessThanOrEqual(
      preceding.fruit.position[1]
    )
    expect(Math.abs(pose.fruit.roll)).toBeGreaterThan(
      Math.abs(preceding.fruit.roll)
    )
    // Test the indexed fruit, calyx and cut stem against the actual liner plane.
    const gap = lowestVertex(pose) - trayHeight

    expect(gap).toBeGreaterThanOrEqual(-1e-7)
    expect(gap).toBeLessThan(0.0003)
    preceding = pose
  }

  expect(Math.abs(preceding.fruit.roll)).toBeGreaterThan(Math.PI / 3)
  expect(Math.abs(preceding.fruit.roll)).toBeLessThanOrEqual(Math.PI / 2)
  expect(states[5].fruit).toEqual(preceding.fruit)
  const other = harvestCandidates(site, station).find((f) =>
    f.selected.id.endsWith('left-0/fruit-2')
  )

  if (!other) {
    throw new Error('Missing obstructed source')
  }

  const alternative = initialSession(other.target)
  const reject = createHarvestClearance(site, other, rig).rehearse(alternative)
  let attempt = reject.next()

  while (!attempt.done) {
    attempt = reject.next()
  }

  expect(attempt.value.blocked).toBeTruthy()
  expect(attempt.value.collision?.contact.triangle).toHaveLength(3)
  expect(attempt.value.stages).toEqual([])
  expect(alternative.fruit.holder).toBeNull()
}, 90000)

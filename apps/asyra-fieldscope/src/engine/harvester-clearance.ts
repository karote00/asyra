import * as T from 'three'
import { rehearseHarvest, type HarvestStage } from './harvester-rehearsal'
import {
  isHarvestJoint,
  intersectingSurface,
  type HarvestContact
} from './harvester-contact'
import {
  plantedLeaves,
  contactedLeaf,
  leafTravelLimit,
  type PlantedLeaf
} from './harvester-leaf'
import { installedPadContact } from './harvester-pad-contact'
import { OBB } from 'three/examples/jsm/math/OBB.js'
import {
  actuate,
  basketContactPose,
  fruitSupportHeight,
  trayHeight,
  aim,
  aimPoses,
  initialSession,
  gripperEntry,
  armLimits,
  stride,
  lengths,
  socketOffset,
  harvestToolScale,
  toolPoint,
  updateHeldFruit,
  type ArmJoint,
  type Session
} from '../domain/harvester-session'
import type { BasketItem } from '../domain/harvest-basket'
import type { PreparedScene, SceneFruit } from '@asyra/fieldscope/site-geometry'
import type { SpatialShape } from '@asyra/fieldscope/spatial-contract'
import {
  removedTriangles,
  sourcePedicel,
  type HarvestStation
} from './harvester-field'
import { pedicelTravel, type PedicelBend } from '../domain/harvester-pedicel'
import type { assembleHarvester } from './harvester-rig'

type Triangles = Extract<SpatialShape, { kind: 'triangles' }>
interface Node {
  bounds: T.Box3
  start: number
  end: number
  children?: Node[]
  faces?: T.Box3[]
}
type Contact = 'body' | 'pedicel' | 'retained'
const keys = Object.keys(armLimits) as ArmJoint[]
const materialLayers = new Set([
  'cucumbers',
  'tomatoes',
  'net',
  'ties',
  'supports',
  'clips',
  'steel',
  'barriers'
])

const shapeTrees = new WeakMap<Triangles, Node>()

function tree(shape: Triangles): Node {
  const cached = shapeTrees.get(shape)

  if (cached) {
    return cached
  }

  let level: Node[] = []
  const point = new T.Vector3()

  for (let start = 0; start < shape.indices.length; start += 72) {
    const end = Math.min(shape.indices.length, start + 72)
    const bounds = new T.Box3()

    for (let i = start; i < end; i++) {
      bounds.expandByPoint(
        point.fromArray(shape.positions, shape.indices[i] * 3)
      )
    }

    level.push({ start, end, bounds })
  }

  while (level.length > 1) {
    const next: Node[] = []

    for (let i = 0; i < level.length; i += 8) {
      const children = level.slice(i, i + 8)
      const bounds = new T.Box3()

      children.forEach((child) => bounds.union(child.bounds))
      next.push({
        start: children[0].start,
        end: children[children.length - 1].end,
        bounds,
        children
      })
    }

    level = next
  }

  shapeTrees.set(shape, level[0])

  return level[0]
}

/** Materialize bounds only for leaf faces reached by a clearance query. */
function sourceFaceBounds(node: Node, shape: Triangles) {
  if (node.faces) {
    return node.faces
  }

  const faces: T.Box3[] = []
  const vertex = new T.Vector3()

  for (let i = node.start; i < node.end; i += 3) {
    const bounds = new T.Box3()

    for (let k = i; k < i + 3; k++) {
      bounds.expandByPoint(
        vertex.fromArray(shape.positions, 3 * shape.indices[k])
      )
    }

    faces.push(bounds)
  }

  node.faces = faces

  return faces
}

/** Conservative rigid cells derived from the installed mesh triangles in each joint's own frame. */
const rigCells = new WeakMap<
  T.Object3D,
  { owner: T.Object3D; boxes: T.Box3[] }[]
>()

/** A clipped triangle has only original vertices and edge-plane intersections. */
function boundShearSection(
  bounds: T.Box3,
  vertices: T.Vector3[],
  lower: number,
  upper: number,
  scratch: T.Vector3
) {
  for (const [index, a] of vertices.entries()) {
    const b = vertices[(index + 1) % 3]

    if (a.x >= lower && a.x <= upper) {
      bounds.expandByPoint(a)
    }

    for (const plane of [lower, upper]) {
      if (Math.min(a.x, b.x) < plane && plane < Math.max(a.x, b.x)) {
        bounds.expandByPoint(
          scratch.copy(a).lerp(b, (plane - a.x) / (b.x - a.x))
        )
      }
    }
  }
}

function armCells(root: T.Object3D) {
  const cached = rigCells.get(root)

  if (cached) {
    return cached
  }

  root.updateWorldMatrix(true, true)
  const groups = new Map<T.Object3D, Map<number, T.Box3>[]>()
  const vertices = [new T.Vector3(), new T.Vector3(), new T.Vector3()]
  const point = new T.Vector3()

  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) {
      return
    }

    let owner: T.Object3D = mesh

    while (owner.parent && owner !== root && !isHarvestJoint(owner.name)) {
      owner = owner.parent
    }

    const shear =
      owner.name === 'Blade_pivot' || owner.name === 'Detachable_shears'
    const streams = groups.get(owner) ?? []

    // The fixed jaw, drive housing and inserts have open space between their surfaces.
    if (!streams.length || shear) {
      streams.push(new Map<number, T.Box3>())
    }

    const cells = streams[streams.length - 1]

    groups.set(owner, streams)
    const matrix = owner.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
    const pos = mesh.geometry.attributes.position
    const indices = mesh.geometry.index
    const size = indices?.count ?? pos.count
    const width = owner.name.startsWith('Finger-') || shear ? 0.018 : 0.065
    const triangle = new T.Box3()

    for (let k = 0; k < size; k += 3) {
      triangle.makeEmpty()
      for (let j = k; j < k + 3; j++) {
        triangle.expandByPoint(
          vertices[j - k]
            .fromBufferAttribute(pos, indices ? indices.getX(j) : j)
            .applyMatrix4(matrix)
        )
      }

      for (
        let b = Math.floor(triangle.min.x / width);
        b <= Math.floor(triangle.max.x / width);
        b++
      ) {
        let box = cells.get(b)

        if (!box) {
          box = new T.Box3()
          cells.set(b, box)
        }

        if (shear) {
          boundShearSection(box, vertices, b * width, (b + 1) * width, point)
        } else {
          box.union(triangle)
          box.min.x = Math.max(box.min.x, b * width)
          box.max.x = Math.min(box.max.x, (b + 1) * width)
        }
      }
    }
  })
  const parts = [...groups].map(([owner, bins]) => ({
    owner,
    boxes: bins.flatMap((stream) =>
      [...stream.values()].filter((box) => !box.isEmpty())
    )
  }))

  rigCells.set(root, parts)

  return parts
}

interface LeafPose {
  leaf: PlantedLeaf
  offset: T.Vector3
  contact: HarvestContact
  arm: number
}

function obstacleIndex(
  scene: PreparedScene,
  station: HarvestStation,
  activeLeaf: () => LeafPose | undefined,
  harvested: readonly SceneFruit[]
) {
  const tube = station.selected && sourcePedicel(station.selected)
  const toPlant = new T.Matrix4().makeRotationY(
    -(station.selected?.plant.yaw ?? 0)
  )
  const placements: {
    bounds: T.Box3
    pose: T.Matrix4
    inverse: T.Matrix4
    shape: Triangles
    root: Node
    removed?: Set<number>
    labels?: Map<number, Contact>
    layer: string
    source: string
    instance?: [number, number, number]
    component?: string
  }[] = []
  const origin = new T.Vector3(...station.origin)

  const components = new Map<string, string>()

  for (const model of new Set(scene.fruits.map((fruit) => fruit.model))) {
    model.parts.forEach((part, index) =>
      components.set(model.species + '-' + model.variant + '-' + index, part.id)
    )
  }

  for (const item of scene.meshes) {
    const d = item.descriptor

    if (
      !materialLayers.has(item.layer) ||
      d.shape.kind !== 'triangles' ||
      !d.shape.indices.length
    ) {
      continue
    }

    const shape = d.shape
    const root = tree(shape)
    const transform = new T.Matrix4().makeRotationFromQuaternion(
      new T.Quaternion(...d.rotation)
    )

    transform.setPosition(new T.Vector3(...d.position).sub(origin))
    const fruit = station.selected
    const prefix =
      fruit && fruit.model.species + '-' + fruit.model.variant + '-'
    const part =
      prefix && item.id.startsWith(prefix)
        ? fruit?.model.parts[Number(item.id.slice(prefix.length))]
        : undefined
    const labels = new Map<number, Contact>()

    for (const span of part?.partitions ?? []) {
      if (span.fruitId === fruit?.source.id) {
        for (
          let i = span.indexStart;
          i < span.indexStart + span.indexCount;
          i += 3
        ) {
          labels.set(i, 'body')
        }
      }
    }

    for (const patch of part?.patches ?? []) {
      if (
        patch.targetFruitId === fruit?.source.id &&
        (patch.role === 'plant-pedicel' || patch.role === 'retained-pedicel')
      ) {
        for (const span of patch.source.ranges) {
          for (
            let i = span.indexStart;
            i < span.indexStart + span.indexCount;
            i += 3
          ) {
            labels.set(
              i,
              patch.role === 'plant-pedicel' ? 'pedicel' : 'retained'
            )
          }
        }
      }
    }

    for (const instance of d.instances ?? [undefined]) {
      const pose = transform.clone()

      if (instance) {
        pose.multiply(
          new T.Matrix4()
            .makeRotationY(instance.yaw)
            .setPosition(...instance.position)
        )
      }

      const bounds = root.bounds.clone().applyMatrix4(pose)

      if (
        components.get(item.id) === 'foliage' ||
        components.get(item.id) === 'veins'
      ) {
        bounds.expandByScalar(leafTravelLimit)
      }

      const selectedInstance =
        fruit &&
        instance &&
        instance.position.every((v, i) => v === fruit.plant.position[i])

      if (selectedInstance && part && tube) {
        bounds.expandByScalar(2 * pedicelTravel)
      }

      if (
        bounds.min.x > 2 ||
        bounds.max.x < -2 ||
        bounds.min.y > 2.3 ||
        bounds.max.y < 0
      ) {
        continue
      }

      const removed =
        instance && removedTriangles(item.id, instance.position, harvested)

      placements.push({
        removed,
        bounds,
        pose,
        inverse: pose.clone().invert(),
        shape,
        root,
        layer: item.layer,
        source: item.id,
        instance: instance && [...instance.position],
        component: components.get(item.id),
        labels:
          instance &&
          fruit &&
          instance.position.every((v, i) => v === fruit.plant.position[i])
            ? labels
            : undefined
      })
    }
  }

  const depth = new Map<number, typeof placements>()

  for (const obstacle of placements) {
    for (
      let z = Math.floor(obstacle.bounds.min.z);
      z <= Math.floor(obstacle.bounds.max.z);
      z++
    ) {
      const placed = depth.get(z) ?? []

      placed.push(obstacle)
      depth.set(z, placed)
    }
  }

  const triangle = new T.Triangle()
  const localBox = new T.Box3()
  const transform = new T.Matrix4()

  return (
    bounds: T.Box3,
    box: T.Box3,
    inverse: T.Matrix4,
    name: string,
    cut: boolean,
    report?: (contact: HarvestContact) => void,
    arm?: number,
    bend?: PedicelBend | null,
    atJunction = false
  ) => {
    for (let z = Math.floor(bounds.min.z); z <= Math.floor(bounds.max.z); z++) {
      for (const obstacle of depth.get(z) ?? []) {
        if (!bounds.intersectsBox(obstacle.bounds)) {
          continue
        }

        localBox.copy(bounds).applyMatrix4(obstacle.inverse)
        const deformed = bend && obstacle.labels && tube
        const joint =
          deformed && new T.Vector3(...bend.joint).applyMatrix4(toPlant)
        const tip = deformed && new T.Vector3(...bend.tip).applyMatrix4(toPlant)

        if (joint && tip) {
          localBox.expandByScalar(Math.max(joint.length(), tip.length()))
        }

        const leafPose = activeLeaf()
        const flexible =
          leafPose &&
          leafPose.leaf.surfaces.some(
            (span) => span.source === obstacle.source
          ) &&
          leafPose.leaf.instance.every((v, i) => v === obstacle.instance?.[i])
            ? leafPose
            : undefined

        if (flexible) {
          localBox.expandByScalar(leafTravelLimit)
        }

        transform.multiplyMatrices(inverse, obstacle.pose)
        const { positions, indices } = obstacle.shape

        function hit(node: Node): boolean {
          if (!localBox.intersectsBox(node.bounds)) {
            return false
          }

          if (node.children) {
            return node.children.some(hit)
          }

          const faces = sourceFaceBounds(node, obstacle.shape)

          for (let face = 0; face < faces.length; face++) {
            if (!localBox.intersectsBox(faces[face])) {
              continue
            }

            const i = node.start + face * 3

            if (obstacle.removed?.has(i)) {
              continue
            }

            const label = obstacle.labels?.get(i)

            if (
              name === 'moving-pedicel' &&
              obstacle.labels &&
              obstacle.component === 'stems' &&
              tube
            ) {
              if (i >= tube.from && i < tube.until) {
                continue
              }

              // The rachis meets the fixed root. Only the incident source faces inside its collar share contact.
              if (
                atJunction &&
                [indices[i], indices[i + 1], indices[i + 2]].some(
                  (vertex) =>
                    triangle.a
                      .fromArray(positions, 3 * vertex)
                      .distanceToSquared(tube.root) <=
                    (2 * tube.radius) ** 2
                )
              ) {
                continue
              }
            }

            if (cut && (label === 'retained' || label === 'body')) {
              continue
            }

            if (name.startsWith('Finger-') && label === 'body') {
              continue
            }

            if (
              (name === 'Blade_pivot' || name === 'Detachable_shears') &&
              (label === 'pedicel' || label === 'retained')
            ) {
              continue
            }

            const bent =
              flexible &&
              flexible.leaf.includes(obstacle.source, obstacle.instance, i)

            if (
              bent &&
              (name === 'leaf' ||
                (arm === flexible.arm &&
                  name === flexible.contact.part &&
                  box.min.x <= flexible.contact.max[0] + 0.018 &&
                  box.max.x >= flexible.contact.min[0] - 0.018))
            ) {
              continue
            }

            triangle.a.fromArray(positions, indices[i] * 3)
            triangle.b.fromArray(positions, indices[i + 1] * 3)
            triangle.c.fromArray(positions, indices[i + 2] * 3)
            for (const [corner, vertex] of [
              triangle.a,
              triangle.b,
              triangle.c
            ].entries()) {
              if (deformed && joint && tip) {
                if (label === 'body' || label === 'retained') {
                  vertex.add(tip)
                } else if (
                  obstacle.component === 'stems' &&
                  i >= deformed.from &&
                  i < deformed.until
                ) {
                  const ring = Math.floor(
                    (indices[i + corner] - deformed.first) / deformed.size
                  )

                  if (ring === 1) {
                    vertex.add(joint)
                  }

                  if (ring === 2) {
                    vertex.add(tip)
                  }
                }
              }

              if (bent) {
                vertex.addScaledVector(
                  flexible.offset,
                  flexible.leaf.weight(vertex)
                )
              }

              vertex.applyMatrix4(transform)
            }

            if (box.intersectsTriangle(triangle)) {
              if (report) {
                const frame = inverse.clone().invert()
                const point = intersectingSurface(box, triangle, frame)

                if (point) {
                  report({
                    part: name,
                    source: obstacle.source,
                    component: obstacle.component,
                    layer: obstacle.layer,
                    instance: obstacle.instance,
                    triangleIndex: i / 3,
                    triangle: [triangle.a, triangle.b, triangle.c].map((v) =>
                      v.clone().applyMatrix4(frame).toArray()
                    ),
                    point,
                    min: box.min.toArray(),
                    max: box.max.toArray(),
                    transform: frame.toArray()
                  })
                }
              }

              return true
            }
          }

          return false
        }

        if (hit(obstacle.root)) {
          return obstacle.layer
        }
      }
    }

    return null
  }
}

export const harvestSegmentMs = 550

export function interpolateHarvestPose(
  start: Session,
  end: Session,
  t: number
) {
  if (t >= 1) {
    return end
  }

  const next = structuredClone(start)

  next.arms.forEach((arm, i) => {
    for (const key of [...keys, 'stroke'] as const) {
      arm[key] += (end.arms[i][key] - arm[key]) * t
    }
  })
  updateHeldFruit(next)

  if (
    start.fruit.holder !== null &&
    start.fruit.cut &&
    end.fruit.holder === null
  ) {
    const opening = Math.min(1, t * 4)

    next.arms[start.fruit.holder].stroke =
      start.arms[start.fruit.holder].stroke * (1 - opening) +
      end.arms[start.fruit.holder].stroke * opening

    if (opening === 1 && start.target) {
      const release = start.fruit.position
      const duration = harvestSegmentMs / 1000
      const elapsed = (t - 0.25) * duration
      const surface = end.fruit.placed ? trayHeight : 0
      const distance = Math.max(
        0,
        release[1] - surface - start.target.halfHeight
      )
      const flight = Math.sqrt((2 * distance) / 9.81)

      next.fruit.holder = null
      next.fruit.settling = true
      if (elapsed < flight || !end.fruit.placed) {
        next.fruit.position = [
          release[0],
          release[1] - Math.min(distance, 4.905 * elapsed ** 2),
          release[2]
        ]
      } else {
        const phase = Math.min(
          1,
          (elapsed - flight) / (0.75 * duration - flight)
        )

        next.fruit.roll = end.fruit.roll * phase * phase * (3 - 2 * phase)
        next.fruit.position = basketContactPose(
          start.target,
          release,
          next.fruit.roll
        )
      }
    }
  }

  return next
}

export function sampleHarvestPath(
  start: Session,
  path: readonly Session[],
  elapsedMs: number
) {
  const position = Math.max(0, elapsedMs) / harvestSegmentMs
  const index = Math.floor(position)

  if (index >= path.length) {
    return { pose: path.at(-1) ?? start, done: true }
  }

  const from = index === 0 ? start : path[index - 1]
  const t = position - index
  const releasing =
    from.fruit.cut &&
    from.fruit.holder !== null &&
    path[index].fruit.holder === null
  const fraction = releasing ? t : t * t * (3 - 2 * t)
  const pose =
    t === 0 ? from : interpolateHarvestPose(from, path[index], fraction)

  return { pose, done: false }
}

function finishCheck<T>(samples: Generator<void, T>) {
  let result = samples.next()

  while (!result.done) {
    result = samples.next()
  }

  return result.value
}

export function createHarvestClearance(
  scene: PreparedScene,
  station: HarvestStation,
  rig: ReturnType<typeof assembleHarvester>,
  contents: readonly BasketItem[] = [],
  harvested: readonly SceneFruit[] = []
) {
  let report: ((contact: HarvestContact, arm: number) => void) | undefined
  let leafPose: LeafPose | undefined
  const field = obstacleIndex(scene, station, () => leafPose, harvested)
  const leaves = station.fixedStance ? plantedLeaves(station) : []
  const sourceTube = station.selected && sourcePedicel(station.selected)
  const arms = Array.from({ length: 4 }, (_, i) => {
    const arm = rig.machine.getObjectByName('arm-' + i)

    if (!arm) {
      throw new Error('Missing mounted arm ' + i)
    }

    return armCells(arm)
  })
  const shoulderJoints = arms.map((_, i) => {
    const arm = rig.machine.getObjectByName('arm-' + i)
    const shoulder = arm?.getObjectByName('Shoulder'),
      elbow = arm?.getObjectByName('Elbow')

    if (!shoulder || !elbow) {
      throw new Error('Missing upper-arm linkage')
    }

    return [shoulder, elbow] as const
  })
  const deck = new OBB(
    new T.Vector3(0, 0.651, 0),
    new T.Vector3(0.29, 0.113, 0.51)
  )

  interface Cell {
    box: T.Box3
    bounds: T.Box3
    obb: OBB
    inverse: T.Matrix4
    name: string
  }
  const prepared = arms.map(() => ({
    key: '',
    cells: [] as Cell[],
    bounds: new T.Box3()
  }))
  const basket = rig.machine.getObjectByName('receiving-basket')

  if (!basket) {
    throw new Error('Missing receiving basket')
  }

  basket.updateWorldMatrix(true, true)
  const toMachine = rig.machine.matrixWorld.clone().invert()
  const shell = rig.machine.getObjectByName('chassis-shell')

  if (!(shell instanceof T.Mesh)) {
    throw new Error('Missing chassis shell')
  }

  const shellBounds = new T.Box3()
    .setFromObject(shell, true)
    .applyMatrix4(toMachine)
  const tray = basket.children.map((part) =>
    new T.Box3().setFromObject(part).applyMatrix4(toMachine)
  )

  for (const item of contents) {
    const [x, , z] = item.center

    tray.push(
      new T.Box3(
        new T.Vector3(x - item.halfWidth, trayHeight, z - item.halfDepth),
        new T.Vector3(x + item.halfWidth, item.top, z + item.halfDepth)
      )
    )
  }

  function occupied(
    session: Session,
    deltaZ: number,
    changed: number[],
    padding = 0,
    releasing: number | null = null,
    onContact = report
  ) {
    rig.update(session)
    rig.machine.updateWorldMatrix(true, false)
    const reference =
      rig.machine.parent?.matrixWorld.clone().invert() ?? new T.Matrix4()
    const cells = arms.map((groups, i) => {
      const a = session.arms[i]
      const margin = changed.includes(i) ? padding : 0
      const key = [
        session.phase,
        deltaZ,
        margin,
        a.tool,
        a.stroke,
        ...keys.map((k) => a[k])
      ].join(',')

      if (prepared[i].key === key) {
        return prepared[i].cells
      }

      const next = groups.flatMap(({ owner, boxes }) => {
        for (
          let node: T.Object3D | null = owner;
          node && node !== rig.machine;
          node = node.parent
        ) {
          if (!node.visible) {
            return []
          }
        }

        owner.updateWorldMatrix(true, false)
        const pose = reference.clone().multiply(owner.matrixWorld)
        const inverse = pose.clone().invert()

        return boxes.map((local) => {
          const box = local
            .clone()
            .expandByScalar(margin / pose.getMaxScaleOnAxis())

          if (deltaZ) {
            const bounds = local.clone().applyMatrix4(pose)

            bounds.union(bounds.clone().translate(new T.Vector3(0, 0, deltaZ)))

            return {
              box: bounds,
              inverse: new T.Matrix4(),
              bounds,
              obb: new OBB().fromBox3(bounds),
              name: owner.name
            }
          }

          const obb = new OBB().fromBox3(box).applyMatrix4(pose)

          box.getCenter(obb.center).applyMatrix4(pose)

          return {
            box,
            inverse,
            bounds: box.clone().applyMatrix4(pose),
            obb,
            name: owner.name
          }
        })
      })

      const bounds = new T.Box3()

      for (const cell of next) {
        bounds.union(cell.bounds)
      }

      prepared[i] = { key, cells: next, bounds }

      return next
    })

    deck.center.z = session.phase * stride
    const deckBounds = new T.Box3().setFromCenterAndSize(
      deck.center,
      deck.halfSize.clone().multiplyScalar(2)
    )
    const chassisOffset = new T.Vector3(0, 0, session.phase * stride)
    const obstacles = tray.map((box) => box.clone().translate(chassisOffset))
    const bending =
      !!session.fruit.bend && Math.hypot(...session.fruit.bend.tip) > 1e-8

    if (
      session.target?.pedicel &&
      !session.fruit.cut &&
      session.fruit.holder !== null &&
      !session.fruit.bend &&
      new T.Vector3(...session.target.center).distanceTo(
        new T.Vector3(...session.fruit.position)
      ) > 1e-8
    ) {
      return 'pedicel'
    }

    const payload =
      session.target && (session.fruit.cut || bending)
        ? new T.Box3().setFromCenterAndSize(
            new T.Vector3(...session.fruit.position),
            new T.Vector3(
              2 *
                Math.hypot(
                  session.target.radius * Math.cos(session.fruit.roll),
                  session.target.halfHeight * Math.sin(session.fruit.roll)
                ),
              2 * fruitSupportHeight(session.target, session.fruit.roll),
              2 * session.target.radius
            )
          )
        : undefined

    if (
      payload &&
      session.fruit.holder !== null &&
      changed.includes(session.fruit.holder)
    ) {
      const envelope = payload.clone().expandByScalar(padding)

      if (deck.intersectsBox3(envelope)) {
        return 'chassis'
      }

      if (obstacles.some((part) => part.intersectsBox(envelope))) {
        return 'basket'
      }

      const holder = session.fruit.holder
      const hit = field(
        envelope,
        envelope,
        new T.Matrix4(),
        'fruit',
        true,
        padding === 0 && onContact
          ? (contact) => onContact(contact, holder)
          : undefined,
        session.fruit.holder,
        session.fruit.bend
      )

      if (hit) {
        return hit
      }

      if (
        cells.some(
          (parts, i) =>
            i !== session.fruit.holder &&
            parts.some((c) => c.obb.intersectsBox3(envelope))
        )
      ) {
        return 'arm'
      }
    }

    const pedicel = session.target?.pedicel

    if (
      bending &&
      pedicel &&
      session.target &&
      sourceTube &&
      session.fruit.bend &&
      !session.fruit.cut
    ) {
      const root = new T.Vector3(...pedicel.root)
      const joint = new T.Vector3(...pedicel.joint).add(
        new T.Vector3(...session.fruit.bend.joint)
      )
      const tip = new T.Vector3(...session.target.cutSite).add(
        new T.Vector3(...session.fruit.bend.tip)
      )

      for (const [from, to] of [
        [root, joint],
        [joint, tip]
      ]) {
        const slices = Math.ceil(from.distanceTo(to) / (3 * sourceTube.radius))
        const point = from.clone()

        for (let j = 1; j <= slices; j++) {
          const next = from.clone().lerp(to, j / slices)
          const box = new T.Box3()
            .setFromPoints([point, next])
            .expandByScalar(sourceTube.radius + padding)
          const hit = field(
            box,
            box,
            new T.Matrix4(),
            'moving-pedicel',
            true,
            undefined,
            undefined,
            session.fruit.bend,
            point.distanceTo(root) <= 3 * sourceTube.radius
          )

          if (hit) {
            return hit
          }

          if (
            cells.some(
              (parts, owner) =>
                owner !== session.fruit.holder &&
                parts.some((part) => part.obb.intersectsBox3(box))
            )
          ) {
            return 'arm'
          }

          if (deck.intersectsBox3(box)) {
            return 'chassis'
          }

          if (obstacles.some((part) => part.intersectsBox(box))) {
            return 'basket'
          }

          point.copy(next)
        }
      }
    }

    for (const i of changed) {
      // The centre of the solid upper link may never traverse the enclosed chassis.
      // Use the primary shell here: the bearing and its mount intentionally meet.
      if (!deltaZ) {
        const [shoulder, elbow] = shoulderJoints[i]
        const from = shoulder
          .getWorldPosition(new T.Vector3())
          .applyMatrix4(reference)
        const to = elbow
          .getWorldPosition(new T.Vector3())
          .applyMatrix4(reference)
        const axis = to.clone().sub(from)
        const length = axis.length()

        from.z -= session.phase * stride
        const skin = shellBounds.clone().expandByScalar(padding)
        const hit = new T.Ray(from, axis.normalize()).intersectBox(
          skin,
          new T.Vector3()
        )

        if (hit && hit.distanceTo(from) <= length) {
          return 'chassis'
        }
      }

      const neighbours = prepared.filter(
        (arm, j) => j !== i && arm.bounds.intersectsBox(prepared[i].bounds)
      )

      for (const cell of cells[i]) {
        if (
          leafPose &&
          i !== leafPose.arm &&
          cell.obb.intersectsBox3(leafPose.leaf.envelope)
        ) {
          return 'tomatoes'
        }

        if (cell.bounds.min.y < 0) {
          return 'soil'
        }

        if (
          payload &&
          !(
            cell.name.startsWith('Finger-') &&
            (i === session.fruit.holder || i === releasing)
          ) &&
          cell.obb.intersectsBox3(payload)
        ) {
          return 'tomatoes'
        }

        if (!deltaZ) {
          if (
            !cell.name.startsWith('arm-') &&
            cell.name !== 'Shoulder' &&
            cell.bounds.intersectsBox(deckBounds) &&
            cell.obb.intersectsOBB(deck)
          ) {
            return 'chassis'
          }

          if (
            obstacles.some(
              (box) =>
                cell.bounds.intersectsBox(box) && cell.obb.intersectsBox3(box)
            )
          ) {
            return 'basket'
          }

          for (const arm of neighbours) {
            if (
              cell.bounds.intersectsBox(arm.bounds) &&
              arm.cells.some(
                (b) =>
                  cell.bounds.intersectsBox(b.bounds) &&
                  cell.obb.intersectsOBB(b.obb)
              )
            ) {
              return 'arm'
            }
          }
        }

        const obstacle = field(
          cell.bounds,
          cell.box,
          cell.inverse,
          cell.name,
          session.fruit.cut,
          padding === 0 && onContact
            ? (contact) => onContact(contact, i)
            : undefined,
          i,
          session.fruit.bend
        )

        if (obstacle) {
          return obstacle
        }
      }
    }

    return null
  }

  function* checkSamples(
    start: Session,
    end: Session,
    onContact = report
  ): Generator<void, string | null> {
    const walk = (end.phase - start.phase) * stride

    try {
      if (walk) {
        return occupied(start, walk, [0, 1, 2, 3])
      }

      const changed = start.arms.flatMap((arm, i) =>
        arm.tool !== end.arms[i].tool ||
        [...keys, 'stroke' as const].some(
          (key) => arm[key] !== end.arms[i][key]
        )
          ? [i]
          : []
      )

      if (!changed.length) {
        return null
      }

      let releasing = start.fruit.holder

      if (start.fruit.placed && changed.length === 1) {
        const i = changed[0]

        const distance = (s: Session) =>
          new T.Vector3(...toolPoint(s, i, s.fruit.gripOffset)).distanceTo(
            new T.Vector3(...s.fruit.position)
          )

        if (
          start.arms[i].tool === 'gripper' &&
          start.arms[i].stroke === 0 &&
          distance(start) < 0.1 &&
          distance(end) > distance(start)
        ) {
          releasing = i
        }
      }

      const endpoint = occupied(end, 0, changed, 0, releasing, onContact)

      if (
        endpoint ||
        changed.some((i) => start.arms[i].tool !== end.arms[i].tool)
      ) {
        return endpoint
      }

      // Arc length bounds displacement throughout a rotation, including a thin strand
      // between two free endpoints. A submillimetre unresolved gap stays blocked.
      const toolReach = socketOffset + 0.4 * harvestToolScale
      const reach = lengths.reduce((a, b) => a + b, toolReach) + 0.1
      const sweep = Math.max(
        ...changed.map((i) => {
          const before = start.arms[i],
            after = end.arms[i]
          const angles = keys.reduce(
            (sum, key) =>
              sum +
              Math.abs(after[key] - before[key]) *
                (key === 'wrist' || key === 'tilt' ? toolReach : reach),
            0
          )

          return (
            ((angles +
              Math.abs(after.stroke - before.stroke) *
                0.44 *
                0.25 *
                harvestToolScale) *
              Math.PI) /
            180
          )
        })
      )

      // Once the pads support a planted fruit, resolve smaller clearances near the calyx.
      const resolution =
        start.fruit.holder !== null && start.target?.pedicel ? 0.000008 : 0.0004

      function* interval(
        from: number,
        to: number
      ): Generator<void, string | null> {
        yield
        const middle = (from + to) / 2
        const sample = interpolateHarvestPose(start, end, middle)
        const radius = (sweep * (to - from)) / 2
        const possible = occupied(sample, 0, changed, radius, releasing)

        if (!possible || radius < resolution) {
          return possible
        }

        const contact = occupied(sample, 0, changed, 0, releasing, onContact)

        return (
          contact ??
          (yield* interval(from, middle)) ??
          (yield* interval(middle, to))
        )
      }

      return yield* interval(0, 1)
    } finally {
      rig.update(start)
    }
  }

  function check(start: Session, end: Session) {
    return finishCheck(checkSamples(start, end))
  }

  function route(
    start: Session,
    end: Session,
    i: number
  ): Session[] | undefined {
    if (occupied(end, 0, [i])) {
      return
    }

    if (!check(start, end)) {
      return [end]
    }

    // Turn inside the lane before extending the linkage. Also try retracting before yaw.
    for (const rotateFirst of [true, false]) {
      const staging = structuredClone(rotateFirst ? start : end)

      staging.arms[i].yaw = rotateFirst ? end.arms[i].yaw : start.arms[i].yaw
      updateHeldFruit(staging)

      if (!check(start, staging) && !check(staging, end)) {
        return [staging, end]
      }
    }

    return
  }

  const touchesFruit = installedPadContact(rig.machine)

  function* strokeSamples(
    start: Session,
    i: number,
    value: number
  ): Generator<void, Session> {
    const next = structuredClone(start)
    let contact: number | null | undefined

    if (
      next.target?.pedicel &&
      next.arms[i].tool === 'gripper' &&
      next.fruit.holder === null &&
      !next.fruit.cut
    ) {
      contact = null
      for (
        let stroke = Math.floor(next.arms[i].stroke) + 1;
        stroke <= Math.min(100, value);
        stroke++
      ) {
        yield
        next.arms[i].stroke = stroke
        rig.update(next)
        const pads = touchesFruit(next, i)

        if (pads === 'compressed') {
          value = Math.max(start.arms[i].stroke, stroke - 1)
          break
        }

        if (pads === 'supported') {
          contact = stroke
          break
        }
      }

      next.arms[i].stroke = start.arms[i].stroke
      rig.update(start)
    }

    actuate(next, i, value, contact)

    return next
  }

  function toolStroke(start: Session, i: number, value: number) {
    return finishCheck(strokeSamples(start, i, value))
  }

  function* supportDirections(start: Session, i: number) {
    if (
      !start.target?.pedicel ||
      start.fruit.cut ||
      start.fruit.holder !== null ||
      start.arms[i].tool !== 'gripper'
    ) {
      return { path: undefined, contact: undefined }
    }

    try {
      const result = yield* directions(start, i)
      const { path } = result

      if (!path) {
        return result
      }

      const goal = path[path.length - 1]
      const entry = path[path.length - 2] ?? start

      for (const fraction of [1, 0.99, 0.98, 0.97]) {
        const near = interpolateHarvestPose(entry, goal, fraction)

        for (const depth of [0, 0.003, -0.003, 0.006, -0.006]) {
          const pose = gripperEntry(near, i, 0, depth)

          if (!pose) {
            continue
          }

          yield undefined
          const held = toolStroke(pose, i, 100)

          if (
            held.fruit.holder !== i ||
            check(entry, near) ||
            check(near, pose) ||
            check(pose, held)
          ) {
            continue
          }

          return {
            path: [...path.slice(0, -1), near, pose, held],
            contact: undefined
          }
        }
      }
    } finally {
      rig.update(start)
    }

    return { path: undefined, contact: undefined }
  }

  function park(start: Session, i: number) {
    const end = structuredClone(start)
    const { tool, stroke } = end.arms[i]

    end.arms[i] = { ...initialSession(null).arms[i], tool, stroke }
    try {
      return route(start, end, i)
    } finally {
      rig.update(start)
    }
  }

  function plan(start: Session, i: number, tray: boolean) {
    try {
      const path: Session[] = []
      let from = start

      if (tray) {
        for (const [other, arm] of start.arms.entries()) {
          if (arm.tool !== 'shears') {
            continue
          }

          const retract = park(from, other)

          if (!retract) {
            return
          }

          path.push(...retract)
          from = retract[retract.length - 1]
        }
      }

      const end = structuredClone(from)
      const found = aim(end, i, tray, (pose) => {
        const motion = route(from, pose, i)

        if (!motion) {
          return false
        }

        path.push(...motion)

        return true
      })

      return found ? path : undefined
    } finally {
      rig.update(start)
    }
  }

  function* directions(start: Session, i: number) {
    const hand = start.arms[i]
    const target = start.target
    let contact: HarvestContact | undefined

    if (
      !target ||
      hand.tool !== 'gripper' ||
      hand.stroke ||
      start.fruit.cut ||
      start.fruit.holder !== null
    ) {
      return { path: undefined, contact }
    }

    let preferred = true

    for (const goal of aimPoses(start, i)) {
      const wrist = toolPoint(goal, i, [0, 0, 0])

      if (wrist[1] >= start.fruit.position[1] - target.halfHeight) {
        continue
      }

      if (preferred) {
        preferred = false
        const entry = gripperEntry(goal, i, 0.14, 0.04)

        report = (found) => {
          contact ??= found
        }

        try {
          if (entry && !check(start, entry) && !check(entry, goal)) {
            return { path: [entry, goal], contact: undefined }
          }
        } finally {
          report = undefined
          rig.update(start)
        }

        yield contact
      }

      report = (found) => {
        contact ??= found
      }

      try {
        if (!occupied(goal, 0, [i])) {
          // First stage the open hand below the fruit, toward the clear lane.
          for (const inward of [0.14, 0.08, 0.04]) {
            for (const down of [0.04, 0.08]) {
              const entry = gripperEntry(goal, i, inward, down)

              if (!entry || check(entry, goal)) {
                continue
              }

              const steps: Session[] = []
              let from = start
              let clear = !check(from, entry)

              // Orient the distal joints before extending the shoulder from the aisle.
              for (const joint of [
                'wrist',
                'tilt',
                'forearm',
                'elbow'
              ] as const) {
                if (clear) {
                  break
                }

                if (from.arms[i][joint] === entry.arms[i][joint]) {
                  continue
                }

                const next = structuredClone(from)

                next.arms[i][joint] = entry.arms[i][joint]
                if (check(from, next)) {
                  continue
                }

                steps.push(next)
                from = next
                clear = !check(from, entry)
              }

              if (clear) {
                return { path: [...steps, entry, goal], contact: undefined }
              }
            }
          }
        }
      } finally {
        report = undefined
        rig.update(start)
      }

      yield contact
    }

    return { path: undefined, contact }
  }

  function approach(start: Session, i: number, fixedStance = true) {
    if (!fixedStance) {
      let contact: HarvestContact | undefined

      report = (found) => {
        contact ??= found
      }

      try {
        const path = plan(start, i, false)

        return { path, contact: path ? undefined : contact }
      } finally {
        report = undefined
      }
    }

    const search = directions(start, i)
    let next = search.next()

    while (!next.done) {
      next = search.next()
    }

    return next.value
  }

  function leafSpace(leaf: PlantedLeaf, offset: T.Vector3) {
    const bounds = new T.Box3(),
      vertex = new T.Vector3()

    for (const surface of leaf.surfaces) {
      const { positions, indices } = surface.shape

      for (let k = surface.start; k < surface.end; k += 3) {
        bounds.makeEmpty()
        let moved = false

        for (let v = k; v < k + 3; v++) {
          vertex.fromArray(positions, indices[v] * 3)
          const w = leaf.weight(vertex)

          moved ||= w > 1e-5
          bounds.expandByPoint(vertex.clone().applyMatrix4(leaf.frame))
          bounds.expandByPoint(
            vertex.addScaledVector(offset, w).applyMatrix4(leaf.frame)
          )
        }

        if (moved && field(bounds, bounds, new T.Matrix4(), 'leaf', false)) {
          return false
        }
      }
    }

    return true
  }

  function probeLeaf(
    start: Session,
    end: Session,
    i: number,
    maxTravel: number
  ) {
    function contactAt(pose: Session) {
      let hit: HarvestContact | undefined

      report = (found) => {
        hit ??= found
      }

      try {
        occupied(pose, 0, [i])

        return hit
      } finally {
        report = undefined
        rig.update(start)
      }
    }

    const endpoint = contactAt(end)

    if (!endpoint || !contactedLeaf(leaves, endpoint)) {
      return
    }

    let low = 0,
      high = 1

    for (let k = 0; k < 12; k++) {
      const mid = (low + high) / 2

      if (occupied(interpolateHarvestPose(start, end, mid), 0, [i])) {
        high = mid
      } else {
        low = mid
      }
    }

    const approach = interpolateHarvestPose(
      start,
      end,
      Math.max(0, low - 0.012)
    )
    const blocked = check(start, approach)

    if (blocked) {
      return
    }

    const touch = interpolateHarvestPose(start, end, Math.min(1, high + 0.004))
    const contact = contactAt(touch)

    if (!contact) {
      return
    }

    const leaf = contactedLeaf(leaves, contact)

    if (!leaf) {
      return
    }

    const inverse = leaf.frame.clone().invert()
    const point = new T.Vector3(...contact.point)
    const w = leaf.weight(point.clone().applyMatrix4(inverse))

    if (w < 0.4) {
      return
    }

    const link = rig.machine
      .getObjectByName('arm-' + i)
      ?.getObjectByName(contact.part)

    if (!link) {
      return
    }

    const localFrame = (s: Session) => {
      rig.update(s)
      link.updateWorldMatrix(true, false)

      return (
        rig.machine.parent?.matrixWorld.clone().invert() ?? new T.Matrix4()
      ).multiply(link.matrixWorld)
    }

    const pad = point.clone().applyMatrix4(localFrame(touch).invert())
    const normal = new T.Triangle(
      ...(contact.triangle.map((v) => new T.Vector3(...v)) as [
        T.Vector3,
        T.Vector3,
        T.Vector3
      ])
    ).getNormal(new T.Vector3())

    try {
      for (const extra of [0.12, 0.06, 0.03, 0.015, 0.008]) {
        const held = interpolateHarvestPose(
          start,
          end,
          Math.min(1, high + extra)
        )
        const displacement = pad
          .clone()
          .applyMatrix4(localFrame(held))
          .sub(point)

        if (Math.abs(normal.dot(displacement)) < displacement.length() * 0.35) {
          continue
        }

        const offset = point
          .clone()
          .add(displacement)
          .applyMatrix4(inverse)
          .sub(point.clone().applyMatrix4(inverse))
          .divideScalar(w)

        if (offset.length() > maxTravel || offset.length() < 0.002) {
          continue
        }

        // Reserve the release envelope before the first contact and through withdrawal.
        if (
          deck.intersectsBox3(leaf.envelope) ||
          tray.some((box) => box.intersectsBox(leaf.envelope)) ||
          prepared.some(
            (arm, n) =>
              n !== i &&
              arm.cells.some((cell) => cell.obb.intersectsBox3(leaf.envelope))
          )
        ) {
          continue
        }

        leafPose = { leaf, offset, contact, arm: i }
        const space = leafSpace(leaf, offset)
        const reason = space ? check(approach, held) : undefined

        if (space && !reason) {
          const before = Math.max(0, low - 0.012)
          const touchFraction =
            (Math.min(1, high + 0.004) - before) /
            (Math.min(1, high + extra) - before)

          return {
            leaf,
            offset,
            approach,
            held,
            contact,
            touchFraction,
            arm: i
          }
        }
      }
    } finally {
      leafPose = undefined
      rig.update(start)
    }
  }

  function* leafDirections(
    start: Session,
    i: number,
    maxTravel = leafTravelLimit
  ) {
    const hand = start.arms[i]

    if (
      !(maxTravel > 0 && maxTravel <= leafTravelLimit) ||
      !station.fixedStance ||
      hand.tool !== 'gripper' ||
      hand.stroke ||
      start.fruit.holder !== null ||
      start.fruit.cut
    ) {
      return
    }

    const near = leaves.map((leaf) =>
      leaf.tip.clone().lerp(leaf.base, 0.12).applyMatrix4(leaf.frame)
    )
    const base = new T.Vector3(...toolPoint(start, i, [0, 0, 0]))

    near.sort((a, b) => a.distanceToSquared(base) - b.distanceToSquared(base))
    rig.update(start)
    const socket = rig.machine
      .getObjectByName('arm-' + i)
      ?.getObjectByName('Tool_socket')

    if (!socket) {
      return
    }

    socket.updateWorldMatrix(true, false)
    const sockets = socket.matrixWorld.clone().invert()
    const pads = arms[i]
      .filter((group) => group.owner.name.startsWith('Finger-'))
      .map((group) => {
        group.owner.updateWorldMatrix(true, false)
        const distal = group.boxes.reduce((a, b) => (a.max.x > b.max.x ? a : b))

        return distal
          .getCenter(new T.Vector3())
          .applyMatrix4(group.owner.matrixWorld)
          .applyMatrix4(sockets)
          .toArray()
      })

    for (const tip of near.slice(0, 8)) {
      const task = {
        ...start,
        fruit: { ...start.fruit, position: tip.toArray() }
      }

      for (const pad of pads) {
        let inspected = 0

        for (const candidate of aimPoses(task, i, false, pad)) {
          const end = { ...start, arms: candidate.arms }

          if (++inspected % 12 === 0) {
            rig.update(start)
            yield
          }

          if (inspected > 24) {
            break
          }

          const entry = gripperEntry(end, i, 0.05, 0.055)

          if (!entry || occupied(entry, 0, [i])) {
            continue
          }

          const sweep = probeLeaf(entry, end, i, maxTravel)

          if (!sweep) {
            continue
          }

          const prepare = route(start, entry, i)

          if (prepare) {
            rig.update(start)

            return { ...sweep, prepare }
          }
        }

        rig.update(start)
        yield
      }
    }
  }

  function bendLeaf(
    leaf: PlantedLeaf,
    offset: T.Vector3,
    contact: HarvestContact,
    arm: number
  ) {
    leafPose = { leaf, offset, contact, arm }
  }

  function releaseLeaf() {
    leafPose = undefined
  }

  function* checked(before: Session, after: Session) {
    let collision: { arm: number; contact: HarvestContact } | undefined
    const reason = yield* checkSamples(before, after, (contact, arm) => {
      collision = { arm, contact }
    })

    return reason ? { reason, collision } : null
  }

  return {
    check,
    checked,
    plan,
    toolStroke,
    supportDirections,

    // Necessary condition for a trajectory, never a substitute for a swept check.
    inspectPose(
      start: Session,
      candidate: Session,
      changed: number[],
      padding = 0
    ) {
      let collision: { arm: number; contact: HarvestContact } | undefined

      try {
        const reason = occupied(
          candidate,
          0,
          changed,
          padding,
          null,
          (contact, arm) => {
            collision = { arm, contact }
          }
        )

        return reason ? { reason, collision } : null
      } finally {
        rig.update(start)
      }
    },

    *rehearse(start: Session) {
      const obstruction = leafPose
        ? 'tomatoes'
        : occupied(start, 0, [0, 1, 2, 3])

      rig.update(start)
      if (obstruction) {
        return { stages: [], blocked: obstruction, collision: undefined }
      }

      const search = rehearseHarvest(start, checked, strokeSamples)
      let deadline = performance.now() + 10
      let lastStage: HarvestStage | undefined

      try {
        for (;;) {
          const progress = search.next()

          if (progress.done) {
            return progress.value
          }

          if (progress.value !== lastStage || performance.now() >= deadline) {
            lastStage = progress.value
            rig.update(start)
            yield progress.value
            deadline = performance.now() + 10
          }
        }
      } finally {
        rig.update(start)
      }
    },

    park,
    approach,
    directions,
    leafDirections,
    bendLeaf,
    releaseLeaf
  }
}

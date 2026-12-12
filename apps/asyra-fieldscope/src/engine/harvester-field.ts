import * as T from 'three'
import type { PedicelBend } from '../domain/harvester-pedicel'
import { createLayout } from '@asyra/fieldscope/greenhouse'
import {
  configurationSite,
  type FarmConfiguration
} from '@asyra/fieldscope/farm-configuration'
import { CROP_LAYOUT } from '@asyra/fieldscope/crop-layout'
import {
  createPlantingRows,
  SUPPORT_LAYOUT
} from '@asyra/fieldscope/planting-supports'
import {
  aim,
  fruitSupportHeight,
  initialSession,
  walkingFootprint
} from '../domain/harvester-session'
import type { SpatialShape } from '@asyra/fieldscope/spatial-contract'
import type { PreparedScene, SceneFruit } from '@asyra/fieldscope/site-geometry'
import type { ViewState } from '@asyra/fieldscope/site-projection'
import type { HarvestTarget, Point } from '../domain/harvester-session'

/** The two plant-side segments immediately precede the selected cut ring in its source tube. */
export function sourcePedicel(fruit: SceneFruit) {
  const cut = fruit.source.cutSite

  if (
    cut?.kind !== 'synthetic-source-boundary' ||
    fruit.model.species !== 'tomato-yu-nu'
  ) {
    return
  }

  const stems = fruit.model.parts.find(
    (part) => part.id === cut.boundary.partId
  )
  const range = stems?.patches.find(
    (patch) => patch.id === cut.boundary.plantPatchId
  )?.source.ranges[0]

  if (!stems || !range || stems.shape.kind !== 'triangles') {
    return
  }

  const ring = cut.boundary.sourceVertexIndices
  const first = ring[0] - 2 * ring.length
  const positions = stems.shape.positions

  const center = (start: number) => {
    const sum = new T.Vector3()

    for (let j = 0; j < ring.length; j++) {
      sum.add(new T.Vector3().fromArray(positions, 3 * (start + j)))
    }

    return sum.divideScalar(ring.length)
  }

  const root = center(first)
  const radius = Math.max(
    ...ring.map((_, j) =>
      new T.Vector3().fromArray(positions, 3 * (first + j)).distanceTo(root)
    )
  )

  return {
    first,
    size: ring.length,
    radius,
    from: range.indexStart - range.indexCount,
    until: range.indexStart + range.indexCount,
    root,
    joint: center(first + ring.length)
  }
}

/** Tip over the fruit skin until another retained source surface touches the tray. */
function restingGeometry(fruit: SceneFruit, target: HarvestTarget) {
  const [cx, cy, cz] = fruit.source.center
  const cos = Math.cos(fruit.plant.yaw),
    sin = Math.sin(fruit.plant.yaw)
  const section: [number, number][] = []
  let radiusXY = Math.max(target.radius, target.halfHeight)
  let halfDepth = target.radius

  for (const part of fruit.model.parts) {
    const shape = part.shape

    if (shape.kind !== 'triangles') {
      continue
    }

    const vertices = new Set<number>()

    for (const patch of part.patches) {
      if (
        patch.targetFruitId !== fruit.source.id ||
        patch.owner !== 'target-fruit' ||
        patch.role === 'fruit-skin'
      ) {
        continue
      }

      for (const { indexStart, indexCount } of patch.source.ranges) {
        for (let i = indexStart; i < indexStart + indexCount; i++) {
          vertices.add(shape.indices[i])
        }
      }
    }

    for (const id of vertices) {
      const k = 3 * id

      const x = shape.positions[k] - cx
      const z = shape.positions[k + 2] - cz
      const horizontal = cos * x + sin * z
      const y = shape.positions[k + 1] - cy

      section.push([horizontal, y])
      radiusXY = Math.max(radiusXY, Math.hypot(horizontal, y))
      halfDepth = Math.max(halfDepth, Math.abs(cos * z - sin * x))
    }
  }

  function firstContact(sign: number) {
    const protrusions = section.filter(([x]) => sign * x < -target.radius)

    if (!protrusions.length) {
      return (sign * Math.PI) / 2
    }

    let low = 0,
      high = Math.PI / 2

    for (let i = 0; i < 20; i++) {
      const angle = (low + high) / 2
      const a = sign * Math.sin(angle),
        b = Math.cos(angle)
      const height = fruitSupportHeight(target, angle)

      if (protrusions.some(([x, y]) => a * x + b * y + height < 0)) {
        high = angle
      } else {
        low = angle
      }
    }

    return sign * low
  }

  return {
    restRoll: [firstContact(-1), firstContact(1)] as const,
    retained: { radiusXY, halfDepth }
  }
}

function plantedTarget(fruit: SceneFruit, origin: T.Vector3): HarvestTarget {
  const cut = fruit.source.cutSite

  if (cut?.kind !== 'synthetic-source-boundary') {
    throw new Error('Missing source cut ring')
  }

  const matrix = new T.Matrix4().makeRotationY(fruit.plant.yaw)

  matrix.setPosition(new T.Vector3(...fruit.plant.position).sub(origin))
  const tube = sourcePedicel(fruit)

  return {
    center: new T.Vector3(...fruit.position).sub(origin).toArray(),
    cutSite: new T.Vector3(...cut.position).applyMatrix4(matrix).toArray(),
    radius: fruit.source.radius,
    halfHeight: fruit.source.length / 2,
    ...(tube && {
      pedicel: {
        root: tube.root.applyMatrix4(matrix).toArray(),
        joint: tube.joint.applyMatrix4(matrix).toArray()
      }
    })
  }
}

export function selectHarvestStation(
  scene: PreparedScene,
  config: FarmConfiguration,
  view: ViewState,
  fixedStance = false,
  paired = false,
  fixedOrigin?: Point
) {
  const site = configurationSite(config)
  const rows = createPlantingRows(config)
  const { strips } = createLayout(site, config.strips)
  const tomatoBay = scene.plants.find(
    (plant) => plant.species === 'tomato-yu-nu'
  )?.bay
  const lanes = strips
    .filter((strip) => strip.kind === 'soil')
    .flatMap((strip) => {
      let left = strip.x
      let right = strip.x + strip.width

      for (const row of rows) {
        if (
          row.bay !== strip.bay ||
          row.x <= strip.x ||
          row.x >= strip.x + strip.width
        ) {
          continue
        }

        const reserve = CROP_LAYOUT.rootOffset + SUPPORT_LAYOUT.diameter / 2

        if (row.side === 'right') {
          left = Math.max(left, row.x + reserve)
        } else {
          right = Math.min(right, row.x - reserve)
        }
      }

      return right - left >= 2 * walkingFootprint.halfWidth
        ? [{ strip, left, right, x: (left + right) / 2 }]
        : []
    })
  const lane = fixedOrigin
    ? lanes.find(
        ({ left, right }) =>
          fixedOrigin[0] - walkingFootprint.halfWidth >= left &&
          fixedOrigin[0] + walkingFootprint.halfWidth <= right
      )
    : (lanes.find((lane) => lane.strip.bay === tomatoBay) ?? lanes[0])
  const from = walkingFootprint.halfLength
  const until = site.length - walkingFootprint.halfLength

  if (
    !lane ||
    until <= from ||
    (fixedOrigin &&
      (!paired ||
        !fixedStance ||
        !fixedOrigin.every(Number.isFinite) ||
        fixedOrigin[1] !== 0 ||
        fixedOrigin[2] < from ||
        fixedOrigin[2] > until))
  ) {
    return undefined
  }

  const pairedX =
    fixedOrigin?.[0] ??
    Math.max(lane.left + walkingFootprint.halfWidth, lane.x - 0.14)
  const pairedZ = fixedOrigin?.[2] ?? Math.min(until, from + 0.2)
  const workingX = paired ? pairedX : lane.x
  const fixedZ = paired ? pairedZ : from
  const nearZ = fixedStance
    ? fixedZ
    : Math.max(from, Math.min(until, site.postSpacing / 2))
  const origin: Point = [workingX, 0, nearZ]
  let selected: SceneFruit | undefined
  let target: HarvestTarget | null = null
  let score = Infinity

  if (view.layers.tomatoes) {
    for (const fruit of scene.fruits) {
      const stem = fruit.source.cutSite

      if (
        fruit.plant.bay !== lane.strip.bay ||
        fruit.plant.position[0] <= lane.x ||
        fruit.plant.position[0] >= lane.strip.x + lane.strip.width ||
        fruit.model.species !== 'tomato-yu-nu' ||
        fruit.source.maturity !== 'ripe' ||
        fruit.source.occlusion !== 'clear' ||
        stem?.kind !== 'synthetic-source-boundary'
      ) {
        continue
      }

      const [x, y, z] = fruit.position
      const stopZ = fixedStance
        ? nearZ
        : Math.min(until, Math.max(from, z + 0.22))
      // Prefer a ripe source in the commissioned reach envelope of the paired stance.
      const cost = fixedStance
        ? Math.hypot(x - pairedX - 0.73, y - 0.62, z - pairedZ + 0.83)
        : Math.hypot((x - lane.x) * 3, (y - 1.02) * 2.4, (z - nearZ) * 0.32)

      if (cost >= score) {
        continue
      }

      const offset = new T.Vector3(workingX, 0, stopZ)
      const candidate = plantedTarget(fruit, offset)
      const pose = initialSession(candidate)

      if (!aim(pose, 0) || !aim(pose, 1)) {
        continue
      }

      selected = fruit
      target = candidate
      origin[2] = stopZ
      score = cost
    }
  }

  // Frame the station from inside the bay, even in a shortened greenhouse.
  const rearRoom = site.length - origin[2] - 0.1
  const frontRoom = origin[2] - 0.1
  const cameraDepth =
    rearRoom >= 2.4 || rearRoom >= frontRoom
      ? Math.min(2.4, rearRoom)
      : -Math.min(2.4, frontRoom)

  return {
    cameraDepth,
    fixedStance,
    paired,
    bay: lane.strip.bay,
    origin,
    selected,
    target:
      selected && target
        ? { ...target, ...restingGeometry(selected, target) }
        : null,
    travel: { min: from - origin[2], max: until - origin[2] }
  }
}

export type HarvestStation = NonNullable<
  ReturnType<typeof selectHarvestStation>
>

/** Ripe fruit exposed to the same lane, in reach of the parked shoulders. */
export function harvestCandidates(
  scene: PreparedScene,
  station: HarvestStation
) {
  const first = station.selected

  if (!first) {
    return []
  }

  const origin = new T.Vector3(...station.origin)

  return scene.fruits
    .flatMap((selected) => {
      const cut = selected.source.cutSite

      if (
        selected.plant.position[0] !== first.plant.position[0] ||
        selected.source.maturity !== 'ripe' ||
        selected.source.occlusion !== 'clear' ||
        cut?.kind !== 'synthetic-source-boundary' ||
        selected.model.species !== 'tomato-yu-nu'
      ) {
        return []
      }

      const center = new T.Vector3(...selected.position).sub(origin)

      if (Math.abs(center.z) > 1.1) {
        return []
      }

      if (selected === first && station.target) {
        return [{ ...station, selected, target: station.target }]
      }

      const target = plantedTarget(selected, origin)

      return [
        {
          ...station,
          selected,
          target: { ...target, ...restingGeometry(selected, target) }
        }
      ]
    })
    .sort((a, b) => {
      const score = (s: typeof a) =>
        Math.hypot(
          s.target.center[0],
          s.target.center[1] - 0.9,
          s.target.center[2] * 0.25
        )

      return score(a) - score(b)
    })
}

type Triangles = Extract<SpatialShape, { kind: 'triangles' }>

function geometry(
  shape: Triangles,
  indices: readonly number[] = shape.indices
) {
  const g = new T.BufferGeometry()

  for (const [key, values, size] of [
    ['position', shape.positions, 3],
    ['normal', shape.normals, 3],
    ['color', shape.colors, 3],
    ['uv', shape.uvs, 2]
  ] as const) {
    if (values) {
      g.setAttribute(key, new T.Float32BufferAttribute(values, size))
    }
  }

  g.setIndex(Array.from(indices))
  if (!shape.normals) {
    g.computeVertexNormals()
  }

  return g
}

/** The render split and the obstacle tree address the same original triangle offsets. */
export function removedTriangles(
  id: string,
  position: readonly number[],
  harvested: readonly SceneFruit[]
) {
  let removed: Set<number> | undefined

  for (const old of harvested) {
    if (!position.every((v, i) => v === old.plant.position[i])) {
      continue
    }

    const key = old.model.species + '-' + old.model.variant + '-'

    if (!id.startsWith(key)) {
      continue
    }

    const source = old.model.parts[Number(id.slice(key.length))]

    for (const span of source?.partitions ?? []) {
      if (span.fruitId !== old.source.id) {
        continue
      }

      removed ??= new Set<number>()
      for (
        let i = span.indexStart;
        i < span.indexStart + span.indexCount;
        i += 3
      ) {
        removed.add(i)
      }
    }
  }

  return removed
}

function retainPlants(
  meshes: PreparedScene['meshes'][number][],
  harvested: readonly SceneFruit[]
) {
  if (!harvested.length) {
    return meshes
  }

  return meshes.flatMap((item) => {
    const d = item.descriptor
    const shape = d.shape

    if (
      !d.instances ||
      shape.kind !== 'triangles' ||
      !item.id.startsWith('tomato-yu-nu-')
    ) {
      return [item]
    }

    const changed: (typeof item)[] = []
    const others = d.instances.filter((instance, index) => {
      const removed = removedTriangles(item.id, instance.position, harvested)

      if (!removed) {
        return true
      }

      const indices = shape.indices.filter((_, i) => !removed.has(i - (i % 3)))

      if (indices.length) {
        changed.push({
          ...item,
          id: item.id + '-harvested-' + index,
          descriptor: {
            ...d,
            instances: [instance],
            distant: undefined,
            shape: { ...shape, indices }
          }
        })
      }

      return false
    })

    if (!changed.length && others.length === d.instances.length) {
      return [item]
    }

    if (others.length) {
      changed.push({ ...item, descriptor: { ...d, instances: others } })
    }

    return changed
  })
}

/** Preserve instancing except on plants with active or removed partitions. */
export function separateHarvestFruit(
  scene: PreparedScene,
  station: HarvestStation,
  harvested: readonly SceneFruit[] = []
) {
  const selected = station.selected
  const moving = new T.Group()
  const stem = new T.Group()
  const tube = selected && sourcePedicel(selected)
  let deform: ((bend: PedicelBend | null) => void) | undefined

  const meshes = scene.meshes.flatMap((item) => {
    const d = item.descriptor
    const prefix =
      selected && selected.model.species + '-' + selected.model.variant + '-'

    if (
      !selected ||
      !prefix ||
      !item.id.startsWith(prefix) ||
      !d.instances ||
      d.shape.kind !== 'triangles'
    ) {
      return [item]
    }

    const part = selected.model.parts[Number(item.id.slice(prefix.length))]
    const owns = part.partitions.some((p) => p.fruitId === selected.source.id)

    if (!owns) {
      return [item]
    }

    const plant = selected.plant
    const others = d.instances.filter(
      (instance) => !instance.position.every((v, i) => v === plant.position[i])
    )
    const flexible = part.id === 'stems' ? tube : undefined

    if (flexible) {
      const { first, size, from, until } = flexible
      const shape = d.shape
      const indices = shape.indices.slice(from, until).map((i) => i - first)
      const positions = shape.positions.slice(first * 3, (first + 3 * size) * 3)
      const g = geometry({
        ...shape,
        indices,
        positions,
        normals: undefined,
        uvs: undefined,
        colors: shape.colors?.slice(first * 3, (first + 3 * size) * 3)
      })
      const mesh = new T.Mesh(
        g,
        new T.MeshStandardMaterial({
          color: d.color,
          vertexColors: !!shape.colors,
          side: T.DoubleSide
        })
      )

      stem.add(mesh)
      stem.position.set(...plant.position).sub(new T.Vector3(...station.origin))
      stem.rotation.y = plant.yaw
      const inverse = new T.Matrix4().makeRotationY(-plant.yaw)
      const mid = new T.Vector3(),
        tip = new T.Vector3()
      let last: PedicelBend | null = null

      deform = (bend) => {
        if (last === bend || (!last && !bend)) {
          return
        }

        last = bend
        mid.set(...(bend?.joint ?? ([0, 0, 0] as const))).applyMatrix4(inverse)
        tip.set(...(bend?.tip ?? ([0, 0, 0] as const))).applyMatrix4(inverse)
        const attr = g.attributes.position

        for (let i = size; i < size * 3; i++) {
          const v = i < 2 * size ? mid : tip

          attr.setXYZ(
            i,
            positions[3 * i] + v.x,
            positions[3 * i + 1] + v.y,
            positions[3 * i + 2] + v.z
          )
        }

        attr.needsUpdate = true
        g.computeVertexNormals()
        g.computeBoundingSphere()
      }
    }

    const removed = removedTriangles(item.id, plant.position, harvested)
    const fixed: number[] = []
    const carried: number[] = []

    for (const span of part.partitions) {
      if (removed?.has(span.indexStart)) {
        continue
      }

      const out = span.fruitId === selected.source.id ? carried : fixed

      for (
        let k = span.indexStart;
        k < span.indexStart + span.indexCount;
        k++
      ) {
        if (!flexible || k < flexible.from || k >= flexible.until) {
          out.push(d.shape.indices[k])
        }
      }
    }

    const mesh = new T.Mesh(
      geometry(d.shape, carried),
      new T.MeshStandardMaterial({
        color: d.color,
        roughness: d.roughness,
        vertexColors: !!d.shape.colors,
        side: T.DoubleSide
      })
    )

    mesh.rotation.y = plant.yaw
    mesh.position
      .set(...plant.position)
      .sub(new T.Vector3(...selected.position))
    moving.add(mesh)
    const rest = others.length
      ? [{ ...item, descriptor: { ...d, instances: others } }]
      : []

    if (fixed.length) {
      rest.push({
        ...item,
        id: item.id + '-harvest-plant',
        descriptor: {
          ...d,
          distant: undefined,
          shape: { ...d.shape, indices: fixed },
          instances: d.instances.filter((instance) =>
            instance.position.every((v, i) => v === plant.position[i])
          )
        }
      })
    }

    return rest
  })

  moving.position.set(...(station.target?.center ?? [0, 0, 0]))

  return {
    meshes: retainPlants(meshes, harvested),
    moving,
    stem,

    updateStem: (bend: PedicelBend | null) => deform?.(bend)
  }
}

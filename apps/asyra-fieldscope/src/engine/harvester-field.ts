import * as T from 'three'
import { createLayout } from '../domain/greenhouse'
import {
  configurationSite,
  type FarmConfiguration
} from '../domain/farm-configuration'
import { CROP_LAYOUT } from '../domain/crop-layout'
import { createPlantingRows, SUPPORT_LAYOUT } from '../domain/planting-supports'
import {
  aim,
  initialSession,
  walkingFootprint
} from '../domain/harvester-session'
import type { SpatialShape } from './spatial-contract'
import type { PreparedScene, SceneFruit } from '../render-app/site-geometry'
import type { ViewState } from '../render-app/site-projection'
import type { HarvestTarget, Point } from '../domain/harvester-session'

export function selectHarvestStation(
  scene: PreparedScene,
  config: FarmConfiguration,
  view: ViewState,
  fixedStance = false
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
        ? [{ strip, x: (left + right) / 2 }]
        : []
    })
  const lane = lanes.find((lane) => lane.strip.bay === tomatoBay) ?? lanes[0]
  const from = walkingFootprint.halfLength
  const until = site.length - walkingFootprint.halfLength

  if (!lane || until <= from) {
    return undefined
  }

  const nearZ = fixedStance
    ? from
    : Math.max(from, Math.min(until, site.postSpacing / 2))
  const origin: Point = [lane.x, 0, nearZ]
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
        ? from
        : Math.min(until, Math.max(from, z + 0.22))
      const cost = Math.hypot(
        (x - lane.x) * 3,
        (y - 1.02) * 2.4,
        (z - nearZ) * 0.32
      )

      if (cost >= score) {
        continue
      }

      const offset = new T.Vector3(lane.x, 0, stopZ)
      const transform = new T.Matrix4().makeRotationY(fruit.plant.yaw)

      transform.setPosition(...fruit.plant.position)
      const candidate: HarvestTarget = {
        radius: fruit.source.radius,
        halfHeight: fruit.source.length / 2,
        center: new T.Vector3(x, y, z).sub(offset).toArray(),
        cutSite: new T.Vector3(...stem.position)
          .applyMatrix4(transform)
          .sub(offset)
          .toArray()
      }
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
    bay: lane.strip.bay,
    origin,
    selected,
    target,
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

      const cutSite = new T.Vector3(...cut.position)
        .applyAxisAngle(new T.Vector3(0, 1, 0), selected.plant.yaw)
        .add(new T.Vector3(...selected.plant.position))
        .sub(origin)
        .toArray()

      return [
        {
          ...station,
          selected,
          target: {
            center: center.toArray(),
            cutSite,
            radius: selected.source.radius,
            halfHeight: selected.source.length / 2
          }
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

/** Keep the ordinary spatial projection. Split only the selected plant instance. */
export function separateHarvestFruit(
  scene: PreparedScene,
  station: HarvestStation
) {
  const selected = station.selected
  const moving = new T.Group()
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
    const fixed: number[] = []
    const carried: number[] = []

    for (const span of part.partitions) {
      const out = span.fruitId === selected.source.id ? carried : fixed

      for (
        let k = span.indexStart;
        k < span.indexStart + span.indexCount;
        k++
      ) {
        out.push(d.shape.indices[k])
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

  return { meshes, moving }
}

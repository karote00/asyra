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
import { SurfaceTextureStore } from './surface-textures'
import type { SpatialShape } from './spatial-contract'
import type { PreparedScene, SceneFruit } from '../render-app/site-geometry'
import type { ViewState } from '../render-app/site-projection'
import type { HarvestTarget, Point } from '../domain/harvester-session'

export function selectHarvestStation(
  scene: PreparedScene,
  config: FarmConfiguration,
  view: ViewState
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

  const nearZ = Math.max(from, Math.min(until, site.postSpacing / 2))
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
      const stopZ = Math.min(until, Math.max(from, z - 0.25))
      const cost = Math.hypot(x - lane.x - 1.12, y - 0.88, z - nearZ)

      if (cost >= score) {
        continue
      }

      const offset = new T.Vector3(lane.x, 0, stopZ)
      const transform = new T.Matrix4().makeRotationY(fruit.plant.yaw)

      transform.setPosition(...fruit.plant.position)
      const candidate: HarvestTarget = {
        radius: fruit.source.radius,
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

/** Project the active farm's admitted meshes. Only the selected plant loses instancing. */
export function mountHarvestField(
  parent: T.Scene,
  scene: PreparedScene,
  view: ViewState,
  station: HarvestStation
) {
  const field = new T.Group()

  field.position.set(...station.origin).multiplyScalar(-1)
  parent.add(field)
  const moving = new T.Group()

  parent.add(moving)
  const textures = new SurfaceTextureStore()
  const selected = station.selected
  const matrix = new T.Matrix4()

  for (const item of scene.meshes) {
    if (!view.layers[item.layer]) {
      continue
    }

    const d = item.descriptor

    if (d.shape.kind !== 'triangles') {
      continue
    }

    const opacity = item.layer === 'film' ? view.filmOpacity : d.opacity
    const material = new T.MeshStandardMaterial({
      color: d.color,
      roughness: d.roughness ?? 0.83,
      metalness: d.metalness ?? 0,
      side: T.DoubleSide,
      vertexColors: !!d.shape.colors,
      transparent: opacity < 1,
      depthWrite: opacity >= 1,
      opacity
    })

    if (d.surface) {
      textures.apply(material, d.surface)
    }

    if (!d.instances) {
      const object = new T.Mesh(geometry(d.shape), material)

      object.receiveShadow = true
      object.position.set(...d.position)
      object.quaternion.set(...d.rotation)
      field.add(object)
      continue
    }

    const prefix =
      selected && `${selected.model.species}-${selected.model.variant}-`
    const part =
      prefix && item.id.startsWith(prefix)
        ? selected?.model.parts[Number(item.id.slice(prefix.length))]
        : undefined
    const tiles = new Map<string, (typeof d.instances)[number][]>()

    for (const instance of d.instances) {
      const [x, y, z] = instance.position

      if (
        part &&
        selected &&
        x === selected.plant.position[0] &&
        y === selected.plant.position[1] &&
        z === selected.plant.position[2]
      ) {
        const fixed: number[] = [],
          carried: number[] = []

        for (const span of part.partitions) {
          const dst = span.fruitId === selected.source.id ? carried : fixed

          for (
            let k = span.indexStart;
            k < span.indexStart + span.indexCount;
            k++
          ) {
            dst.push(d.shape.indices[k])
          }
        }

        for (const [indices, group] of [
          [fixed, field],
          [carried, moving]
        ] as const) {
          if (!indices.length) {
            continue
          }

          const mesh = new T.Mesh(geometry(d.shape, indices), material)

          mesh.position.set(x, y, z)
          mesh.rotation.y = instance.yaw
          if (group === moving) {
            mesh.position.sub(new T.Vector3(...selected.position))
          }

          group.add(mesh)
        }

        continue
      }

      const tile = `${Math.floor(x / 4)},${Math.floor(z / 4)}`
      const batch = tiles.get(tile)

      if (batch) {
        batch.push(instance)
      } else {
        tiles.set(tile, [instance])
      }
    }

    const shape = d.distant?.shape ?? d.shape

    if (!tiles.size || shape.kind !== 'triangles') {
      continue
    }

    const shared = geometry(shape)

    for (const batch of tiles.values()) {
      const mesh = new T.InstancedMesh(shared, material, batch.length)

      batch.forEach((instance, i) => {
        matrix.makeRotationY(instance.yaw).setPosition(...instance.position)
        mesh.setMatrixAt(i, matrix)
      })
      mesh.computeBoundingSphere()
      field.add(mesh)
    }
  }

  return moving
}

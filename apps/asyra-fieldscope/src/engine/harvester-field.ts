import * as T from 'three'
import { SITE } from '../domain/greenhouse'
import { SurfaceTextureStore } from './surface-textures'
import type { SpatialShape } from './spatial-contract'
import type { PreparedScene, SceneFruit } from '../render-app/site-geometry'
import type { ViewState } from '../render-app/site-projection'
import type { HarvestTarget, Point } from '../domain/harvester-session'

export function selectHarvestStation(
  scene: PreparedScene,
  bayWidth: number,
  view: ViewState
) {
  // Start at the aisle between the cucumber and tomato bays, near the entrance.
  const origin: Point = [2 * bayWidth, 0, SITE.postSpacing / 2]
  let selected: SceneFruit | undefined
  let score = Infinity

  if (view.layers.tomatoes) {
    for (const fruit of scene.fruits) {
      if (
        fruit.model.species !== 'tomato-yu-nu' ||
        fruit.source.maturity !== 'ripe' ||
        fruit.source.occlusion !== 'clear' ||
        fruit.source.cutSite?.kind !== 'synthetic-source-boundary'
      ) {
        continue
      }

      const [x, y, z] = fruit.position
      const cost =
        Math.hypot(x - origin[0], z - origin[2], y - 0.88) +
        2 * (x - fruit.plant.position[0])

      if (cost < score) {
        score = cost
        selected = fruit
      }
    }
  }

  let target: HarvestTarget | null = null

  if (
    selected &&
    selected.source.cutSite?.kind === 'synthetic-source-boundary'
  ) {
    origin[0] = selected.position[0] - 1.12
    origin[2] = selected.position[2] - 0.25
    const transform = new T.Matrix4().makeRotationY(selected.plant.yaw)

    transform.setPosition(...selected.plant.position)
    const offset = new T.Vector3(...origin)

    target = {
      radius: selected.source.radius,
      center: new T.Vector3(...selected.position).sub(offset).toArray(),
      cutSite: new T.Vector3(...selected.source.cutSite.position)
        .applyMatrix4(transform)
        .sub(offset)
        .toArray()
    }
  }

  return { origin, selected, target, aisleX: 2 * bayWidth - origin[0] }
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

/** Project the active farm's admitted meshes. Only the selected plant loses instancing. */
export function mountHarvestField(
  parent: T.Scene,
  scene: PreparedScene,
  view: ViewState,
  station: ReturnType<typeof selectHarvestStation>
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

import * as T from 'three'
import { SurfaceTextureStore } from '@asyra/preset/spatial-engine'
import type { HarvestStation } from './harvester-field'
import type { HarvestContact } from './harvester-contact'
import type { PreparedScene } from '@asyra/fieldscope/site-geometry'
import type { SpatialShape } from '@asyra/fieldscope/spatial-contract'

/** Synthetic tip displacement in metres. The authored petiole remains fixed. */
export const leafTravelLimit = 0.03

type Part = NonNullable<HarvestStation['selected']>['model']['parts'][number]

interface LeafSurface {
  source: string
  shape: Extract<SpatialShape, { kind: 'triangles' }>
  start: number
  end: number
}

export function plantedLeaves(station: HarvestStation) {
  const fruit = station.selected

  if (!fruit || fruit.model.species !== 'tomato-yu-nu') {
    return []
  }

  const { model, plant } = fruit
  const blade = model.parts.find((part) => part.id === 'foliage')
  const veins = model.parts.find((part) => part.id === 'veins')

  if (!blade || !veins) {
    return []
  }

  const ribbons = veins.sourceAnatomy?.patches.filter(
    (p) => p.role === 'leaf-vein-ribbon'
  )
  const frame = new T.Matrix4()
    .makeRotationY(plant.yaw)
    .setPosition(
      new T.Vector3(...plant.position).sub(new T.Vector3(...station.origin))
    )

  const source = (part: Part) =>
    model.species + '-' + model.variant + '-' + model.parts.indexOf(part)

  return (blade.sourceAnatomy?.patches ?? []).flatMap((patch) => {
    const matching =
      ribbons?.filter((r) => patch.leafId && r.leafId === patch.leafId) ?? []

    if (patch.role !== 'leaf-blade' || !matching.length) {
      return []
    }

    const surfaces: LeafSurface[] = []

    for (const [part, patchSource] of [
      [blade, patch] as const,
      ...matching.map((r) => [veins, r] as const)
    ]) {
      for (const range of patchSource.source.ranges) {
        if (part.shape.kind !== 'triangles') {
          return []
        }

        surfaces.push({
          shape: part.shape,
          source: source(part),
          start: range.indexStart,
          end: range.indexStart + range.indexCount
        })
      }
    }

    const span = surfaces[0]
    const { positions, indices, uvs } = span.shape

    if (!uvs) {
      return []
    }

    const base = new T.Vector3().fromArray(positions, indices[span.start] * 3)
    const tip = base.clone()

    for (let k = span.start; k < span.end; k++) {
      const vertex = indices[k]

      if (uvs[vertex * 2 + 1] === 1) {
        tip.fromArray(positions, vertex * 3)
        break
      }
    }

    const axis = tip.clone().sub(base)

    axis.y = 0
    const length = axis.length()

    if (!length) {
      return []
    }

    axis.divideScalar(length)

    function weight(point: T.Vector3) {
      const along =
        ((point.x - base.x) * axis.x + (point.z - base.z) * axis.z) / length

      return T.MathUtils.smoothstep(along, 0.28, 1)
    }

    const envelope = new T.Box3()
    const point = new T.Vector3()

    for (const span of surfaces) {
      for (let k = span.start; k < span.end; k++) {
        envelope.expandByPoint(
          point
            .fromArray(span.shape.positions, span.shape.indices[k] * 3)
            .applyMatrix4(frame)
        )
      }
    }

    envelope.expandByScalar(leafTravelLimit)
    const instance = plant.position

    return [
      {
        id: plant.id + '/' + patch.leafId,
        surfaces,
        envelope,
        base,
        tip,
        frame,
        instance,
        weight,

        includes(
          source: string,
          placement: readonly number[] | undefined,
          index: number
        ) {
          return (
            instance.every((v, i) => v === placement?.[i]) &&
            surfaces.some(
              (s) => s.source === source && index >= s.start && index < s.end
            )
          )
        }
      }
    ]
  })
}

export type PlantedLeaf = ReturnType<typeof plantedLeaves>[number]

export function contactedLeaf(leaves: PlantedLeaf[], hit: HarvestContact) {
  if (!hit.part.startsWith('Finger-') || hit.component !== 'foliage') {
    return
  }

  return leaves.find((leaf) =>
    leaf.includes(hit.source, hit.instance, hit.triangleIndex * 3)
  )
}

export function separateLeaf(
  meshes: PreparedScene['meshes'],
  leaf: PlantedLeaf
) {
  const textures = new SurfaceTextureStore()
  const moving = new T.Group()

  moving.applyMatrix4(leaf.frame)
  const animated: {
    mesh: T.Mesh
    rest: T.BufferAttribute
    weights: number[]
  }[] = []
  const fixed = meshes.flatMap((item) => {
    const surfaces = leaf.surfaces.filter((span) => span.source === item.id)
    const d = item.descriptor

    if (!surfaces.length || !d.instances || d.shape.kind !== 'triangles') {
      return [item]
    }

    const placed = d.instances.filter((instance) =>
      instance.position.every((v, i) => v === leaf.instance[i])
    )

    if (!placed.length) {
      return [item]
    }

    const others = d.instances.filter((instance) => !placed.includes(instance))
    const { indices, positions, colors, uvs } = d.shape
    const remaining = indices.filter(
      (_, i) => !surfaces.some((span) => i >= span.start && i < span.end)
    )
    const selected = surfaces.flatMap((span) =>
      Array.from(indices.slice(span.start, span.end))
    )
    const vertices = [...new Set(selected)]
    const indexMap = new Map(vertices.map((vertex, i) => [vertex, i]))
    const geometry = new T.BufferGeometry()
    const rest: number[] = [],
      tint: number[] = [],
      texCoords: number[] = [],
      weights: number[] = []

    for (const vertex of vertices) {
      const p = new T.Vector3().fromArray(positions, vertex * 3)

      rest.push(...p.toArray())
      weights.push(leaf.weight(p))
      if (colors) {
        tint.push(
          colors[vertex * 3],
          colors[vertex * 3 + 1],
          colors[vertex * 3 + 2]
        )
      }

      if (uvs) {
        texCoords.push(uvs[vertex * 2], uvs[vertex * 2 + 1])
      }
    }

    const attr = new T.Float32BufferAttribute(rest, 3)

    geometry.setAttribute('position', attr.clone())
    geometry.setIndex(
      selected.map((vertex) => {
        const index = indexMap.get(vertex)

        if (index === undefined) {
          throw new Error('Missing source leaf vertex')
        }

        return index
      })
    )
    if (tint.length) {
      geometry.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
    }

    if (texCoords.length) {
      geometry.setAttribute('uv', new T.Float32BufferAttribute(texCoords, 2))
    }

    geometry.computeVertexNormals()
    const material = new T.MeshStandardMaterial({
      color: d.color,
      roughness: d.roughness,
      side: T.DoubleSide,
      vertexColors: !!colors
    })

    if (d.surface) {
      textures.apply(material, d.surface)
    }

    const mesh = new T.Mesh(geometry, material)

    mesh.frustumCulled = false
    moving.add(mesh)
    animated.push({ mesh, rest: attr, weights })

    return [
      { ...item, descriptor: { ...d, instances: others } },
      {
        ...item,
        id: item.id + '-working-leaf',
        descriptor: {
          ...d,
          instances: placed,
          distant: undefined,
          shape: { ...d.shape, indices: remaining }
        }
      }
    ]
  })

  return {
    meshes: fixed,
    moving,

    update(localOffset: T.Vector3) {
      for (const { mesh, rest, weights } of animated) {
        const pos = mesh.geometry.attributes.position

        for (let i = 0; i < pos.count; i++) {
          pos.setXYZ(
            i,
            rest.getX(i) + localOffset.x * weights[i],
            rest.getY(i) + localOffset.y * weights[i],
            rest.getZ(i) + localOffset.z * weights[i]
          )
        }

        pos.needsUpdate = true
        mesh.geometry.computeVertexNormals()
      }
    }
  }
}

import type { SpatialSurface } from '@asyra/preset/spatial-contract'
import type { AssetPart } from './catalog'
import { regionAppearance, type AssetAppearance } from './asset-appearance'
import { append, emptyMesh, type Mesh } from './geometry'
import { materialAtlas, woodAlbedo } from './material-atlas'

// Four immutable atlases cover the fixed catalogue instances and bounded custom use.
const atlases = new Map<string, SpatialSurface>()

export function tableNormal([x, y, z]: readonly number[]): [
  number,
  number,
  number
] {
  const r = Math.hypot(x, y)

  if (z >= 0.32 - 1e-8) {
    return [0, 0, 1]
  }

  if (z <= 0.285 + 1e-8) {
    return [0, 0, -1]
  }

  let radial = 1,
    axial = 0

  if (z > 0.314) {
    radial = (r - 0.304) / 0.006
    axial = (z - 0.314) / 0.006
  }

  if (z < 0.291) {
    radial = (r - 0.304) / 0.006
    axial = (z - 0.291) / 0.006
  }

  const length = Math.hypot(radial, axial)

  return [
    ((x / r) * radial) / length,
    ((y / r) * radial) / length,
    axial / length
  ]
}

/** Separate flat-cap and side charts preserve the original triangles and normals. */
export function coffeeTableChart(source: Mesh): Mesh {
  const mesh = emptyMesh()

  mesh.normals = []
  for (let i = 0; i < source.indices.length; i += 3) {
    const ids = source.indices.slice(i, i + 3)
    const top = ids.every(
      (id) => Math.abs(source.positions[id * 3 + 2] - 0.32) < 1e-7
    )
    const bottom = ids.every(
      (id) => Math.abs(source.positions[id * 3 + 2] - 0.285) < 1e-7
    )

    for (const id of ids) {
      const [x, y, z] = source.positions.slice(id * 3, id * 3 + 3)

      mesh.indices.push(mesh.positions.length / 3)
      mesh.positions.push(x, y, z)
      mesh.normals.push(...tableNormal([x, y, z]))
      let uv = [
        0.02 + source.uvs[id * 2] * 0.96,
        0.8 + ((z - 0.285) / 0.035) * 0.16
      ]

      if (top) {
        uv = [
          0.04 + ((x + 0.31) / 0.62) * 0.7,
          0.04 + ((y + 0.31) / 0.62) * 0.7
        ]
      }

      if (bottom) {
        uv = [0.99, 0.99]
      }

      mesh.uvs.push(...uv)
    }
  }

  return mesh
}

export function coffeeTableAppearance(
  source: AssetPart,
  options: AssetAppearance
) {
  const { part, preset } = regionAppearance(source, options)
  const scale = options.scale ?? [1, 1, 1]

  if (preset && source.id === 'top') {
    part.mesh = coffeeTableChart(source.mesh)
    const color = part.color

    const key = [color, options.grainColor ?? 0xbd986b, ...scale].join(',')
    let surface = atlases.get(key)

    if (!surface) {
      surface = materialAtlas(
        part.mesh,
        (p, n) => woodAlbedo(p, n, color, options.grainColor),
        color,
        scale
      )
      if (atlases.size === 4) {
        atlases.delete(atlases.keys().next().value as string)
      }

      atlases.set(key, surface)
    }

    part.surface = surface
    part.color = 0xffffff
  }

  if (options.scale) {
    const mesh = emptyMesh()

    append(mesh, part.mesh, [0, 0, 0], [0, 0, 0], scale)
    part.mesh = mesh
  }

  return part
}

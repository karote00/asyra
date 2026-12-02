import {
  readSpatialSurface,
  type SpatialSurface
} from '@asyra/preset/spatial-contract'
import prepared from './generated/lounge-upholstery.json'
import type { AssetPart } from './catalog'

export type UpholsteryAsset = keyof typeof prepared.assets
type Cover = keyof typeof prepared.chairCovers
const covers = new Map<Cover, SpatialSurface>()

function chairCover(id: Cover): SpatialSurface {
  const cached = covers.get(id)

  if (cached) {
    return cached
  }

  const { size, pixels } = prepared.chairCovers[id]
  const packed = atob(pixels)

  if (packed.length !== size * size * 3) {
    throw new Error('Incomplete baked upholstery surface')
  }

  const albedo: number[] = [],
    normals: number[] = []

  for (let i = 0; i < packed.length; i += 3) {
    const shade = packed.charCodeAt(i)
    const u = packed.charCodeAt(i + 1),
      v = packed.charCodeAt(i + 2)
    const x = u / 127.5 - 1,
      y = v / 127.5 - 1
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y))

    albedo.push(shade, shade, shade, 255)
    normals.push(u, v, Math.round(127.5 * (1 + z)), 255)
  }

  const surface = readSpatialSurface({
    width: size,
    height: size,
    albedo,
    normals
  })

  covers.set(id, surface)

  return surface
}

/** Meshes are editable per instance. The UV-matched material maps are immutable. */
export function blenderUpholstery(id: UpholsteryAsset): AssetPart[] {
  const parts = structuredClone(prepared.assets[id]) as AssetPart[]

  if (id === 'lounge-armchair') {
    for (const part of parts) {
      if (part.id === 'shell' || part.id === 'seat-cushion') {
        part.surface = chairCover(part.id)
      } else if (part.id.startsWith('foot-')) {
        part.surface = chairCover('turned-wood')
      }
    }
  }

  return parts
}

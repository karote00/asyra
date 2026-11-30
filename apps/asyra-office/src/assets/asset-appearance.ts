import type { SpatialSurface } from '@asyra/preset/spatial-contract'
import type { AssetPart } from './catalog'
import type { Vec } from './geometry'

export interface AssetMaterial {
  color: number
  roughness?: number
  metalness?: number
  opacity?: number
  surface?: SpatialSurface
  optics?: AssetPart['optics']
  environmentIntensity?: number
  emissive?: number
  emissiveIntensity?: number
}
export interface AssetAppearance {
  color?: number
  material?: AssetMaterial
  regions?: Record<string, { color?: number; material?: AssetMaterial }>
  scale?: Vec
  grainColor?: number
}

/** A replacement owns its recipe; colour-only overrides retain the preset recipe. */
export function regionAppearance(part: AssetPart, options: AssetAppearance) {
  const region = options.regions?.[part.id]
  const replacement = region?.material ?? options.material
  const color =
    region?.color ?? options.color ?? replacement?.color ?? part.color

  if (!Number.isInteger(color) || color < 0 || color > 0xffffff) {
    throw new Error('Invalid asset colour')
  }

  if (
    options.grainColor !== undefined &&
    (!Number.isInteger(options.grainColor) ||
      options.grainColor < 0 ||
      options.grainColor > 0xffffff)
  ) {
    throw new Error('Invalid secondary grain colour')
  }

  for (const key of ['roughness', 'metalness', 'opacity'] as const) {
    const value = replacement?.[key]

    if (
      value !== undefined &&
      (!Number.isFinite(value) || value < 0 || value > 1)
    ) {
      throw new Error('Invalid asset material ' + key)
    }
  }

  if (
    options.scale &&
    (options.scale.length !== 3 ||
      options.scale.some((n) => !Number.isFinite(n) || n <= 0))
  ) {
    throw new Error('Invalid asset scale')
  }

  return {
    part: { ...part, ...replacement, color, material: 'plain' as const },
    preset: replacement === undefined
  }
}

import type { SpatialSurface } from '@asyra/preset/spatial-contract'
import { blenderUpholstery } from './blender-upholstery'
import { append, emptyMesh, type Vec } from './geometry'
import { materialAtlas, weaveAlbedo } from './material-atlas'
import { regionAppearance, type AssetAppearance } from './asset-appearance'

const atlases = new Map<string, SpatialSurface>()

/** Completed Blender regions; no procedural geometry or fallback construction. */
export function throwPillow(options: AssetAppearance = {}) {
  const scale = options.scale ?? ([1, 1, 1] as Vec)

  return blenderUpholstery('throw-pillow').map((source) => {
    const { part, preset } = regionAppearance(source, options)

    if (preset && part.id === 'body') {
      const key = [part.color, ...scale].join(',')
      let surface = atlases.get(key)

      if (!surface) {
        surface = materialAtlas(
          source.mesh,
          (p, n) =>
            weaveAlbedo(p, n.map((v, i) => v / scale[i]) as Vec, part.color),
          part.color,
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

      append(mesh, source.mesh, [0, 0, 0], [0, 0, 0], scale)
      part.mesh = mesh
      if (source.distant) {
        const distant = emptyMesh()

        append(distant, source.distant.mesh, [0, 0, 0], [0, 0, 0], scale)
        part.distant = {
          mesh: distant,
          maxError: source.distant.maxError * Math.max(...scale)
        }
      }
    }

    return part
  })
}

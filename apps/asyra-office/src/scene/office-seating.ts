import { meshBounds } from './room-furnishing-helpers'
import { teaTable } from '../assets/furnishings'
import { catalogAsset } from '../assets/catalog'
import type { Vec } from '../assets/geometry'
import type { OfficeComposer } from './office-interior'
import { OFFICE_FLOORS } from './office-layout'
import seating from './reference/office-seating.json'
import lounge from '../../../../assets/asyra-office/models/lounge-furnishings/lounge-furnishings-spec.json'

/** Measured whole-unit transforms inside the accepted, unchanged room structure. */
export const OFFICE_SEATING = seating.instances

export function composeOfficeSeating({ add }: Pick<OfficeComposer, 'add'>) {
  const tableTops = new Map<string, number>()
  // One factory invocation per requested asset per composition, shared by its instances.
  const assets = new Map<string, ReturnType<typeof catalogAsset>>()

  for (const item of OFFICE_SEATING) {
    const physicalMaterial = item.asset === 'round-coffee-table'
    const key = physicalMaterial
      ? `${item.asset}-${item.scale.join(',')}`
      : item.asset
    let parts = assets.get(key)

    if (!parts) {
      if (item.asset === 'round-tea-table') {
        parts = teaTable()
      } else {
        parts = catalogAsset(
          item.asset,
          physicalMaterial
            ? {
                scale: item.scale as Vec,
                color: lounge.tableAppearance.color,
                grainColor: lounge.tableAppearance.grainColor,
                regions: Object.fromEntries(
                  ['leg-1', 'leg-2', 'leg-3'].map((id) => [
                    id,
                    { color: lounge.tableAppearance.legColor }
                  ])
                )
              }
            : {}
        )
      }

      assets.set(key, parts)
    }

    tableTops.set(
      item.id,
      OFFICE_FLOORS[item.room as keyof typeof OFFICE_FLOORS] +
        meshBounds(parts)[2][1] * (physicalMaterial ? 1 : item.scale[2])
    )
    add(
      item.id,
      item.asset,
      parts,
      [
        ...item.position,
        OFFICE_FLOORS[item.room as keyof typeof OFFICE_FLOORS]
      ] as Vec,
      item.rotation,
      physicalMaterial ? [1, 1, 1] : (item.scale as Vec)
    )
  }

  return tableTops
}

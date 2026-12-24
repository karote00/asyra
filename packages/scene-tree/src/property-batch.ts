import type { PropsManager } from '@asyra/props-manager'
import type {
  DataTypes,
  ElementPropertyRelation,
  UpdatePropertyChange
} from '@asyra/utils'
import type { ComputedUpdateBatch } from './computed-batch.js'
import type { LocalComputedDataUpdate } from './sceneTree.js'

export interface ProjectionOrder {
  revision: number
  propertyIds: string[]
  owners: string[]
}
type Field = Pick<UpdatePropertyChange, 'id' | 'key' | 'layer' | 'after'>

export const isDirectProjectionField = (change: Pick<Field, 'key' | 'layer'>) =>
  change.layer === undefined &&
  change.key !== 'inheritance' &&
  change.key !== 'sharedSource'

/** Project independent components with a common ordered field layout directly.
 * First establish ownership across the whole input. Shared roots, repeated
 * owners, inherited changes and irregular order require canonical grouping.
 * Only invoke a component's projection function once per admitted field. */
export function prepareComputedUpdates(
  changes: readonly Field[],
  props: PropsManager,
  relationsFor: (id: string) => readonly ElementPropertyRelation[],
  admittedIds?: readonly string[],
  order?: ProjectionOrder,
  revision?: number
): ComputedUpdateBatch | readonly LocalComputedDataUpdate[] | undefined {
  if (!changes.length) {
    return
  }

  const first = changes[0].id
  let second: string | undefined
  let width = 1

  while (width < changes.length) {
    second = changes[width].id
    if (second !== first) {
      break
    }

    width++
  }

  // One source has no inter-owner layout to bind. Use the existing direct
  // projector, including its handling of shared roots and repeated keys.
  if (width === changes.length || changes.length % width) {
    return
  }

  const keys = changes.slice(0, width).map((change) => change.key)

  if (new Set(keys).size !== width) {
    return
  }

  const n = changes.length / width
  const elementIds: string[] = []
  const propertyIds: string[] = []
  const known =
    order?.revision === revision && order?.propertyIds.length === n
      ? order
      : undefined
  const inverse = known && known.propertyIds[0] !== first

  let owners: Set<string> | undefined
  let reverse = false
  const sources: ReturnType<PropsManager['requireProjectionSource']>[] = []

  for (let i = 0; i < n; i++) {
    let propertyId = first

    if (i !== 0) {
      propertyId =
        i === 1 && second !== undefined ? second : changes[i * width].id
    }

    for (let j = 0; j < width; j++) {
      const change = changes[i * width + j]

      if (
        (i && j && change.id !== propertyId) ||
        change.key !== keys[j] ||
        !isDirectProjectionField(change)
      ) {
        return
      }
    }

    if (props.hasProjectionOwners(propertyId)) {
      return
    }

    const index = inverse ? n - i - 1 : i
    let id: string

    if (known?.propertyIds[index] === propertyId) {
      id = known.owners[index]
    } else {
      const relations = relationsFor(propertyId)

      if (relations.length !== 1) {
        return
      }

      id = relations[0].ownerElementId
    }

    propertyIds.push(propertyId)
    // An unchanged relation index only proves the owner. Each component,
    // its ancestor links and every projected field remain live checks.
    if (!owners) {
      if (!i) {
        reverse = admittedIds?.[0] !== id
      }

      if (
        admittedIds?.length !== n ||
        admittedIds[reverse ? n - 1 - i : i] !== id
      ) {
        owners = new Set(elementIds)
      }
    }

    if (owners && owners.add(id).size !== i + 1) {
      return
    }

    const source = props.requireProjectionSource(propertyId)

    if (!source.projectValueChange) {
      return
    }

    sources.push(source)
    elementIds.push(id)
  }

  if (order && revision !== undefined) {
    order.revision = revision
    order.owners = elementIds
    order.propertyIds = propertyIds
  }

  const fields = keys.map((key) => ({ key, values: new Float64Array(n) }))
  let general:
    { elementId: string; values: Record<string, DataTypes> }[] | undefined

  const row = (index: number, length: number) => {
    const values: Record<string, DataTypes> = Object.create(null)

    for (let j = 0; j < length; j++) {
      values[keys[j]] = fields[j].values[index]
    }

    return { elementId: elementIds[index], values }
  }

  for (let i = 0; i < n; i++) {
    const source = sources[i]

    if (!source.projectValueChange) {
      throw new Error('Property projection changed during delivery')
    }

    if (general) {
      general.push(row(i, 0))
    }

    for (let j = 0; j < width; j++) {
      const key = keys[j]
      const value = source.projectValueChange(key, changes[i * width + j].after)

      if (!general && typeof value === 'number' && Number.isFinite(value)) {
        fields[j].values[i] = value
      } else {
        // A projector can return an object, omit a field or produce a string.
        // Keep values already computed, never invoke the projector twice.
        if (!general) {
          general = []
          for (let k = 0; k < i; k++) {
            general.push(row(k, width))
          }

          general.push(row(i, j))
        }

        if (value !== undefined) {
          general[i].values[key] = value
        }
      }
    }
  }

  return general ?? { elementIds, fields }
}

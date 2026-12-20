import type { PropsManager } from '@asyra/props-manager'
import type {
  ElementPropertyRelation,
  UpdatePropertyChange
} from '@asyra/utils'
import type { ComputedUpdateBatch } from './computed-batch.js'
import type { LocalComputedDataUpdate } from './sceneTree.js'

type Field = Pick<UpdatePropertyChange, 'id' | 'key' | 'layer' | 'after'>

export const isDirectProjectionField = (change: Pick<Field, 'key' | 'layer'>) =>
  change.layer === undefined &&
  change.key !== 'inheritance' &&
  change.key !== 'sharedSource'

/** Project a homogeneous sequence of independent, adjacent pairs directly.
 * First establish ownership across the whole input. Shared roots, repeated
 * owners, inherited changes and irregular order require canonical grouping.
 * Only invoke a component's projection function once per admitted field. */
export function prepareComputedUpdates(
  changes: readonly Field[],
  props: PropsManager,
  relationsFor: (id: string) => readonly ElementPropertyRelation[],
  admittedIds?: readonly string[]
): ComputedUpdateBatch | readonly LocalComputedDataUpdate[] | undefined {
  if (changes.length < 4 || changes.length % 2) {
    return
  }

  const a = changes[0].key,
    b = changes[1].key

  if (a === b) {
    return
  }

  const n = changes.length / 2
  const elementIds: string[] = []
  let owners: Set<string> | undefined
  let reverse = false
  const sources: ReturnType<PropsManager['requireProjectionSource']>[] = []

  for (let i = 0; i < n; i++) {
    const left = changes[2 * i],
      right = changes[2 * i + 1]

    if (
      left.key !== a ||
      right.key !== b ||
      !isDirectProjectionField(left) ||
      !isDirectProjectionField(right) ||
      typeof left.after !== 'number' ||
      typeof right.after !== 'number'
    ) {
      return
    }

    const propertyId = left.id

    if (propertyId !== right.id || props.hasProjectionOwners(propertyId)) {
      return
    }

    const relations = relationsFor(propertyId)

    if (relations.length !== 1) {
      return
    }

    const id = relations[0].ownerElementId

    // A prepared order proves only uniqueness. Resolve every live relation,
    // source and field again. A changed suffix must include the entire prefix.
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

  const first = new Float64Array(n),
    second = new Float64Array(n)
  let general: LocalComputedDataUpdate[] | undefined

  for (let i = 0; i < n; i++) {
    const source = sources[i]

    if (!source.projectValueChange) {
      throw new Error('Property projection changed during delivery')
    }

    const x = source.projectValueChange(a, changes[2 * i].after)
    const y = source.projectValueChange(b, changes[2 * i + 1].after)

    if (
      !general &&
      typeof x === 'number' &&
      typeof y === 'number' &&
      Number.isFinite(x) &&
      Number.isFinite(y)
    ) {
      first[i] = x
      second[i] = y
    } else {
      general ??= elementIds.slice(0, i).map((elementId, j) => ({
        elementId,
        values: { [a]: first[j], [b]: second[j] }
      }))
      general.push({
        elementId: elementIds[i],
        values: {
          ...(x === undefined ? {} : { [a]: x }),
          ...(y === undefined ? {} : { [b]: y })
        }
      })
    }
  }

  return (
    general ?? {
      elementIds,
      fields: [
        { key: a, values: first },
        { key: b, values: second }
      ]
    }
  )
}

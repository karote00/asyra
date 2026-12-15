import {
  EntityTypes,
  setOwnEnumerableValue as assign,
  type DataTypes,
  type SceneTreeDataOwner
} from '@asyra/utils'

interface FieldChange {
  owner: SceneTreeDataOwner
  key: string
  before: DataTypes
  after: DataTypes
}
interface RetainedFields {
  rawDataSnapshot: Record<string, unknown>
  computedDataSnapshot: Record<string, DataTypes>
  renderDataSnapshot: object
}

const own = (record: object, key: string) =>
  Object.prototype.hasOwnProperty.call(record, key)

const assignRetained = (record: object, key: string, value: unknown) => {
  if (own(record, key)) {
    ;(record as Record<string, unknown>)[key] = value
  } else {
    assign(record, key, value)
  }
}

/** Admit ordered field evidence, then assign only its keys into retained Render state. */
export function applyComputedFieldChanges(
  elementId: string,
  entry: RetainedFields,
  changes: readonly FieldChange[],
  equal: (a: unknown, b: unknown) => boolean,
  distinctKeys = false
): { effectiveChanges: readonly Omit<FieldChange, 'owner'>[] } | null {
  const raw = entry.rawDataSnapshot,
    computed = entry.computedDataSnapshot

  if (changes.length === 1) {
    const change = changes[0]
    const { owner, key, before, after } = change

    if (owner !== 'raw' && owner !== 'computed') {
      return null
    }

    const source = owner === 'raw' ? raw : computed

    if (!own(source, key) || !equal(source[key], before)) {
      return null
    }

    const hasComputed = own(computed, key)
    const effectiveBefore = hasComputed ? computed[key] : raw[key]
    const effectiveAfter =
      owner === 'computed' || !hasComputed ? after : effectiveBefore
    let id = own(computed, 'id') ? computed.id : raw.id
    let type = own(computed, 'type') ? computed.type : raw.type

    if (key === 'id') {
      id = effectiveAfter
    } else if (key === 'type') {
      type = effectiveAfter
    }

    if (
      id !== elementId ||
      typeof type !== 'string' ||
      !type.length ||
      type === EntityTypes.WORKSPACE
    ) {
      return null
    }

    const effectiveChanges = equal(effectiveBefore, effectiveAfter)
      ? []
      : [
          effectiveBefore === before && effectiveAfter === after
            ? change
            : {
                key,
                before: effectiveBefore as DataTypes,
                after: effectiveAfter as DataTypes
              }
        ]

    assignRetained(source, key, after)
    if (owner === 'computed' || !hasComputed) {
      assignRetained(entry.renderDataSnapshot, key, after)
    }

    return { effectiveChanges }
  }

  // Small distinct computed groups already contain the effective values.
  // Keep the general staging path for ordered repeats, shadows and no-ops.
  // Bound the pairwise uniqueness check even for arbitrary producer input.
  if (changes.length > 1 && changes.length <= 8) {
    const id = own(computed, 'id') ? computed.id : raw.id
    const type = own(computed, 'type') ? computed.type : raw.type
    let direct =
      id === elementId &&
      typeof type === 'string' &&
      type.length > 0 &&
      type !== EntityTypes.WORKSPACE

    for (let i = 0; direct && i < changes.length; i++) {
      const { owner, key, before, after } = changes[i]

      if (
        owner !== 'computed' ||
        key === 'id' ||
        key === 'type' ||
        !own(computed, key) ||
        !Object.is(computed[key], before) ||
        equal(before, after)
      ) {
        direct = false
        break
      }

      if (distinctKeys) {
        continue
      }

      for (let j = 0; j < i; j++) {
        if (changes[j].key === key) {
          direct = false
          break
        }
      }
    }

    if (direct) {
      for (const { key, after } of changes) {
        computed[key] = after
        assignRetained(entry.renderDataSnapshot, key, after)
      }

      return { effectiveChanges: changes }
    }
  }

  const pendingRaw: Record<string, DataTypes> = Object.create(null)
  const pendingComputed: Record<string, DataTypes> = Object.create(null)
  const effectiveChanges: Omit<FieldChange, 'owner'>[] = []

  const effective = (key: string): unknown => {
    if (own(pendingComputed, key)) {
      return pendingComputed[key]
    }

    if (own(computed, key)) {
      return computed[key]
    }

    if (own(pendingRaw, key)) {
      return pendingRaw[key]
    }

    return raw[key]
  }

  for (const { owner, key, before, after } of changes) {
    if (owner !== 'raw' && owner !== 'computed') {
      return null
    }

    const source = owner === 'raw' ? raw : computed
    const pending = owner === 'raw' ? pendingRaw : pendingComputed

    if (
      !own(source, key) ||
      !equal(own(pending, key) ? pending[key] : source[key], before)
    ) {
      return null
    }

    const effectiveBefore = effective(key)

    pending[key] = after
    const effectiveAfter = effective(key)

    if (!equal(effectiveBefore, effectiveAfter)) {
      effectiveChanges.push({
        key,
        before: effectiveBefore as DataTypes,
        after: effectiveAfter as DataTypes
      })
    }
  }

  const type = effective('type')

  if (
    effective('id') !== elementId ||
    typeof type !== 'string' ||
    !type.length ||
    type === EntityTypes.WORKSPACE
  ) {
    return null
  }

  // No state changes before every supplied precondition and identity is accepted.
  // Apply in order: returning to the initial value is still a second real change.
  for (const { owner, key, after } of changes) {
    assignRetained(owner === 'raw' ? raw : computed, key, after)
    if (owner === 'computed' || !own(computed, key)) {
      assignRetained(entry.renderDataSnapshot, key, after)
    }
  }

  return { effectiveChanges }
}

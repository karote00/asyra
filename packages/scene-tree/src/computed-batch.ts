import {
  EventTypes,
  publishLocalProjectionEvents,
  type UpdateComputedDataBatchEvent
} from '@asyra/reactive-events'
import {
  EntityTypes,
  SCENE_TREE_ACTIONS,
  type MembershipMap,
  type ElementInstanceTypes,
  type UpdateElementBatchChange,
  type EVENT_OPTIONS
} from '@asyra/utils'
import { applyComputedFields } from './components/element.js'
import { readComputedField } from './components/computed.js'

// Registration is private to the applying owner. The exact arrays carry
// evidence only for this dispatch, including nested dispatch and failure.
type AppliedFields = Readonly<
  Pick<
    PreparedComputedBatch,
    'owner' | 'rows' | 'keys' | 'before' | 'after' | 'order' | 'translation'
  >
>

const active = new WeakMap<object, AppliedFields>()

export function readAppliedFieldBatch(rows: object) {
  return active.get(rows)
}

interface NumericFieldValues {
  readonly key: string
  readonly values: Float64Array
}

/** Ordered absolute numeric samples. Values are consumed synchronously. */
export interface ComputedUpdateBatch {
  readonly elementIds: readonly string[]
  readonly fields: readonly NumericFieldValues[]
}

export const reservedComputedKeys = new Set([
  'id',
  'type',
  'name',
  'parentId',
  'visible',
  'lock'
])

export function validateUpdateBatch({
  elementIds,
  fields
}: ComputedUpdateBatch) {
  if (
    !Array.isArray(elementIds) ||
    !Array.isArray(fields) ||
    !fields.length ||
    fields.some(
      (c) =>
        !c ||
        typeof c.key !== 'string' ||
        !c.key ||
        c.key in Object.prototype ||
        reservedComputedKeys.has(c.key) ||
        !(c.values instanceof Float64Array) ||
        c.values.length !== elementIds.length
    ) ||
    new Set(fields.map((field) => field.key)).size !== fields.length
  ) {
    throw new Error('[SceneTree] Invalid local computed fields')
  }
}

/** One owner, one active order. Admission finishes before the first write.
 * The plan never owns the caller's mutable buffers. */
export class PreparedComputedBatch {
  order: object = {}

  readonly keys: [string, string]

  readonly before: readonly [Float64Array, Float64Array]

  readonly after: readonly [Float64Array, Float64Array]

  readonly rows: UpdateElementBatchChange[] = []

  private readonly events: (UpdateComputedDataBatchEvent & {
    type: typeof EventTypes.UPDATE_COMPUTED_DATA
  })[] = []

  private ids: string[] = []

  get admittedIds(): readonly string[] {
    return this.ids
  }

  private readonly targets: ElementInstanceTypes[] = []

  translation: readonly [number, number] | undefined

  private readonly revision: number

  private busy = false

  constructor(
    readonly owner: symbol,
    private readonly members: MembershipMap<string, ElementInstanceTypes>,
    input: ComputedUpdateBatch
  ) {
    const {
      elementIds,
      fields: [a, b]
    } = input
    const n = elementIds.length

    this.keys = [a.key, b.key]
    this.revision = members.revision
    this.before = [new Float64Array(n), new Float64Array(n)]
    this.after = [new Float64Array(n), new Float64Array(n)]
    const seen = new Set<string>()

    for (const id of elementIds) {
      if (typeof id !== 'string' || !id || seen.has(id)) {
        throw new Error(
          '[SceneTree] Local computed values require unique active element batches'
        )
      }

      seen.add(id)
      const target = members.get(id)

      if (!target || target.get('type') === EntityTypes.WORKSPACE) {
        throw new Error(
          `[SceneTree] Local computed values require active element "${id}"`
        )
      }

      this.targets.push(target)
      this.ids.push(id)
    }
  }

  reuse(
    members: MembershipMap<string, ElementInstanceTypes>,
    { elementIds, fields }: ComputedUpdateBatch
  ) {
    if (
      this.busy ||
      members !== this.members ||
      this.revision !== members.revision ||
      this.ids.length !== elementIds.length
    ) {
      return false
    }

    const swap =
      this.keys[0] === fields[1].key && this.keys[1] === fields[0].key

    if (
      !swap &&
      (this.keys[0] !== fields[0].key || this.keys[1] !== fields[1].key)
    ) {
      return false
    }

    const last = this.ids.length - 1
    const reverse = this.ids[0] !== elementIds[0]

    for (let i = 0; i <= last; i++) {
      if (elementIds[i] !== this.ids[reverse ? last - i : i]) {
        return false
      }
    }

    // Replay commonly traverses both owners and fields in reverse. Keep the
    // validated bindings but retire the old order before a consumer sees it.
    if (reverse || swap) {
      this.order = {}
    }

    if (reverse) {
      this.ids = this.ids.slice().reverse()
      this.targets.reverse()
      this.rows.reverse()
      this.events.reverse()
    }

    if (swap) {
      this.keys.reverse()
      for (const row of this.rows) {
        row.changes.reverse()
      }
    }

    return true
  }

  apply(
    input: ComputedUpdateBatch,
    current: () => boolean,
    options?: EVENT_OPTIONS
  ) {
    // A custom getter may enter SceneTree again before admission finishes.
    // The nested sample must never reorder the active writer's bindings.
    this.busy = true
    try {
      return this.applySample(input, current, options)
    } finally {
      this.busy = false
    }
  }

  private applySample(
    { fields }: ComputedUpdateBatch,
    current: () => boolean,
    options?: EVENT_OPTIONS
  ) {
    const [a, b] = this.keys
    const [oldA, oldB] = this.before,
      [newA, newB] = this.after
    let da = 0,
      db = 0,
      rigid = true,
      unchanged = false
    const n = this.ids.length

    for (let i = 0; i < n; i++) {
      const target = this.targets[i],
        source = target.computed
      const x = fields[0].values[i],
        y = fields[1].values[i]
      const x0 = readComputedField(source, a),
        y0 = readComputedField(source, b)

      if (
        typeof x0 !== 'number' ||
        typeof y0 !== 'number' ||
        !Number.isFinite(x0) ||
        !Number.isFinite(y0) ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      ) {
        return false
      }

      if (i === 0) {
        unchanged = x0 === x && y0 === y
      }

      if (unchanged) {
        if (x0 !== x || y0 !== y) {
          return false
        }

        continue
      }

      if (x0 === x || y0 === y) {
        return false
      }

      oldA[i] = x0
      oldB[i] = y0
      newA[i] = x
      newB[i] = y
      if (i === 0) {
        da = x - x0
        db = y - y0
      } else if (rigid && (da !== x - x0 || db !== y - y0)) {
        rigid = false
      }
    }

    if (!current() || this.revision !== this.members.revision) {
      return false
    }

    if (unchanged) {
      return true
    }

    // Only an admitted, changed sample needs event storage. Seed it with the
    // actual fields, then retain each row for subsequent synchronous dispatch.
    const initialize = !this.rows.length

    if (initialize) {
      for (let i = 0; i < n; i++) {
        const row: UpdateElementBatchChange = {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
          eventName: EventTypes.UPDATE_COMPUTED_DATA,
          id: this.ids[i],
          changes: [
            { owner: 'computed', key: a, before: oldA[i], after: newA[i] },
            { owner: 'computed', key: b, before: oldB[i], after: newB[i] }
          ]
        }

        this.rows.push(row)
        this.events.push({
          projectionOwner: this.owner,
          type: EventTypes.UPDATE_COMPUTED_DATA,
          payload: row
        })
      }
    }

    this.translation = rigid ? [da, db] : undefined
    try {
      for (let i = 0; i < n; i++) {
        const target = this.targets[i]
        const changes = this.rows[i].changes

        if (!initialize) {
          changes[0].before = oldA[i]
          changes[1].before = oldB[i]
          changes[0].after = newA[i]
          changes[1].after = newB[i]
        }

        if (options) {
          this.events[i].options = options
        }

        applyComputedFields(target, changes, options)
      }

      this.deliver()

      return true
    } finally {
      if (options) {
        for (const event of this.events) {
          delete event.options
        }
      }
    }
  }

  private deliver() {
    const { events, rows } = this
    let saved: UpdateComputedDataBatchEvent[] | undefined

    const retain = () =>
      (saved ??= events.map((event) => ({
        ...event,
        payload: {
          ...event.payload,
          changes: event.payload.changes.map((field) => ({ ...field }))
        }
      })))

    const { owner, order, before, after, keys, translation } = this
    const view = { owner, order, before, after, keys, translation, rows }

    active.set(events, view)
    active.set(rows, view)
    try {
      publishLocalProjectionEvents(events, retain)
    } finally {
      active.delete(events)
      active.delete(rows)
    }
  }
}

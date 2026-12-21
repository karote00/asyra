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
import { applyComputedSample } from './components/element.js'
import Computed, { readComputedField } from './components/computed.js'

// Registration is private to the applying owner. The exact arrays carry
// evidence only for this dispatch, including nested dispatch and failure.
type AppliedFields = Readonly<
  Pick<
    PreparedComputedBatch,
    | 'owner'
    | 'rows'
    | 'keys'
    | 'before'
    | 'after'
    | 'order'
    | 'inverseOrder'
    | 'translation'
  > & {
    sample: object
    prior: readonly (object | undefined)[]
  }
>

const active = new WeakMap<object, AppliedFields>()

export function readAppliedFieldBatch(rows: object) {
  return active.get(rows)
}

interface AcceptedField {
  values: Float64Array
  sample: object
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

  inverseOrder: object = {}

  keys: readonly string[] = []

  before: Float64Array[] = []

  after: Float64Array[] = []

  readonly rows: UpdateElementBatchChange[] = []

  private readonly events: (UpdateComputedDataBatchEvent & {
    type: typeof EventTypes.UPDATE_COMPUTED_DATA
  })[] = []

  private ids: string[] = []

  get admittedIds(): readonly string[] {
    return this.ids
  }

  private readonly indexOf = new Map<string, number>()

  private readonly targets: ElementInstanceTypes[] = []

  translation: readonly number[] | undefined

  private readonly revision: number

  private busy = false

  private readonly membership = {}

  private previous?: Map<string, AcceptedField>

  private reversed = false

  private sampleBefore: Float64Array[] = []

  private sampleAfter: Float64Array[] = []

  private prepareEvents() {
    const n = this.ids.length

    // One descriptor for the sequence. Keep changes enumerable for
    // ordinary object spread and durable observer copies.
    const read = (id: string): UpdateElementBatchChange['changes'] => {
      const index = this.indexOf.get(id)

      if (index === undefined) {
        throw new Error('Unknown computed batch member')
      }

      const i = this.reversed ? n - 1 - index : index

      return this.keys.map((key, j) => ({
        owner: 'computed',
        key,
        before: this.sampleBefore[j][i],
        after: this.sampleAfter[j][i]
      }))
    }

    const descriptor = {
      enumerable: true,

      get(this: UpdateElementBatchChange) {
        return read(this.id)
      }
    }

    for (let index = 0; index < n; index++) {
      const row = Object.defineProperty(
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
          eventName: EventTypes.UPDATE_COMPUTED_DATA,
          id: this.ids[index]
        },
        'changes',
        descriptor
      ) as UpdateElementBatchChange

      this.rows.push(row)
      this.events.push({
        projectionOwner: this.owner,
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: row
      })
    }
  }

  constructor(
    readonly owner: symbol,
    private readonly members: MembershipMap<string, ElementInstanceTypes>,
    input: ComputedUpdateBatch
  ) {
    const { elementIds } = input

    this.revision = members.revision
    const seen = this.indexOf

    for (const id of elementIds) {
      if (typeof id !== 'string' || !id || seen.has(id)) {
        throw new Error(
          '[SceneTree] Local computed values require unique active element batches'
        )
      }

      seen.set(id, this.ids.length)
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
    { elementIds }: ComputedUpdateBatch
  ) {
    if (
      this.busy ||
      members !== this.members ||
      this.revision !== members.revision ||
      this.ids.length !== elementIds.length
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
    if (reverse) {
      const inverse = this.inverseOrder

      this.inverseOrder = this.order
      this.order = inverse
      if (this.previous) {
        for (const { values } of this.previous.values()) {
          values.reverse()
        }
      }

      this.reversed = !this.reversed
      this.ids = this.ids.slice().reverse()
      this.targets.reverse()
      this.rows.reverse()
      this.events.reverse()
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
    const n = this.ids.length
    const width = fields.length
    const before = this.before,
      after = this.after

    while (before.length < width) {
      before.push(new Float64Array(n))
      after.push(new Float64Array(n))
    }

    const changed: number[] = []
    const offsets: number[] = []
    let uniform = true
    const target = this.targets
    const keysIn = fields.map((f) => f.key)
    const samples = fields.map((f) => f.values)
    const previous = this.previous
    // Bindings outlive a particular set of keys. Check their live owners
    // before reading a prior absolute field. Custom getters always run.
    let proven = !!previous

    if (previous) {
      for (let i = 0; i < n; i++) {
        const source = target[i].computed

        if (!(
          source instanceof Computed &&
          source.ownsSample(this.membership, this.reversed ? n - 1 - i : i)
        )) {
          proven = false
          break
        }
      }
    }

    const retained =
      proven && previous ? previous : new Map<string, AcceptedField>()
    const missing = keysIn.flatMap((key, j) => (retained.has(key) ? [] : [j]))

    // Read in occurrence order when a getter could be observable.
    if (missing.length) {
      for (let i = 0; i < n; i++) {
        const source = target[i].computed

        for (const j of missing) {
          const old = readComputedField(source, keysIn[j])

          if (typeof old !== 'number' || !Number.isFinite(old)) {
            return false
          }

          before[j][i] = old
        }
      }
    }

    for (let j = 0; j < width; j++) {
      const prior = retained.get(keysIn[j])
      const base = before[j],
        values = after[j]

      if (prior) {
        base.set(prior.values)
      }

      values.set(samples[j])
      const differs = values[0] !== base[0],
        delta = values[0] - base[0]

      if (differs) {
        changed.push(j)
      }

      offsets[j] = delta
      for (let i = 0; i < n; i++) {
        const value = values[i]

        if (!Number.isFinite(value)) {
          throw new Error('[SceneTree] Expected finite local computed samples')
        }

        if ((value !== base[i]) !== differs) {
          return false
        }

        if (value - base[i] !== delta) {
          uniform = false
        }
      }
    }

    if (!current() || this.revision !== this.members.revision) {
      return false
    }

    if (!changed.length) {
      return true
    }

    const keys = changed.map((j) => fields[j].key)

    this.keys = Object.freeze(keys.slice())
    const activeBefore = (this.sampleBefore = changed.map((j) => before[j]))
    const activeAfter = (this.sampleAfter = changed.map((j) => after[j]))

    try {
      if (!this.rows.length) {
        this.prepareEvents()
      }

      // The original index identifies the member across both orders. The token
      // must not retain rows, other elements, or the batch through its getter.
      let reusable = true

      this.previous = undefined
      for (let i = 0; i < n; i++) {
        if (options) {
          this.events[i].options = options
        }

        if (
          !applyComputedSample(
            target[i],
            keys,
            activeAfter,
            i,
            this.membership,
            this.reversed ? n - 1 - i : i,
            options
          )
        ) {
          reusable = false
        }
      }

      // An opaque identity per accepted sample allows a recipient to prove
      // its own continuity independently for each field, including reversals.
      const sample = {}
      const prior = keys.map((key) => retained.get(key)?.sample)

      for (let j = 0; j < keys.length; j++) {
        const key = keys[j]
        const output = retained.get(key)?.values ?? new Float64Array(n)

        output.set(activeAfter[j])
        retained.set(key, { values: output, sample })
      }

      if (reusable) {
        this.previous = retained
      }

      this.translation = uniform ? changed.map((j) => offsets[j]) : undefined
      this.deliver(activeBefore, activeAfter, sample, prior)

      return true
    } catch (error) {
      this.rows.length = this.events.length = 0
      throw error
    } finally {
      if (options) {
        for (const event of this.events) {
          delete event.options
        }
      }
    }
  }

  private deliver(
    before: Float64Array[],
    after: Float64Array[],
    sample: object,
    prior: readonly (object | undefined)[]
  ) {
    const { events, rows } = this
    let saved: UpdateComputedDataBatchEvent[] | undefined

    const retain = () =>
      (saved ??= events.map((event) => ({
        ...event,
        payload: { ...event.payload }
      })))

    const { owner, order, keys, translation } = this
    const view = {
      owner,
      order,
      inverseOrder: this.inverseOrder,
      before,
      after,
      keys: [...keys],
      sample,
      prior,
      translation,
      rows
    }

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

import type {
  MeshCoordinateRow,
  RenderEngineObjectHandle
} from '@asyra/render-engine'
import type { MeshBatches } from './mesh-batches.js'

type Handle = RenderEngineObjectHandle
type Binding = NonNullable<ReturnType<MeshBatches['bindCoordinates']>>
const axes = ['x', 'y', 'z']

/** Own no native state. Reuse a verified slot order only while each handle
 * and its placement still agree. Row callers must pass full value validation. */
export class MeshCoordinateBindings {
  private readonly plans = new WeakMap<
    readonly Handle[],
    { order: readonly Handle[]; write: Binding }
  >()

  apply(
    batches: MeshBatches,
    handles: readonly Handle[],
    rows: readonly MeshCoordinateRow[],
    eligible: (handle: Handle) => boolean,
    values?: readonly Float64Array[]
  ) {
    const keys = rows[0]?.changes.map((field) => field.key)

    if (
      !keys?.length ||
      handles.length !== rows.length ||
      new Set(keys).size !== keys.length
    ) {
      return false
    }

    const dimensions = keys.map((key) => axes.indexOf(key))

    if (dimensions.some((axis) => axis < 0)) {
      return false
    }

    if (
      values &&
      (values.length !== keys.length ||
        values.some((field) => field.length !== rows.length))
    ) {
      return false
    }

    const samples = values ?? keys.map(() => new Float64Array(rows.length))
    let plan = this.plans.get(handles)

    if (plan && handles.length !== plan.order.length) {
      plan = undefined
    }

    if (
      plan &&
      plan.order !== handles &&
      plan.order.some((handle, i) => handle !== handles[i])
    ) {
      plan = undefined
    }

    for (let i = 0; i < rows.length; i++) {
      if (values) {
        for (const sample of values) {
          if (!Number.isFinite(sample[i])) {
            throw new Error('Invalid mesh coordinate')
          }
        }

        continue
      }

      const fields = rows[i].changes

      if (fields.length !== keys.length) {
        return false
      }

      for (let j = 0; j < keys.length; j++) {
        if (fields[j].key !== keys[j]) {
          return false
        }

        const value = fields[j].after

        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new Error('Invalid mesh coordinate')
        }

        samples[j][i] = value
      }
    }

    if (plan?.write(dimensions, samples)) {
      return true
    }

    const order = Object.isFrozen(handles)
      ? handles
      : Object.freeze(handles.slice())
    const write = batches.bindCoordinates(order, eligible)

    if (!write) {
      return false
    }

    this.plans.set(handles, { order, write })

    return write(dimensions, samples)
  }
}

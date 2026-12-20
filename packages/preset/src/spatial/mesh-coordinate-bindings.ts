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
    { order: Handle[]; write: Binding }
  >()

  apply(
    batches: MeshBatches,
    handles: readonly Handle[],
    rows: readonly MeshCoordinateRow[],
    eligible: (handle: Handle) => boolean,
    values?: readonly [Float64Array, Float64Array]
  ) {
    if (rows[0]?.changes.length !== 2 || handles.length !== rows.length) {
      return false
    }

    const keyA = rows[0].changes[0].key,
      keyB = rows[0].changes[1].key
    const a = axes.indexOf(keyA),
      b = axes.indexOf(keyB)

    if (a === b || a < 0 || b < 0) {
      return false
    }

    if (
      values &&
      (values[0].length !== rows.length || values[1].length !== rows.length)
    ) {
      return false
    }

    const x = values?.[0] ?? new Float64Array(rows.length)
    const y = values?.[1] ?? new Float64Array(rows.length)
    let plan = this.plans.get(handles)

    if (plan && handles.length !== plan.order.length) {
      plan = undefined
    }

    for (let i = 0; i < rows.length; i++) {
      if (plan && handles[i] !== plan.order[i]) {
        plan = undefined
      }

      if (values) {
        if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) {
          throw new Error('Invalid mesh coordinate')
        }
      } else {
        const fields = rows[i].changes

        if (
          fields.length !== 2 ||
          fields[0].key !== keyA ||
          fields[1].key !== keyB
        ) {
          return false
        }

        const left = fields[0].after,
          right = fields[1].after

        if (
          typeof left !== 'number' ||
          !Number.isFinite(left) ||
          typeof right !== 'number' ||
          !Number.isFinite(right)
        ) {
          throw new Error('Invalid mesh coordinate')
        }

        x[i] = left
        y[i] = right
      }
    }

    if (plan?.write(a, b, x, y)) {
      return true
    }

    if (!handles.every(eligible)) {
      return false
    }

    const write = batches.bindCoordinates(handles)

    if (!write) {
      return false
    }

    this.plans.set(handles, { order: handles.slice(), write })

    return write(a, b, x, y)
  }
}

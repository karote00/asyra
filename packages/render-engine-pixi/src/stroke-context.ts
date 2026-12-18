import type { RenderEngineDrawOperation as Operation } from '@asyra/render-engine'
import type { Graphics, GraphicsContext } from 'pixi.js'

// Pixi removes a listener by scanning the context's subscribers. Bound fan-out
// so replacing a long run of equal paths stays linear in the object count.
const MAX_USERS = 32

interface Lease {
  context: GraphicsContext
  users: number
}

function reusable(ops: readonly Operation[]) {
  const end = ops[ops.length - 1]

  if (
    ops.length < 4 ||
    ops[0].type !== 'clear' ||
    ops[1].type !== 'move-to' ||
    end.type !== 'stroke' ||
    end.paint.resource
  ) {
    return false
  }

  for (let i = 2; i < ops.length - 1; i++) {
    const type = ops[i].type

    if (type !== 'move-to' && type !== 'line-to') {
      return false
    }
  }

  return true
}

function matches(a: readonly Operation[], b: readonly Operation[]): boolean {
  if (a.length !== b.length) {
    return false
  }

  for (let i = 1; i < a.length; i++) {
    const left = a[i],
      right = b[i]

    if (left.type === 'stroke' && right.type === 'stroke') {
      return (
        left.width === right.width &&
        left.join === right.join &&
        left.paint.color === right.paint.color &&
        left.paint.alpha === right.paint.alpha
      )
    }

    if (
      (left.type !== 'move-to' && left.type !== 'line-to') ||
      right.type !== left.type ||
      left.x !== right.x ||
      left.y !== right.y
    ) {
      return false
    }
  }

  return false
}

/** One completed local path per engine. Only clones are shared. A graphic
 * may be edited or destroyed independently, even before the next flush. */
export class StrokeContexts {
  private last?: { graphic: Graphics; operations: Operation[]; lease?: Lease }

  private readonly leases = new WeakMap<Graphics, Lease>()

  reset() {
    this.last = undefined
  }

  reuse(graphic: Graphics, operations: readonly Operation[]): boolean {
    const last = this.last

    if (
      !last ||
      !reusable(operations) ||
      last.graphic.context.batchMode !== graphic.context.batchMode ||
      !matches(last.operations, operations)
    ) {
      return false
    }

    if (last.graphic === graphic) {
      return true
    }

    let lease = last.lease

    if (lease && this.leases.get(graphic) === lease) {
      return true
    }

    if (!lease || lease.users === MAX_USERS) {
      lease = { context: last.graphic.context.clone(), users: 0 }
      last.lease = lease
    }

    this.replace(graphic, lease.context)
    this.leases.set(graphic, lease)
    lease.users++

    return true
  }

  remember(graphic: Graphics, operations: readonly Operation[]) {
    this.last = reusable(operations)
      ? {
          graphic,
          operations: operations.map((op) =>
            op.type === 'stroke' ? { ...op, paint: { ...op.paint } } : { ...op }
          )
        }
      : undefined
  }

  writable(graphic: Graphics) {
    if (this.last?.graphic === graphic) {
      this.reset()
    }

    if (this.leases.has(graphic)) {
      this.replace(graphic, graphic.context.clone())
    }
  }

  dispose(graphic: Graphics) {
    if (this.last?.graphic === graphic) {
      this.reset()
    }

    this.release(graphic, graphic.context)
  }

  private replace(graphic: Graphics, next: GraphicsContext) {
    const previous = graphic.context

    graphic.context = next
    this.release(graphic, previous)
  }

  private release(graphic: Graphics, context: GraphicsContext) {
    const lease = this.leases.get(graphic)

    if (lease) {
      this.leases.delete(graphic)
      if (--lease.users > 0) {
        return
      }

      if (this.last?.lease === lease) {
        this.last.lease = undefined
      }
    }

    context.destroy()
  }
}

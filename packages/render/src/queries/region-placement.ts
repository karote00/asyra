import type { RenderBounds, RenderNode } from '../types/render-object.js'
import { RenderMatrix } from '../types/render-matrix.js'
import type { RegionIndex } from './region-index.js'

type Purpose = 'content' | 'interaction'

// Retain the four independent extrema. Deriving the far edge from a rounded
// width or accumulating movement on a previous edge changes exact contacts.
export function projectLinearBounds(
  { a, b, c, d }: RenderMatrix,
  local: RenderBounds
) {
  const right = local.x + local.width
  const bottom = local.y + local.height

  return {
    left: Math.min(a * local.x, a * right) + Math.min(c * local.y, c * bottom),
    top: Math.min(b * local.x, b * right) + Math.min(d * local.y, d * bottom),
    right: Math.max(a * local.x, a * right) + Math.max(c * local.y, c * bottom),
    bottom: Math.max(b * local.x, b * right) + Math.max(d * local.y, d * bottom)
  }
}

type Extrema = ReturnType<typeof projectLinearBounds>

export function placeBounds(
  edges: Extrema,
  { tx, ty }: RenderMatrix
): RenderBounds {
  const x = edges.left + tx
  const y = edges.top + ty

  return { x, y, width: edges.right + tx - x, height: edges.bottom + ty - y }
}

type Measurement = Extrema & { tx: number; ty: number }

/** Each purpose may have observed a different last placement. */
export class RegionPlacement extends RenderMatrix {
  // Owned only by this workspace query. Public transform snapshots stay detached.
  declare tx: number

  declare ty: number

  interaction?: Measurement

  content?: Measurement

  constructor(matrix: RenderMatrix) {
    super(matrix.a, matrix.b, matrix.c, matrix.d, matrix.tx, matrix.ty)
  }

  translate(parent: RenderMatrix, node: RenderNode) {
    const x = node.x,
      y = node.y
    const tx = parent.a * x + parent.c * y + parent.tx
    const ty = parent.b * x + parent.d * y + parent.ty

    if (this.tx === tx && this.ty === ty) {
      return false
    }

    this.tx = tx
    this.ty = ty

    return true
  }

  move(index: RegionIndex<RenderNode>, node: RenderNode, kind: Purpose) {
    const previous = this[kind]

    if (!previous) {
      return false
    }

    if (previous.tx !== this.tx || previous.ty !== this.ty) {
      index.set(node, placeBounds(previous, this))
      previous.tx = this.tx
      previous.ty = this.ty
    }

    return true
  }

  measure(
    index: RegionIndex<RenderNode>,
    node: RenderNode,
    kind: Purpose,
    local: RenderBounds
  ) {
    const edges = projectLinearBounds(this, local)

    index.set(node, placeBounds(edges, this))
    this[kind] = {
      left: edges.left,
      top: edges.top,
      right: edges.right,
      bottom: edges.bottom,
      tx: this.tx,
      ty: this.ty
    }
  }
}

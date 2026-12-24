import type { RenderEnginePoint } from '@asyra/render-engine'

export class RenderMatrix {
  constructor(
    readonly a = 1,
    readonly b = 0,
    readonly c = 0,
    readonly d = 1,
    readonly tx = 0,
    readonly ty = 0
  ) {}

  clone(): RenderMatrix {
    return new RenderMatrix(this.a, this.b, this.c, this.d, this.tx, this.ty)
  }

  apply(point: RenderEnginePoint): RenderEnginePoint {
    return {
      x: this.a * point.x + this.c * point.y + this.tx,
      y: this.b * point.x + this.d * point.y + this.ty
    }
  }

  applyInverse(point: RenderEnginePoint): RenderEnginePoint {
    const determinant = this.a * this.d - this.b * this.c

    if (Math.abs(determinant) <= Number.EPSILON) {
      return { x: 0, y: 0 }
    }

    const x = point.x - this.tx
    const y = point.y - this.ty

    return {
      x: (this.d * x - this.c * y) / determinant,
      y: (-this.b * x + this.a * y) / determinant
    }
  }
}

export const multiplyMatrices = (parent: RenderMatrix, local: RenderMatrix) =>
  new RenderMatrix(
    parent.a * local.a + parent.c * local.b,
    parent.b * local.a + parent.d * local.b,
    parent.a * local.c + parent.c * local.d,
    parent.b * local.c + parent.d * local.d,
    parent.a * local.tx + parent.c * local.ty + parent.tx,
    parent.b * local.tx + parent.d * local.ty + parent.ty
  )

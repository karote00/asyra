import { type Container, type Matrix, Text } from 'pixi.js'

/** A screen pixel must be covered along the most stretched axis, including skew. */
function stretch(a: number, b: number, c: number, d: number) {
  const first = a * a + b * b,
    second = c * c + d * d

  return Math.sqrt(
    (first + second + Math.hypot(first - second, 2 * (a * c + b * d))) / 2
  )
}

function applyDensity(text: Text, density: number): void {
  const width = Math.max(1, text.width),
    height = Math.max(1, text.height)
  const resolution = Math.min(
    4,
    density,
    4096 / Math.max(width, height),
    Math.sqrt((4 * 1024 * 1024) / (width * height))
  )

  if (
    Number.isFinite(resolution) &&
    resolution > 0 &&
    text.resolution !== resolution
  ) {
    text.resolution = resolution
  }
}

interface Screen {
  width: number
  height: number
}

// This controls only extra raster density. Never change visibility, layout,
// hit testing, or the local-space extraction used by snapshots.
function intersects(text: Text, transform: Matrix, screen: Screen) {
  const { x, y, width, height } = text.getLocalBounds()
  const { a, b, c, d, tx, ty } = transform
  const centerX = x + width / 2,
    centerY = y + height / 2
  const px = a * centerX + c * centerY + tx
  const py = b * centerX + d * centerY + ty
  const rx = (Math.abs(a * width) + Math.abs(c * height)) / 2
  const ry = (Math.abs(b * width) + Math.abs(d * height)) / 2

  return (
    px + rx >= 0 &&
    py + ry >= 0 &&
    px - rx <= screen.width &&
    py - ry <= screen.height
  )
}

export class TextResolution {
  private readonly upgrades = new Map<Text, number>()

  private moved = false

  placement() {
    if (this.upgrades.size) {
      this.moved = true
    }
  }

  private readonly densities = new Map<Text, number>()

  private dirty = false

  private scaleOwner?: Container

  private upperScale = 0

  private lowerScale = 0

  track(text: Text) {
    const density = this.densities.get(text)

    if (!this.dirty && density) {
      // Editing the glyphs can change the texture budget, not the transform.
      applyDensity(text, density)

      return
    }

    this.densities.set(text, 0)
    this.invalidate()
  }

  release(text: Text) {
    this.upgrades.delete(text)
    this.densities.delete(text)
    // Removing a label can only widen the interval. Its old limits remain safe.
    if (!this.densities.size) {
      this.invalidate()
    }
  }

  invalidate() {
    this.dirty = true
    this.scaleOwner = undefined
  }

  transform(
    object: Container,
    previousX: number,
    previousY: number,
    linearChange = false
  ) {
    this.placement()
    const { x, y } = object.scale

    if (
      linearChange ||
      x !== y ||
      previousX !== previousY ||
      !(x > 0) ||
      !(previousX > 0)
    ) {
      this.invalidate()

      return
    }

    // Scaling one ancestor uniformly multiplies each affected density by
    // the same ratio. Use the intersection over all labels (conservative
    // for unrelated subtrees). Any other change discards this interval.
    if (
      !this.dirty &&
      this.scaleOwner === object &&
      x > this.lowerScale &&
      x <= this.upperScale
    ) {
      return
    }

    this.scaleOwner = object
    this.dirty = true
  }

  flush(pixelRatio: number, screen: Screen) {
    if (!this.dirty) {
      if (this.moved) {
        for (const [text, density] of this.upgrades) {
          if (intersects(text, text.getGlobalTransform(), screen)) {
            applyDensity(text, density)
            this.densities.set(text, density)
            this.upgrades.delete(text)
          }
        }

        this.moved = false
      }

      return
    }

    this.upgrades.clear()
    this.moved = false
    this.dirty = false
    const base = this.scaleOwner?.scale.x ?? 1

    this.upperScale = Infinity
    this.lowerScale = 0
    for (const [text, previous] of this.densities) {
      const matrix = text.getGlobalTransform()
      const { a, b, c, d } = matrix
      const requested = pixelRatio * stretch(a, b, c, d)

      if (!(requested > 0) || !Number.isFinite(requested)) {
        this.upperScale = 0
        continue
      }

      // Keep a natural-size raster for overviews. Above natural size, round
      // up as before. Snapshot resolution and texture limits are independent.
      const step = 2 ** (Math.floor(Math.log2(Math.max(1, requested))) - 2)
      const density = Math.max(1, Math.ceil(requested / step) * step)

      if (previous !== density) {
        if (
          density > 1 &&
          density > previous &&
          !intersects(text, matrix, screen)
        ) {
          this.upgrades.set(text, density)
          if (!previous) {
            applyDensity(text, 1)
            this.densities.set(text, 1)
          }
        } else {
          applyDensity(text, density)
          this.densities.set(text, density)
        }
      }

      const previousStep = density === 4 * step ? step / 2 : step

      this.upperScale = Math.min(this.upperScale, base * (density / requested))
      if (density > 1) {
        this.lowerScale = Math.max(
          this.lowerScale,
          base * ((density - previousStep) / requested)
        )
      }
    }
  }

  capture<T>(target: Container, density: number, capture: () => T): T {
    // Extraction renders in the target's local space. Compose only descendants'
    // linear transforms, so screen zoom and target placement cannot affect density.
    const restore: { text: Text; resolution: number }[] = []
    const pending = [{ object: target, a: 1, b: 0, c: 0, d: 1 }]

    try {
      while (pending.length) {
        const next = pending.pop()

        if (!next) {
          break
        }

        const { object, a, b, c, d } = next

        if (object instanceof Text && this.densities.has(object)) {
          restore.push({ text: object, resolution: object.resolution })
          applyDensity(object, density * stretch(a, b, c, d))
        }

        for (const child of object.children) {
          child.updateLocalTransform()
          const local = child.localTransform

          pending.push({
            object: child,
            a: a * local.a + c * local.b,
            b: b * local.a + d * local.b,
            c: a * local.c + c * local.d,
            d: b * local.c + d * local.d
          })
        }
      }

      return capture()
    } finally {
      for (const { text, resolution } of restore) {
        if (text.resolution !== resolution) {
          text.resolution = resolution
        }
      }
    }
  }
}

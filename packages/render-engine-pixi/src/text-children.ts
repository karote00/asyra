import { AlphaMask, Graphics, Text } from 'pixi.js'
import type { RenderEngineTextOperation } from '@asyra/render-engine'
import { createTextLayoutStyle } from './text-layout.js'
import { TextResolution } from './text-resolution.js'

interface Label {
  text: Text
  operation: RenderEngineTextOperation
  paint?: Graphics
  mask?: AlphaMask
}

function removePaint(graphics: Graphics, label: Label) {
  if (label.paint && label.mask) {
    label.paint.removeEffect(label.mask)
    label.mask.destroy()
    graphics.removeChild(label.paint)
    label.paint.destroy()
    label.paint = undefined
    label.mask = undefined
  }
}

// The engine receives complete draw lists. Placement and the paint behind
// an alpha mask are independent of the glyph texture.
function sameStyle(a: RenderEngineTextOperation, b: RenderEngineTextOperation) {
  return (
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    a.fontStyle === b.fontStyle &&
    a.fontWeight === b.fontWeight &&
    a.lineHeight === b.lineHeight &&
    a.letterSpacing === b.letterSpacing &&
    a.align === b.align &&
    (a.wordWrap !== false) === (b.wordWrap !== false) &&
    (a.wordWrap === false || a.width === b.width) &&
    (a.paint.resource
      ? !!b.paint.resource
      : !b.paint.resource &&
        a.paint.color === b.paint.color &&
        a.paint.alpha === b.paint.alpha)
  )
}

export class TextChildren {
  private readonly labels = new WeakMap<Graphics, Label[]>()

  readonly resolution = new TextResolution()

  count(graphics: Graphics) {
    return this.labels.get(graphics)?.length ?? 0
  }

  draw(
    graphics: Graphics,
    index: number,
    op: RenderEngineTextOperation,
    fill: unknown
  ) {
    const labels = this.labels.get(graphics) ?? []
    let label = labels[index]
    const styleChanged = !label || !sameStyle(label.operation, op)
    const style = styleChanged
      ? {
          ...createTextLayoutStyle({
            ...op,
            width: op.wordWrap === false ? undefined : op.width
          }),
          align: op.align,
          fill: op.paint.resource ? '#ffffff' : (fill as never)
        }
      : undefined

    if (!label) {
      label = {
        text: new Text({ text: op.text, style, resolution: 1 }),
        operation: op
      }
      labels.push(label)
      this.labels.set(graphics, labels)
      this.resolution.track(label.text)
    } else {
      const previous = label.operation

      if (
        !style &&
        previous.text === op.text &&
        previous.x === op.x &&
        previous.y === op.y &&
        previous.width === op.width &&
        previous.height === op.height &&
        previous.paint.resource === op.paint.resource
      ) {
        return
      }

      if (style) {
        label.text.style = style
      }

      if (label.operation.text !== op.text) {
        label.text.text = op.text
      }

      if (style || label.operation.text !== op.text) {
        this.resolution.track(label.text)
      }

      label.operation = op
      if (!op.paint.resource) {
        removePaint(graphics, label)
      }
    }

    const { text } = label
    const remaining =
      op.align === 'left' ? 0 : Math.max(0, op.width - text.width)

    text.x = op.x + (op.align === 'center' ? remaining / 2 : remaining)
    text.y = op.y
    this.resolution.placement()
    if (op.paint.resource) {
      const paint = label.paint ?? new Graphics()

      if (label.paint) {
        paint.clear()
      } else {
        graphics.addChild(paint)
      }

      paint.rect(op.x, op.y, op.width, Math.max(op.height, text.height))
      paint.fill(fill as never)
      label.paint = paint
    }

    if (!text.parent) {
      graphics.addChild(text)
    }

    if (label.paint && !label.mask) {
      const mask = new AlphaMask({ mask: text })

      mask.channel = 'alpha'
      label.paint.addEffect(mask)
      label.mask = mask
    }
  }

  trim(graphics: Graphics, keep = 0, replaced = false) {
    const labels = this.labels.get(graphics)

    if (!labels) {
      return
    }

    while (labels.length > keep) {
      const label = labels[labels.length - 1]

      labels.pop()

      removePaint(graphics, label)
      graphics.removeChild(label.text)
      this.resolution.release(label.text)
      label.text.destroy()
    }

    if (!keep) {
      this.labels.delete(graphics)
    } else if (replaced) {
      // A clear redraw places the paint/text pairs after non-owned children.
      // Reorder only if a mask or an unrelated child changed the old order.
      let index = graphics.children.length

      for (let i = labels.length - 1; i >= 0; i--) {
        const { text, paint } = labels[i]

        if (graphics.children[--index] !== text) {
          graphics.setChildIndex(text, index)
        }

        if (paint && graphics.children[--index] !== paint) {
          graphics.setChildIndex(paint, index)
        }
      }
    }
  }
}

import type { OverlayCanvas } from '@asyra/render'
import type { Point } from '../domain/district'
import { point as p } from '../domain/district'
import type { Frame } from '../domain/model'
import type { Inputs, Gesture } from '../runtime/types'
export const ink = {
  teal: 0x56e0ca,
  gold: 0xffbf6c,
  red: 0xfb8269,
  blue: 0x77bcff,
  white: 0xe5f3fa,
  line: 0x314351,
  dark: 0x12202b
}

export class Labels {
  private list = new Map<string, HTMLSpanElement>()

  constructor(private parent: HTMLElement) {}

  at(
    key: string,
    text: string,
    x: number,
    y: number,
    color = '#c1d3e0',
    align = 0.5,
    size = 11,
    badge = false
  ) {
    let item = this.list.get(key)

    if (!item) {
      item = document.createElement('span')
      this.parent.append(item)
      this.list.set(key, item)
    }

    if (text !== item.textContent) {
      item.textContent = text
    }

    item.style.cssText =
      'left:' +
      x +
      'px;top:' +
      y +
      'px;color:' +
      color +
      ';font-size:' +
      size +
      'px;transform:translate(-' +
      align * 100 +
      '%,-50%);' +
      (badge
        ? 'background:#101e2de8;border-radius:4px;padding:3px 6px;font-weight:600;'
        : '')
  }
}
export interface Plot {
  render: (layer: OverlayCanvas, frame: Frame, w: number, h: number) => void
  key: (frame: Frame) => unknown
  draw: (layer: OverlayCanvas, frame: Frame, w: number, h: number) => void
  gesture: (p: Point, f: Frame, w: number, h: number) => Gesture
}
export interface Resources extends Inputs {
  labels: Labels
  host: HTMLElement
  invalidate: () => void
}

export const line = (
  c: OverlayCanvas,
  x: number,
  y: number,
  x1: number,
  y1: number,
  color: number,
  width = 1
) => c.line(p(x, y), p(x1, y1), { color, width })

export function rect(
  c: OverlayCanvas,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
  edge?: number,
  weight = 1
) {
  c.polygon(
    [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)],
    color,
    edge ? { width: weight, color: edge } : undefined
  )
}

export function tap(end: (point: Point) => void) {
  return {
    move: () => undefined,

    end,

    cancel: () => undefined
  }
}

export function grid(
  c: OverlayCanvas,
  width: number,
  height: number,
  columns = 8,
  rows = 4
) {
  for (let i = 1; i < columns; i++) {
    line(
      c,
      (i * width) / columns,
      0,
      (i * width) / columns,
      height,
      ink.line,
      0.7
    )
  }

  for (let i = 1; i < rows; i++) {
    line(c, 0, (i * height) / rows, width, (i * height) / rows, ink.line, 0.7)
  }
}

export const pulse = (f: Frame) => ((f.t + 15) * 0.65) % 1

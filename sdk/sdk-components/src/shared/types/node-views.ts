import type { Point, Release } from './commands.js'

export type Fields = Record<string, string | number | boolean>
export interface NodeViewContext {
  id: string
  fields: Readonly<Fields>
  width: number
  height: number
  update(fields: Fields): void
}
export type Mount<Args extends unknown[]> =
  ((...args: Args) => Release) | ((...args: Args) => void)
export interface NodeView {
  type: string
  render: Mount<[target: HTMLElement, context: NodeViewContext]>
}

export interface Frame extends Point {
  width: number
  height: number
  scale: number
  rotation: number
  type: string
  fields: Fields
  id: string
}
export interface Surface {
  visible(
    width: number,
    height: number,
    types: ReadonlySet<string>
  ): Iterable<Frame>
  update(type: string, id: string, patch: Fields): void
  observe(listener: Release): Release
  viewport(): { position: Point; scale: number }
}

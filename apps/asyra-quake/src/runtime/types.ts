import type { Frame } from '../domain/model'
import type { Point } from '../domain/district'
import type { Selection } from '../domain/routes'
import type { Atlas } from '../render/atlas'
export const panes = [
  'city',
  'orbital',
  'floor',
  'section',
  'response',
  'relay',
  'time'
] as const

export type Pane = (typeof panes)[number]
export type Panel = Exclude<Pane, 'city'>
export interface Size {
  width: number
  height: number
}
export interface View {
  show: (frame: Frame) => void
  resize: (size: Size) => void
  dispose: () => void
}
export type Remote = Pick<View, 'show'> & { dispose: () => Promise<void> }
export interface Commands {
  select: (change: Partial<Selection>) => void
  seek: (time: number) => void
  speed: (value: number) => void
  camera: (op: 'near' | 'far' | 'reset') => void
  mode: (home: boolean) => void
}
export interface Inputs {
  atlas: Atlas
  actions: Commands
  complete: () => void
}
export interface Gesture extends Record<string, unknown> {
  move: (p: Point) => void
  end: (p: Point) => void
  cancel: () => void
}
declare global {
  interface Window {
    mountPane?: (panel: Panel, inputs: Inputs) => Promise<Remote>
  }
}

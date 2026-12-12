export type Release = () => void

export interface Point {
  x: number
  y: number
}
export interface ToolEvent<E> {
  editor: E
  point: Point
  event: PointerEvent
}
export interface Command {
  id: string
  label: string
  shortcut?: string
  icon?: string
}
export interface CustomAction<E> extends Command {
  run(editor: E): void | Promise<void>
}
export interface CustomTool<E> extends Command {
  onActivate?(editor: E): void
  onDeactivate?(editor: E): void
  onPointerDown?(input: ToolEvent<E>): void
  onPointerMove?(input: ToolEvent<E>): void
  onPointerUp?(input: ToolEvent<E>): void
  onCancel?(editor: E): void
}
export interface Keyboard {
  registerShortcut(key: string, handler: () => void | Promise<void>): Release
  unregisterShortcut(key: string): Release
  onShortcut(key: string, handler: () => void): Release
}
export interface Hints {
  set(id: string, value: string | undefined): void
}

export interface InputBindings {
  hints: Hints
  chordKeys(key: string): string[]
  bindToolInput(
    host: HTMLElement,
    canvas: HTMLElement,
    signal: AbortSignal,
    callbacks: {
      active(): boolean
      cancel(): void
      dispatch(event: PointerEvent, x: number, y: number): void
    }
  ): Release
}

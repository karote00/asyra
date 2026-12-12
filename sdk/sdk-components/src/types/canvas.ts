export interface ToolSession<T> {
  tools: T
  destroy(): void | Promise<void>
}

export interface CanvasBinding {
  readonly target: HTMLCanvasElement
  mount<T>(
    setup: (
      target: HTMLCanvasElement
    ) => ToolSession<T> | Promise<ToolSession<T>>
  ): Promise<T>
  destroy(): Promise<void>
}

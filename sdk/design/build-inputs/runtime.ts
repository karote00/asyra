import { start } from './canvas-engine.js'

// The build bundles this factory inside a fresh module scope for each borrowed canvas.
export function createRuntime(bindings: {
  acceptsShortcut(event: KeyboardEvent): boolean
}) {
  return {
    start(
      target: HTMLCanvasElement,
      options: Omit<Parameters<typeof start>[1], 'acceptsShortcut'>
    ) {
      return start(target, {
        ...options,
        acceptsShortcut: bindings.acceptsShortcut
      })
    }
  }
}

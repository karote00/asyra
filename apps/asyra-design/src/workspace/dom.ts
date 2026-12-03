import type { RawInputEvent } from '@asyra/utils'

// Each embedded runtime owns one App, including its viewport coordinate space.
let container: HTMLElement | undefined

export function bindWorkspaceContainer(element: HTMLElement) {
  container = element

  return () => {
    container = undefined
  }
}

export function workspaceRoot() {
  return (container?.getRootNode() ?? document) as Document | ShadowRoot
}

export function workspaceThemeTarget() {
  return container ?? document.documentElement
}

export function workspacePoint(clientX: number, clientY: number) {
  const origin = container?.getBoundingClientRect()

  return { x: clientX - (origin?.left ?? 0), y: clientY - (origin?.top ?? 0) }
}

export function workspacePointer({ pointer }: RawInputEvent) {
  if (!container) {
    return pointer
  }

  const { x, y } = workspacePoint(pointer.clientX, pointer.clientY)

  return { ...pointer, clientX: x, clientY: y }
}

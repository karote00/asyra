import { retire, type Point, type Release } from './commands.js'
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

// The host supplies its own renderer, including its own React major version.
export function renderWithRoot<T>(
  createRoot: (host: HTMLElement) => {
    render(value: T): void
    unmount(): void
  },
  component: (context: NodeViewContext) => T
): NodeView['render'] {
  return (host, context) => {
    const root = createRoot(host)

    try {
      root.render(component(context))
    } catch (error) {
      root.unmount()
      throw error
    }

    return () => root.unmount()
  }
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

export function attachViews(
  root: HTMLElement,
  surface: Surface,
  views: readonly NodeView[]
) {
  const renderers = new Map(views.map((view) => [view.type, view.render]))
  const types = new Set(renderers.keys())
  const mounted = new Map<
    string,
    { element: HTMLElement; key: string; release: Release }
  >()
  const windowRef = root.ownerDocument.defaultView

  if (!windowRef) {
    throw new Error('Detached view')
  }

  const win = windowRef
  let pending = 0

  function remove(id: string) {
    const item = mounted.get(id)

    if (item) {
      mounted.delete(id)
      item.element.remove()
      retire(item.release)
    }
  }

  function draw() {
    pending = 0
    const stale = new Set(mounted.keys())

    for (const node of surface.visible(
      root.clientWidth,
      root.clientHeight,
      types
    )) {
      const { id, type, x, y, width, height, scale, rotation, fields } = node
      const render = renderers.get(type)

      if (!render || Math.min(width, height) * scale < 8) {
        continue
      }

      stale.delete(id)
      const key = JSON.stringify([type, width, height, fields])

      if (mounted.get(id)?.key !== key) {
        remove(id)
        const element = root.ownerDocument.createElement('div')

        element.dataset.nodeView = id
        element.style.cssText =
          'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;overflow:hidden'
        element.style.width = width + 'px'
        element.style.height = height + 'px'
        root.append(element)
        let release: Release | undefined

        try {
          const teardown = render(element, {
            id,
            fields,
            width,
            height,

            update: (patch) => {
              if (!element.isConnected) {
                throw new Error('Node view is retired')
              }

              surface.update(type, id, patch)
            }
          })

          if (typeof teardown === 'function') {
            release = teardown
          }
        } catch (error) {
          element.remove()
          globalThis.reportError(error)
          continue
        }

        mounted.set(id, { element, key, release: release ?? (() => undefined) })
      }

      const element = mounted.get(id)?.element

      if (!element) {
        continue
      }

      element.style.transform =
        'translate(' +
        x +
        'px,' +
        y +
        'px) rotate(' +
        rotation +
        'rad) scale(' +
        scale +
        ')'
    }

    for (const id of stale) {
      remove(id)
    }
  }

  function invalidate() {
    if (!pending) {
      pending = win.requestAnimationFrame(draw)
    }
  }

  const resize = new win.ResizeObserver(invalidate)

  resize.observe(root)
  const off = surface.observe(invalidate)

  invalidate()

  return () => {
    off()
    resize.disconnect()
    win.cancelAnimationFrame(pending)
    for (const id of mounted.keys()) {
      remove(id)
    }
  }
}

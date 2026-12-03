import {
  commands,
  retire,
  displayKey,
  type CustomAction,
  type CustomTool,
  type InputBindings,
  type Keyboard,
  type Release
} from './commands.js'
import {
  attachViews,
  type Mount,
  type NodeView,
  type Surface
} from './node-views.js'
export { defineAction, defineTool } from './commands.js'
export type { CustomAction, CustomTool, ToolEvent } from './commands.js'
export type { NodeView, NodeViewContext } from './node-views.js'
export type Placement = 'toolbar' | 'properties' | 'contextMenu' | 'popup'
export interface Extension<E> {
  id: string
  actions?: readonly CustomAction<E>[]
  tools?: readonly CustomTool<E>[]
  shortcuts?: Readonly<Record<string, string>>
  toolbar?: readonly string[]
  contextMenu?: readonly string[]
  properties?: readonly string[]
  popup?: readonly string[]
  views?: readonly NodeView[]
  slots?: Partial<Record<Placement, Mount<[host: HTMLElement, editor: E]>>>
  setup?: Mount<[editor: E]>
}
export type Customization<E> = Omit<Extension<E>, 'id'> & {
  plugins?: readonly Extension<E>[]
}
export interface CustomEditor<E> {
  setShortcut(id: string, key: string): Release
  registerTool(tool: CustomTool<E>): Release
  registerAction(action: CustomAction<E>): Release
  executeAction(id: string): void | Promise<void>
  activateTool(id: string): void
  deactivateTool(): void
  observeCommands(listener: Release): Release
  getCommands(): readonly {
    id: string
    label: string
    shortcut?: string
    active: boolean
  }[]
  installExtension(plugin: Extension<E>): Release
  showPopup(visible?: boolean): void
}

export function defineExtension<E>(plugin: Extension<E>) {
  return plugin
}

export function customize<E extends Keyboard>(
  editor: E,
  defaults: Record<string, string>,
  run: (id: string) => void | Promise<void>,
  bindings: InputBindings
) {
  const plugins = new Map<string, Extension<E>>()
  const owners = new Set<Release>()
  const listeners = new Set<Release>()

  const changed = () => listeners.forEach(retire)

  let cancelGesture: Release | undefined
  const registry = commands(editor, defaults, run, bindings, changed, () =>
    cancelGesture?.()
  )
  let detach: Release | undefined
  let present: ((plugin: Extension<E>) => void) | undefined
  const presentations = new Map<string, Release>()
  let popup: HTMLElement | undefined
  let disposed = false

  function installExtension(plugin: Extension<E>) {
    if (disposed || !plugin.id?.trim() || plugins.has(plugin.id)) {
      throw new Error('Invalid or duplicate extension: ' + plugin.id)
    }

    const claimed = new Set(
      Array.from(plugins.values()).flatMap(
        (item) => item.views?.map((view) => view.type) ?? []
      )
    )

    for (const view of plugin.views ?? []) {
      if (
        !view.type?.trim() ||
        typeof view.render !== 'function' ||
        claimed.has(view.type)
      ) {
        throw new TypeError('Invalid or duplicate node view: ' + view.type)
      }

      claimed.add(view.type)
    }

    const cleanup: Release[] = []

    plugins.set(plugin.id, plugin)

    function release() {
      if (!owners.delete(release)) {
        return
      }

      plugins.delete(plugin.id)
      presentations.get(plugin.id)?.()
      presentations.delete(plugin.id)
      for (const off of cleanup.reverse()) {
        retire(off)
      }
    }

    owners.add(release)
    try {
      for (const action of plugin.actions ?? []) {
        cleanup.push(registry.api.registerAction(action))
      }

      for (const tool of plugin.tools ?? []) {
        cleanup.push(registry.api.registerTool(tool))
      }

      for (const [id, key] of Object.entries(plugin.shortcuts ?? {})) {
        cleanup.push(registry.api.setShortcut(id, key))
      }

      const off = plugin.setup?.(editor)

      if (off) {
        cleanup.push(off)
      }

      present?.(plugin)

      return release
    } catch (error) {
      release()
      throw error
    }
  }

  function bind(host: HTMLElement, surface: Surface) {
    detach?.()
    const root = host.shadowRoot
    const doc = host.ownerDocument
    const target = root?.querySelector<HTMLElement>('[data-editor-surface]')

    if (!target || !root || !doc.defaultView) {
      throw new Error('Workspace surface unavailable')
    }

    const canvas = target
    const layer = doc.createElement('div')

    layer.style.cssText =
      'position:absolute;overflow:hidden;pointer-events:none;inset:0;z-index:30'
    root.append(layer)
    const controller = new AbortController()
    const { signal } = controller
    const views = doc.createElement('div')

    views.style.cssText =
      'position:absolute;overflow:hidden;pointer-events:none'
    layer.append(views)

    function align() {
      const box = canvas.getBoundingClientRect(),
        parent = layer.getBoundingClientRect()

      Object.assign(views.style, {
        left: box.left - parent.left + 'px',
        top: box.top - parent.top + 'px',
        width: box.width + 'px',
        height: box.height + 'px'
      })
    }

    align()
    const resize = new ResizeObserver(align)

    resize.observe(canvas)
    resize.observe(host)
    const context = doc.createElement('div')

    context.style.cssText =
      'position:absolute;pointer-events:auto;max-height:80%;overflow:auto'
    context.hidden = true
    const popupHost = doc.createElement('div')

    popup = popupHost
    popup.style.cssText =
      'position:absolute;pointer-events:auto;left:50%;top:50%;transform:translate(-50%,-50%);max-height:90%;overflow:auto'
    popup.hidden = true
    const bar = doc.createElement('div'),
      panel = doc.createElement('div')

    bar.style.cssText =
      'position:absolute;top:12px;left:50%;transform:translateX(-50%);max-width:60%;display:flex;overflow:auto'
    panel.style.cssText =
      'position:absolute;right:12px;top:20%;max-height:70%;max-width:45%;overflow:auto'
    layer.append(bar, panel, context, popup)

    function mount(plugin: Extension<E>) {
      const cleanup: Release[] = []

      presentations.set(plugin.id, () => {
        for (const off of cleanup.reverse()) {
          retire(off)
        }
      })
      if (plugin.views?.length) {
        cleanup.push(attachViews(views, surface, plugin.views))
      }

      for (const [place, parent] of Object.entries({
        toolbar: bar,
        properties: panel,
        contextMenu: context,
        popup
      }) as [Placement, HTMLElement][]) {
        const ids = plugin[place],
          slot = plugin.slots?.[place]

        if (!ids?.length && !slot) {
          continue
        }

        const group = doc.createElement('div')

        group.dataset.extension = plugin.id
        group.setAttribute('role', place === 'toolbar' ? 'toolbar' : 'group')
        group.style.cssText =
          'pointer-events:auto;display:flex;gap:4px;background:white;color:#182238;padding:6px;border-radius:9px;box-shadow:0 2px 10px #0002;flex-direction:' +
          (place === 'toolbar' ? 'row' : 'column')
        parent.append(group)
        cleanup.push(() => group.remove())
        for (const id of ids ?? []) {
          registry.get(id)
          const button = doc.createElement('button')

          button.type = 'button'
          button.style.cssText =
            'cursor:pointer;padding:6px 9px;white-space:nowrap;border-radius:6px'

          function refresh() {
            const command = registry.describe(id)

            button.disabled = !command
            if (!command) {
              return
            }

            const key = command.shortcut ? displayKey(command.shortcut) : ''

            button.textContent = command.icon ?? command.label
            button.title = command.label + (key ? ' (' + key + ')' : '')
            button.setAttribute('aria-label', command.label)
            if (key) {
              button.setAttribute('aria-keyshortcuts', key.toLowerCase())
            } else {
              button.removeAttribute('aria-keyshortcuts')
            }

            button.style.background = command.active ? '#dbeafe' : 'transparent'
          }

          refresh()
          listeners.add(refresh)
          cleanup.push(() => listeners.delete(refresh))
          button.onclick = () => {
            context.hidden = true
            if (place === 'popup') {
              popupHost.hidden = true
            }

            canvas.focus({ preventScroll: true })
            void registry.api.executeAction(id)
          }

          group.append(button)
        }

        const off = slot?.(group, editor)

        if (off) {
          cleanup.push(off)
        }
      }
    }

    const capture = { capture: true, signal }
    const cancel = bindings.bindToolInput(host, canvas, signal, {
      active: () => !!registry.active(),

      cancel: () => registry.active()?.onCancel?.(editor),

      dispatch(event, x, y) {
        const tool = registry.active()

        if (!tool) {
          return
        }

        const { position, scale } = surface.viewport()
        const input = {
          editor,
          event,
          point: { x: (x - position.x) / scale, y: (y - position.y) / scale }
        }

        if (event.type === 'pointerdown') {
          tool.onPointerDown?.(input)
        } else if (event.type === 'pointermove') {
          tool.onPointerMove?.(input)
        } else {
          tool.onPointerUp?.(input)
        }
      }
    })

    cancelGesture = cancel

    host.addEventListener(
      'contextmenu',
      (event) => {
        if (
          !context.childElementCount ||
          !event.composedPath().includes(canvas)
        ) {
          return
        }

        event.stopImmediatePropagation()
        event.preventDefault()
        context.hidden = false
        const box = layer.getBoundingClientRect()

        context.style.left =
          Math.max(
            0,
            Math.min(event.clientX - box.left, box.width - context.offsetWidth)
          ) + 'px'
        context.style.top =
          Math.max(
            0,
            Math.min(event.clientY - box.top, box.height - context.offsetHeight)
          ) + 'px'
      },
      capture
    )
    host.addEventListener(
      'pointerdown',
      (event) => {
        if (!event.composedPath().includes(context)) {
          context.hidden = true
        }

        if (!event.composedPath().includes(popupHost)) {
          popupHost.hidden = true
        }

        if (
          !event.composedPath().includes(layer) &&
          !event.composedPath().includes(canvas)
        ) {
          registry.api.deactivateTool()
        }
      },
      capture
    )
    host.addEventListener(
      'keydown',
      (event) => {
        if (
          event.key === 'Escape' &&
          (!context.hidden || !popupHost.hidden || registry.active())
        ) {
          event.preventDefault()
          event.stopImmediatePropagation()
          context.hidden = true
          popupHost.hidden = true
          cancel()
          registry.api.deactivateTool()
        }
      },
      capture
    )

    present = mount
    detach = () => {
      registry.api.deactivateTool()
      controller.abort()
      cancel()
      cancelGesture = undefined
      resize.disconnect()
      for (const release of presentations.values()) {
        retire(release)
      }

      presentations.clear()
      present = undefined
      popup = undefined
      layer.remove()
      detach = undefined
    }

    for (const plugin of plugins.values()) {
      mount(plugin)
    }
  }

  return {
    api: {
      ...registry.api,
      installExtension,

      observeCommands(listener: Release) {
        if (disposed) {
          throw new Error('Editor is disposed')
        }

        listeners.add(listener)

        return () => {
          listeners.delete(listener)
        }
      },

      showPopup(visible = true) {
        if (popup) {
          popup.hidden = !visible
        }
      }
    },
    bind,

    start(config: Customization<E> = {}) {
      const { plugins: items, ...base } = config

      for (const item of items ?? []) {
        installExtension(item)
      }

      installExtension({ ...base, id: 'workspace' })
    },

    unbind: () => detach?.(),

    dispose() {
      if (disposed) {
        return
      }

      disposed = true
      detach?.()
      for (const off of [...owners].reverse()) {
        retire(off)
      }

      listeners.clear()
      registry.dispose()
    }
  }
}

export type Release = () => void

// A host cleanup must not strand siblings, pointer capture or a Core session.
export function retire(release: Release) {
  try {
    release()
  } catch (error) {
    globalThis.reportError(error)
  }
}

export interface Point {
  x: number
  y: number
}
export interface ToolEvent<E> {
  editor: E
  point: Point
  event: PointerEvent
}
interface Command {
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

export function defineTool<E>(tool: CustomTool<E>) {
  return tool
}

export function defineAction<E>(action: CustomAction<E>) {
  return action
}

export function displayKey(chord: string) {
  return chord
    .replace(/\b(Key|Digit)(?=[A-Z0-9]\b)/gi, '')
    .replace(/\bMod\b/gi, 'Control')
    .replace(/\bCtrl\b/gi, 'Control')
    .replace(/\b[a-z]\b/g, (c) => c.toUpperCase())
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

export function commands<E extends Keyboard>(
  editor: E,
  builtins: Readonly<Record<string, string>>,
  run: (id: string) => void | Promise<void>,
  { hints, chordKeys: keys }: InputBindings,
  changed: Release,
  cancel: Release
) {
  const entries = new Map<string, Command>()
  const actions = new Map<string, CustomAction<E>>()
  const tools = new Map<string, CustomTool<E>>()
  const muted = new Map<string, Release>()
  const shortcuts = new Map<string, { key: string; release: Release }[]>()
  let active: CustomTool<E> | undefined
  let disposed = false
  const nativeListeners: Release[] = []

  for (const [id, shortcut] of Object.entries(builtins)) {
    entries.set(id, { id, label: id[0].toUpperCase() + id.slice(1), shortcut })
    if (shortcut) {
      nativeListeners.push(
        editor.onShortcut(shortcut, () => {
          if (active && keyOf(id) === shortcut) {
            deactivateTool()
          }
        })
      )
    }
  }

  function get(id: string) {
    const entry = entries.get(id)

    if (disposed || !entry) {
      throw new Error('Unavailable command: ' + id)
    }

    return entry
  }

  function keyOf(id: string) {
    return shortcuts.get(id)?.at(-1)?.key ?? get(id).shortcut
  }

  function deactivateTool() {
    const tool = active

    retire(cancel)
    active = undefined
    if (tool) {
      retire(() => tool.onDeactivate?.(editor))
      changed()
    }
  }

  function activateTool(id: string) {
    get(id)
    const tool = tools.get(id)

    if (!tool) {
      throw new TypeError('Unknown custom tool: ' + id)
    }

    if (active === tool) {
      return
    }

    deactivateTool()
    tool.onActivate?.(editor)
    active = tool
    changed()
  }

  function executeAction(id: string) {
    get(id)
    if (tools.has(id)) {
      return activateTool(id)
    }

    const action = actions.get(id)

    if (action) {
      return action.run(editor)
    }

    deactivateTool()

    return run(id)
  }

  function refresh(id: string) {
    const key = keyOf(id)

    hints.set(id, key ? displayKey(key) : '')
    changed()
  }

  function setShortcut(id: string, key: string) {
    get(id)
    const stack = shortcuts.get(id) ?? []
    const old = keyOf(id)

    if (!key.trim() || key.includes(' ')) {
      throw new TypeError('Expected shortcut')
    }

    const next = keys(key)

    if (old && keys(old).join() === next.join()) {
      return () => undefined
    }

    for (const [other, entry] of entries) {
      if (
        other !== id &&
        [
          entry.shortcut,
          ...(shortcuts.get(other) ?? []).map((layer) => layer.key)
        ].some((k) => k && keys(k).some((part) => next.includes(part)))
      ) {
        throw new Error('Shortcut already assigned to ' + other)
      }
    }

    if (
      stack.length &&
      get(id).shortcut &&
      keys(get(id).shortcut as string).some((part) => next.includes(part))
    ) {
      throw new Error('Restore the original shortcut before reassigning it')
    }

    if (stack.some((layer) => keys(layer.key).join() === next.join())) {
      throw new Error('Shortcut reserved by an earlier binding')
    }

    const remove = editor.registerShortcut(key, () => {
      if (stack.at(-1) === layer) {
        return executeAction(id)
      }
    })

    if (!stack.length && old) {
      muted.set(id, editor.unregisterShortcut(old))
    }

    const layer = {
      key,

      release() {
        const index = stack.indexOf(layer)

        if (index === -1) {
          return
        }

        stack.splice(index, 1)
        remove()
        if (!stack.length) {
          shortcuts.delete(id)
          muted.get(id)?.()
          muted.delete(id)
        }

        refresh(id)
      }
    }

    stack.push(layer)
    shortcuts.set(id, stack)
    refresh(id)

    return layer.release
  }

  function register(entry: Command, install: Release) {
    const { id, shortcut } = entry

    if (disposed || !id?.trim() || !entry.label?.trim() || entries.has(id)) {
      throw new Error('Invalid or duplicate command: ' + id)
    }

    entries.set(id, { ...entry, shortcut: undefined })
    try {
      if (shortcut) {
        setShortcut(id, shortcut)
      }
    } catch (error) {
      entries.delete(id)
      throw error
    }

    const record = entries.get(id)

    install()
    changed()

    return () => {
      if (!entries.has(id) || entries.get(id) !== record) {
        return
      }

      if (active?.id === id) {
        deactivateTool()
      }

      for (const layer of [...(shortcuts.get(id) ?? [])].reverse()) {
        layer.release()
      }

      actions.delete(id)
      tools.delete(id)
      entries.delete(id)
      hints.set(id, undefined)
      changed()
    }
  }

  function registerAction(action: CustomAction<E>) {
    if (typeof action.run !== 'function') {
      throw new TypeError('Expected action.run')
    }

    return register(action, () => actions.set(action.id, action))
  }

  function registerTool(tool: CustomTool<E>) {
    return register(tool, () => tools.set(tool.id, tool))
  }

  function describe(id: string) {
    const entry = entries.get(id)

    return entry
      ? {
          id,
          label: entry.label,
          icon: entry.icon,
          shortcut: keyOf(id),
          active: active?.id === id
        }
      : undefined
  }

  function getCommands() {
    return Array.from(entries, ([id, entry]) => ({
      id,
      label: entry.label,
      icon: entry.icon,
      shortcut: keyOf(id),
      active: active?.id === id
    }))
  }

  return {
    api: {
      registerAction,
      registerTool,
      setShortcut,
      executeAction,
      activateTool,
      deactivateTool,
      getCommands
    },
    get,
    describe,

    active: () => active,

    dispose() {
      deactivateTool()
      for (const stack of shortcuts.values()) {
        for (const layer of [...stack].reverse()) {
          layer.release()
        }
      }

      nativeListeners.forEach(retire)
      disposed = true
      entries.clear()
      tools.clear()
      actions.clear()
    }
  }
}

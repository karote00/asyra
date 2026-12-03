import { MapRegistry, ModifierKeyList } from '@asyra/utils'
import type { InputSystemRegistry } from './registry.js'

type Handler = (event: KeyboardEvent) => void | Promise<void>
type Commands = Readonly<Record<string, Handler>>
interface Layer {
  handler?: Handler
}
const modifierOrder = [...ModifierKeyList]

function chordKeys(chord: string): string[] {
  const parts = chord.split('+').map((part) => part.trim().toLowerCase())
  let code = parts.pop() ?? ''
  const mods = new Set(parts)

  if (
    !/^[a-z][a-z0-9]*$|^[0-9]$/.test(code) ||
    mods.size !== parts.length ||
    parts.some(
      (part) => part !== 'mod' && !modifierOrder.some((m) => m === part)
    ) ||
    (mods.has('mod') && (mods.has('meta') || mods.has('ctrl')))
  ) {
    throw new TypeError(
      'Expected a physical code with optional modifiers, e.g. Mod+Shift+KeyZ'
    )
  }

  if (/^[a-z]$/.test(code)) {
    code = 'key' + code
  }

  if (/^[0-9]$/.test(code)) {
    code = 'digit' + code
  }

  return (mods.has('mod') ? ['meta', 'ctrl'] : ['']).map((primary) =>
    [...modifierOrder.filter((m) => mods.has(m) || m === primary), code].join(
      '+'
    )
  )
}

function report(error: unknown) {
  globalThis.reportError(error)
}

function notify(handler: Handler, event: KeyboardEvent) {
  try {
    const result = handler(event)

    if (result) {
      void Promise.resolve(result).catch(report)
    }
  } catch (error) {
    report(error)
  }
}

// Host policy sits above the App's exact and held keyboard mappings.
// Removing an arbitrary layer must never resurrect a disposed handler.
export function createShortcutRegistry() {
  const layers = new MapRegistry<string, Layer[]>()
  const listeners = new MapRegistry<string, Set<{ handler: Handler }>>()
  const released = new Set<string>()
  const handled = new WeakMap<KeyboardEvent, boolean>()
  const sources = new Set<InputSystemRegistry>()
  let disposed = false

  function active() {
    if (disposed) {
      throw new Error('Shortcut registry is disposed')
    }
  }

  function install(entries: [string, Handler | undefined][], override = false) {
    active()
    const pending = new MapRegistry<string, Layer>()

    for (const [chord, handler] of entries) {
      for (const key of chordKeys(chord)) {
        if (!override && layers.get(key)?.at(-1)?.handler) {
          throw new Error('Shortcut already registered: ' + chord)
        }

        pending.register(key, { handler })
      }
    }

    for (const [key, layer] of pending.entries()) {
      const stack = layers.get(key) ?? []

      stack.push(layer)
      layers.set(key, stack)
    }

    return () => {
      for (const [key, layer] of pending.entries()) {
        const stack = layers.get(key)

        if (!stack) {
          continue
        }

        const index = stack.indexOf(layer)

        if (index >= 0) {
          stack.splice(index, 1)
        }

        if (!stack.length) {
          layers.delete(key)
        }
      }

      pending.clear()
    }
  }

  function register(commands: Commands, override = false) {
    const entries = Object.entries(commands)

    if (entries.some(([, handler]) => typeof handler !== 'function')) {
      throw new TypeError('Expected a shortcut handler')
    }

    return install(entries, override)
  }

  function offShortcut(chord: string, handler: Handler) {
    let removed = false

    for (const key of chordKeys(chord)) {
      const set = listeners.get(key)

      if (set) {
        for (const entry of set) {
          if (entry.handler === handler) {
            set.delete(entry)
            removed = true
            break
          }
        }
      }

      if (!set?.size) {
        listeners.delete(key)
      }
    }

    return removed
  }

  function clearShortcuts() {
    layers.clear()
    listeners.clear()
  }

  const api = {
    registerShortcut: (chord: string, handler: Handler) =>
      register({ [chord]: handler }),

    registerShortcuts: (commands: Commands) => register(commands),

    overrideShortcut: (chord: string, handler: Handler) =>
      register({ [chord]: handler }, true),

    overrideShortcuts: (commands: Commands) => register(commands, true),

    unregisterShortcut: (chord: string) => install([[chord, undefined]], true),

    unregisterShortcuts: (chords: readonly string[]) =>
      install(
        chords.map((chord) => [chord, undefined]),
        true
      ),

    clearShortcuts,

    resetShortcut(chord: string) {
      active()
      for (const key of chordKeys(chord)) {
        layers.delete(key)
      }
    },

    getShortcut(chord: string) {
      const handlers = chordKeys(chord).map(
        (key) => layers.get(key)?.at(-1)?.handler
      )

      return handlers.every((handler) => handler === handlers[0])
        ? handlers[0]
        : undefined
    },

    hasShortcut(chord: string) {
      return chordKeys(chord).every((key) => !!layers.get(key)?.at(-1)?.handler)
    },

    getShortcuts: () =>
      layers.entries().map(([shortcut, stack]) => ({
        shortcut,
        handler: stack.at(-1)?.handler
      })),

    getShortcutBindings: () =>
      Array.from(sources)[0]?.getKeyboardBindings() ?? [],

    onShortcut(chord: string, handler: Handler) {
      active()
      if (typeof handler !== 'function') {
        throw new TypeError('Expected a shortcut listener')
      }

      const entry = { handler }
      const sets = chordKeys(chord).map((key) => {
        const set = listeners.get(key) ?? new Set<typeof entry>()

        listeners.set(key, set)
        set.add(entry)

        return { key, set }
      })

      return () => {
        for (const { key, set } of sets) {
          set.delete(entry)
          if (!set.size && listeners.get(key) === set) {
            listeners.delete(key)
          }
        }
      }
    },

    offShortcut
  }

  function accepts(event: KeyboardEvent) {
    if (disposed) {
      return false
    }

    const admission = handled.get(event)

    if (admission !== undefined) {
      return admission
    }

    if (event.type === 'keyup') {
      return !released.delete(event.code)
    }

    if (!event.repeat) {
      released.delete(event.code)
    }

    if (released.has(event.code)) {
      return false
    }

    if (!layers.size() && !listeners.size()) {
      return true
    }

    const pressed = {
      ctrl: event.ctrlKey,
      meta: event.metaKey,
      alt: event.altKey,
      shift: event.shiftKey
    }
    const key = [
      ...modifierOrder.filter((m) => pressed[m]),
      event.code.toLowerCase()
    ].join('+')
    const layer = layers.get(key)?.at(-1)
    const observers = listeners.get(key)

    if (!layer && !observers) {
      return true
    }

    handled.set(event, false)
    const origin = event.composedPath()[0] ?? event.target
    const skip =
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      (origin instanceof HTMLElement &&
        (origin.isContentEditable ||
          origin.closest(
            'input,textarea,select,[role="textbox"],[role="dialog"],dialog[open]'
          )))

    if (skip) {
      return false
    }

    if (layer) {
      released.add(event.code)
      if (layer.handler) {
        event.preventDefault()
      }
    }

    if (!event.repeat) {
      if (observers) {
        for (const listener of [...observers]) {
          notify(listener.handler, event)
        }
      }

      if (layer?.handler) {
        notify(layer.handler, event)
      }
    }

    handled.set(event, !layer)

    return !layer
  }

  return {
    api,
    chordKeys,
    accepts,

    attach(registry: InputSystemRegistry) {
      sources.add(registry)
    },

    detach(registry: InputSystemRegistry) {
      sources.delete(registry)
      if (!sources.size) {
        released.clear()
      }
    },

    released: (code: string) => released.has(code),

    dispose() {
      disposed = true
      sources.clear()
      clearShortcuts()
      released.clear()
    }
  }
}

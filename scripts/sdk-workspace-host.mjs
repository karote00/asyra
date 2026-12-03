// Packaged into each App SDK. Keep DOM, styles and cancellation local to one mount.
export function createWorkspaceHost(parent, label) {
  const host = parent.ownerDocument.createElement('div')

  host.dataset.workspaceHost = ''
  host.setAttribute('role', 'region')
  host.setAttribute('aria-label', label)
  host.style.cssText =
    'display:block;position:relative;isolation:isolate;width:100%;height:100%;min-width:0;min-height:0;container:editor-workspace / size;contain:size;contain-intrinsic-size:0 100dvh'
  const root = host.attachShadow({ mode: 'open' })
  const content = parent.ownerDocument.createElement('div')

  content.style.cssText = 'position:absolute;inset:0;overflow:hidden'
  content.tabIndex = -1
  content.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target?.tagName === 'CANVAS') {
        content.focus({ preventScroll: true })
      }
    },
    true
  )
  root.append(content)
  parent.append(host)

  return { host, content }
}

export async function loadWorkspace(content, assets, signal, bindings) {
  signal.throwIfAborted()
  const url = assets['workspace.js']
  const css = Object.entries(assets).find(([name]) =>
    name.endsWith('.css')
  )?.[1]

  if (!url || !css) {
    throw new Error('Missing workspace assets')
  }

  const link = content.ownerDocument.createElement('link')

  link.rel = 'stylesheet'
  link.href = css
  let cancel

  try {
    const styles = new Promise((resolve, reject) => {
      link.onload = resolve
      link.onerror = () =>
        reject(new Error('Unable to load workspace stylesheet'))
      content.before(link)
    })
    const cancelled = new Promise((_, reject) => {
      cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
    })
    const [module] = await Promise.race([
      Promise.all([import(/* @vite-ignore */ url), styles]),
      cancelled
    ])

    signal.throwIfAborted()

    return module.createWorkspace(assets, bindings)
  } finally {
    signal.removeEventListener('abort', cancel)
    link.onload = link.onerror = null
  }
}

// Owned by the editor, including across document replacement and reset.
export function createEditorBindings(factory) {
  if (
    factory !== undefined &&
    typeof factory?.bindTransactionEvents !== 'function'
  ) {
    throw new TypeError(
      'Expected an @asyra/factory Factory with bindTransactionEvents'
    )
  }

  const exclusions = new Set()
  const released = new Set()

  return {
    factory,

    unregisterShortcut(shortcut) {
      const parts = shortcut.split('+').map((part) => part.trim().toLowerCase())
      let code = parts.pop()

      if (/^[a-z]$/.test(code)) {
        code = 'key' + code
      }

      if (/^[0-9]$/.test(code)) {
        code = 'digit' + code
      }

      const modifiers = new Set(parts)

      if (
        !code ||
        modifiers.size !== parts.length ||
        parts.some(
          (part) => !['mod', 'ctrl', 'meta', 'alt', 'shift'].includes(part)
        ) ||
        (modifiers.has('mod') &&
          (modifiers.has('ctrl') || modifiers.has('meta')))
      ) {
        throw new TypeError(
          'Use a physical code with optional modifiers, e.g. Mod+Shift+KeyZ'
        )
      }

      const match = (event) =>
        code === event.code.toLowerCase() &&
        event.shiftKey === modifiers.has('shift') &&
        event.altKey === modifiers.has('alt') &&
        (modifiers.has('mod')
          ? event.ctrlKey !== event.metaKey
          : event.metaKey === modifiers.has('meta') &&
            event.ctrlKey === modifiers.has('ctrl'))

      exclusions.add(match)

      return () => {
        exclusions.delete(match)
      }
    },

    acceptsShortcut(event) {
      if (event.type === 'keyup') {
        return !released.delete(event.code)
      }

      if (!event.repeat) {
        released.delete(event.code)
      }

      if (released.has(event.code)) {
        return false
      }

      for (const match of exclusions) {
        if (match(event)) {
          released.add(event.code)

          return false
        }
      }

      return true
    }
  }
}

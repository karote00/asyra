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

  let toolInput
  let shortcuts
  const values = new Map()
  const listeners = new Set()
  let revision = 0
  const hints = {
    snapshot: () => revision,

    set(id, value) {
      if (value === undefined) {
        values.delete(id)
      } else {
        values.set(id, value)
      }

      revision++
      for (const notify of listeners) {
        notify()
      }
    },

    read: (id) => values.get(id),

    subscribe(notify) {
      listeners.add(notify)

      return () => listeners.delete(notify)
    }
  }

  return {
    factory,
    hints,

    bindToolInput: (...args) => toolInput(...args),

    chordKeys: (key) => shortcuts.chordKeys(key),

    connectShortcuts(create, bind) {
      toolInput = bind
      shortcuts ??= create()

      return shortcuts
    },

    get shortcuts() {
      return shortcuts.api
    },

    acceptsShortcut: (event) => shortcuts.accepts(event),

    disposeShortcuts: () => shortcuts?.dispose()
  }
}

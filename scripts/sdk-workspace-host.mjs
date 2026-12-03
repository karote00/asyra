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

export async function loadWorkspace(content, assets, signal) {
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

    return module.createWorkspace(assets)
  } finally {
    signal.removeEventListener('abort', cancel)
    link.onload = link.onerror = null
  }
}

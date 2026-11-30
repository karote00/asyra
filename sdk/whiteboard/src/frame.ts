import type { EmbeddedEditor, EmbeddedOptions } from './runtime.js'

type RuntimeWindow = Window & {
  workspaceAssets: Readonly<Record<string, string>>
  BoardWorkspaceRuntime: {
    mount(
      container: HTMLElement,
      options: EmbeddedOptions
    ): Promise<EmbeddedEditor>
  }
}

function resource(
  element: HTMLScriptElement | HTMLLinkElement,
  parent: HTMLElement,
  signal: AbortSignal
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()

    const finish = (error?: unknown) => {
      signal.removeEventListener('abort', abort)
      element.onload = null
      element.onerror = null
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    }

    const abort = () => finish(signal.reason)

    signal.addEventListener('abort', abort, { once: true })
    element.onload = () => finish()
    element.onerror = () =>
      finish(
        new Error(
          'Unable to load the whiteboard assets; check asset URLs and the host Content Security Policy'
        )
      )
    parent.append(element)
  })
}

export async function openFrame(
  host: HTMLElement,
  options: EmbeddedOptions,
  signal: AbortSignal,
  label: string
): Promise<{
  editor: EmbeddedEditor
  frame: HTMLIFrameElement
  destroy(): Promise<void>
}> {
  signal.throwIfAborted()
  const frame = host.ownerDocument.createElement('iframe')

  frame.title = label
  frame.style.cssText =
    'display:block;border:0;width:100%;height:100%;min-width:0;min-height:0'
  host.append(frame)
  let editor: EmbeddedEditor | undefined
  let closing: Promise<void> | undefined

  const destroy = () => {
    closing ??= (async () => {
      try {
        await editor?.destroy()
      } finally {
        frame.remove()
      }
    })()

    return closing
  }

  try {
    const document = frame.contentDocument
    const realm = frame.contentWindow as RuntimeWindow | null

    if (!document || !realm) {
      throw new Error('A same-origin iframe is required for the whiteboard')
    }

    document.documentElement.style.cssText =
      'width:100%;height:100%;overflow:hidden'
    document.body.style.cssText =
      'margin:0;width:100%;height:100%;overflow:hidden'
    const { getAssets } = await import('./workspace-assets.js')
    const assets = getAssets(host.ownerDocument.baseURI)

    realm.workspaceAssets = assets
    const styleURL = Object.entries(assets).find(([name]) =>
      name.endsWith('.css')
    )?.[1]

    if (!styleURL || !assets['workspace.js']) {
      throw new Error(
        'The installed whiteboard package is missing its runtime assets'
      )
    }

    const stylesheet = document.createElement('link')
    const script = document.createElement('script')

    stylesheet.rel = 'stylesheet'
    stylesheet.href = styleURL
    script.src = assets['workspace.js']
    await Promise.all([
      resource(stylesheet, document.head, signal),
      resource(script, document.head, signal)
    ])
    signal.throwIfAborted()
    editor = await realm.BoardWorkspaceRuntime.mount(document.body, {
      ...options,
      signal
    })
    signal.throwIfAborted()

    return { editor, frame, destroy }
  } catch (error) {
    await destroy()
    throw error
  }
}

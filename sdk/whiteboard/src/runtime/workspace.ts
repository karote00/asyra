import {
  createWorkspaceHost,
  loadWorkspace,
  type EditorBindings
} from '../workspace-host.js'
import type { EmbeddedEditor, EmbeddedOptions } from '../runtime.js'

interface Runtime {
  mount(
    container: HTMLElement,
    options: EmbeddedOptions
  ): Promise<EmbeddedEditor>
}

export async function openWorkspace(
  host: HTMLElement,
  options: EmbeddedOptions,
  signal: AbortSignal,
  bindings: EditorBindings,
  label: string
): Promise<{
  editor: EmbeddedEditor
  element: HTMLElement
  destroy(): Promise<void>
}> {
  signal.throwIfAborted()
  const { host: element, content } = createWorkspaceHost(host, label)
  let editor: EmbeddedEditor | undefined
  let closing: Promise<void> | undefined

  const destroy = () => {
    closing ??= (async () => {
      try {
        await editor?.destroy()
      } finally {
        element.remove()
        // Core reset creates a successor. This module is being discarded,
        // so release its registrations on a retained external Factory too.
        bindings.factory?.resetRuntime()
      }
    })()

    return closing
  }

  try {
    const { getAssets } = await import('../workspace-assets.js')
    const runtime = await loadWorkspace<Runtime>(
      content,
      getAssets(host.ownerDocument.baseURI),
      signal,
      bindings
    )

    editor = await runtime.mount(content, {
      ...options,
      signal
    })
    signal.throwIfAborted()

    return { editor, element, destroy }
  } catch (error) {
    await destroy()
    throw error
  }
}

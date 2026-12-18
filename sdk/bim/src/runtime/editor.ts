import { resolveOptions } from './options.js'
import { subscriptions } from './subscriptions.js'
import { bindApi } from '../generated/api.js'
import {
  createWorkspaceHost,
  createEditorBindings,
  loadWorkspace
} from '../workspace-host.js'
import type { BimOptions, BimEditor } from '../types/editor.js'
import type {
  EmbeddedModel,
  Presentation,
  WorkspaceSettings
} from '../runtime.js'

interface Workspace {
  mount(root: HTMLElement, settings: WorkspaceSettings): Promise<EmbeddedModel>
}

const occupied = new WeakSet<HTMLElement>()

/** Each workspace module owns its own Core, input bindings and editor history. */
export async function createBim(
  target: HTMLElement,
  options: BimOptions = {}
): Promise<BimEditor> {
  if (occupied.has(target)) {
    throw new Error('Container already has an active BIM editor')
  }

  const { label, storageKey, theme, document, factory, signal, initial } =
    resolveOptions(target, options)
  const bindings = createEditorBindings(factory)
  const { host, content } = createWorkspaceHost(target, label)

  occupied.add(target)
  const lifetime = new AbortController()
  let presentation: Presentation = initial
  let pendingTheme: BimOptions['theme']
  let session: EmbeddedModel | undefined
  let replacing: Promise<void> | undefined
  let closing: Promise<void> | undefined
  let workspace: Workspace
  const listeners = subscriptions(() => session, lifetime.signal)

  function current() {
    if (!session || lifetime.signal.aborted) {
      throw new Error('BIM workspace unavailable')
    }

    return session
  }

  async function open(
    value?: string,
    initialTheme?: BimOptions['theme'],
    status?: string
  ) {
    lifetime.signal.throwIfAborted()
    const mounting = presentation

    session = await workspace.mount(content, {
      storageKey,
      document: value,
      theme: initialTheme,
      status,
      presentation: mounting,
      replace
    })
    lifetime.signal.throwIfAborted()
    if (mounting !== presentation) {
      session.setPresentation(presentation)
    }

    if (pendingTheme) {
      session.setTheme(pendingTheme)
      pendingTheme = undefined
    }

    listeners.attach(session)
  }

  function replace(value: string, status: string): Promise<void> {
    if (replacing) {
      return Promise.reject(new Error('A model is already loading'))
    }

    const previous = current()

    listeners.detach()
    session = undefined
    replacing = previous
      .destroy()
      .then(() => open(value, undefined, status))
      .finally(() => {
        replacing = undefined
      })

    return replacing
  }

  const cancel = () => lifetime.abort()

  signal?.addEventListener('abort', cancel, { once: true })

  function destroy(): Promise<void> {
    closing ??= Promise.resolve().then(async () => {
      try {
        await replacing?.catch(() => undefined)
        listeners.clear()
        await session?.destroy()
      } finally {
        session = undefined
        signal?.removeEventListener('abort', cancel)
        bindings.disposeShortcuts()
        host.remove()
        occupied.delete(target)
        if (workspace) {
          factory?.resetRuntime()
        }
      }
    })
    lifetime.abort()

    return closing
  }

  try {
    const { getAssets } = await import('../workspace-assets.js')

    workspace = await loadWorkspace<Workspace>(
      content,
      getAssets(target.ownerDocument.baseURI),
      lifetime.signal,
      bindings
    )
    await open(document, theme)
    lifetime.signal.addEventListener(
      'abort',
      () => {
        void destroy()
      },
      { once: true }
    )

    return {
      ...bindApi(current),
      ...bindings.shortcuts,
      signal: lifetime.signal,

      get ready() {
        return !!session && !lifetime.signal.aborted
      },

      setPresentation(next) {
        lifetime.signal.throwIfAborted()
        session?.setPresentation(next)
        presentation = next
      },

      setTheme(next) {
        lifetime.signal.throwIfAborted()
        if (session) {
          session.setTheme(next)
        } else {
          pendingTheme = next
        }
      },

      observe: listeners.observe,
      destroy
    }
  } catch (error) {
    await destroy()
    throw error
  }
}

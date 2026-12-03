import { createWorkspaceHost, createEditorBindings } from './workspace-host.js'
import { createWorkspaceLayout } from './workspace-layout.js'
import { createInspectorTemplates } from './inspector-templates.js'
import { openLocalDocument } from './local-document.js'
import { resolveWorkspaceOptions } from './workspace-options.js'
import {
  startWorkspace,
  type Session,
  type Commands
} from './workspace-session.js'
import { createToolGroups } from './tool-groups.js'
import type {
  DesignEditor,
  WorkspaceOptions,
  WorkspaceTool,
  WorkspaceTools,
  WorkspaceObservations
} from './index.js'
import { customize, type CustomEditor } from './customization.js'
import { designSurface } from './view-surface.js'
type Editor = DesignEditor<string, WorkspaceTool>
type Common = WorkspaceTools['common']
type Observer = (value: unknown) => void

// Late binding keeps retained methods attached to the current editor session.
function bindMethods<T extends object>(catalog: T, current: () => T): T {
  return Object.fromEntries(
    Object.keys(catalog).map((key) => [
      key,
      (...args: unknown[]) => {
        const owner = current()

        return Reflect.apply(
          owner[key as keyof T] as (...args: unknown[]) => unknown,
          owner,
          args
        )
      }
    ])
  ) as T
}

function bindCommonGroup<K extends keyof Common>(
  key: K,
  current: () => Common
) {
  return [
    key,
    Object.freeze(bindMethods(current()[key], () => current()[key]))
  ] as const
}

const occupied = new WeakSet<HTMLElement>()

export async function mountWorkspace(
  host: HTMLElement,
  options: WorkspaceOptions<string>,
  signal?: AbortSignal
): Promise<Editor> {
  if (occupied.has(host)) {
    throw new Error('Container already has an active Design editor')
  }

  const { policy, actions, presentation, collaboration, extensions } =
    resolveWorkspaceOptions(options)
  const {
    disabled,
    runAction,
    validateDisabled,
    isEnabled,
    runtimePolicy,
    features
  } = policy

  if (!host.isConnected) {
    throw new Error('Attach the Design workspace container before mounting')
  }

  const bindings = createEditorBindings(options.factory)
  const { storageKey } = options
  let localDocument: Awaited<ReturnType<typeof openLocalDocument>> | undefined

  let lifetime = new globalThis.AbortController()

  const stop = () => lifetime.abort()

  signal?.throwIfAborted()
  let element!: HTMLElement
  let observeKeys: readonly (keyof WorkspaceObservations)[]
  let session: Session | undefined
  let closing: Promise<void> | undefined
  let active = true
  let pending: Promise<void> | undefined
  const observations = new Set<{
    key: keyof WorkspaceObservations
    listener: Observer
    detach?: () => void
  }>()
  const availabilityListeners = new Set<Observer>()
  // Feature changes and session replacements must see each other's completed session.
  let operations = Promise.resolve()

  function enqueue(operation: () => Promise<void>) {
    const result = operations.then(operation)

    operations = result.catch(() => undefined)

    return result
  }

  function detachObservers() {
    for (const entry of observations) {
      entry.detach?.()
      entry.detach = undefined
    }
  }

  function current() {
    if (!active || !session) {
      throw new Error('Design workspace is unavailable')
    }

    return session
  }

  const nodes = new Map<string, import('./index.js').WorkspaceNode>()

  for (const extension of options.extensions ?? []) {
    if (extension.node) {
      if (!extension.id) {
        throw new TypeError('A node extension requires a stable ID')
      }

      nodes.set(extension.id, structuredClone(extension.node))
    }
  }

  const templates = createInspectorTemplates(current, nodes)
  const components = createWorkspaceLayout(
    current,
    host.ownerDocument,
    templates,
    actions.map((action) => action.id),
    () => element.shadowRoot,
    extensions.flatMap(
      (extension) =>
        extension.ui
          ?.filter((group) => !('kind' in group))
          .map((group) => group.id) ?? []
    ),
    (id, target) => groups.api.mount(id, target)
  )
  let extensionsHost: ReturnType<typeof customize<Editor>> | undefined
  let editor: Editor
  const base = {
    createNode: (extension, bounds, fields) =>
      current().createNode(extension.id, bounds, fields),

    updateSelectedNodes: (extension, fields) =>
      current().updateSelectedNodes(extension.id, fields),

    getUI: components.getUI,
    uiKeys: components.ids,

    setPresentation(options) {
      if (!active) {
        throw new Error('Design workspace is unavailable')
      }

      const next = presentation(options, base.runAction)

      components.setToolbar(next.toolbar ? next.toolbar.actions : [])
      session?.updatePresentation(next)
      appearance = next
    },

    getTool: () => current().getTool(),

    setTool: (tool) => current().setTool(tool),

    drawRectangle: (rect) => current().drawRectangle(rect),

    drawOval: (rect) => current().drawOval(rect),

    select: (ids) => current().select(ids),

    deleteSelectedElement: () => current().deleteSelectedElement(),

    zoomFit: () => current().zoomFit(),

    async reset() {
      if (!active) {
        throw new Error('Design workspace is unavailable')
      }

      if (!isEnabled('reset')) {
        throw new Error('Disabled Design feature: reset')
      }

      if (pending) {
        return pending
      }

      // Without a session, retry the workspace load for the previously admitted reset.
      return session ? session.reset() : reopen()
    },

    group: () => current().group(),

    ungroup: () => current().ungroup(),

    updateElement: (edit) => current().updateElement(edit),

    getSelection: () => current().getSelection(),

    undo: () => current().undo(),

    redo: () => current().redo(),

    save: () => current().save(),

    get observeKeys() {
      current()

      return observeKeys
    },

    observe<K extends keyof WorkspaceObservations>(
      key: K,
      callback: (value: WorkspaceObservations[K]) => void
    ) {
      const listener = callback as Observer

      if (typeof listener !== 'function') {
        throw new TypeError('Expected an observation callback')
      }

      if (key === 'localSave') {
        current()
        if (localDocument) {
          return localDocument.observe(listener)
        }

        listener(null)

        return () => undefined
      }

      if (key === 'disabledFeatures') {
        current()
        listener([...disabled])

        const notify: Observer = (value) => listener(value)

        availabilityListeners.add(notify)

        return () => availabilityListeners.delete(notify)
      }

      const entry = { key, listener, detach: current().observe(key, listener) }

      observations.add(entry)

      return () => {
        entry.detach?.()
        observations.delete(entry)
      }
    },

    get features() {
      return features
    },

    isFeatureEnabled(id) {
      current()

      return isEnabled(id)
    },

    async setDisabledFeatures(ids) {
      const next = validateDisabled(ids)

      return enqueue(async () => {
        const live = current()

        if (
          next.size === disabled.size &&
          [...next].every((id) => disabled.has(id))
        ) {
          return
        }

        const previous = new Set(disabled)

        const apply = async (mask: Set<string>) => {
          await live.updateFeatures(runtimePolicy(mask))
          current()
          disabled.clear()
          for (const id of mask) {
            disabled.add(id)
          }
        }

        await apply(next)
        const listeners = [...availabilityListeners]

        try {
          groups.refresh()
        } catch (error) {
          await apply(previous)
          groups.refresh()
          throw error
        }

        for (const notify of listeners) {
          if (availabilityListeners.has(notify)) {
            try {
              notify([...disabled])
            } catch (error) {
              globalThis.reportError(error)
            }
          }
        }
      })
    },

    async runAction(id) {
      current()
      await runAction(id, editor)
    },

    destroy() {
      extensionsHost?.dispose()
      components.dispose()
      groups.destroy()
      templates.dispose()
      availabilityListeners.clear()
      active = false
      bindings.disposeShortcuts()
      detachObservers()
      observations.clear()
      signal?.removeEventListener('abort', stop)
      stop()
      closing ??= (async () => {
        try {
          await operations
          try {
            await session?.destroy()
          } finally {
            await localDocument?.close()
          }
        } finally {
          session = undefined
          element?.remove()
          occupied.delete(host)
        }
      })()

      return closing
    }
  } satisfies Omit<
    Editor,
    | keyof CustomEditor<Editor>
    | keyof typeof bindings.shortcuts
    | keyof Commands
    | 'toolGroups'
    | 'common'
  >

  let appearance = presentation(options, base.runAction)

  components.setToolbar(appearance.toolbar ? appearance.toolbar.actions : [])
  const groups = createToolGroups(
    extensions,
    options,
    host.ownerDocument,
    () => editor,
    components.nativeIds,
    components.mountNative,
    (id, container) => current().mountInspectorRow(id, container)
  )

  occupied.add(host)
  signal?.addEventListener('abort', stop, { once: true })

  async function start(documentData: unknown) {
    const workspace = createWorkspaceHost(host, 'Design editor')

    element = workspace.host
    const initialPresentation = appearance

    session = await startWorkspace(workspace.content, lifetime, bindings, {
      document: documentData,
      nodes: Array.from(nodes, ([id, node]) => ({ id, node })),
      collaboration,
      slots: groups.refs,
      inspectorRefs: groups.inspectorRefs,
      layout: components.layout,
      availableActions: actions.map(({ id, label }) => ({
        id,
        label,

        run: () => base.runAction(id)
      })),
      inspectorTemplates: templates.sources,
      ...appearance,
      disabledFeatures: runtimePolicy(disabled),

      reopen: () => reopen()
    })
    if (initialPresentation !== appearance) {
      session.updatePresentation(appearance)
    }

    localDocument?.bind(session, lifetime.signal)
    observeKeys = Object.freeze([
      ...new Set<keyof WorkspaceObservations>([
        ...session.observeKeys,
        'disabledFeatures',
        'localSave'
      ])
    ])
  }

  function reopen(documentToRestore?: unknown) {
    if (pending || !active) {
      return pending ?? Promise.resolve()
    }

    pending = enqueue(async () => {
      if (!active) {
        return
      }

      extensionsHost?.unbind()
      groups.pause()
      detachObservers()
      const previous = session

      session = undefined
      const data = await documentToRestore

      lifetime.abort()
      await previous?.destroy()
      element.remove()
      if (active) {
        lifetime = new globalThis.AbortController()
        try {
          await start(data)
        } catch (error) {
          lifetime.abort()
          session = undefined
          element.remove()
          throw error
        }

        // The workspace is ready even if deleting the previous snapshot fails.
        // Queue deletion before any resubscribed host can commit another edit.
        try {
          if (documentToRestore === undefined) {
            await localDocument?.clear()
          }
        } finally {
          if (active) {
            for (const entry of observations) {
              entry.detach = current().observe(entry.key, entry.listener)
            }

            extensionsHost?.bind(
              element,
              designSurface(editor, nodes, current())
            )
            groups.activate()
          }
        }
      }
    }).finally(() => {
      pending = undefined
    })

    return pending ?? Promise.resolve()
  }

  try {
    if (storageKey) {
      localDocument = await openLocalDocument(storageKey)
    }

    const initialDocument = localDocument
      ? await localDocument.read()
      : options.document

    lifetime.signal.throwIfAborted()
    await start(initialDocument)
    if (localDocument) {
      await localDocument.migrate(current())
    }

    const common = Object.fromEntries(
      (Object.keys(current().common) as (keyof Common)[]).map((key) =>
        bindCommonGroup(key, () => current().common)
      )
    ) as Common

    editor = Object.assign(
      base,
      bindings.shortcuts,
      {} as CustomEditor<Editor>,
      bindMethods(current().commands, () => current().commands),
      {
        toolGroups: groups.api,
        common: Object.freeze(common),

        retrySaving: () =>
          localDocument
            ? localDocument.retry(current())
            : current().commands.retrySaving()
      }
    )
    groups.activate()
    extensionsHost = customize(
      editor,
      Object.fromEntries(
        actions.map(({ id }) => [
          id,
          current().toolKeys[id] ??
            (
              { undo: 'Mod+KeyZ', redo: 'Mod+Shift+KeyZ' } as Record<
                string,
                string
              >
            )[id] ??
            ''
        ])
      ),
      (id) => editor.runAction(id),
      bindings
    )
    Object.assign(editor, extensionsHost.api)
    extensionsHost.bind(element, designSurface(editor, nodes, current()))
    extensionsHost.start({
      ...options.customization,
      views: [
        ...(options.customization?.views ?? []),
        ...(options.extensions ?? []).flatMap((item) =>
          item.node && item.render
            ? [{ type: item.id, render: item.render }]
            : []
        )
      ]
    })

    return editor
  } catch (error) {
    await base.destroy()
    throw error
  }
}

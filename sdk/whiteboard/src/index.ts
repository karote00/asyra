import { createEditorBindings } from './workspace-host.js'
import { openWorkspace } from './workspace.js'
import {
  defineTool as tool,
  defineAction as action,
  defineExtension as extension
} from './customization.js'
export const defineTool = tool<BoardEditor>
export const defineAction = action<BoardEditor>
export const defineExtension = extension<BoardEditor>

export { renderWithRoot } from './node-views.js'
export type * from './customization.js'
import type { EmbeddedEditor, NodeDefinition, NodeFields } from './runtime.js'
import type {
  BoardEditor,
  BoardOptions,
  StorageOptions,
  SlotName
} from './types.js'
export type * from './types.js'

import { customize, type NodeView } from './customization.js'
import type { Tool } from './runtime.js'

export function defineNode<
  const D extends NodeDefinition & { render?: NodeView['render'] }
>(definition: D) {
  return definition
}

const occupied = new WeakSet<HTMLElement>()
const methods = [
  'create',
  'update',
  'remove',
  'select',
  'group',
  'ungroup',
  'copy',
  'paste',
  'rename',
  'setTool',
  'getToolShortcuts',
  'getViewport',
  'getVisibleNodes',
  'getIds',
  'getSelection',
  'getInspectorValue',
  'getTool',
  'getTitle',
  'getSaveStatus',
  'getReadOnly',
  'setReadOnly',
  'applyPublication',
  'getDocument',
  'exportPng',
  'insertImage',
  'undo',
  'redo',
  'flush'
] as const satisfies readonly (keyof EmbeddedEditor)[]
const observations = [
  'observeViewport',
  'observeNode',
  'observeIds',
  'observeSelection',
  'observeInspectorValue',
  'observeTitle',
  'observeSaveStatus',
  'observeTool',
  'subscribeDocument'
] as const satisfies readonly (keyof EmbeddedEditor)[]

/** Mount one isolated editor. Give the attached container a nonzero height. */
export async function createBoard<
  const N extends readonly NodeDefinition[] = readonly NodeDefinition[]
>(
  container: HTMLElement,
  configuration: BoardOptions<N> = {}
): Promise<BoardEditor<N>> {
  if (
    !container?.isConnected ||
    !container.ownerDocument?.defaultView ||
    container.nodeType !== 1
  ) {
    throw new Error('Attach an HTML container before creating a board')
  }

  if (occupied.has(container)) {
    throw new Error(
      'This container already owns a board; await destroy before mounting again'
    )
  }

  if (
    configuration.label !== undefined &&
    (typeof configuration.label !== 'string' || !configuration.label.trim())
  ) {
    throw new Error('The board label must be a nonempty string')
  }

  for (const [name, render] of Object.entries(configuration.slots ?? {})) {
    if (
      !['header', 'footer', 'sidebar'].includes(name) ||
      typeof render !== 'function'
    ) {
      throw new Error(
        'Slots must be header, footer or sidebar render functions'
      )
    }
  }

  const { factory, customization, nodes, ...settings } = configuration
  const views: NodeView[] = []
  const schemas = nodes?.map(
    (definition: NodeDefinition & { render?: NodeView['render'] }) => {
      const { render, ...schema } = definition

      if (render) {
        views.push({ type: schema.id, render })
      }

      return schema
    }
  )
  const bindings = createEditorBindings(factory)
  let options = {
    ...settings,
    nodes: schemas,
    ui: structuredClone(configuration.ui)
  }

  occupied.add(container)
  const lifetime = new AbortController()
  const wrapper = container.ownerDocument.createElement('div')
  const viewport = container.ownerDocument.createElement('div')

  wrapper.style.cssText =
    'display:grid;grid-template-rows:auto minmax(0,1fr) auto;grid-template-columns:minmax(0,1fr) auto;width:100%;height:100%;min-height:0;min-width:0;overflow:hidden'
  viewport.style.cssText =
    'grid-row:2;grid-column:1;position:relative;min-height:0;min-width:0;overflow:hidden'
  wrapper.append(viewport)
  container.append(wrapper)
  type Instance = Awaited<ReturnType<typeof openWorkspace>>
  let extensions: ReturnType<typeof customize<BoardEditor<N>>> | undefined
  let active: Instance | undefined
  let candidate: Instance | undefined
  let closed = false
  let replacing = false
  let closing: Promise<void> | undefined
  let queue: Promise<unknown> = Promise.resolve()
  const subscriptions = new Set<{
    install(editor: EmbeddedEditor): () => void
    release(): void
    refresh(): void
  }>()
  const slotCleanup: (() => void)[] = []

  function report(error: unknown) {
    const failure = error instanceof Error ? error : new Error(String(error))

    if (configuration.onError) {
      try {
        configuration.onError(failure)
      } catch (cause) {
        globalThis.reportError(cause)
      }
    } else {
      globalThis.reportError(failure)
    }
  }

  function current() {
    if (closed) {
      throw new Error('Board is disposed')
    }

    if (replacing) {
      throw new Error('Await document replacement before editing')
    }

    if (!active) {
      throw new Error('Board is not ready')
    }

    return active.editor
  }

  const abort = () => {
    lifetime.abort(configuration.signal?.reason)
    void destroy().catch(report)
  }

  function destroy() {
    if (closing) {
      return closing
    }

    extensions?.dispose()
    closed = true
    bindings.disposeShortcuts()
    lifetime.abort(new Error('Board is disposed'))
    configuration.signal?.removeEventListener('abort', abort)
    closing = (async () => {
      await queue.catch(() => undefined)
      const errors: unknown[] = []

      for (const cleanup of slotCleanup.splice(0)) {
        try {
          cleanup()
        } catch (error) {
          errors.push(error)
        }
      }

      subscriptions.forEach((subscription) => subscription.release())
      subscriptions.clear()
      try {
        await candidate?.destroy()
      } catch (error) {
        errors.push(error)
      }

      try {
        await active?.destroy()
      } catch (error) {
        errors.push(error)
      }

      wrapper.remove()
      occupied.delete(container)
      if (errors.length) {
        throw new AggregateError(errors, 'Unable to finish whiteboard cleanup')
      }
    })()

    return closing
  }

  const api: Record<string, unknown> = { destroy }

  Object.defineProperty(api, 'signal', { value: lifetime.signal })

  for (const method of methods) {
    api[method] = (...args: unknown[]) =>
      (current()[method] as (...values: unknown[]) => unknown)(...args)
  }

  for (const method of observations) {
    api[method] = (...args: unknown[]) => {
      const install = (editor: EmbeddedEditor) =>
        (editor[method] as (...values: unknown[]) => () => void)(...args)

      const entry = {
        install,
        release: install(current()),

        refresh: () => {
          if (method !== 'subscribeDocument') {
            try {
              ;(args.at(-1) as () => void)()
            } catch (error) {
              report(error)
            }
          }
        }
      }

      subscriptions.add(entry)

      return () => {
        entry.release()
        subscriptions.delete(entry)
      }
    }
  }

  Object.assign(api, {
    createNode(
      type: string,
      properties: Parameters<EmbeddedEditor['createNode']>[1],
      fields: NodeFields
    ) {
      return current().createNode(type, properties, fields)
    },

    updateFields(type: string, ids: readonly string[], fields: NodeFields) {
      const editor = current()

      if (ids.some((id) => editor.getNode(id)?.nodeType !== type)) {
        throw new Error(
          'Every selected node must match the registered type: ' + type
        )
      }

      editor.updateFields(ids, fields)
    },

    getNode(id: string, type?: string) {
      const node = current().getNode(id)

      return type === undefined || node?.nodeType === type ? node : undefined
    },

    updateUI(ui: BoardOptions<N>['ui']) {
      const snapshot = structuredClone(ui)

      current().updateUI(snapshot)
      options = { ...options, ui: snapshot }
    },

    replaceDocument(
      document: NonNullable<BoardOptions<N>['document']>,
      destination: StorageOptions = {}
    ) {
      if (closed) {
        return Promise.reject(new Error('Board is disposed'))
      }

      const replace = async () => {
        const previous = current()

        if (
          (destination.storageKey !== undefined &&
            destination.storageKey === options.storageKey) ||
          (destination.storage && destination.storage === options.storage) ||
          (destination.assets && destination.assets === options.assets)
        ) {
          throw new Error(
            'Choose a new storage destination and providers for document replacement'
          )
        }

        const nextOptions = {
          ...options,
          document,
          readOnly: previous.getReadOnly(),
          storageKey: destination.storageKey,
          storage: destination.storage,
          assets: destination.assets
        }
        const staging = container.ownerDocument.createElement('div')

        staging.style.cssText =
          'position:absolute;inset:0;visibility:hidden;pointer-events:none'
        viewport.append(staging)
        const staged = factory?.stageRuntime()
        let committed = false

        try {
          candidate = await openWorkspace(
            staging,
            nextOptions,
            lifetime.signal,
            staged ? { ...bindings, factory: staged.factory } : bindings,
            options.label ?? 'Whiteboard'
          )
          lifetime.signal.throwIfAborted()
          replacing = true
          // The original App remains live while the destination providers open.
          // Reconcile its policy before detaching any observers or retiring it.
          nextOptions.readOnly = previous.getReadOnly()
          if (candidate.editor.getReadOnly() !== nextOptions.readOnly) {
            await candidate.editor.setReadOnly(nextOptions.readOnly)
            lifetime.signal.throwIfAborted()
          }

          if (nextOptions.ui !== options.ui) {
            candidate.editor.updateUI(options.ui)
            nextOptions.ui = options.ui
          }

          for (const subscription of subscriptions) {
            subscription.release()
          }

          extensions?.unbind()
          const previousHost = active?.element.parentElement
          let retirementError: unknown

          try {
            await active?.destroy()
          } catch (error) {
            retirementError = error
          }

          lifetime.signal.throwIfAborted()
          if (previousHost && previousHost !== viewport) {
            previousHost.remove()
          }

          staged?.commit()
          active = candidate
          candidate = undefined
          options = nextOptions
          committed = true
          staging.style.cssText = 'position:absolute;inset:0'
          for (const subscription of subscriptions) {
            subscription.release = subscription.install(active.editor)
          }

          replacing = false
          bindViews()
          for (const subscription of subscriptions) {
            if (!closed) {
              subscription.refresh()
            }
          }

          if (retirementError) {
            throw retirementError
          }
        } catch (error) {
          if (!committed) {
            await candidate?.destroy()
            candidate = undefined
            staging.remove()
          }

          throw error
        } finally {
          replacing = false
        }
      }

      const pending = queue.then(replace)

      queue = pending.catch(() => undefined)

      return pending
    }
  })

  function bindViews() {
    if (!active || !extensions) {
      throw new Error('Board not ready')
    }

    const instance = active
    const source = instance.editor

    extensions.bind(instance.element, {
      viewport: () => source.getViewport(),

      *visible(width, height, types) {
        const { position, scale } = source.getViewport()

        for (const n of source.getVisibleNodes(
          {
            x: -position.x / scale,
            y: -position.y / scale,
            width: width / scale,
            height: height / scale
          },
          [...types]
        )) {
          yield {
            id: n.id,
            type: n.nodeType,
            fields: n.fields,
            scale,
            width: n.width,
            height: n.height,
            rotation: n.rotation,
            x: position.x + n.x * scale,
            y: position.y + n.y * scale
          }
        }
      },

      update(type, id, patch) {
        if (current() !== source || source.getNode(id)?.nodeType !== type) {
          throw new Error('Retired node')
        }

        source.updateFields([id], patch)
      },

      observe(fn) {
        const releases = [
          source.observeViewport(fn),
          source.subscribeDocument(fn),
          source.observeIds(fn)
        ]

        return () => releases.forEach((off) => off())
      }
    })
  }

  configuration.signal?.addEventListener('abort', abort, { once: true })
  try {
    configuration.signal?.throwIfAborted()
    const opening = openWorkspace(
      viewport,
      options,
      lifetime.signal,
      bindings,
      options.label ?? 'Whiteboard'
    )

    queue = opening
    active = await opening
    const editor = Object.assign(
      api,
      bindings.shortcuts
    ) as unknown as BoardEditor<N>

    extensions = customize(
      editor,
      {
        ...active.editor.getToolShortcuts(),
        undo: 'Mod+KeyZ',
        redo: 'Mod+Shift+KeyZ'
      },
      (id) =>
        id === 'undo' || id === 'redo'
          ? editor[id]()
          : editor.setTool(id as Tool),
      bindings
    )
    Object.assign(editor, extensions.api)
    bindViews()
    extensions.start({
      ...customization,
      views: [...views, ...(customization?.views ?? [])]
    })
    lifetime.signal.throwIfAborted()
    for (const [name, render] of Object.entries(options.slots ?? {}) as [
      SlotName,
      NonNullable<BoardOptions<N>['slots']>[SlotName]
    ][]) {
      if (!render) {
        continue
      }

      const target = container.ownerDocument.createElement('div')

      target.dataset.boardSlot = name
      target.style.cssText =
        name === 'sidebar'
          ? 'grid-column:2;grid-row:2;max-width:40vw;overflow:auto;min-height:0'
          : 'grid-column:1 / -1;grid-row:' +
            (name === 'header' ? '1' : '3') +
            ';min-width:0;overflow:auto'
      wrapper.append(target)
      const cleanup = render(target, editor)

      if (cleanup !== undefined && typeof cleanup !== 'function') {
        throw new Error('A slot must return a cleanup function or undefined')
      }

      if (cleanup) {
        slotCleanup.push(cleanup)
      }
    }

    return editor
  } catch (error) {
    await destroy()
    throw error
  }
}

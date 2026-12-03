import { TOOL_SHORTCUTS } from '../config/shortcuts'
import { readInspectorValue, observeInspectorValue } from './inspector'
import type { InspectorField } from '../init/inspector-properties'
import { saveStatusMessage } from '../persistence/save-state'
import { mountWorkspace, type MountSurface } from '../workspace'
import {
  createAssets,
  openAssets,
  type AssetRepository,
  type AssetRecord
} from '../assets/store'
import { openJournal, type BoardJournal } from '../persistence/journal'
import {
  readPortableDocument,
  type PortableDocument
} from '../persistence/document'
import { documentPublication } from '../persistence/publication'
import { captureDocument, exportPng } from '../persistence/transfer'
import { insertImage } from '../controllers/document'
import type { NodeDefinition } from '../domain/extensions'
import type { BoardValues, NodeFields, NodeKind } from '../domain/model'
import type { SharedPublication } from '@asyra/core'
import type { Tool } from '../controllers/board'
import type { WorkspaceViewOptions } from '../app/presentation'

export interface EmbeddedOptions {
  onError?(error: Error): void
  document?: PortableDocument
  nodes?: readonly NodeDefinition[]
  readOnly?: boolean
  storageKey?: string
  storage?: BoardJournal
  assets?: AssetRepository
  signal?: AbortSignal
  ui?: Omit<WorkspaceViewOptions, 'embedded'>
}

/** The document-session owns all providers and their actual asynchronous work. */
export async function mountEmbedded(
  container: HTMLElement,
  options: EmbeddedOptions = {},
  mountSurface?: MountSurface
) {
  if (options.storage && options.storageKey !== undefined) {
    throw new Error('Choose storageKey or a host storage provider, not both')
  }

  if (
    options.storageKey !== undefined &&
    (typeof options.storageKey !== 'string' ||
      !options.storageKey.trim() ||
      options.storageKey.length > 256)
  ) {
    throw new Error('storageKey must contain 1 to 256 characters')
  }

  if (options.readOnly !== undefined && typeof options.readOnly !== 'boolean') {
    throw new Error('readOnly must be a boolean')
  }

  for (const [name, provider, methods] of [
    ['storage', options.storage, ['read', 'initialize', 'append', 'close']],
    ['assets', options.assets, ['get', 'put', 'close']]
  ] as const) {
    if (
      provider !== undefined &&
      (!provider ||
        methods.some(
          (method) =>
            typeof (provider as unknown as Record<string, unknown>)[method] !==
            'function'
        ))
    ) {
      throw new Error(
        'Provide a complete ' + name + ' provider: ' + methods.join(', ')
      )
    }
  }

  let storage: BoardJournal | undefined
  let assets: ReturnType<typeof createAssets> | undefined
  let closed = false
  const subscriptions = new Set<() => void>()
  const publications = new Set<(value: SharedPublication) => void>()

  function notify<T>(listener: (value: T) => void, value: T) {
    if (closed) {
      return
    }

    try {
      listener(value)
    } catch (cause) {
      const error = new Error('A host callback failed', { cause })

      if (options.onError) {
        try {
          options.onError(error)
        } catch (error) {
          globalThis.reportError(error)
        }
      } else {
        globalThis.reportError(error)
      }
    }
  }

  const workspace = await mountWorkspace(container, {
    mountSurface,
    signal: options.signal,
    presentation: { ...options.ui, embedded: true },

    async open() {
      const initial = options.document
        ? readPortableDocument(JSON.stringify(options.document))
        : undefined

      try {
        storage =
          options.storage ??
          (options.storageKey
            ? await openJournal(options.storageKey)
            : undefined)
        const restored = await storage?.read()

        if (
          restored &&
          (!Array.isArray(restored.records) ||
            (!restored.checkpoint && restored.records.length > 0))
        ) {
          throw new Error(
            'Storage must return a checkpoint before its ordered records'
          )
        }

        if (initial && restored?.checkpoint) {
          throw new Error(
            'This storage key already contains a board; open it without an initial document'
          )
        }

        if (options.assets) {
          assets = createAssets(options.assets)
        } else if (options.storageKey || options.storage) {
          assets = await openAssets()
        } else {
          const records = new Map<string, AssetRecord>()

          assets = createAssets({
            get: async (id) => records.get(id),

            put: async (record) => {
              records.set(record.id, record)
            },

            close: () => records.clear()
          })
        }

        if (initial) {
          await assets.import(initial.assets ?? [])
        }

        return {
          options: {
            nodes: options.nodes,
            validateDocument: true,
            assets,
            journal: storage,
            document: restored?.checkpoint ?? initial?.core,
            records: restored?.records.map((record) => record.publication),
            initializeDocument: Boolean(initial && storage),
            storageLocation: options.storage ? 'host' : 'device',
            readOnly: options.readOnly,

            onPublication(value: SharedPublication) {
              const publication = documentPublication(value)

              if (!closed && publication) {
                for (const listener of publications) {
                  notify(listener, structuredClone(publication))
                }
              }
            }
          },

          activate: () => undefined,

          async cancel() {
            try {
              await storage?.close()
            } finally {
              await assets?.dispose()
            }
          }
        }
      } catch (error) {
        try {
          await storage?.close()
        } finally {
          await assets?.dispose()
        }

        throw error
      }
    }
  })
  const { session, controller } = workspace
  let closing: Promise<void> | undefined

  function admit() {
    if (closed) {
      throw new Error('Board is disposed')
    }
  }

  function subscribe(install: () => () => void) {
    admit()
    const release = install()

    const unsubscribe = () => {
      release()
      subscriptions.delete(unsubscribe)
    }

    subscriptions.add(unsubscribe)

    return unsubscribe
  }

  return {
    create(kind: NodeKind, values?: Partial<BoardValues>) {
      admit()

      return session.commands.create(kind, values)
    },

    createNode(
      type: string,
      values?: Partial<BoardValues>,
      fields?: NodeFields
    ) {
      admit()

      return session.commands.createNode(type, values, fields)
    },

    update(ids: readonly string[], values: Partial<BoardValues>) {
      admit()
      session.commands.update(ids, values)
    },

    updateFields(ids: readonly string[], fields: NodeFields) {
      admit()
      session.commands.updateFields(ids, fields)
    },

    remove(ids: readonly string[]) {
      admit()
      session.commands.remove(ids)
    },

    select(ids: readonly string[]) {
      admit()
      controller.select(ids)
    },

    group(ids: readonly string[]) {
      admit()

      return session.commands.group(ids)
    },

    ungroup(id: string) {
      admit()

      return session.commands.ungroup(id)
    },

    copy(ids: readonly string[]) {
      admit()

      return session.commands.copy(ids)
    },

    paste(nodes: Parameters<typeof session.commands.paste>[0]) {
      admit()

      return session.commands.paste(nodes)
    },

    rename(name: string) {
      admit()
      session.commands.rename(name)
    },

    setTool(tool: Tool) {
      admit()

      return controller.tool(tool)
    },

    async setReadOnly(value: boolean) {
      admit()
      if (typeof value !== 'boolean') {
        throw new Error('readOnly must be a boolean')
      }

      await session.setReadOnly(value)
      if (value) {
        await controller.tool('select')
      }

      workspace.updatePresentation({ ...options.ui, embedded: true })
    },

    updateUI(ui: EmbeddedOptions['ui']) {
      admit()
      workspace.updatePresentation({ ...ui, embedded: true })
      options = { ...options, ui }
    },

    getInspectorValue<K extends InspectorField>(field: K) {
      admit()

      return readInspectorValue(session.core, field)
    },

    observeInspectorValue(field: InspectorField, listener: () => void) {
      return subscribe(() =>
        observeInspectorValue(session.core, field, () =>
          notify(listener, undefined)
        )
      )
    },

    getNode(id: string) {
      admit()

      return structuredClone(session.projection.get(id))
    },

    getToolShortcuts() {
      admit()

      return { ...TOOL_SHORTCUTS }
    },

    getViewport() {
      admit()

      return {
        position: { ...controller.get('camera') },
        scale: controller.get('zoom')
      }
    },

    getVisibleNodes(
      bounds: { x: number; y: number; width: number; height: number },
      types: readonly string[]
    ) {
      admit()
      const candidates = session.core.getElementIdsInBounds(bounds)
      const result = []

      for (const id of session.projection
        .sortForPicking(candidates)
        .reverse()) {
        const node = session.projection.worldNodes.get(id)

        if (
          node &&
          node.opacity > 0 &&
          types.includes(node.nodeType) &&
          session.core.getElementMetadata(id)?.visible !== false
        ) {
          result.push(structuredClone(node))
        }
      }

      return result
    },

    observeViewport(listener: () => void) {
      return subscribe(() => {
        const pan = controller.subscribe('camera', listener)
        const zoom = controller.subscribe('zoom', listener)

        return () => {
          pan()
          zoom()
        }
      })
    },

    getIds() {
      admit()

      return [...session.projection.getIds()]
    },

    getSelection() {
      admit()

      return [...controller.get('selected')]
    },

    getTool() {
      admit()

      return controller.get('tool')
    },

    getTitle() {
      admit()

      return session.title.get()
    },

    getSaveStatus() {
      admit()

      return saveStatusMessage(
        session.saveStatus.get(),
        session.storageLocation
      )
    },

    getReadOnly() {
      admit()

      return session.readOnly
    },

    observeNode(id: string, listener: () => void) {
      return subscribe(() =>
        session.projection.subscribe(id, () => notify(listener, undefined))
      )
    },

    observeIds(listener: () => void) {
      return subscribe(() =>
        session.projection.subscribeIds(() => notify(listener, undefined))
      )
    },

    observeSelection(listener: () => void) {
      return subscribe(() =>
        controller.subscribe('selected', () => notify(listener, undefined))
      )
    },

    observeTitle(listener: () => void) {
      return subscribe(() =>
        session.title.subscribe(() => notify(listener, undefined))
      )
    },

    observeSaveStatus(listener: () => void) {
      return subscribe(() =>
        session.saveStatus.subscribe(() => notify(listener, undefined))
      )
    },

    observeTool(listener: () => void) {
      return subscribe(() =>
        controller.subscribe('tool', () => notify(listener, undefined))
      )
    },

    subscribeDocument(listener: (value: SharedPublication) => void) {
      return subscribe(() => {
        publications.add(listener)

        return () => {
          publications.delete(listener)
        }
      })
    },

    async applyPublication(value: SharedPublication, own = false) {
      admit()
      await session.applyPublication(value, own)
    },

    async getDocument() {
      admit()

      return captureDocument(session)
    },

    async exportPng() {
      admit()

      return exportPng(session)
    },

    async insertImage(blob: Blob) {
      admit()

      return insertImage(controller, blob)
    },

    async undo() {
      admit()
      await session.undo()
    },

    async redo() {
      admit()
      await session.redo()
    },

    async flush() {
      admit()
      await session.retrySaving()
    },

    destroy() {
      if (closing) {
        return closing
      }

      closed = true
      subscriptions.forEach((release) => release())
      publications.clear()
      closing = workspace.destroy()

      return closing
    }
  }
}

export type EmbeddedEditor = Awaited<ReturnType<typeof mountEmbedded>>

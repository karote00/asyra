import { publicationAssets } from '../collaboration/publication-assets'
import {
  needsRecovery,
  retrySaving
} from '@asyra/collaboration/document/recovery'
import { createGeometryImport } from '../persistence/geometry-import'
import type {
  CollaborationDebugHandle,
  CollaborationSessionState
} from '@asyra/collaboration/document/session'
import { registerInspectorProperties } from './inspector-properties'
import {
  PREVIEW_PROPERTY,
  PAN_PROPERTY,
  DRAFT_PROPERTY,
  STATUS_PROPERTY
} from '../config/system-properties'
import type { ViewState } from '../controllers/board'
import { createNodeRegistry, type NodeDefinition } from '../domain/extensions'
import { EventTypes } from '@asyra/reactive-events'
import { admittedChanges } from '../collaboration/apply'
import { idCounter, SharedDataChannelNames } from '@asyra/utils'
import { referencedAssets, type Assets } from '../assets/store'
import { observableValue } from '../projections/value'
import {
  documentPublication,
  publicationChanges
} from '../persistence/publication'
import { createSaveQueue, type BoardJournal } from '../persistence/journal'
import {
  saveStatusMessage,
  type SaveLocation,
  type SaveState
} from '../persistence/save-state'
import { createBoardStrategy } from '../render-app/strategy'
import { BoardGeometry } from '../projections/board'
import {
  undoWithRenderPolicy,
  redoWithRenderPolicy
} from '@asyra/reactive-events'
import { type SharedPublication } from '@asyra/factory'
import { applyPreset, PresetDefaults } from '@asyra/preset'
import type { CoreRawData } from '@asyra/utils'
import { BOARD_COMPONENT, BOARD_FRAME } from '../domain/model'
import { registerBoardProperties } from './board-properties'
import { createBoardCommands } from '../common-apis/board'
import { registerBoardFeatures } from '../features/commands'
import { getCore, retireCore } from './core-context'

export function createSession(
  options: {
    nodes?: readonly NodeDefinition[]
    validateDocument?: boolean
    initializeDocument?: boolean
    storageLocation?: SaveLocation
    socket?: { fileId: string; actorId: string; endpoint: string }
    actorId?: string
    assets?: Assets
    readOnly?: boolean
    document?: CoreRawData
    journal?: BoardJournal
    records?: readonly SharedPublication[]
    onSaveStatus?: (message: string) => void
    onPublication?: (value: SharedPublication) => void
  } = {}
) {
  const nodes = createNodeRegistry(options.nodes)

  const geometryImport = createGeometryImport()
  const initialDocument =
    options.document && geometryImport.checkpoint(options.document)

  if (initialDocument) {
    nodes.document(initialDocument)
  }

  const core = getCore()
  let readOnly = options.readOnly === true
  let disposed = false
  let starting: Promise<void> | undefined
  let disposal: Promise<void> | undefined

  applyPreset(core, {
    enginePointerEvents: 'move',
    pointerMoveDuringDrag: false,
    defaults: [
      PresetDefaults.BASIC_SHAPES,
      PresetDefaults.INPUT,
      PresetDefaults.VIEWPORT,
      PresetDefaults.SELECTION,
      PresetDefaults.CONTAINERS,
      PresetDefaults.UI_CONTEXT
    ]
  })
  const projection = new BoardGeometry(core, nodes.geometry)

  core.defineSystemProperty(PAN_PROPERTY, false)
  core.defineUIProperty<ViewState['draft']>(DRAFT_PROPERTY, {
    defaultValue: null
  })
  core.defineUIProperty(STATUS_PROPERTY, { defaultValue: 'Ready' })
  core.defineSystemProperty<ViewState['preview']>(PREVIEW_PROPERTY, null)
  const properties = registerBoardProperties(core)

  for (const type of [BOARD_COMPONENT, BOARD_FRAME]) {
    core.defineComponent({
      type,
      idPrefix: type === BOARD_FRAME ? 'frame' : 'node',
      namePrefix: 'Object',
      isContainer: type === BOARD_FRAME,
      properties
    })
    core.registerRenderStrategy(
      type,
      createBoardStrategy(options.assets, core, projection)
    )
  }

  registerInspectorProperties(core)
  core.setLoadSource({
    name: 'board-document',

    load: async () =>
      initialDocument ??
      ({
        version: '1.0.0',
        sceneTree: { workspace: '', workspaceList: [], elements: {} },
        props: {}
      } as unknown as CoreRawData)
  })

  core.registerRenderLayer(projection.labelViewport.layer())
  const feature = registerBoardFeatures(
    core,
    createBoardCommands(
      core,
      () => !disposed && !readOnly,
      projection,
      (id) => options.assets?.has(id) === true,
      nodes
    )
  )
  // Only the gesture owner may retain a settlement callback and its origin.
  const publicCommands = {
    ...feature.api,

    preview(updates: Parameters<typeof feature.api.preview>[0]) {
      feature.api.preview(updates)
    }
  }
  const storageLocation = options.storageLocation ?? 'device'
  let socket: CollaborationDebugHandle | undefined
  let stopObserving: (() => void) | undefined
  const saveStatus = observableValue<SaveState>({
    phase: options.journal || options.socket ? 'opening' : 'temporary'
  })
  const saveQueue = options.journal
    ? createSaveQueue(options.journal, (state) => {
        saveStatus.set(state)
        options.onSaveStatus?.(saveStatusMessage(state, storageLocation))
      })
    : undefined
  const title = observableValue('Untitled board')

  function refreshTitle() {
    const id = core.getCurrentWorkspaceId()
    const name = id ? core.getElementMetadata(id)?.name : undefined

    if (typeof name === 'string') {
      title.set(name)
    }
  }

  function projectTitle(p: SharedPublication) {
    const id = core.getCurrentWorkspaceId()

    if (
      p.slices.some((slice) =>
        slice.batches.some(
          (batch) =>
            batch.channel === SharedDataChannelNames.SCENE_TREE &&
            batch.deliveries.some(
              (delivery) =>
                delivery.eventName === EventTypes.UPDATE_ELEMENT_DATA &&
                (delivery.payload as { id?: string }).id === id
            )
        )
      )
    ) {
      refreshTitle()
    }
  }

  const release = core.subscribeToSharedPublication(
    (p) => {
      projectTitle(p)
      options.onPublication?.(p)
      if (saveQueue) {
        const document = documentPublication(p)

        if (document) {
          saveQueue.append(document)
        }
      }
    },
    { scope: 'transaction' }
  )

  core.registerRuntimeCleanup('board-session', async () => {
    try {
      await saveQueue?.close()
    } finally {
      try {
        await options.journal?.close()
      } finally {
        release()
        stopObserving?.()
        projection.dispose()
        saveStatus.dispose()
        title.dispose()
        await options.assets?.dispose()
      }
    }
  })

  return {
    core,
    assets: options.assets,

    get readOnly() {
      return readOnly
    },

    setReadOnly(value: boolean) {
      if (disposed) {
        throw new Error('Board is disposed')
      }

      if (typeof value !== 'boolean') {
        throw new Error('readOnly must be a boolean')
      }

      readOnly = value
      if (value) {
        return core.getSessionManager().cancelActiveSessions({
          ...core.getSystemContextSnapshot(),
          detail: { cancelled: true, cancelledBy: 'board-read-only' }
        })
      }

      return Promise.resolve()
    },

    commands: Object.fromEntries(
      Object.entries(publicCommands).map(([key, action]) => [
        key,
        (...args: unknown[]) => {
          if (disposed) {
            throw new Error('Board is disposed')
          }

          if (core.getSessionManager().getAllActiveSessions().size) {
            throw new Error('Board is busy with an active gesture')
          }

          return (action as (...args: unknown[]) => unknown)(...args)
        }
      ])
    ) as typeof publicCommands,
    interactionCommands: feature.api,
    projection,
    saveStatus,
    storageLocation,
    title,

    retrySaving() {
      if (!socket) {
        return saveQueue?.retry()
      }

      if (needsRecovery(socket.getSessionState())) {
        return retrySaving({
          session: socket,

          reopen: () => window.location.reload()
        })
      }

      return socket.reconnect()
    },

    async applyPublication(publication: SharedPublication, own = false) {
      if (disposed) {
        throw new Error('Board is disposed')
      }

      const slices = admittedChanges(core, publication, own)

      nodes.changes(core, slices)

      await core.applyRemoteCanonicalChangeSlices({
        origin: publication.origin,
        slices
      })
      if (disposed) {
        return
      }

      projectTitle(publication)
    },

    start(container: HTMLElement) {
      if (disposed) {
        return Promise.reject(new Error('Board is disposed'))
      }

      starting ??= (async () => {
        if (options.socket) {
          const { documentAssets } =
            await import('../collaboration/document-assets')
          const images =
            options.assets && documentAssets(options.socket, options.assets)
          const { createCollaborationDocumentSession } =
            await import('@asyra/collaboration/document/session')

          const update = (state: CollaborationSessionState) => {
            if (needsRecovery(state)) {
              saveStatus.set({
                phase: 'error',
                error:
                  state.notification?.message ?? 'Document requires recovery'
              })
            } else if (state.sendBlocked) {
              saveStatus.set({
                phase: 'error',
                error:
                  'An image could not be uploaded. Retry saving to send the pending changes.'
              })
            } else if (state.connection === 'disconnected') {
              saveStatus.set({
                phase: 'saving',
                error: 'Offline. Changes are waiting for the server.'
              })
            } else {
              saveStatus.set({
                phase: state.sync === 'synced' ? 'saved' : 'saving'
              })
            }
          }

          core.registerCollaborationSession(
            createCollaborationDocumentSession({
              ...options.socket,
              runtime: core,
              beforeSend: images?.beforeSend,
              beforeReceive: images?.beforeReceive,

              async validateCheckpoint(document) {
                await images?.prepareCheckpoint(document as CoreRawData)
                nodes.document(document as CoreRawData)
              },

              beforeApply({ slices }) {
                nodes.changes(core, slices)
              },

              afterApply: refreshTitle,

              onActive(handle) {
                socket = handle
                stopObserving = handle.onSessionStateChange(update)
                update(handle.getSessionState())
              }
            })
          )
        }

        if (options.validateDocument && initialDocument) {
          const diagnostics = core.preflightLoad(initialDocument)

          if (diagnostics.length) {
            throw new Error(
              'Invalid stored board: ' +
                diagnostics
                  .map((value) => value.path + ': ' + value.message)
                  .join('; ')
            )
          }
        }

        const ids = initialDocument ? referencedAssets(initialDocument) : []

        for (const record of options.records ?? []) {
          ids.push(...publicationAssets(record))
        }

        if (ids.length && !options.assets) {
          throw new Error('Image provider is missing')
        }

        await options.assets?.prepare(ids)

        return core.start(container, {
          width: 800,
          height: 600,
          backgroundColor: 0xf8fafc,
          backgroundAlpha: 0
        })
      })().then(async () => {
        idCounter.setNamespace(options.actorId ?? crypto.randomUUID())
        for (const record of options.records ?? []) {
          const slices = publicationChanges(record).map((slice) =>
            slice.map(geometryImport.change)
          )

          nodes.changes(core, slices)
          await core.applyRemoteCanonicalChangeSlices({
            origin: record.origin,
            slices
          })
        }

        projection.initialize()
        refreshTitle()
        if (
          options.journal &&
          (!initialDocument || options.initializeDocument)
        ) {
          await options.journal.initialize(await core.save())
        }

        if (options.journal) {
          saveStatus.set({ phase: 'saved' })
        }
      })

      return starting
    },

    async undo() {
      if (disposed || readOnly) {
        throw new Error('Board is read-only or disposed')
      }

      await core.getSessionManager().runAfterCancellingActiveSessions(
        () => core.getSystemContextSnapshot(),
        () => undoWithRenderPolicy({ mode: 'atomic' }),
        'board-undo'
      )
    },

    async redo() {
      if (disposed || readOnly) {
        throw new Error('Board is read-only or disposed')
      }

      await core.getSessionManager().runAfterCancellingActiveSessions(
        () => core.getSystemContextSnapshot(),
        () => redoWithRenderPolicy({ mode: 'atomic' }),
        'board-redo'
      )
    },

    dispose() {
      if (disposal) {
        return disposal
      }

      disposed = true
      disposal = retireCore(starting?.catch(() => undefined))

      return disposal
    }
  }
}

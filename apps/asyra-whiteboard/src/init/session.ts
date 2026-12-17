import { registerInspectorProperties } from './inspector-properties'
import {
  TRANSLATION_PROPERTY,
  PREVIEW_PROPERTY,
  PAN_PROPERTY,
  DRAFT_PROPERTY,
  STATUS_PROPERTY
} from '../config/system-properties'
import type { ViewState } from '../controllers/board'
import { createNodeRegistry, type NodeDefinition } from '../domain/extensions'
import { EventTypes } from '@asyra/core/contracts'
import { admittedChanges } from '../collaboration/apply'
import { idCounter } from '@asyra/utils'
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
import { BoardProjection } from '../projections/board'
import {
  getSessionManager,
  undoWithRenderPolicy,
  redoWithRenderPolicy,
  type SharedPublication
} from '@asyra/core'
import { applyPreset, PresetDefaults } from '@asyra/preset'
import type { CoreRawData } from '@asyra/utils'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  BOARD_PROPERTY,
  DEFAULT_VALUES,
  propertySchema
} from '../domain/model'
import { createBoardCommands } from '../common-apis/board'
import { registerBoardFeatures } from '../features/commands'
import { getCore, retireCore } from './core-context'

export function createSession(
  options: {
    nodes?: readonly NodeDefinition[]
    validateDocument?: boolean
    initializeDocument?: boolean
    storageLocation?: SaveLocation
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

  if (options.document) {
    nodes.document(options.document)
  }

  const core = getCore()
  let readOnly = options.readOnly === true
  let disposed = false
  let starting: Promise<void> | undefined
  let disposal: Promise<void> | undefined

  applyPreset(core, {
    liveComputedUI: true,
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
  const projection = new BoardProjection(core, nodes.geometry)

  core.defineSystemProperty<{ x: number; y: number } | null>(
    TRANSLATION_PROPERTY,
    null
  )
  core.defineSystemProperty(PAN_PROPERTY, false)
  core.defineUIProperty<ViewState['draft']>(DRAFT_PROPERTY, {
    defaultValue: null
  })
  core.defineUIProperty(STATUS_PROPERTY, { defaultValue: 'Ready' })
  core.defineSystemProperty<ViewState['preview']>(PREVIEW_PROPERTY, null)
  core.definePropertyComponent({
    type: BOARD_PROPERTY,
    defaults: { ...DEFAULT_VALUES },
    persistKeys: Object.keys(DEFAULT_VALUES),
    valueKeys: Object.keys(DEFAULT_VALUES)
  })
  for (const type of [BOARD_COMPONENT, BOARD_FRAME]) {
    core.defineComponent({
      type,
      idPrefix: type === BOARD_FRAME ? 'frame' : 'node',
      namePrefix: 'Object',
      isContainer: type === BOARD_FRAME,
      properties: [
        {
          name: BOARD_PROPERTY,
          type: BOARD_PROPERTY,
          alias: Object.keys(DEFAULT_VALUES),
          ...(type === BOARD_COMPONENT ? { schema: propertySchema() } : {})
        }
      ]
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
      options.document ??
      ({
        version: '1.0.0',
        sceneTree: { workspace: '', workspaceList: [], elements: {} },
        props: {}
      } as unknown as CoreRawData)
  })

  core.registerRenderLayer(projection.labelViewport.layer())
  const feature = registerBoardFeatures(
    createBoardCommands(
      core,
      () => !disposed && !readOnly,
      projection,
      (id) => options.assets?.has(id) === true,
      nodes
    )
  )
  const storageLocation = options.storageLocation ?? 'device'
  const saveStatus = observableValue<SaveState>({
    phase: options.journal ? 'opening' : 'temporary'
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
    const name = id ? core.getElementData(id)?.name : undefined

    if (typeof name === 'string') {
      title.set(name)
    }
  }

  function projectTitle(p: SharedPublication) {
    const id = core.getCurrentWorkspaceId()

    if (
      p.slices.some((slice) =>
        slice.batches.some((batch) =>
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

  const release = core.subscribeToSharedPublication((p) => {
    projectTitle(p)
    projection.publication(p)
    options.onPublication?.(p)
    const document = documentPublication(p)

    if (document) {
      saveQueue?.append(document)
    }
  })

  core.registerRuntimeCleanup('board-session', async () => {
    try {
      await saveQueue?.close()
    } finally {
      try {
        await options.journal?.close()
      } finally {
        release()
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
        return getSessionManager().cancelActiveSessions({
          ...core.getSystemContextSnapshot(),
          detail: { cancelled: true, cancelledBy: 'board-read-only' }
        })
      }

      return Promise.resolve()
    },

    commands: Object.fromEntries(
      Object.entries(feature.api).map(([key, action]) => [
        key,
        (...args: unknown[]) => {
          if (disposed) {
            throw new Error('Board is disposed')
          }

          if (getSessionManager().getAllActiveSessions().size) {
            throw new Error('Board is busy with an active gesture')
          }

          return (action as (...args: unknown[]) => unknown)(...args)
        }
      ])
    ) as typeof feature.api,
    interactionCommands: feature.api,
    projection,
    saveStatus,
    storageLocation,
    title,

    retrySaving: () => saveQueue?.retry(),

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
      projection.publication(publication)
    },

    start(container: HTMLElement) {
      if (disposed) {
        return Promise.reject(new Error('Board is disposed'))
      }

      starting ??= (async () => {
        if (options.validateDocument && options.document) {
          const diagnostics = core.preflightLoad(options.document)

          if (diagnostics.length) {
            throw new Error(
              'Invalid stored board: ' +
                diagnostics
                  .map((value) => value.path + ': ' + value.message)
                  .join('; ')
            )
          }
        }

        const ids = options.document ? referencedAssets(options.document) : []

        for (const record of options.records ?? []) {
          for (const slice of record.slices) {
            for (const batch of slice.batches) {
              for (const delivery of batch.deliveries) {
                const payload = delivery.payload as {
                  key?: string
                  after?: unknown
                  data?: { assetId?: unknown }[]
                }

                if (
                  payload.key === 'assetId' &&
                  typeof payload.after === 'string' &&
                  payload.after
                ) {
                  ids.push(payload.after)
                }

                if (Array.isArray(payload.data)) {
                  for (const data of payload.data) {
                    if (typeof data.assetId === 'string' && data.assetId) {
                      ids.push(data.assetId)
                    }
                  }
                }
              }
            }
          }
        }

        if (ids.length && !options.assets) {
          throw new Error('Image provider is missing')
        }

        await options.assets?.prepare(ids)

        return core.start(container, {
          width: 800,
          height: 600,
          backgroundColor: 0xf8fafc
        })
      })().then(async () => {
        idCounter.setNamespace(options.actorId ?? crypto.randomUUID())
        for (const record of options.records ?? []) {
          const slices = publicationChanges(record)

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
          (!options.document || options.initializeDocument)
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

      await getSessionManager().runAfterCancellingActiveSessions(
        () => core.getSystemContextSnapshot(),
        () => undoWithRenderPolicy({ mode: 'atomic' }),
        'board-undo'
      )
    },

    async redo() {
      if (disposed || readOnly) {
        throw new Error('Board is read-only or disposed')
      }

      await getSessionManager().runAfterCancellingActiveSessions(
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

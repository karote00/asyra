import initialCore, {
  BaseSelection,
  EventTypes,
  undoWithRenderPolicy,
  redoWithRenderPolicy,
  type SharedPublication
} from '@asyra/core'
import { applyPreset, PresetProfiles } from '@asyra/preset'
import {
  SpatialLayer,
  SpatialBoundsOwner,
  readSpatialCamera,
  fitSpatialCameraBounds,
  orbitSpatialCamera,
  panSpatialCamera,
  dollySpatialCamera,
  spatialCameraDistance,
  type SpatialCamera
} from '@asyra/preset/spatial'
import {
  SharedDataChannelNames,
  SELECTION_ACTIONS,
  type CoreRawData
} from '@asyra/utils'
import { registerMemberSchema } from './schema.js'
import { MemberKeys } from '../domain/member.js'
import { ModelProjection } from '../derived-state/model.js'
import { createMemberCommands } from '../common-apis/members.js'
import { createDocumentStorage } from '../persistence/document.js'

export const ViewKeys = Object.freeze({
  ready: 'model.ready',
  selected: 'model.selected',
  status: 'model.status',
  dirty: 'model.dirty',
  saved: 'model.saved',
  saveError: 'model.save-error',
  frame: 'model.frame',
  direction: 'model.view-direction',
  selection: 'model-members'
})
let owner = initialCore,
  active = false

const empty = (): CoreRawData =>
  ({
    version: '1.0.0',
    props: {},
    sceneTree: { workspace: '', workspaceList: [], elements: {} }
  }) as unknown as CoreRawData

export async function startModel(
  host: HTMLElement,
  storage: Pick<Storage, 'getItem' | 'setItem'> = window.localStorage
) {
  if (active) {
    throw new Error('Dispose the previous model session first')
  }

  active = true
  const core = owner
  let disposed = false,
    revision = 0,
    savedRevision = 0,
    frame = 0
  let timer: ReturnType<typeof setTimeout> | undefined,
    cleanup: Promise<void> | undefined
  const pending: SharedPublication[] = []
  const releases: (() => void)[] = []

  const size = () => ({
    width: Math.max(200, host.clientWidth),
    height: Math.max(200, host.clientHeight)
  })

  const model = new ModelProjection(core),
    bounds = new SpatialBoundsOwner()
  let camera: SpatialCamera = readSpatialCamera({
    kind: 'camera',
    position: [18, 14, 22],
    target: [0, 2, 0],
    fov: 40,
    near: 0.05,
    far: 10000
  })
  const layer = new SpatialLayer(() => {
    if (!disposed) {
      core.setSystemProperty(ViewKeys.frame, ++frame)
    }
  })
  let starting: Promise<void> | undefined
  let documents: ReturnType<typeof createDocumentStorage> | undefined
  let loading = false

  const autosave = () => {
    if (loading || !documents) {
      return
    }

    void documents.save().catch((error) => {
      if (!disposed) {
        core.setUIProperty(
          ViewKeys.saveError,
          `Could not save - ${String(error)}`
        )
      }
    })
  }

  const dispose = () => {
    if (cleanup) {
      return cleanup
    }

    disposed = true
    if (timer !== undefined) {
      clearTimeout(timer)
    }

    releases
      .splice(0)
      .reverse()
      .forEach((fn) => fn())
    cleanup = (async () => {
      await starting?.catch(() => undefined)
      await documents?.settled()
      core.unregisterRenderLayer(layer.registration.name)
      layer.dispose()
      bounds.dispose()
      model.dispose()
      owner = await core.resetRuntime()
      active = false
    })()

    return cleanup
  }

  try {
    registerMemberSchema(core)
    for (const channel of [
      SharedDataChannelNames.SCENE_TREE,
      SharedDataChannelNames.PROPS,
      SharedDataChannelNames.SELECTION
    ]) {
      if (!core.hasSharedDataChannel(channel)) {
        core.registerSharedDataChannel(
          channel,
          core.createLocalSharedDataChannel()
        )
      }
    }

    core.defineSelection(
      ViewKeys.selection,
      new BaseSelection({
        selectionType: ViewKeys.selection,
        selectAction: SELECTION_ACTIONS.SELECT_ELEMENTS,
        eventName: EventTypes.SELECT_ELEMENTS
      })
    )
    core.defineUIProperty(ViewKeys.ready, { defaultValue: false })
    core.defineUIProperty(ViewKeys.selected, { defaultValue: null })
    core.defineUIProperty(ViewKeys.status, { defaultValue: 'Starting model…' })
    core.defineUIProperty(ViewKeys.dirty, { defaultValue: false })
    core.defineUIProperty(ViewKeys.saved, { defaultValue: false })
    core.defineUIProperty(ViewKeys.saveError, { defaultValue: '' })
    core.defineUIProperty(ViewKeys.direction, { defaultValue: 'perspective' })
    core.defineSystemProperty(ViewKeys.frame, 0, {
      runtime: true,
      silent: true
    })
    applyPreset(core, { profile: PresetProfiles['3D'], defaults: [] })
    core.registerRenderLayer(layer.registration)

    const submit = () =>
      layer.submit({
        camera,
        meshes: [...model.rows.values()].map((row) => ({
          id: row.id,
          elementId: row.id,
          descriptor: row.descriptor,
          visible: true
        }))
      })

    const select = (id: string | null) => {
      const accepted = id && model.rows.has(id) ? id : null

      core.selectByChannel(ViewKeys.selection, accepted ? [accepted] : [], {
        undoable: false
      })
      core.setUIProperty(ViewKeys.selected, accepted)
    }

    model.listeners.add(() => {
      submit()
      const selected = core.getUIProperty<string | null>(ViewKeys.selected)

      if (selected && !model.rows.has(selected)) {
        select(null)
      }
    })

    const flush = () => {
      if (timer !== undefined) {
        clearTimeout(timer)
      }

      timer = undefined
      if (!disposed) {
        model.publish(pending.splice(0))
      }
    }

    releases.push(
      core.subscribeToSharedPublication((publication) => {
        if (disposed) {
          return
        }

        const changed = publication.slices.some((slice) =>
          slice.batches.some(
            (batch) =>
              batch.channel === SharedDataChannelNames.PROPS ||
              batch.channel === SharedDataChannelNames.SCENE_TREE
          )
        )

        if (!changed) {
          return
        }

        revision++
        core.setUIProperty(ViewKeys.dirty, revision !== savedRevision)
        pending.push(publication)
        timer ??= setTimeout(flush, 0)
        autosave()
      })
    )

    const fit = (id?: string) => {
      const rows = id
        ? [model.rows.get(id)].filter((row) => !!row)
        : [...model.rows.values()]
      const { width, height } = size()

      camera = fitSpatialCameraBounds(
        camera,
        bounds.measure(rows.map((row) => row.descriptor)),
        width,
        height,
        { padding: 42, verticalFov: 40 }
      )
      layer.submitCamera(camera)
    }

    documents = createDocumentStorage(
      core,
      model,
      storage,
      () => !disposed,
      () => revision,
      (value) => {
        savedRevision = value
        core.setUIProperty(ViewKeys.saveError, '')
        core.setUIProperty(ViewKeys.saved, true)
        core.setUIProperty(ViewKeys.dirty, revision !== savedRevision)
      },
      () => {
        pending.length = 0
        select(null)
        fit()
      }
    )
    const documentStorage = documents
    const commands = createMemberCommands(core, model)
    const feature = core.defineFeature(MemberKeys.feature, undefined, {
      priority: 10,
      exclusive: true,
      api: {
        add(...args: Parameters<typeof commands.add>) {
          flush()
          const result = commands.add(...args)

          flush()

          return result
        },

        edit(...args: Parameters<typeof commands.edit>) {
          flush()
          commands.edit(...args)
          flush()
        },

        remove(...args: Parameters<typeof commands.remove>) {
          flush()
          commands.remove(...args)
          flush()
        },

        select,
        fit,

        async undo() {
          await undoWithRenderPolicy({ mode: 'atomic' })
          flush()
        },

        async redo() {
          await redoWithRenderPolicy({ mode: 'atomic' })
          flush()
        },

        save: () => documentStorage.save(),

        async reopen() {
          await documentStorage.settled()
          loading = true
          try {
            documentStorage.reopen()
          } finally {
            loading = false
          }
        },

        load(value: string) {
          loading = true
          try {
            documentStorage.load(value)
          } finally {
            loading = false
          }

          // Import creates a new unsaved revision, even when Core load has no publication.
          revision++
          core.setUIProperty(ViewKeys.dirty, true)
          autosave()
        },

        pan(dx: number, dy: number) {
          camera = panSpatialCamera(camera, dx, dy, size().height, {
            distance: spatialCameraDistance(camera),
            fov: camera.fov
          })
          layer.submitCamera(camera)
        },

        view(direction: 'front' | 'right' | 'top' | 'perspective') {
          const axes = {
            front: [0, 0, 1],
            right: [1, 0, 0],
            top: [0, 1, 0.00001],
            perspective: [1, 0.65, 1]
          }
          const axis = axes[direction],
            length = Math.hypot(...axis),
            distance = spatialCameraDistance(camera)

          camera = readSpatialCamera({
            ...camera,
            position: axis.map(
              (v, i) => camera.target[i] + (v / length) * distance
            )
          })
          layer.submitCamera(camera)
          core.setUIProperty(ViewKeys.direction, direction)
        },

        orbit(dx: number, dy: number) {
          camera = orbitSpatialCamera(camera, dx, dy, {
            minPolar: 0.05,
            maxPolar: 3.05
          })
          layer.submitCamera(camera)
          core.setUIProperty(ViewKeys.direction, 'perspective')
        },

        zoom(factor: number) {
          camera = dollySpatialCamera(
            camera,
            Math.max(
              0.2,
              Math.min(20000, spatialCameraDistance(camera) * factor)
            )
          )
          layer.submitCamera(camera)
        }
      }
    })

    // Core reset retires registered Features; composition is sealed after start.
    core.setLoadSource({
      name: 'model-empty-document',

      load: async () => empty()
    })
    submit()
    starting = core.start(host, {
      ...size(),
      backgroundColor: 0xe6ecec,
      resolution: 2
    })
    await starting
    model.refresh()
    core.setUIProperty(ViewKeys.ready, true)
    core.setUIProperty(ViewKeys.status, 'Ready - dimensions in metres')
    if (storage.getItem(MemberKeys.storage)) {
      try {
        await feature.api.reopen()
      } catch (error) {
        core.setUIProperty(
          ViewKeys.saveError,
          `Could not restore - ${String(error)}`
        )
      }
    }

    const observer = new ResizeObserver(() => {
      if (!disposed) {
        const next = size()

        core.resizeRenderer(next.width, next.height)
      }
    })

    observer.observe(host)
    releases.push(() => observer.disconnect())

    return {
      core,
      model,
      actions: feature.api,
      flush,
      dispose,

      getCamera: () => camera,

      getRevision: () => revision,

      status: (text: string) => core.setUIProperty(ViewKeys.status, text)
    }
  } catch (error) {
    await dispose()
    throw error
  }
}

export type ModelRuntime = Awaited<ReturnType<typeof startModel>>

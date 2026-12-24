import {
  createMemberRenderStrategy,
  createMemberGroupRenderStrategy
} from '../render-layers/member-strategy.js'
import { createHierarchyCommands } from '../common-apis/hierarchy.js'
import { createEditorCommands } from '../common-apis/editor.js'
import { cameraRay } from '../domain/camera-ray.js'
import { cameraNavigation } from '../common-apis/camera-navigation.js'
import { observeDocumentCommits } from '../persistence/commits.js'
import { modelingOperation } from '../common-apis/modeling-gesture.js'
import { createGestureCommands } from '../common-apis/interaction.js'
import { createViewAPIs } from '../common-apis/view.js'
import { canvasGesture } from '../features/canvas-gesture.js'
import { wheelNavigation } from '../features/wheel-navigation.js'
import {
  CameraViews,
  creationTool,
  type CameraView,
  type ModelTool
} from '../domain/tools.js'
import {
  createMemberPicking,
  nextSelection,
  type SelectionIntent
} from '../common-apis/selection.js'
import {
  createSelectionFeedback,
  type Marquee
} from '../render-layers/selection-feedback.js'
import initialCore from '@asyra/core'
import {
  applyPreset,
  InputSystemEvents,
  normalizeGroupSelection,
  PresetProfiles,
  PresetDefaults
} from '@asyra/preset'
import {
  SpatialLayer,
  readSpatialCamera,
  fitSpatialCameraBounds,
  spatialCameraDistance,
  type SpatialCamera
} from '@asyra/preset/spatial'
import { type CoreRawData } from '@asyra/utils'
import { registerMemberSchema } from './schema.js'
import { MemberKeys } from '../domain/member.js'
import { MemberGeometry } from '../render-layers/member-geometry.js'
import { createMemberCommands } from '../common-apis/members.js'
import {
  browserDocumentStorage,
  type DocumentStorage
} from '../persistence/browser-storage.js'
import { createDocumentStorage } from '../persistence/document-storage.js'
import {
  needsRecovery,
  retrySaving
} from '@asyra/collaboration/document/recovery'
import type { SharedPublication } from '@asyra/core'
import type {
  CollaborationDebugHandle,
  CollaborationSessionState
} from '@asyra/collaboration/document/session'

import { ViewKeys } from './view-keys.js'
import { registerModelUI } from '../derived-state/ui.js'
export { ViewKeys } from './view-keys.js'

let owner = initialCore,
  active = false

// Scale clipping to the inspected distance from initialization onward.
const cameraForInspection = (camera: SpatialCamera): SpatialCamera =>
  readSpatialCamera({
    ...camera,
    near: Math.max(1e-8, spatialCameraDistance(camera) * 0.01)
  })

const empty = (): CoreRawData =>
  ({
    version: '1.0.0',
    props: {},
    sceneTree: { workspace: '', workspaceList: [], elements: {} }
  }) as unknown as CoreRawData

export async function startModel(
  host: HTMLElement,
  storage: DocumentStorage | null = browserDocumentStorage(),
  initialDocument?: string,
  replaceDocument?: (value: string) => Promise<void>,
  socket?: { fileId: string; actorId: string; endpoint: string }
) {
  if (active) {
    throw new Error('Dispose the previous model session first')
  }

  active = true
  const core = owner
  let disposed = false,
    revision = 0,
    savedRevision = 0
  let cleanup: Promise<void> | undefined
  const releases: (() => void)[] = []

  const size = () => ({
    width: Math.max(200, host.clientWidth),
    height: Math.max(200, host.clientHeight)
  })

  const model = new MemberGeometry(core)
  const initialCamera = cameraForInspection(
    readSpatialCamera({
      kind: 'camera',
      position: [18, 14, 22],
      target: [0, 2, 0],
      fov: 40,
      near: 0.00001,
      far: 10000
    })
  )
  let camera = initialCamera
  const { render } = core.getPresetDependencies()

  const invalidate = () => render.requestRender()

  const layer = new SpatialLayer(invalidate)

  const rawSelectionIds = () => [
    ...(core.getSelection(ViewKeys.selection)?.getSelectedIds() ?? [])
  ]

  const selectionIds = () =>
    rawSelectionIds().filter(
      (id) =>
        model.hierarchy.rows.has(id) && id !== core.getCurrentWorkspaceId()
    )

  const emptySelection = new Set<string>()
  const feedback = createSelectionFeedback(
    core,
    model,
    () => ({
      ids:
        core.getSelection(ViewKeys.selection)?.getSelectedIds() ??
        emptySelection,
      members: core.getUIProperty<string[]>(ViewKeys.movementTargets),
      hover: core.getUIProperty<string | null>(ViewKeys.hovered) ?? null
    }),
    invalidate
  )
  let anchor: string | null = null

  const submitCamera = () => {
    camera = cameraForInspection(camera)
    core.setUIProperty(ViewKeys.camera, camera)
  }

  let cancelGesture: (() => Promise<void>) | undefined

  let starting: Promise<void> | undefined
  let documents: ReturnType<typeof createDocumentStorage> | undefined
  let remote: CollaborationDebugHandle | undefined
  let loading = false

  const autosave = (publication?: SharedPublication | Error) => {
    if (loading || !documents || !storage) {
      return
    }

    let write: Promise<void>

    if (publication instanceof Error) {
      write = documents.fail(publication)
    } else if (publication) {
      write = documents.append(publication)
    } else {
      write = documents.save()
    }

    void write.catch((error) => {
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
    releases
      .splice(0)
      .reverse()
      .forEach((fn) => fn())
    cleanup = (async () => {
      await starting?.catch(() => undefined)
      await cancelGesture?.()
      await documents?.settled()
      core.unregisterRenderLayer(layer.registration.name)
      feedback.dispose()
      layer.dispose()
      model.dispose()
      owner = await core.resetRuntime()
      active = false
    })()

    return cleanup
  }

  try {
    registerMemberSchema(core)
    core.registerRenderStrategy(
      MemberKeys.component,
      createMemberRenderStrategy(
        model,
        feedback.markBounds,
        feedback.markPositions
      )
    )
    core.registerRenderStrategy(
      MemberKeys.group,
      createMemberGroupRenderStrategy(model)
    )
    core.defineUIProperty(ViewKeys.ready, { defaultValue: false })
    core.defineUIProperty(ViewKeys.camera, { defaultValue: camera })
    core.defineUIProperty(ViewKeys.hovered, { defaultValue: null })
    core.defineUIProperty(ViewKeys.status, { defaultValue: 'Starting model…' })
    core.defineUIProperty(ViewKeys.revision, { defaultValue: 0 })
    core.defineUIProperty(ViewKeys.dirty, { defaultValue: false })
    core.defineUIProperty(ViewKeys.saved, { defaultValue: false })
    core.defineUIProperty(ViewKeys.saveError, { defaultValue: '' })
    core.defineUIProperty(ViewKeys.direction, { defaultValue: 'perspective' })
    releases.push(
      core.onUIPropertyChange(ViewKeys.camera, (value) => {
        camera = readSpatialCamera(value)
        layer.submitCamera(camera)
        feedback.cameraChanged()
      })
    )
    model.hierarchy.connect()
    applyPreset(core, {
      profile: PresetProfiles['3D'],
      enginePointerEvents: 'none',
      defaults: [PresetDefaults.INPUT, PresetDefaults.UI_CONTEXT],
      spatial: { backend: 'webgpu', batchMeshes: true }
    })
    registerModelUI(core, model)
    core.registerRenderLayer(layer.registration)
    core.registerRenderLayer(feedback.registration)

    const projectFlags = (
      _ids: readonly string[],
      _structure: boolean,
      flags: readonly string[] = []
    ) => {
      if (flags.length) {
        feedback.refresh()
      }
    }

    model.hierarchy.listeners.add(projectFlags)
    releases.push(() => model.hierarchy.listeners.delete(projectFlags))

    const selectMany = (ids: readonly string[], preferredGroup?: string) => {
      const workspace = core.getCurrentWorkspaceId()
      const accepted = normalizeGroupSelection(
        ids.filter((id) => id !== workspace && model.hierarchy.rows.has(id)),
        (id) => {
          const row = model.hierarchy.rows.get(id)

          if (!row || id === workspace) {
            return
          }

          return row.group
            ? { parentId: row.parentId, groupSize: row.children.length }
            : row
        },
        preferredGroup
      )
      const previous = rawSelectionIds()

      if (
        accepted.length === previous.length &&
        accepted.every((id, i) => id === previous[i])
      ) {
        return
      }

      // The inspector needs the new selection during the gesture. Publication
      // to document subscribers still waits for outer transaction settlement.
      core.selectByChannel(ViewKeys.selection, accepted, {
        undoable: false,
        sharedDelivery: 'immediate'
      })
    }

    releases.push(
      core.onUIPropertyChange('elementSelection', () => feedback.refresh())
    )

    releases.push(
      core.onUIPropertyChange(ViewKeys.hovered, () => feedback.refresh(false))
    )

    const select = (id: string | null, intent: SelectionIntent = {}) => {
      selectMany(
        nextSelection(selectionIds(), id, intent, anchor),
        intent.toggle && id ? id : undefined
      )
      anchor = id && model.hierarchy.rows.has(id) ? id : null
    }

    const hover = (id: string | null) => {
      const next =
        id &&
        (model.rows.has(id) ||
          core.getElementMetadata(id)?.type === MemberKeys.group)
          ? id
          : null

      if (core.getUIProperty(ViewKeys.hovered) === next) {
        return
      }

      core.setUIProperty(ViewKeys.hovered, next)
    }

    const retireHover = (_ids: readonly string[], structure: boolean) => {
      if (structure) {
        hover(core.getUIProperty<string | null>(ViewKeys.hovered) ?? null)
        feedback.refresh()
      }
    }

    model.hierarchy.listeners.add(retireHover)
    releases.push(() => model.hierarchy.listeners.delete(retireHover))

    const commit = (publication: SharedPublication | Error) => {
      if (disposed || loading) {
        return
      }

      revision++
      core.setUIProperty(ViewKeys.revision, revision)
      core.setUIProperty(ViewKeys.dirty, revision !== savedRevision)
      autosave(publication)
    }

    if (socket) {
      const { createCollaborationDocumentSession } =
        await import('@asyra/collaboration/document/session')

      const update = (state: CollaborationSessionState) => {
        const failed =
          needsRecovery(state) || state.connection === 'disconnected'
        const saved =
          !failed && state.sync === 'synced' && state.connection === 'connected'

        core.setUIProperty(ViewKeys.saved, saved)
        core.setUIProperty(ViewKeys.dirty, !saved)
        core.setUIProperty(
          ViewKeys.saveError,
          failed
            ? (state.notification?.message ?? 'Document sync unavailable')
            : ''
        )
      }

      core.registerCollaborationSession(
        createCollaborationDocumentSession({
          ...socket,
          runtime: core,

          onActive(handle) {
            remote = handle
            releases.push(handle.onSessionStateChange(update))
            update(handle.getSessionState())
          }
        })
      )
    } else {
      releases.push(observeDocumentCommits(core, commit, commit))
    }

    const fit = (id?: string | readonly string[]) => {
      navigation.endNavigation()
      const ids = typeof id === 'string' ? [id] : id

      if (ids === undefined) {
        const axis = CameraViews.perspective
        const distance =
          spatialCameraDistance(initialCamera) / Math.hypot(...axis)

        camera = readSpatialCamera({
          ...initialCamera,
          up: [0, 1, 0],
          position: axis.map(
            (value, index) => initialCamera.target[index] + value * distance
          )
        })
        core.setUIProperty(ViewKeys.direction, 'perspective')
      }

      const targets = ids
        ? new Set(
            ids.flatMap((id) => model.hierarchy.rows.get(id)?.members ?? [])
          )
        : core.getCurrentWorkspaceId()

      const { width, height } = size()

      camera = fitSpatialCameraBounds(
        { ...camera, near: 1e-8 },
        model.readBounds(targets),
        width,
        height,
        { padding: 42, verticalFov: 40 }
      )
      submitCamera()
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
        core.setSystemProperty(ViewKeys.tool, 'select')
        select(null)
        hover(null)
        feedback.marquee(null)
        fit()
      }
    )
    const documentStorage = documents
    const commands = createMemberCommands(core, model)

    releases.push(commands.endEdit)

    const navigation = cameraNavigation(
      core,
      host,
      () => camera,
      (value) => {
        camera = value
        submitCamera()
      }
    )

    releases.push(navigation.endNavigation)
    wheelNavigation(core, navigation)

    const operation = modelingOperation(
      core,
      model,
      commands,
      () => ({
        tool: core.getUIProperty<ModelTool>(ViewKeys.tool) ?? 'select',
        target: camera.target,
        cameraPosition: camera.position,

        get ids() {
          return core.getUIProperty<string[]>(ViewKeys.movementTargets) ?? []
        }
      }),
      selectMany,
      (point) => cameraRay(camera, host.getBoundingClientRect(), point),
      (message) => core.setUIProperty(ViewKeys.status, message)
    )

    const selectArea = (value: Marquee, additive = false) => {
      selectMany([
        ...(additive ? selectionIds() : []),
        ...feedback.intersect(value)
      ])
    }

    const orbit = (dx: number, dy: number) => {
      navigation.orbit(dx, dy)
      core.setUIProperty(ViewKeys.direction, 'perspective')
    }

    const gesture = createGestureCommands(core)

    const picking = createMemberPicking(
      core,
      () => core.getUIProperty<string[]>(ViewKeys.movementTargets) ?? [],
      feedback.moveAnchor,
      (id) => model.hierarchy.isVisible(id) && !model.hierarchy.isLocked(id)
    )

    releases.push(
      core.subscribeToAppliedChanges((_events, batch) => {
        // A move preview can return to its original hit without a scene edit.
        // The committed edit, if any, still invalidates the pick.
        if (
          batch &&
          core
            .getSessionManager()
            .getActiveSession(InputSystemEvents.INPUT_DRAG)
            ?.states.has(MemberKeys.moveGesture)
        ) {
          return
        }

        picking.invalidate()
      })
    )
    releases.push(core.onUIPropertyChange(ViewKeys.camera, picking.invalidate))
    releases.push(
      core.onUIPropertyChange(ViewKeys.movementTargets, picking.invalidate)
    )
    canvasGesture(core, operation, {
      tool: () => core.getUIProperty<ModelTool>(ViewKeys.tool) ?? 'select',

      rect: () => host.getBoundingClientRect(),

      pick: picking.pick,
      moveTarget: picking.moveTarget,
      select,

      commitArea: (ids, additive) =>
        selectMany(additive ? [...selectionIds(), ...ids] : ids),

      marquee: feedback.marquee,

      hover,
      beginNavigation: navigation.beginNavigation,
      endNavigation: navigation.endNavigation,
      pan: navigation.pan,
      orbit,

      completeTool(tool) {
        if (core.getUIProperty(ViewKeys.tool) === tool) {
          core.setSystemProperty(ViewKeys.tool, 'select')
        }
      }
    })

    cancelGesture = () => gesture.finishGesture()

    const setTool = async (tool: ModelTool) => {
      navigation.endNavigation()
      await gesture.finishGesture()

      if (!['select', 'pan', 'orbit'].includes(tool) && !creationTool(tool)) {
        throw new Error('Unknown modeling tool')
      }

      core.setSystemProperty(ViewKeys.tool, tool)
      hover(null)
      feedback.marquee(null)
    }

    const hierarchyCommands = createHierarchyCommands(core, model, commands)

    const loadInitial = (value: string) => {
      loading = true
      try {
        commands.endEdit()
        documentStorage.load(value)
      } finally {
        loading = false
      }

      // Import creates a new unsaved revision, even when Core load has no publication.
      revision++
      core.setUIProperty(ViewKeys.revision, revision)
      core.setUIProperty(ViewKeys.dirty, true)
      autosave()
    }

    const feature = core.defineFeature(MemberKeys.feature, undefined, {
      priority: 10,
      exclusive: true,
      api: createEditorCommands(core, model, {
        commands,
        hierarchyCommands,
        gesture,
        navigation,
        documentStorage: socket
          ? {
              ...documentStorage,

              async save() {
                if (!remote) {
                  throw new Error('The document session is not ready')
                }

                if (needsRecovery(remote.getSessionState())) {
                  return retrySaving({
                    session: remote,

                    reopen: () => window.location.reload()
                  })
                }

                if (remote.getStatus() !== 'connected') {
                  await remote.reconnect()
                }

                await remote.whenIdle()
                await remote.confirmPersistence()
              }
            }
          : documentStorage,
        feedback,
        selectionIds,
        select,
        selectMany,
        hover,
        resolveMoveTarget: picking.resolveMoveTarget,
        setTool,
        selectArea,
        fit,
        orbit,

        async reopen() {
          await gesture.finishGesture()
          commands.endEdit()
          if (remote) {
            await remote.whenIdle()
            await remote.disconnect()
            await remote.reconnect()

            return
          }

          loading = true
          try {
            await documentStorage.reopen()
          } finally {
            loading = false
          }
        },

        async prepareLoad(value: string) {
          await gesture.finishGesture()
          commands.endEdit()
          if (replaceDocument) {
            documentStorage.preflight(value)
          } else {
            loadInitial(value)
          }
        },

        view(direction: CameraView) {
          navigation.endNavigation()
          const axes = CameraViews
          const axis = axes[direction],
            length = Math.hypot(...axis),
            distance = spatialCameraDistance(camera)

          camera = readSpatialCamera({
            ...camera,
            up: Math.abs(axis[1]) === 1 ? [0, 0, -axis[1]] : [0, 1, 0],
            position: axis.map(
              (v, i) => camera.target[i] + (v / length) * distance
            )
          })
          submitCamera()
          core.setUIProperty(ViewKeys.direction, direction)
        }
      })
    })

    // Core reset retires registered Features; composition is sealed after start.
    core.setLoadSource({
      name: 'model-empty-document',

      load: async () => empty()
    })
    layer.submitCamera(camera)
    starting = core.start(host, {
      ...size(),
      backgroundColor: 0xe6ecec,
      resolution: 2
    })
    await starting
    model.hierarchy.reset()
    if (initialDocument !== undefined) {
      loadInitial(initialDocument)
    } else if (socket) {
      fit()
    } else if (storage) {
      loading = true
      try {
        if (!(await documentStorage.restore()) && storage.append) {
          await documentStorage.save()
        }
      } catch (error) {
        // A damaged checkpoint must not receive changes from the empty session.
        // Saving a new checkpoint explicitly recovers the write queue.
        await documentStorage
          .fail(error instanceof Error ? error : new Error(String(error)))
          .catch(() => undefined)
        core.setUIProperty(
          ViewKeys.saveError,
          `Could not restore - ${String(error)}`
        )
      } finally {
        loading = false
      }
    }

    core.setUIProperty(ViewKeys.ready, true)
    core.setUIProperty(ViewKeys.status, 'Ready - dimensions in metres')

    const observer = new ResizeObserver(() => {
      if (!disposed) {
        const next = size()

        picking.invalidate()
        core.resizeRenderer(next.width, next.height)
        feedback.cameraChanged()
      }
    })

    observer.observe(host)
    releases.push(() => observer.disconnect())

    return {
      core,
      model,
      actions: {
        ...feature.api,

        // Runtime replacement must wait for the last Feature API to settle.
        // Disposing from inside it would wait on its own active invocation.
        async load(value: string) {
          await feature.api.prepareLoad(value)
          await replaceDocument?.(value)
        }
      },
      apis: {
        ...createViewAPIs(core, model),
        hoverSurface: picking.hover,
        invalidateSurface: picking.invalidate
      },
      dispose,

      getCamera: () => camera,

      getSelectionFeedback: feedback.snapshot,

      getRevision: () => revision,

      status: (text: string) => core.setUIProperty(ViewKeys.status, text)
    }
  } catch (error) {
    await dispose()
    throw error
  }
}

export type ModelRuntime = Awaited<ReturnType<typeof startModel>>

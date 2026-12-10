import {
  createMemberRenderStrategy,
  createMemberGroupRenderStrategy
} from '../render-layers/member-strategy.js'
import { registerSpatialSceneProjection } from '@asyra/preset/spatial'
import {
  createHierarchyCommands,
  selectedRoots
} from '../common-apis/hierarchy.js'
import { componentMember, type ComponentRequest } from '../domain/components.js'
import { MemberBoundsFields } from '../domain/member.js'
import { cameraRay } from '../domain/camera-ray.js'
import { cameraNavigation } from '../features/camera-navigation.js'
import { observeDocumentCommits } from '../persistence/commits.js'
import { modelingGesture } from '../features/modeling-gesture.js'
import {
  CameraViews,
  creationTool,
  type CameraView,
  type ModelTool
} from '../domain/tools.js'
import {
  nextSelection,
  type SelectionIntent
} from '../common-apis/selection.js'
import {
  createSelectionFeedback,
  type Marquee
} from '../render-layers/selection-feedback.js'
import initialCore, {
  BaseSelection,
  EventTypes,
  subscribeToSelectElements,
  undoWithRenderPolicy,
  redoWithRenderPolicy
} from '@asyra/core'
import { applyPreset, PresetProfiles } from '@asyra/preset'
import {
  SpatialLayer,
  SpatialBoundsOwner,
  readSpatialCamera,
  fitSpatialCameraBounds,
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

import { ViewKeys } from './view-keys.js'
import { ModelUIProjection } from '../derived-state/ui.js'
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
  storage: Pick<Storage, 'getItem' | 'setItem'> = window.localStorage,
  initialDocument?: string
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

  const model = new ModelProjection(core),
    bounds = new SpatialBoundsOwner()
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

  const feedback = createSelectionFeedback(
    core,
    model,
    () => ({
      ids: selectionIds(),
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
  let ui: ModelUIProjection | undefined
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
      bounds.dispose()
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
      createMemberRenderStrategy(model)
    )
    core.registerRenderStrategy(
      MemberKeys.group,
      createMemberGroupRenderStrategy(model)
    )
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
    core.defineUIProperty(ViewKeys.tool, { defaultValue: 'select' })
    core.defineUIProperty(ViewKeys.camera, { defaultValue: camera })
    core.defineUIProperty(ViewKeys.selected, { defaultValue: null })
    core.defineUIProperty(ViewKeys.selectedIds, { defaultValue: [] })
    core.defineUIProperty(ViewKeys.selectedMembers, { defaultValue: [] })
    core.defineUIProperty(ViewKeys.hovered, { defaultValue: null })
    core.defineUIProperty(ViewKeys.status, { defaultValue: 'Starting model…' })
    core.defineUIProperty(ViewKeys.dirty, { defaultValue: false })
    core.defineUIProperty(ViewKeys.saved, { defaultValue: false })
    core.defineUIProperty(ViewKeys.saveError, { defaultValue: '' })
    core.defineUIProperty(ViewKeys.direction, { defaultValue: 'perspective' })
    releases.push(
      core.onUIPropertyChange(ViewKeys.camera, (value) => {
        camera = readSpatialCamera(value)
        layer.submitCamera(camera)
        feedback.refresh(false)
      })
    )
    ui = new ModelUIProjection(core, model)
    releases.push(() => ui?.dispose())
    applyPreset(core, {
      profile: PresetProfiles['3D'],
      defaults: [],
      spatial: { backend: 'webgpu', batchMeshes: true }
    })
    model.connect()
    registerSpatialSceneProjection(core)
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

    const selectMany = (ids: readonly string[]) => {
      const accepted = [...new Set(ids)].filter(
        (id) =>
          model.hierarchy.rows.has(id) && id !== core.getCurrentWorkspaceId()
      )
      const previous = rawSelectionIds()

      if (
        accepted.length === previous.length &&
        accepted.every((id, i) => id === previous[i])
      ) {
        return
      }

      core.selectByChannel(ViewKeys.selection, accepted, { undoable: false })
    }

    const projectSelectedMembers = () => {
      const members = [
        ...new Set(
          selectionIds().flatMap(
            (id) => model.hierarchy.rows.get(id)?.members ?? []
          )
        )
      ]

      core.setUIProperty(ViewKeys.selectedMembers, members)
    }

    const hierarchySelectionChanged = (
      ids: readonly string[],
      structure: boolean
    ) => {
      if (!structure || !rawSelectionIds().some((id) => ids.includes(id))) {
        return
      }

      if (!syncSelection()) {
        projectSelectedMembers()
        feedback.refresh()
      }
    }

    model.hierarchy.listeners.add(hierarchySelectionChanged)
    releases.push(() =>
      model.hierarchy.listeners.delete(hierarchySelectionChanged)
    )

    const syncSelection = () => {
      const ids = selectionIds()
      const previous = core.getUIProperty<string[]>(ViewKeys.selectedIds) ?? []

      if (
        ids.length === previous.length &&
        ids.every((id, i) => id === previous[i])
      ) {
        return false
      }

      projectSelectedMembers()
      core.setUIProperty(ViewKeys.selected, ids.length === 1 ? ids[0] : null)
      core.setUIProperty(ViewKeys.selectedIds, ids)
      feedback.refresh()

      return true
    }

    core.registerDataChannelObserver({
      name: 'model.selection',
      channel: SharedDataChannelNames.SELECTION,
      onBatch: syncSelection
    })
    const selectionReplay = subscribeToSelectElements(syncSelection)

    releases.push(() => selectionReplay.unsubscribe())
    releases.push(
      core.onUIPropertyChange(ViewKeys.hovered, () => feedback.refresh(false))
    )

    const select = (id: string | null, intent: SelectionIntent = {}) => {
      selectMany(nextSelection(selectionIds(), id, intent, anchor))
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

    model.listeners.add((ids, membership, fields) => {
      if (membership) {
        syncSelection()
      }

      const hovered =
        core.getUIProperty<string | null>(ViewKeys.hovered) ?? null

      hover(hovered)
      const selected = new Set(
        core.getUIProperty<string[]>(ViewKeys.selectedMembers) ?? []
      )
      const boundsIds = ids.filter(
        (id) =>
          !model.rows.has(id) ||
          MemberBoundsFields.some((key) =>
            fields
              .get(id)
              ?.has(key as keyof import('../domain/member.js').Member)
          )
      )

      const affectsHover = (id: string) => {
        if (!hovered) {
          return false
        }

        let current: string | undefined = id

        while (current) {
          if (current === hovered) {
            return true
          }

          current = core.getElementMetadata(current)?.parentId
        }

        return false
      }

      if (
        (membership && hovered) ||
        boundsIds.some((id) => selected.has(id) || affectsHover(id))
      ) {
        feedback.refresh()
      }
    })

    releases.push(
      observeDocumentCommits(core, () => {
        if (disposed || loading) {
          return
        }

        revision++
        core.setUIProperty(ViewKeys.dirty, revision !== savedRevision)
        autosave()
      })
    )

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

      const rows = ids
        ? [
            ...new Set(
              ids.flatMap((id) => model.hierarchy.rows.get(id)?.members ?? [])
            )
          ]
            .map((value) => model.rows.get(value))
            .filter((row) => !!row)
        : [...model.rows.values()]
      const { width, height } = size()

      camera = fitSpatialCameraBounds(
        { ...camera, near: 1e-8 },
        bounds.measure(rows.map((row) => row.descriptor)),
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
        core.setUIProperty(ViewKeys.tool, 'select')
        select(null)
        hover(null)
        feedback.marquee(null)
        fit()
      }
    )
    const documentStorage = documents
    const commands = createMemberCommands(core, model)

    releases.push(commands.endEdit)

    const gesture = modelingGesture(
      core,
      model,
      commands,
      () => ({
        tool: core.getUIProperty<ModelTool>(ViewKeys.tool) ?? 'select',
        target: camera.target,
        cameraPosition: camera.position,
        ids: core.getUIProperty<string[]>(ViewKeys.selectedMembers) ?? []
      }),
      selectMany,
      (point) => cameraRay(camera, host.getBoundingClientRect(), point),
      (message) => core.setUIProperty(ViewKeys.status, message)
    )

    cancelGesture = () => gesture.finishGesture()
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

    const setTool = async (tool: ModelTool) => {
      navigation.endNavigation()
      await gesture.finishGesture()

      if (!['select', 'pan', 'orbit'].includes(tool) && !creationTool(tool)) {
        throw new Error('Unknown modeling tool')
      }

      core.setUIProperty(ViewKeys.tool, tool)
      hover(null)
      feedback.marquee(null)
    }

    const hierarchyCommands = createHierarchyCommands(core, model, commands)
    const feature = core.defineFeature(MemberKeys.feature, undefined, {
      priority: 10,
      exclusive: true,
      api: {
        ...gesture,

        resolveMoveTarget(point: { x: number; y: number }) {
          const picked = core.pickSpatialAtClientPoint(point)
          const selected =
            core.getUIProperty<string[]>(ViewKeys.selectedMembers) ?? []

          if (
            picked?.kind === 'spatial' &&
            selected.includes(picked.hit.elementId ?? '')
          ) {
            return null
          }

          const rect = host.getBoundingClientRect()
          const plane = feedback.moveAnchor({
            x: point.x - rect.left,
            y: point.y - rect.top
          })
          const id = core
            .getUIProperty<string[]>(ViewKeys.selectedMembers)
            ?.find(
              (id) =>
                model.hierarchy.isVisible(id) && !model.hierarchy.isLocked(id)
            )

          return plane && id ? { id, plane } : null
        },

        setTool,

        async place(point: { x: number; y: number }) {
          const tool = creationTool(
            core.getUIProperty<ModelTool>(ViewKeys.tool) ?? 'select'
          )

          if (!tool) {
            return null
          }

          if (!gesture.hasCreationPoint()) {
            if (!(await gesture.beginGesture(point, null))) {
              core.setUIProperty(
                ViewKeys.status,
                'The ray does not meet the construction plane'
              )

              return null
            }
          }

          await gesture.updateGesture(point, true)
          const id = gesture.createdId()

          if (!id) {
            return null
          }

          await gesture.finishGesture(true)
          await setTool('select')
          core.setUIProperty(ViewKeys.status, 'Member created')

          return id
        },

        async createComponent(request: ComponentRequest) {
          const member = componentMember(request)

          await setTool('select')
          const ids = commands.add([member])

          selectMany(ids)

          return ids[0]
        },

        add(...args: Parameters<typeof commands.add>) {
          const result = commands.add(...args)

          return result
        },

        group() {
          const id = hierarchyCommands.group(selectionIds())

          selectMany([id])

          return id
        },

        ungroup() {
          const ids = hierarchyCommands.ungroup(selectionIds())

          selectMany(ids)

          return ids
        },

        duplicate() {
          const ids = hierarchyCommands.duplicate(selectionIds())

          selectMany(ids)

          return ids
        },

        moveHierarchy(request: Parameters<typeof commands.moveHierarchy>[0]) {
          return commands.moveHierarchy({
            ...request,
            elementIds: selectedRoots(model, request.elementIds)
          })
        },

        metadata: commands.metadata,
        editMany: commands.editMany,
        beginEdit: commands.beginEdit,
        endEdit: commands.endEdit,

        edit(...args: Parameters<typeof commands.edit>) {
          commands.edit(...args)
        },

        remove(...args: Parameters<typeof commands.remove>) {
          commands.remove(...args)
        },

        select,
        selectMany,
        hover,

        marquee: (value: Marquee | null) => feedback.marquee(value),

        selectArea(value: Marquee, additive = false) {
          selectMany([
            ...(additive ? selectionIds() : []),
            ...feedback.intersect(value)
          ])
        },

        fit,

        async undo() {
          await gesture.finishGesture()
          commands.endEdit()
          await undoWithRenderPolicy({ mode: 'atomic' })
        },

        async redo() {
          await gesture.finishGesture()
          commands.endEdit()
          await redoWithRenderPolicy({ mode: 'atomic' })
        },

        save: () => documentStorage.save(),

        async reopen() {
          await gesture.finishGesture()
          commands.endEdit()
          await documentStorage.settled()
          loading = true
          try {
            documentStorage.reopen()
          } finally {
            loading = false
          }
        },

        async load(value: string) {
          await gesture.finishGesture()
          loading = true
          try {
            commands.endEdit()
            documentStorage.load(value)
          } finally {
            loading = false
          }

          // Import creates a new unsaved revision, even when Core load has no publication.
          revision++
          core.setUIProperty(ViewKeys.dirty, true)
          autosave()
        },

        beginNavigation: navigation.beginNavigation,
        endNavigation: navigation.endNavigation,
        pan: navigation.pan,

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
        },

        orbit(dx: number, dy: number) {
          navigation.orbit(dx, dy)
          core.setUIProperty(ViewKeys.direction, 'perspective')
        },

        zoom: navigation.zoom
      }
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
    model.refresh()
    core.setUIProperty(ViewKeys.ready, true)
    core.setUIProperty(ViewKeys.status, 'Ready - dimensions in metres')
    if (initialDocument !== undefined) {
      await feature.api.load(initialDocument)
    } else if (storage.getItem(MemberKeys.storage)) {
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
        feedback.refresh(false)
      }
    })

    observer.observe(host)
    releases.push(() => observer.disconnect())

    return {
      core,
      model,
      ui,
      actions: feature.api,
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

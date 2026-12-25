import {
  undoWithRenderPolicy,
  redoWithRenderPolicy
} from '@asyra/reactive-events'
import { type Core } from '@asyra/core'
import { componentMember, type ComponentRequest } from '../domain/components.js'
import {
  creationTool,
  type ModelTool,
  type CameraView
} from '../domain/tools.js'
import { ViewKeys } from '../init/view-keys.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import type { createMemberCommands } from './members.js'
import { selectedRoots, type createHierarchyCommands } from './hierarchy.js'
import type { createGestureCommands } from './interaction.js'
import type { cameraNavigation } from './camera-navigation.js'
import type { createDocumentStorage } from '../persistence/document-storage.js'
import type {
  createSelectionFeedback,
  Marquee
} from '../render-layers/selection-feedback.js'
import type { SelectionIntent } from './selection.js'
import type { Point } from '../geometry/solids.js'
import { createPropertyCommands } from './property-edits.js'

/** Shared editor intents; Feature registration supplies Framework lifetime guards. */
export function createEditorCommands(
  core: Core,
  model: MemberGeometry,
  ports: {
    commands: ReturnType<typeof createMemberCommands>
    hierarchyCommands: ReturnType<typeof createHierarchyCommands>
    gesture: ReturnType<typeof createGestureCommands>
    navigation: ReturnType<typeof cameraNavigation>
    documentStorage: ReturnType<typeof createDocumentStorage>
    feedback: ReturnType<typeof createSelectionFeedback>
    selectionIds: () => string[]
    select: (id: string | null, intent?: SelectionIntent) => void
    selectMany: (ids: readonly string[]) => void
    hover: (id: string | null) => void
    resolveMoveTarget: (point: {
      x: number
      y: number
    }) => { id: string; plane: Point } | null
    setTool: (tool: ModelTool) => Promise<void>
    selectArea: (value: Marquee, additive?: boolean) => void
    fit: (ids?: string | readonly string[]) => void
    reopen: () => Promise<void>
    prepareLoad: (value: string) => Promise<void>
    view: (direction: CameraView) => void
    orbit: (dx: number, dy: number) => void
  }
) {
  const {
    commands,
    hierarchyCommands,
    gesture,
    navigation,
    documentStorage,
    feedback,
    selectionIds,
    select,
    selectMany,
    hover,
    resolveMoveTarget,
    setTool,
    selectArea,
    fit,
    orbit
  } = ports

  return {
    ...gesture,
    ...createPropertyCommands(core, model, commands),

    resolveMoveTarget,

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

    add: commands.add,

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

    edit: commands.edit,
    remove: commands.remove,

    select,
    selectMany,
    hover,

    marquee: (value: Marquee | null) => feedback.marquee(value),

    selectArea,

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

    reopen: ports.reopen,
    prepareLoad: ports.prepareLoad,

    beginNavigation: navigation.beginNavigation,
    endNavigation: navigation.endNavigation,
    pan: navigation.pan,

    view: ports.view,

    orbit,

    zoom: navigation.zoom
  }
}

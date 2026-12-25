import { MemberPropertyOwners } from '../../src/domain/member-properties.js'
import core from '@asyra/core'
import {
  runTransaction,
  undoWithRenderPolicy,
  redoWithRenderPolicy
} from '@asyra/reactive-events'
import { getPropertyComponentAccessor } from '@asyra/props-manager'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import { createSpatialRenderEngine } from '@asyra/preset/spatial-engine'
import {
  registerSpatialMesh,
  SPATIAL_MESH_COMPONENT,
  SpatialFieldKeys,
  SpatialCoordinateKeys,
  SpatialMeshPropertyOwners
} from '@asyra/preset/spatial'
import { registerMemberSchema } from '../../src/init/schema.js'
import { MemberKeys } from '../../src/domain/member.js'
import { MemberGeometry } from '../../src/render-layers/member-geometry.js'
import { createMemberRenderStrategy } from '../../src/render-layers/member-strategy.js'

/** Exercise public composition and canonical delivery, never the strategy directly. */
export async function probeStandardSpatialRendering(
  kind: 'member' | 'spatial'
) {
  const surface = document.querySelector<HTMLDivElement>('#surface')

  if (!surface) {
    throw new Error('Missing canonical rendering test surface')
  }

  const model = new MemberGeometry(core)

  if (kind === 'spatial') {
    registerSpatialMesh(core)
  } else {
    registerMemberSchema(core)

    core.registerRenderStrategy(
      MemberKeys.component,
      createMemberRenderStrategy(model)
    )
  }

  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [PresetDefaults.BASIC_SHAPES]
  })
  core.setRenderEngineProvider(() =>
    createSpatialRenderEngine(
      {},
      {
        backend: 'webgpu',
        batchMeshes: true
      }
    )
  )

  const frame = async () => {
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
  }

  const renderer = core.getPresetDependencies().render
  const originalUpdate = renderer.updateElement.bind(renderer)
  const originalFields = renderer.updateElementFields.bind(renderer)
  const calls: {
    id: string
    key: string
    argumentCount: number
    before: unknown
    after: unknown
  }[] = []

  try {
    await core.start(surface, { width: 320, height: 240 })
    core.load({
      version: '1.0.0',
      props: {},
      sceneTree: {
        workspace: 'workspace',
        workspaceList: ['workspace'],
        elements: {
          workspace: {
            id: 'workspace',
            type: 'workspace',
            name: 'Workspace',
            parentId: '',
            children: [],
            visible: true,
            lock: false
          }
        }
      }
    })
    const control = runTransaction(() =>
      core.createElement({
        type: 'rect',
        name: 'Position control',
        x: 0,
        y: 0
      })
    )

    runTransaction(() =>
      core.updateElementProperties([{ elementId: control, values: { x: 5 } }], {
        sharedDelivery: 'immediate'
      })
    )
    await frame()
    const controlPosition = core.getElementComputedData(control)?.x
    const id = runTransaction(() =>
      core.createElement({
        type:
          kind === 'spatial' ? SPATIAL_MESH_COMPONENT : MemberKeys.component,
        name: 'Canonical spatial member',
        x: 0,
        y: 0
      })
    )

    await frame()
    const graphic = renderer.getElementById(id)
    const mesh = graphic?.children[0]

    if (!graphic || !mesh) {
      throw new Error(
        'Standard scene projection did not create the spatial mesh'
      )
    }

    const enginePosition = () => {
      const values = mesh.getEngineProperties()

      return kind === 'spatial'
        ? values[SpatialFieldKeys.position]
        : [
            SpatialCoordinateKeys.x,
            SpatialCoordinateKeys.y,
            SpatialCoordinateKeys.z
          ].map((key) => values[key])
    }

    const initial = enginePosition()

    renderer.updateElementFields = (...args) => {
      const accepted = originalFields(...args)

      if (accepted) {
        for (const { key, before, after } of args[1]) {
          calls.push({
            id: args[0],
            key,
            before,
            after,
            argumentCount: args.length
          })
        }
      }

      return accepted
    }

    renderer.updateElement = (...args) => {
      calls.push({
        id: args[0],
        key: args[1],
        argumentCount: args.length,
        before: args[2],
        after: args[3]
      })

      return originalUpdate(...args)
    }

    runTransaction(() => core.updateElementData(id, { visible: false }))
    await frame()
    const visibilityApplied = !graphic.visible

    runTransaction(() => core.updateElementData(id, { visible: true }))
    await frame()
    calls.length = 0
    const position = [2, 3, 4]
    const receipt = runTransaction(() =>
      core.updateElementProperties(
        [
          {
            elementId: id,
            values: kind === 'spatial' ? { position } : { x: 2, y: 3, z: 4 }
          }
        ],
        { sharedDelivery: 'immediate' }
      )
    )

    await frame()
    const canonical = core.getElementComputedData(id)
    const propertyId =
      core.getElementData(id)?.props?.[
        kind === 'spatial'
          ? SpatialMeshPropertyOwners.position.slot
          : MemberPropertyOwners.position.slot
      ]
    const property = getPropertyComponentAccessor().getPropertyById(
      String(propertyId)
    )
    const propertyValue = property?.getValue()
    const moved = enginePosition()
    const moveCalls = [...calls]

    await undoWithRenderPolicy({ mode: 'atomic' })
    await frame()
    const undone = enginePosition()

    await redoWithRenderPolicy({ mode: 'atomic' })
    await frame()

    return {
      id,
      initial,
      expected: position,
      receipt,
      controlPosition,
      canonical:
        kind === 'spatial'
          ? canonical?.position
          : [canonical?.x, canonical?.y, canonical?.z],
      property:
        kind === 'spatial'
          ? propertyValue?.position
          : [propertyValue?.x, propertyValue?.y, propertyValue?.z],
      visibilityApplied,
      projected: core.hasProjectedElement(id),
      sameMesh: renderer.getElementById(id)?.children[0] === mesh,
      moveCalls,
      moved,
      undone,
      redone: enginePosition()
    }
  } finally {
    renderer.updateElementFields = originalFields
    renderer.updateElement = originalUpdate
    await core.resetRuntime()
    model.dispose()
  }
}

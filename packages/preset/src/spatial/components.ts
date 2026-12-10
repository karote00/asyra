import {
  SpatialFields,
  SpatialFieldKeys,
  spatialFieldProperties,
  type SpatialField
} from './field-properties.js'
import type {
  ComponentDefinition,
  PropertyComponentDefinition
} from '@asyra/core'
import {
  RenderMesh,
  type RenderGraphics,
  type EngineNeutralRenderStrategy
} from '@asyra/render'
import type { PropertySchema } from '@asyra/utils'
import { readSpatialDescriptor } from './spatial-contract.js'
import type { SpatialMesh } from './spatial-layer.js'

export const SPATIAL_MESH_COMPONENT = 'spatial-mesh'
export const SPATIAL_MESH_PROPERTY = 'spatial-mesh-data'
export const SPATIAL_MODEL_REGISTRATION = Object.freeze({
  owner: Object.freeze({ packageName: '@asyra/preset', name: 'spatial-model' })
})
const descriptor = readSpatialDescriptor({
  kind: 'mesh',
  position: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  shape: { kind: 'box', size: [1, 1, 1] },
  color: 0xffffff,
  opacity: 1,
  wireframe: false,
  selectable: true
}) as SpatialMesh
export const SPATIAL_MESH_SCHEMA: PropertySchema = {
  type: SPATIAL_MESH_PROPERTY,
  fields: [
    {
      key: 'descriptor',
      kind: 'object',
      defaultValue: descriptor,

      validate(value) {
        try {
          return readSpatialDescriptor(value).kind === 'mesh'
        } catch {
          return false
        }
      }
    }
  ]
}
export const SPATIAL_MESH_PROPERTY_DEFINITION: PropertyComponentDefinition = {
  type: SPATIAL_MESH_PROPERTY,
  registration: SPATIAL_MODEL_REGISTRATION,
  defaults: { descriptor }
}
export const SPATIAL_MESH_COMPONENT_DEFINITION: ComponentDefinition = {
  type: SPATIAL_MESH_COMPONENT,
  idPrefix: 'mesh',
  namePrefix: 'Mesh',
  registration: SPATIAL_MODEL_REGISTRATION,
  properties: [
    {
      name: 'spatial',
      type: SPATIAL_MESH_PROPERTY,
      alias: ['descriptor']
    }
  ]
}
const meshes = new WeakMap<object, RenderMesh>()

/** A retained mesh accepts only the supplied fields; no descriptor snapshot is assembled. */
export function updateSpatialMesh(
  graphic: RenderGraphics,
  changes: Partial<SpatialMesh>
): void {
  const mesh = meshes.get(graphic)

  if (!mesh) {
    throw new Error('Spatial mesh must be initialized before field updates')
  }

  const fields = SpatialFields.filter((field) =>
    Object.prototype.hasOwnProperty.call(changes, field)
  )

  if (fields.length) {
    mesh.update(spatialFieldProperties(changes as SpatialMesh, fields))
  }
}

export const presentSpatialMesh = (
  graphic: RenderGraphics,
  data: {
    id: string
    descriptor: SpatialMesh
    visible: boolean
    changedFields?: readonly SpatialField[]
  }
) => {
  const accepted = readSpatialDescriptor(data.descriptor)

  if (accepted.kind !== 'mesh' || typeof data.visible !== 'boolean') {
    throw new Error('Invalid spatial mesh model')
  }

  const state = meshes.get(graphic)

  if (!state) {
    const mesh = new RenderMesh(spatialFieldProperties(accepted))

    mesh.projectionIdentity = { visualId: data.id, elementId: data.id }
    graphic.addChild(mesh)
    meshes.set(graphic, mesh)
  } else {
    const before = state.getEngineProperties()
    const after = accepted as unknown as Record<string, unknown>
    const fields = (data.changedFields ?? SpatialFields).filter(
      (field) => before[SpatialFieldKeys[field]] !== after[field]
    )

    if (fields.length) {
      state.update(spatialFieldProperties(accepted, fields))
    }
  }

  graphic.visible = data.visible
}

export const SPATIAL_MESH_RENDER_STRATEGY: EngineNeutralRenderStrategy<{
  descriptor: SpatialMesh
  visible: boolean
  changedFields?: readonly SpatialField[]
}> = presentSpatialMesh

Object.assign(SPATIAL_MESH_RENDER_STRATEGY, {
  directPropertyKeys: ['descriptor'],

  updateProperty: (
    graphic: RenderGraphics,
    _key: string,
    _before: unknown,
    after: unknown
  ) => {
    presentSpatialMesh(graphic, {
      id: graphic.label,
      descriptor: after as SpatialMesh,
      visible: graphic.visible
    })
  }
})

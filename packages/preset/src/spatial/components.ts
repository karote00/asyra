import {
  SpatialFields,
  SpatialFieldKeys,
  spatialFieldProperties,
  type SpatialField
} from './field-properties.js'
import type { ComponentDefinition } from '@asyra/core'
import {
  RenderMesh,
  type RenderGraphics,
  type EngineNeutralRenderStrategy
} from '@asyra/render'
import { readSpatialDescriptor } from './spatial-contract.js'
import type { SpatialMesh } from './spatial-layer.js'

export const SPATIAL_MESH_COMPONENT = 'spatial-mesh'

export {
  SPATIAL_MESH_SCHEMAS,
  SPATIAL_MESH_PROPERTY_DEFINITIONS,
  SPATIAL_MODEL_REGISTRATION,
  SpatialMeshPropertyOwners,
  SpatialMeshDefaults,
  type SpatialMeshData
} from './model-properties.js'
import {
  SPATIAL_MODEL_REGISTRATION,
  SpatialMeshPropertyOwners,
  type SpatialMeshData
} from './model-properties.js'
export const SPATIAL_MESH_COMPONENT_DEFINITION: ComponentDefinition = {
  type: SPATIAL_MESH_COMPONENT,
  idPrefix: 'mesh',
  namePrefix: 'Mesh',
  registration: SPATIAL_MODEL_REGISTRATION,
  properties: Object.entries(SpatialMeshPropertyOwners).map(
    ([field, owner]) => ({
      name: owner.slot,
      type: owner.type,
      alias: [field]
    })
  )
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

  const properties: Record<string, unknown> = {}
  let supplied = false

  for (const field of Reflect.ownKeys(changes)) {
    if (
      typeof field === 'string' &&
      Object.prototype.hasOwnProperty.call(SpatialFieldKeys, field)
    ) {
      properties[SpatialFieldKeys[field as SpatialField]] =
        changes[field as keyof SpatialMesh]
      supplied = true
    }
  }

  if (supplied) {
    mesh.update(properties)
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

// Dependency receipts belong to the retained adapter, not a second scene model.
const modelInputs = new WeakMap<RenderGraphics, Map<string, unknown>>()

const applyModelField = (
  graphic: RenderGraphics,
  key: string,
  before: unknown,
  after: unknown
): void => {
  if (key === 'geometry' || key === 'appearance') {
    const previous = before as Record<string, unknown>
    const next = after as Record<string, unknown>
    const patch: Record<string, unknown> = {}

    for (const field of new Set([
      ...Object.keys(previous),
      ...Object.keys(next)
    ])) {
      if (previous[field] !== next[field]) {
        patch[field] = next[field]
      }
    }

    updateSpatialMesh(graphic, patch)
  } else {
    updateSpatialMesh(graphic, { [key]: after })
  }

  modelInputs.get(graphic)?.set(key, after)
}

export const SPATIAL_MESH_RENDER_STRATEGY: EngineNeutralRenderStrategy<
  SpatialMeshData
> = (graphic, data) => {
  const previous = modelInputs.get(graphic)
  const keys = Object.keys(
    SpatialMeshPropertyOwners
  ) as (keyof SpatialMeshData)[]

  if (!previous) {
    presentSpatialMesh(graphic, {
      id: data.id,
      descriptor: {
        kind: 'mesh',
        position: data.position,
        rotation: data.rotation,
        scale: data.scale,
        selectable: data.selectable,
        ...data.geometry,
        ...data.appearance
      },
      visible: data.visible !== false
    })
    modelInputs.set(graphic, new Map(keys.map((key) => [key, data[key]])))
  } else {
    for (const key of keys) {
      if (previous.get(key) !== data[key]) {
        applyModelField(graphic, key, previous.get(key), data[key])
      }
    }

    graphic.visible = data.visible !== false
  }
}

Object.assign(SPATIAL_MESH_RENDER_STRATEGY, {
  directPropertyKeys: Object.keys(SpatialMeshPropertyOwners),
  updateProperty: applyModelField
})

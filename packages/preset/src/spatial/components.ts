import {
  SpatialFields,
  SpatialCoordinateKeys,
  SpatialCoordinateUpdate,
  type SpatialCoordinate,
  SpatialFieldKeys,
  spatialFieldProperties,
  type SpatialField
} from './field-properties.js'
import type { ComponentDefinition } from '@asyra/core'
import {
  RenderMesh,
  type FieldUpdateBatch,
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

const meshes = new WeakMap<
  object,
  { mesh: RenderMesh; scalarCoordinates: boolean }
>()

/** Forward one computed coordinate. RenderMesh retains the scalar for reattachment. */
export function updateSpatialCoordinate(
  graphic: RenderGraphics,
  key: SpatialCoordinate,
  value: number
) {
  const state = meshes.get(graphic)

  if (!state?.scalarCoordinates || !Number.isFinite(value)) {
    throw new Error('Expected an initialized mesh and a finite coordinate')
  }

  state.mesh.update({ [SpatialCoordinateKeys[key]]: value })
}

// A spatial graphic owns one mesh for its lifetime. Verify the exact order
// even if a caller edits the supplied array between samples.
const meshOrders = new WeakMap<
  object,
  { order: readonly RenderGraphics[]; targets: readonly RenderMesh[] }
>()

export function updateSpatialCoordinateRows(
  graphics: readonly RenderGraphics[],
  rows: readonly { changes: readonly { key: string; after: unknown }[] }[],
  batch?: FieldUpdateBatch
) {
  const cached = batch && meshOrders.get(batch.order)

  if (
    cached &&
    cached.order.length === graphics.length &&
    (cached.order === graphics ||
      cached.order.every((g, i) => graphics[i] === g))
  ) {
    return RenderMesh.updateCoordinates(
      cached.targets,
      rows,
      SpatialCoordinateKeys,
      batch
    )
  }

  if (batch?.inverseOrder) {
    const inverse = meshOrders.get(batch.inverseOrder)
    const n = graphics.length

    if (
      inverse &&
      inverse.order.length === n &&
      inverse.order.every((g, i) => graphics[n - i - 1] === g)
    ) {
      const targets = Object.freeze(inverse.targets.slice().reverse())

      meshOrders.set(batch.order, {
        order: Object.isFrozen(graphics) ? graphics : graphics.slice(),
        targets
      })

      return RenderMesh.updateCoordinates(
        targets,
        rows,
        SpatialCoordinateKeys,
        batch
      )
    }
  }

  const targets: RenderMesh[] = []

  for (const graphic of graphics) {
    const state = meshes.get(graphic)

    if (!state?.scalarCoordinates) {
      return false
    }

    targets.push(state.mesh)
  }

  if (batch) {
    meshOrders.set(batch.order, {
      order: Object.isFrozen(graphics) ? graphics : graphics.slice(),
      targets: Object.freeze(targets)
    })
  }

  return RenderMesh.updateCoordinates(
    targets,
    rows,
    SpatialCoordinateKeys,
    batch
  )
}

export function updateSpatialCoordinates(
  graphic: RenderGraphics,
  changes: readonly { key: string; after: unknown }[]
) {
  const state = meshes.get(graphic)

  if (!state?.scalarCoordinates) {
    throw new Error('Expected an initialized coordinate mesh')
  }

  state.mesh.update(new SpatialCoordinateUpdate(changes))
}

/** A retained mesh accepts only the supplied fields; no descriptor snapshot is assembled. */
export function updateSpatialMesh(
  graphic: RenderGraphics,
  changes: Partial<SpatialMesh>
): void {
  const state = meshes.get(graphic)

  if (!state) {
    throw new Error('Spatial mesh must be initialized before field updates')
  }

  if (state.scalarCoordinates && 'position' in changes) {
    throw new Error('Expected independent mesh coordinates')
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
    state.mesh.update(properties)
  }
}

export const presentSpatialMesh = (
  graphic: RenderGraphics,
  data: {
    id: string
    descriptor: SpatialMesh
    visible: boolean
    changedFields?: readonly SpatialField[]
    scalarCoordinates?: boolean
  }
) => {
  const accepted = readSpatialDescriptor(data.descriptor)

  if (accepted.kind !== 'mesh' || typeof data.visible !== 'boolean') {
    throw new Error('Invalid spatial mesh model')
  }

  const properties = (fields: readonly SpatialField[] = SpatialFields) => {
    if (!data.scalarCoordinates || !fields.includes('position')) {
      return spatialFieldProperties(accepted, fields)
    }

    const [x, y, z] = accepted.position

    return {
      ...spatialFieldProperties(
        accepted,
        fields.filter((field) => field !== 'position')
      ),
      [SpatialCoordinateKeys.x]: x,
      [SpatialCoordinateKeys.y]: y,
      [SpatialCoordinateKeys.z]: z
    }
  }

  const state = meshes.get(graphic)

  if (!state) {
    const mesh = new RenderMesh(properties())

    mesh.projectionIdentity = { visualId: data.id, elementId: data.id }
    graphic.addChild(mesh)
    meshes.set(graphic, {
      mesh,
      scalarCoordinates: data.scalarCoordinates === true
    })
  } else {
    if (state.scalarCoordinates !== (data.scalarCoordinates === true)) {
      throw new Error(
        'Mesh coordinate representation cannot change during presentation'
      )
    }

    const before = state.mesh.getEngineProperties()
    const after = accepted as unknown as Record<string, unknown>
    const fields = (data.changedFields ?? SpatialFields).filter((field) => {
      if (field === 'position' && data.scalarCoordinates) {
        return (
          before[SpatialCoordinateKeys.x] !== accepted.position[0] ||
          before[SpatialCoordinateKeys.y] !== accepted.position[1] ||
          before[SpatialCoordinateKeys.z] !== accepted.position[2]
        )
      }

      return before[SpatialFieldKeys[field]] !== after[field]
    })

    if (fields.length) {
      state.mesh.update(properties(fields))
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

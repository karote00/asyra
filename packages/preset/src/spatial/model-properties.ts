import type { PropertyComponentDefinition } from '@asyra/core'
import { arePropertyValuesEqual, type PropertySchema } from '@asyra/utils'
import {
  assertSpatialPosition,
  assertSpatialRotation,
  assertSpatialScale,
  record,
  validateSpatialDescriptorFields
} from './descriptor-validation.js'
import { readSpatialDescriptor } from './spatial-contract.js'
import type { SpatialMesh } from './spatial-layer.js'
import { SpatialAppearanceFields } from './descriptor-fields.js'

export const SPATIAL_MODEL_REGISTRATION = {
  owner: { packageName: '@asyra/preset', name: 'spatial-model' }
}

export interface SpatialMeshData {
  position: SpatialMesh['position']
  rotation: SpatialMesh['rotation']
  scale: NonNullable<SpatialMesh['scale']>
  geometry: Pick<SpatialMesh, 'shape' | 'instances' | 'distant' | 'surface'>
  appearance: Pick<
    SpatialMesh,
    | 'color'
    | 'opacity'
    | 'wireframe'
    | 'optics'
    | 'roughness'
    | 'metalness'
    | 'environmentIntensity'
    | 'emissive'
    | 'emissiveIntensity'
    | 'castShadow'
    | 'receiveShadow'
  >
  selectable: boolean
}

export const SpatialMeshDefaults: SpatialMeshData = {
  position: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
  geometry: { shape: { kind: 'box', size: [1, 1, 1] } },
  appearance: { color: 0xffffff, opacity: 1, wireframe: false },
  selectable: true
}

export const SpatialMeshPropertyOwners = {
  position: {
    type: 'spatial-position',
    slot: 'spatialPosition',
    kind: 'array'
  },
  rotation: {
    type: 'spatial-rotation',
    slot: 'spatialRotation',
    kind: 'array'
  },
  scale: { type: 'spatial-scale', slot: 'spatialScale', kind: 'array' },
  geometry: {
    type: 'spatial-geometry',
    slot: 'spatialGeometry',
    kind: 'object'
  },
  appearance: {
    type: 'spatial-appearance',
    slot: 'spatialAppearance',
    kind: 'object'
  },
  selectable: {
    type: 'spatial-selectable',
    slot: 'spatialSelectable',
    kind: 'boolean'
  }
} as const

type Field = keyof SpatialMeshData
const appearanceFields = new Set<string>(SpatialAppearanceFields)
const geometryFields = new Set(['shape', 'instances', 'distant', 'surface'])

/** Geometry and appearance are each admitted as one value. A replacement
 * can remove optional inputs. Only their children lack individual events. */
export function spatialPropertyFields(
  key: string,
  before: unknown,
  after: unknown
): Partial<SpatialMesh> {
  if (key !== 'geometry' && key !== 'appearance') {
    return { [key]: after }
  }

  const previous = before as Record<string, unknown> | undefined
  const next = after as Record<string, unknown>
  const result: Record<string, unknown> = {}

  for (const field of key === 'geometry' ? geometryFields : appearanceFields) {
    if (!arePropertyValuesEqual(previous?.[field], next[field])) {
      result[field] = next[field]
    }
  }

  return result
}

function validate(field: Field, value: unknown): boolean {
  try {
    switch (field) {
      case 'position':
        assertSpatialPosition(value)
        break
      case 'rotation':
        assertSpatialRotation(value)
        break
      case 'scale':
        if (value === undefined) {
          return false
        }

        assertSpatialScale(value)
        break
      case 'selectable':
        return typeof value === 'boolean'
      case 'appearance':
        if (
          !record(value) ||
          Object.keys(value).some((key) => !appearanceFields.has(key))
        ) {
          return false
        }

        validateSpatialDescriptorFields(
          { ...value, kind: 'mesh' },
          appearanceFields
        )
        break
      case 'geometry':
        if (
          !record(value) ||
          Object.keys(value).some((key) => !geometryFields.has(key))
        ) {
          return false
        }

        // Geometry's dependent inputs are admitted together, independently of pose.
        readSpatialDescriptor({
          kind: 'mesh',
          ...SpatialMeshDefaults.appearance,
          position: SpatialMeshDefaults.position,
          rotation: SpatialMeshDefaults.rotation,
          selectable: true,
          ...value
        })
        break
    }

    return true
  } catch {
    return false
  }
}

export const SPATIAL_MESH_SCHEMAS: readonly PropertySchema[] = (
  Object.keys(SpatialMeshPropertyOwners) as Field[]
).map((field) => ({
  type: SpatialMeshPropertyOwners[field].type,
  fields: [
    {
      key: field,
      kind: SpatialMeshPropertyOwners[field].kind,
      defaultValue: SpatialMeshDefaults[field],

      validate: (value) => validate(field, value)
    }
  ]
}))

export const SPATIAL_MESH_PROPERTY_DEFINITIONS: readonly PropertyComponentDefinition[] =
  SPATIAL_MESH_SCHEMAS.map((schema) => ({
    type: schema.type,
    registration: SPATIAL_MODEL_REGISTRATION,
    defaults: Object.fromEntries(
      schema.fields.map((field) => [field.key, field.defaultValue])
    )
  }))

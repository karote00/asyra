import type { RenderEngineObjectProperties } from '@asyra/render-engine'
import { SPATIAL_PROPERTY, type SpatialDescriptor } from './spatial-contract.js'

/** Spatial values use the existing retained object-property update contract. */
export const SpatialFields = [
  'kind',
  'position',
  'rotation',
  'scale',
  'shape',
  'instances',
  'distant',
  'surface',
  'optics',
  'roughness',
  'metalness',
  'environmentIntensity',
  'emissive',
  'emissiveIntensity',
  'color',
  'opacity',
  'wireframe',
  'selectable',
  'castShadow',
  'receiveShadow',
  'target',
  'up',
  'fov',
  'near',
  'far'
] as const

export type SpatialField = (typeof SpatialFields)[number]
export const SpatialFieldKeys = Object.freeze(
  Object.fromEntries(
    SpatialFields.map((field) => [field, `${SPATIAL_PROPERTY}.${field}`])
  ) as Record<SpatialField, string>
)
export const SpatialPropertyKeys = new Set(Object.values(SpatialFieldKeys))

export function spatialFieldProperties(
  descriptor: SpatialDescriptor,
  fields: readonly SpatialField[] = SpatialFields
): RenderEngineObjectProperties {
  const values = descriptor as unknown as Record<string, unknown>

  return Object.fromEntries(
    fields.map((field) => [SpatialFieldKeys[field], values[field]])
  )
}

export function spatialFieldInput(
  previous: SpatialDescriptor | undefined,
  patch: RenderEngineObjectProperties
): unknown {
  const full = Object.prototype.hasOwnProperty.call(patch, SPATIAL_PROPERTY)
  const entries = SpatialFields.filter((field) =>
    Object.prototype.hasOwnProperty.call(patch, SpatialFieldKeys[field])
  )

  if (!entries.length) {
    return full ? patch[SPATIAL_PROPERTY] : previous
  }

  const base = full ? patch[SPATIAL_PROPERTY] : previous

  if (base !== undefined && (typeof base !== 'object' || base === null)) {
    throw new Error('Invalid spatial field base')
  }

  return {
    ...base,
    ...Object.fromEntries(
      entries.map((field) => [field, patch[SpatialFieldKeys[field]]])
    )
  }
}

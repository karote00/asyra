import type { RenderEngineObjectProperties } from '@asyra/render-engine'
import {
  SPATIAL_PROPERTY,
  readSpatialDescriptor,
  updateSpatialDescriptor,
  type SpatialDescriptor
} from './spatial-contract.js'

/** Spatial values use the existing retained object-property update contract. */
export { SpatialFields, type SpatialField } from './descriptor-fields.js'
import { SpatialFields, type SpatialField } from './descriptor-fields.js'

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

const fieldsByProperty = new Map(
  Object.entries(SpatialFieldKeys).map(([field, key]) => [key, field])
)

export function spatialFieldInput(
  previous: SpatialDescriptor | undefined,
  patch: RenderEngineObjectProperties,
  read: (value: unknown) => SpatialDescriptor = readSpatialDescriptor
): SpatialDescriptor | undefined {
  const full = Object.prototype.hasOwnProperty.call(patch, SPATIAL_PROPERTY)
  const values: Record<string, unknown> = {}

  for (const key of Object.keys(patch)) {
    const field = fieldsByProperty.get(key)

    if (field) {
      values[field] = patch[key]
    }
  }

  const keys = Object.keys(values)
  const base = full ? patch[SPATIAL_PROPERTY] : previous

  if (!keys.length) {
    return full && base !== undefined
      ? read(base)
      : (base as SpatialDescriptor | undefined)
  }

  if (base !== undefined && (typeof base !== 'object' || base === null)) {
    throw new Error('Invalid spatial field base')
  }

  if (
    full ||
    !previous ||
    (values.kind !== undefined && values.kind !== previous.kind) ||
    read !== readSpatialDescriptor
  ) {
    return read({ ...(base as object), ...values })
  }

  return updateSpatialDescriptor(previous, values)
}

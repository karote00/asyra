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
// Independent model coordinates are namespaced away from the screen transform.
export const SpatialCoordinateKeys = {
  x: `${SPATIAL_PROPERTY}.x`,
  y: `${SPATIAL_PROPERTY}.y`,
  z: `${SPATIAL_PROPERTY}.z`
} as const

export type SpatialCoordinate = keyof typeof SpatialCoordinateKeys

/** The registered coordinate adapter validates the whole group before delivery.
 * Only supplied, namespaced keys are enumerable for retained mesh attachment. */
export class SpatialCoordinateUpdate {
  [key: string]: number

  constructor(changes: readonly { key: string; after: unknown }[]) {
    for (const { key, after } of changes) {
      if (
        (key !== 'x' && key !== 'y' && key !== 'z') ||
        typeof after !== 'number' ||
        !Number.isFinite(after) ||
        SpatialCoordinateKeys[key] in this
      ) {
        throw new Error('Invalid coordinate batch')
      }

      this[SpatialCoordinateKeys[key]] = after
    }
  }
}
export const SpatialPropertyKeys = new Set([
  ...Object.values(SpatialFieldKeys),
  ...Object.values(SpatialCoordinateKeys)
])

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

  const base = full ? patch[SPATIAL_PROPERTY] : previous

  const own = (key: string) => Object.prototype.hasOwnProperty.call(patch, key)

  const { x, y, z } = SpatialCoordinateKeys

  if (own(x) || own(y) || own(z)) {
    if ('position' in values || (values.kind ?? previous?.kind) !== 'mesh') {
      throw new Error('Expected independent mesh coordinates')
    }

    values.position = [
      own(x) ? patch[x] : previous?.position[0],
      own(y) ? patch[y] : previous?.position[1],
      own(z) ? patch[z] : previous?.position[2]
    ]
  }

  const keys = Object.keys(values)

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

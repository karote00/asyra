import {
  EntityTypes,
  PropertyTypes,
  isRecord,
  DefaultPositionData,
  DefaultDimensionData
} from '@asyra/utils'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  BOARD_PROPERTY,
  validatePatch
} from './model'

export function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error('Expected an object record')
  }

  return value
}

export function identity(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    !value ||
    value.length > 256 ||
    ['__proto__', 'prototype', 'constructor'].includes(value)
  ) {
    throw new Error('Invalid identity')
  }
}

export function finiteData(value: unknown, depth = 0): void {
  if (depth > 64) {
    throw new Error('Document nesting exceeds 64 levels')
  }

  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Non-finite property')
  }

  if (Array.isArray(value)) {
    value.forEach((item) => finiteData(item, depth + 1))
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) {
        throw new Error('Unsafe property key')
      }

      finiteData(item, depth + 1)
    }
  }
}

const propertyTypes = new Set<string>([
  BOARD_PROPERTY,
  PropertyTypes.POSITION,
  PropertyTypes.DIMENSION,
  PropertyTypes.FILLS,
  PropertyTypes.FILL,
  PropertyTypes.STROKES,
  PropertyTypes.STROKE
])

export function admitProperty(value: unknown) {
  const data = record(value)

  identity(data.id)
  if (typeof data.type !== 'string' || !propertyTypes.has(data.type)) {
    throw new Error('Unsupported property type')
  }

  finiteData(data)
  if (data.type === BOARD_PROPERTY) {
    const { id, type, ...fields } = data

    validatePatch(fields)
  }

  if (
    data.type === PropertyTypes.POSITION ||
    data.type === PropertyTypes.DIMENSION
  ) {
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id' || key === 'type') {
        continue
      }

      const defaults: Record<string, unknown> =
        data.type === PropertyTypes.POSITION
          ? { ...DefaultPositionData, scaleX: 1, scaleY: 1 }
          : DefaultDimensionData

      if (!(key in defaults)) {
        throw new Error('Unsupported geometry field')
      }

      if (typeof defaults[key] === 'string') {
        if (value !== defaults[key]) {
          throw new Error('Unsupported geometry unit')
        }

        continue
      }

      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`Invalid geometry property: ${key}`)
      }

      if (['width', 'height'].includes(key) && value < 0) {
        throw new Error('Invalid dimensions')
      }

      if (['scaleX', 'scaleY'].includes(key) && value !== 1) {
        throw new Error('Group scale must be baked into child geometry')
      }
    }
  }

  return data
}

export function admitElement(value: unknown) {
  const data = record(value)

  identity(data.id)
  if (
    ![
      BOARD_COMPONENT,
      BOARD_FRAME,
      EntityTypes.GROUP,
      EntityTypes.WORKSPACE
    ].includes(String(data.type))
  ) {
    throw new Error('Unsupported object type')
  }

  if (data.type !== EntityTypes.WORKSPACE) {
    identity(data.parentId)
  }

  if (data.props !== undefined) {
    for (const id of Object.values(record(data.props))) {
      identity(id)
    }
  }

  if (data.type === BOARD_COMPONENT) {
    if ('children' in data) {
      throw new Error('Leaf object cannot own children')
    }
  } else {
    if (
      !Array.isArray(data.children) ||
      new Set(data.children).size !== data.children.length
    ) {
      throw new Error('Invalid child list')
    }

    data.children.forEach(identity)
  }

  return data
}

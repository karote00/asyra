import { hasSizeEdit, requireSizeEditTarget } from './element/geometry-policy'
import { featureEnabled } from '../workspace-features'
import { DEFAULT_TEXT_DATA, TEXT_PROPERTY_SCHEMA } from '@asyra/preset'
import core from '../contexts'
import { elementApis } from './element'
import { fillApis } from './fills'
import { strokeApis } from './strokes'

export interface DesignElementEdit {
  elementId: string
  name?: string
  properties?: EditableDesignProperties
  fillColor?: string
  strokeColor?: string
}
export interface DesignEditApis {
  getData(
    id: string
  ):
    | { type?: string; name?: string; parentId?: string; lock?: boolean }
    | undefined
  getComputed(
    id: string,
    fields: readonly string[]
  ): Record<string, unknown> | undefined
  properties(
    id: string,
    values: Record<string, string | number>
  ): { changed: boolean }
  rename(id: string, name: string): void
  fill(id: string, color: string): boolean
  stroke(id: string, color: string): boolean
}
const geometryKeys = ['x', 'y', 'width', 'height', 'rotation'] as const
const geometryFields: readonly string[] = geometryKeys

export type EditableDesignProperties = Partial<
  Record<(typeof geometryKeys)[number], number> &
    import('@asyra/preset').TextData
>
const textFields = Object.keys(DEFAULT_TEXT_DATA)
const observationFields = [...geometryFields, ...textFields, 'fills', 'strokes']
const options = Object.freeze({
  undoable: true,
  sharedDelivery: 'immediate'
} as const)
const defaultApis: DesignEditApis = {
  getData: (id) => core.getElementMetadata(id),

  getComputed: (id, fields) => core.getElementComputedData(id, fields),

  properties: (id, values) =>
    elementApis.updateElementProperties([id], values, options),

  rename: (id, name) => {
    core.updateElementData(id, { name }, options)
  },

  fill: (id, color) => fillApis.updatePrimaryFillColor(id, color, options),

  stroke: (id, color) => strokeApis.updatePrimaryStrokeColor(id, color, options)
}

const colorValid = (value: unknown) =>
  typeof value === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)

export function requireEditableElement<
  T extends { type?: string; lock?: boolean; parentId?: string }
>(elementId: string, getData: (id: string) => T | undefined) {
  const target = getData(elementId)

  if (!target || target.type === 'workspace') {
    throw new Error('The edit target is unavailable.')
  }

  const visited = new Set<string>()
  let id: string | undefined = elementId
  let data = target

  while (id) {
    if (visited.has(id) || visited.size >= 512) {
      throw new Error('The target hierarchy is invalid.')
    }

    visited.add(id)
    if (data.lock) {
      throw new Error('The target or its parent is locked.')
    }

    if (data.type === 'workspace') {
      break
    }

    id = data.parentId
    const parent = id ? getData(id) : undefined

    if (!parent) {
      throw new Error('The target parent is unavailable.')
    }

    data = parent
  }

  return target
}

export const createDesignElementEditPreparer =
  (apis: DesignEditApis = defaultApis) =>
  (request: DesignElementEdit) => {
    if (
      !request ||
      typeof request !== 'object' ||
      Array.isArray(request) ||
      Object.keys(request).some(
        (key) =>
          ![
            'elementId',
            'name',
            'properties',
            'fillColor',
            'strokeColor'
          ].includes(key)
      ) ||
      typeof request.elementId !== 'string' ||
      !request.elementId.length ||
      request.elementId.length > 256
    ) {
      throw new Error('Invalid design edit.')
    }

    const { elementId, name, properties, fillColor, strokeColor } = request

    if (
      (name !== undefined &&
        (typeof name !== 'string' || !name.trim() || name.length > 160)) ||
      (fillColor !== undefined && !colorValid(fillColor)) ||
      (strokeColor !== undefined && !colorValid(strokeColor)) ||
      (properties !== undefined &&
        (!properties ||
          typeof properties !== 'object' ||
          Array.isArray(properties) ||
          !Object.keys(properties).length))
    ) {
      throw new Error('Invalid design edit values.')
    }

    if (
      [name, properties, fillColor, strokeColor].every(
        (value) => value === undefined
      )
    ) {
      throw new Error('The design edit has no changes.')
    }

    const fields = Object.keys(properties ?? {})

    function requireEditFeatures() {
      if (name !== undefined) {
        featureEnabled('rename', 'reject')
      }

      if (fillColor !== undefined) {
        featureEnabled('fills', 'reject')
      }

      if (strokeColor !== undefined) {
        featureEnabled('strokes', 'reject')
      }

      if (fields.some((key) => geometryFields.includes(key))) {
        featureEnabled('geometry', 'reject')
      }

      if (fields.some((key) => textFields.includes(key))) {
        featureEnabled('text', 'reject')
      }
    }

    requireEditFeatures()

    const target = requireEditableElement(elementId, apis.getData)

    if (properties && hasSizeEdit(properties)) {
      requireSizeEditTarget(elementId, target.type)
    }

    const computed = apis.getComputed(elementId, observationFields)

    if (!computed) {
      throw new Error('The target properties are unavailable.')
    }

    const patch: Record<string, string | number> = {}

    for (const [key, value] of Object.entries(properties ?? {})) {
      if (!Object.prototype.hasOwnProperty.call(computed, key)) {
        throw new Error(`The target does not support ${key}.`)
      }

      if (geometryFields.includes(key)) {
        if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          Math.abs(value) > 100000 ||
          (['width', 'height'].includes(key) && value <= 0)
        ) {
          throw new Error(`Invalid ${key}.`)
        }
      } else {
        const field = TEXT_PROPERTY_SCHEMA.fields.find(
          (field) => field.key === key
        )

        if (target.type !== 'text' || !field?.validate?.(value)) {
          throw new Error(`Unsupported or invalid ${key}.`)
        }
      }

      if (
        computed[key] !== value ||
        (target.type === 'group' && (key === 'width' || key === 'height'))
      ) {
        patch[key] = value
      }
    }

    for (const [key, color] of [
      ['fills', fillColor],
      ['strokes', strokeColor]
    ] as const) {
      if (
        color !== undefined &&
        (!Array.isArray(computed[key]) || !computed[key].length)
      ) {
        throw new Error(`The target has no primary ${key} to update.`)
      }
    }

    return () => {
      requireEditFeatures()
      let changed = false

      if (name !== undefined && name !== target.name) {
        apis.rename(elementId, name)
        changed = true
      }

      if (Object.keys(patch).length) {
        changed = apis.properties(elementId, patch).changed || changed
      }

      if (fillColor !== undefined) {
        changed = apis.fill(elementId, fillColor) || changed
      }

      if (strokeColor !== undefined) {
        changed = apis.stroke(elementId, strokeColor) || changed
      }

      return {
        status: changed ? 'complete' : 'no-change',
        compositionId: elementId,
        appliedElementIds: changed ? [elementId] : []
      }
    }
  }

export const createDesignElementEditor = (
  apis: DesignEditApis = defaultApis
) => {
  const prepare = createDesignElementEditPreparer(apis)

  return (request: DesignElementEdit) => prepare(request)()
}

export const prepareDesignElementEdit = createDesignElementEditPreparer()
export const editDesignElement = createDesignElementEditor()

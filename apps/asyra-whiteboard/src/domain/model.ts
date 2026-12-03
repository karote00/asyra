import type { PropertySchema } from '@asyra/utils'

export const BOARD_COMPONENT = 'board-node'
export const BOARD_FRAME = 'board-frame'
export const BOARD_PROPERTY = 'board-data'
export const BOARD_FEATURE = 'board-commands'
export const DOCUMENT_VERSION = 1
export const MAX_BORDER_WIDTH = 100
export const MAX_ROUTE_WAYPOINTS = 256
export const NODE_KINDS = [
  'rectangle',
  'ellipse',
  'note',
  'text',
  'arrow',
  'draw',
  'image',
  'frame',
  'group'
] as const

export type NodeKind = (typeof NODE_KINDS)[number]
export interface Point extends Record<string, unknown> {
  x: number
  y: number
}
export interface RouteWaypoint extends Point {
  tangent?: number
  manual?: true | 'corner'
}
export interface Anchor extends Record<string, unknown> {
  targetId: string
  u: number
  v: number
}
export type FieldValue = string | number | boolean
export type NodeFields = Record<string, FieldValue>

export interface BoardValues {
  nodeType: string
  fields: NodeFields
  kind: NodeKind
  x: number
  y: number
  width: number
  height: number
  rotation: number
  fill: string
  fillOpacity: number
  fillVisible: boolean
  border: string
  borderWidth: number
  borderStyle: 'solid' | 'dashed' | 'dotted' | 'none'
  opacity: number
  radius: number
  text: string
  labelPosition: number
  fontSize: number
  textColor: string
  textAlign: 'left' | 'center' | 'right'
  verticalAlign: 'top' | 'middle' | 'bottom'
  points: Point[]
  waypoints: RouteWaypoint[]
  start: Anchor | null
  end: Anchor | null
  assetId: string
}
export interface BoardNode extends BoardValues {
  id: string
  parentId: string
}
export const DEFAULT_VALUES: BoardValues = {
  nodeType: '',
  fields: {},
  kind: 'rectangle',
  x: 0,
  y: 0,
  width: 180,
  height: 120,
  rotation: 0,
  fill: '#ffffff',
  fillOpacity: 1,
  fillVisible: true,
  border: '#334155',
  borderWidth: 2,
  borderStyle: 'solid',
  opacity: 1,
  radius: 8,
  text: '',
  labelPosition: 0.5,
  fontSize: 20,
  textColor: '#1e293b',
  textAlign: 'center',
  verticalAlign: 'middle',
  points: [],
  waypoints: [],
  start: null,
  end: null,
  assetId: ''
}

const enumValue =
  (values: readonly string[]) =>
  (value: unknown): boolean =>
    typeof value === 'string' && values.includes(value)

const numberIn =
  (min: number, max: number) =>
  (value: unknown): boolean =>
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max

const color = (value: unknown): boolean =>
  typeof value === 'string' &&
  (value === 'none' || /^#[0-9a-f]{6}$/i.test(value))

const anchor = (value: unknown): boolean => {
  if (value === null) {
    return true
  }

  if (!value || typeof value !== 'object') {
    return false
  }

  const a = value as Anchor

  return (
    typeof a.targetId === 'string' &&
    a.targetId.length > 0 &&
    numberIn(0, 1)(a.u) &&
    numberIn(0, 1)(a.v)
  )
}

export const VALIDATORS: Record<
  keyof BoardValues,
  (value: unknown) => boolean
> = {
  nodeType: (value) =>
    typeof value === 'string' &&
    (value === '' || /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value)),

  fields: (value) =>
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value as object).length <= 128 &&
    Object.entries(value as object).every(
      ([key, field]) =>
        /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key) &&
        !(key in Object.prototype) &&
        (typeof field === 'boolean' ||
          (typeof field === 'string' && field.length <= 100000) ||
          (typeof field === 'number' && Number.isFinite(field)))
    ),

  kind: enumValue(NODE_KINDS),
  x: numberIn(-1e7, 1e7),
  y: numberIn(-1e7, 1e7),
  width: numberIn(1, 1e5),
  height: numberIn(1, 1e5),
  rotation: numberIn(-1e6, 1e6),
  fill: color,
  fillOpacity: numberIn(0, 1),

  fillVisible: (value) => typeof value === 'boolean',

  border: color,
  borderWidth: numberIn(0, MAX_BORDER_WIDTH),
  borderStyle: enumValue(['solid', 'dashed', 'dotted', 'none']),
  opacity: numberIn(0, 1),
  radius: numberIn(0, 1e4),

  text: (v) => typeof v === 'string' && v.length <= 100000,

  labelPosition: numberIn(0, 1),
  fontSize: numberIn(6, 300),
  textColor: color,
  textAlign: enumValue(['left', 'center', 'right']),
  verticalAlign: enumValue(['top', 'middle', 'bottom']),

  points: (v) =>
    Array.isArray(v) &&
    v.length <= 100000 &&
    v.every((p) => p && numberIn(-1e7, 1e7)(p.x) && numberIn(-1e7, 1e7)(p.y)),

  waypoints: (v) =>
    Array.isArray(v) &&
    v.length <= MAX_ROUTE_WAYPOINTS &&
    v.every(
      (p, i) =>
        p &&
        numberIn(-1e7, 1e7)(p.x) &&
        numberIn(-1e7, 1e7)(p.y) &&
        (p.manual === undefined ||
          (p.manual === 'corner' && p.tangent === undefined) ||
          (p.manual === true && p.tangent !== undefined)) &&
        p.manual === v[0]?.manual &&
        (p.manual !== true ||
          !i ||
          Math.abs(Math.cos(p.tangent - v[i - 1].tangent)) < 1e-7) &&
        (p.tangent === undefined || numberIn(-Math.PI, Math.PI)(p.tangent))
    ),

  start: anchor,
  end: anchor,

  assetId: (v) => typeof v === 'string' && v.length <= 256
}

export function validatePatch(value: unknown): Partial<BoardValues> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected object fields')
  }

  for (const [key, field] of Object.entries(value)) {
    const validate = VALIDATORS[key as keyof BoardValues]

    if (!validate || !validate(field)) {
      throw new Error(`Invalid board field: ${key}`)
    }
  }

  return value as Partial<BoardValues>
}

export function createValues(
  kind: NodeKind,
  patch: Partial<BoardValues> = {}
): BoardValues {
  const values = {
    ...DEFAULT_VALUES,
    points: [],
    waypoints: [],
    fields: {},
    kind,
    ...(kind === 'note'
      ? {
          fill: '#fef08a',
          borderStyle: 'none' as const,
          width: 200,
          height: 180
        }
      : {}),
    ...patch
  }

  validatePatch(values)

  return values
}

export function propertySchema(): PropertySchema {
  return {
    type: BOARD_PROPERTY,
    fields: Object.entries(DEFAULT_VALUES).map(([key, value]) => ({
      key,
      kind: 'custom' as const,
      defaultValue: value,
      validate: VALIDATORS[key as keyof BoardValues]
    }))
  }
}

export function validateTitle(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 120) {
    throw new Error('Board name must contain 1 to 120 characters')
  }
}

export function isFillVisible(
  values: Pick<BoardValues, 'kind' | 'fill' | 'fillVisible'>
) {
  return (
    values.fillVisible && (values.kind === 'image' || values.fill !== 'none')
  )
}

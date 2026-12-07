import { rotatePoint } from './resize.js'
import {
  admitMember,
  defaultMember,
  type Geometry,
  type Member
} from './member.js'
import { assertDimension } from '../geometry/solids.js'

export interface ComponentField {
  readonly name: string
  readonly label: string
  readonly value: number | string
  readonly options?: readonly string[]
  readonly sections?: readonly string[]
  readonly group?: string
}

const number = (
  name: string,
  label: string,
  value: number,
  sections?: readonly string[]
): ComponentField => ({ name, label, value, sections })

const point = (prefix: string, label: string, x = 0, y = 0, z = 0) =>
  [
    number(`${prefix}X`, `${label} X`, x),
    number(`${prefix}Y`, `${label} Y`, y),
    number(`${prefix}Z`, `${label} Z`, z)
  ].map((field) => ({ ...field, group: label }))

const elevations = [
  number('base', 'Base elevation', 0),
  number('top', 'Top elevation', 3)
]
const position = [number('x', 'Position X', 0), number('z', 'Position Z', 0)]

/** Component input definitions; these are drafts, never a second persisted model. */
export const ComponentTools = [
  {
    kind: 'column',
    label: 'Column',
    icon: 'column',
    fields: [
      ...position,
      ...elevations,
      number('width', 'Section width', 0.5),
      number('depth', 'Section depth', 0.5)
    ]
  },
  {
    kind: 'beam',
    label: 'Beam',
    icon: 'beam',
    fields: [
      ...point('start', 'Start'),
      ...point('end', 'End', 6),
      {
        name: 'section',
        label: 'Section',
        value: 'i',
        options: ['rectangle', 'i', 'tube']
      },
      number('width', 'Section width', 0.3, ['rectangle', 'i']),
      number('depth', 'Section depth', 0.5, ['rectangle', 'i']),
      number('web', 'Web thickness', 0.012, ['i']),
      number('flange', 'Flange thickness', 0.02, ['i']),
      number('radius', 'Outer radius', 0.2, ['tube']),
      number('thickness', 'Tube thickness', 0.01, ['tube'])
    ]
  },
  {
    kind: 'slab',
    label: 'Slab',
    icon: 'slab',
    fields: [
      ...position,
      number('elevation', 'Top elevation', 0),
      number('width', 'Footprint width', 8),
      number('depth', 'Footprint depth', 6),
      number('thickness', 'Thickness', 0.25)
    ]
  },
  {
    kind: 'wall',
    label: 'Wall',
    icon: 'wall',
    fields: [
      number('startX', 'Start X', 0),
      number('startZ', 'Start Z', 0),
      number('endX', 'End X', 6),
      number('endZ', 'End Z', 0),
      ...elevations,
      number('thickness', 'Thickness', 0.25)
    ]
  },
  {
    kind: 'pier',
    label: 'Pier',
    icon: 'pier',
    fields: [
      ...position,
      ...elevations,
      number('radius', 'Base radius', 0.6),
      number('topRadius', 'Top radius', 0.6)
    ]
  }
] as const

export type ComponentKind = (typeof ComponentTools)[number]['kind']
export interface ComponentRequest {
  readonly kind: string
  readonly values: Readonly<Record<string, unknown>>
}

export function componentDefinition(kind: string) {
  const definition = ComponentTools.find((t) => t.kind === kind)

  if (!definition) {
    throw new Error('Unknown component kind')
  }

  return definition
}

export function componentDefaults(
  kind: string
): Record<string, number | string> {
  return Object.fromEntries(
    componentDefinition(kind).fields.map((f) => [f.name, f.value])
  )
}

/** Local +Y runs from beam start to end; antiparallel is an exact half turn. */
function alongY(dx: number, dy: number, dz: number): Member['rotation'] {
  const length = Math.hypot(dx, dy, dz)

  assertDimension(length)
  const lateral = Math.hypot(dx, dz)

  if (lateral === 0) {
    return dy < 0 ? [1, 0, 0, 0] : [0, 0, 0, 1]
  }

  const half = Math.atan2(lateral, dy) / 2,
    s = Math.sin(half) / lateral

  const q: Member['rotation'] = [dz * s, 0, -dx * s, Math.cos(half)]
  const direction = [dx / length, dy / length, dz / length]
  const current = rotatePoint([0, 0, 1], q)
  const up = direction.map((v, i) => (i === 1 ? 1 : 0) - v * direction[1])
  const upLength = Math.hypot(...up)
  const target = up.map((v) => v / upLength)
  const cross = [
    current[1] * target[2] - current[2] * target[1],
    current[2] * target[0] - current[0] * target[2],
    current[0] * target[1] - current[1] * target[0]
  ]
  const twist =
    Math.atan2(
      direction.reduce((sum, v, i) => sum + v * cross[i], 0),
      current.reduce((sum, v, i) => sum + v * target[i], 0)
    ) / 2
  const sin = Math.sin(twist),
    cos = Math.cos(twist)

  return [
    q[0] * cos - q[2] * sin,
    q[1] * cos + q[3] * sin,
    q[2] * cos + q[0] * sin,
    q[3] * cos - q[1] * sin
  ]
}

export function componentMember(request: ComponentRequest): Member {
  const definition = componentDefinition(request.kind),
    v = request.values

  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    throw new Error('Expected component parameters')
  }

  const n = (key: string) => {
    const value = v[key]

    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      Math.abs(value) > 10000
    ) {
      throw new Error(`${key} must be a finite number within 10000 metres`)
    }

    return value
  }

  const size = (key: string) => {
    const value = n(key)

    assertDimension(value)

    return value
  }

  const prism = (width: number, height: number, depth: number): Geometry => ({
    kind: 'prism',
    width,
    height,
    depth,
    topWidth: width,
    topDepth: depth
  })

  let geometry: Geometry,
    position: Member['position'] = [0, 0, 0],
    rotation: Member['rotation'] = [0, 0, 0, 1]

  if (request.kind === 'beam') {
    position = [n('startX'), n('startY'), n('startZ')]
    const end = [n('endX'), n('endY'), n('endZ')]

    if (end.some((p) => Math.abs(p) > 10000)) {
      throw new Error('Beam endpoint exceeds local coordinate limits')
    }

    const delta = end.map((p, i) => p - position[i]),
      height = Math.hypot(...delta)

    rotation = alongY(delta[0], delta[1], delta[2])
    if (v.section === 'i') {
      geometry = {
        kind: 'i-section',
        width: size('width'),
        depth: size('depth'),
        height,
        web: size('web'),
        flange: size('flange')
      }
    } else if (v.section === 'rectangle') {
      geometry = prism(size('width'), height, size('depth'))
    } else if (v.section === 'tube') {
      const radius = size('radius'),
        thickness = size('thickness')

      geometry = {
        kind: 'ring',
        radius,
        innerRadius: radius - thickness,
        height,
        tolerance: Math.min(0.001, radius / 100)
      }
    } else {
      throw new Error('Unsupported beam section')
    }
  } else if (request.kind === 'slab') {
    const thickness = size('thickness')

    position = [n('x'), n('elevation') - thickness, n('z')]
    geometry = prism(size('width'), thickness, size('depth'))
  } else {
    const base = n('base'),
      height = n('top') - base

    assertDimension(height)
    if (request.kind === 'wall') {
      position = [n('startX'), base, n('startZ')]
      const endX = n('endX'),
        endZ = n('endZ')

      if (Math.abs(endX) > 10000 || Math.abs(endZ) > 10000) {
        throw new Error('Wall endpoint exceeds local coordinate limits')
      }

      const dx = endX - position[0],
        dz = endZ - position[2],
        angle = -Math.atan2(dz, dx)

      geometry = {
        kind: 'wall',
        width: Math.hypot(dx, dz),
        height,
        thickness: size('thickness'),
        openings: []
      }
      rotation = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]
    } else {
      position = [n('x'), base, n('z')]
      geometry =
        request.kind === 'pier'
          ? {
              kind: 'round',
              radius: size('radius'),
              topRadius: size('topRadius'),
              height,
              tolerance: Math.min(
                0.001,
                Math.min(size('radius'), size('topRadius')) / 100
              )
            }
          : prism(size('width'), height, size('depth'))
    }
  }

  return admitMember({
    ...defaultMember,
    name: definition.label,
    role: definition.kind,
    geometry,
    position,
    rotation
  })
}

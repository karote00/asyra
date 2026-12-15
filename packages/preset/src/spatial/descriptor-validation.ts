import { SpatialFields } from './descriptor-fields.js'
import type { SpatialQuaternion, SpatialVector } from '@asyra/render-engine'

export function assertSpatialPosition(
  value: unknown
): asserts value is SpatialVector {
  if (
    !Array.isArray(value) ||
    value.length !== 3 ||
    !Number.isFinite(value[0]) ||
    !Number.isFinite(value[1]) ||
    !Number.isFinite(value[2])
  ) {
    throw new Error('Invalid spatial descriptor or position')
  }
}

export function assertSpatialRotation(
  value: unknown
): asserts value is SpatialQuaternion {
  if (!finiteTuple(value, 4) || Math.abs(Math.hypot(...value) - 1) > 1e-8) {
    throw new Error('Invalid spatial mesh')
  }
}

export function assertSpatialScale(
  value: unknown
): asserts value is SpatialVector | undefined {
  if (
    value !== undefined &&
    (!finiteTuple(value, 3) || !value.every(positive))
  ) {
    throw new Error('Invalid spatial pose or shadow policy')
  }
}

interface Rule {
  fields: readonly string[]
  validate(value: Record<string, unknown>): void
}

const position: Rule = {
  fields: ['position'],

  validate(value) {
    assertSpatialPosition(value.position)
  }
}
const direction: Rule = {
  fields: ['position', 'target', 'up'],

  validate(value) {
    const position = value.position as number[]
    const target = value.target as number[]
    const up = value.up ?? [0, 1, 0]

    if (!finiteTuple(up, 3) || Math.hypot(...up) < 1e-10) {
      throw new Error('Invalid camera up vector')
    }

    const direction = target.map((v, i) => v - position[i])
    const cross = [
      direction[1] * up[2] - direction[2] * up[1],
      direction[2] * up[0] - direction[0] * up[2],
      direction[0] * up[1] - direction[1] * up[0]
    ]

    if (
      Math.hypot(...cross) <=
        1e-10 * Math.hypot(...direction) * Math.hypot(...up) ||
      Math.hypot(...direction) === 0
    ) {
      throw new Error('Camera direction cannot be parallel to its up axis')
    }
  }
}
const cameraRules: Rule[] = [
  position,
  {
    fields: ['target'],

    validate(value) {
      if (!finiteTuple(value.target, 3)) {
        throw new Error('Invalid perspective camera')
      }
    }
  },
  {
    fields: ['fov'],

    validate(value) {
      if (!positive(value.fov) || value.fov >= 170) {
        throw new Error('Invalid perspective camera')
      }
    }
  },
  {
    fields: ['near', 'far'],

    validate(value) {
      if (
        !positive(value.near) ||
        !positive(value.far) ||
        value.far <= value.near
      ) {
        throw new Error('Invalid perspective camera')
      }
    }
  },
  direction
]
const meshRules: Rule[] = [
  position,
  {
    fields: [],

    validate(value) {
      if (value.shear !== undefined || value.yaw !== undefined) {
        throw new Error('Invalid spatial pose or shadow policy')
      }
    }
  },
  {
    fields: ['scale'],

    validate(value) {
      assertSpatialScale(value.scale)
    }
  },
  ...['castShadow', 'receiveShadow'].map((key): Rule => ({
    fields: [key],

    validate(value) {
      if (value[key] !== undefined && typeof value[key] !== 'boolean') {
        throw new Error('Invalid spatial pose or shadow policy')
      }
    }
  })),
  {
    fields: ['rotation'],

    validate(value) {
      assertSpatialRotation(value.rotation)
    }
  },
  {
    fields: ['color'],

    validate(value) {
      if (!color(value.color)) {
        throw new Error('Invalid spatial mesh')
      }
    }
  },
  {
    fields: ['opacity'],

    validate(value) {
      if (!unit(value.opacity)) {
        throw new Error('Invalid spatial mesh')
      }
    }
  },
  ...['selectable', 'wireframe'].map((key): Rule => ({
    fields: [key],

    validate(value) {
      if (typeof value[key] !== 'boolean') {
        throw new Error('Invalid spatial mesh')
      }
    }
  })),
  {
    fields: ['surface', 'shape', 'distant'],

    validate(value) {
      if (
        value.surface !== undefined &&
        (!record(value.shape) ||
          !Array.isArray(value.shape.uvs) ||
          (record(value.distant) &&
            (!record(value.distant.shape) ||
              !Array.isArray(value.distant.shape.uvs))))
      ) {
        throw new Error('Surface textures require UV coordinates')
      }
    }
  },
  {
    fields: ['emissive'],

    validate(value) {
      if (value.emissive !== undefined && !color(value.emissive)) {
        throw new Error('Invalid spatial emissive material')
      }
    }
  },
  {
    fields: ['emissiveIntensity'],

    validate(value) {
      if (
        value.emissiveIntensity !== undefined &&
        !nonnegative(value.emissiveIntensity)
      ) {
        throw new Error('Invalid spatial emissive material')
      }
    }
  },
  {
    fields: ['environmentIntensity'],

    validate(value) {
      if (
        value.environmentIntensity !== undefined &&
        !nonnegative(value.environmentIntensity)
      ) {
        throw new Error('Invalid spatial environment material')
      }
    }
  },
  {
    fields: ['optics'],

    validate(value) {
      const optics = value.optics

      if (
        optics !== undefined &&
        (!record(optics) ||
          !unit(optics.transmission) ||
          typeof optics.ior !== 'number' ||
          !Number.isFinite(optics.ior) ||
          optics.ior < 1 ||
          optics.ior > 2.333 ||
          !nonnegative(optics.thickness) ||
          !color(optics.attenuationColor) ||
          !positive(optics.attenuationDistance) ||
          (optics.captureLayer !== undefined &&
            (!Number.isSafeInteger(optics.captureLayer) ||
              (optics.captureLayer as number) < 0)))
      ) {
        throw new Error('Invalid spatial optical material')
      }
    }
  },
  ...['roughness', 'metalness'].map((key): Rule => ({
    fields: [key],

    validate(value) {
      if (value[key] !== undefined && !unit(value[key])) {
        throw new Error('Invalid spatial material')
      }
    }
  })),
  {
    fields: ['distant', 'instances'],

    validate(value) {
      if (
        value.distant !== undefined &&
        (!record(value.distant) ||
          !positive(value.distant.maxError) ||
          (value.distant.pixelError !== undefined &&
            !positive(value.distant.pixelError)) ||
          !value.instances)
      ) {
        throw new Error('Invalid distant representation')
      }
    }
  }
]

const index = (rules: readonly Rule[]) => {
  const fields = new Map<string, Rule[]>()

  for (const rule of rules) {
    for (const key of rule.fields) {
      const values = fields.get(key) ?? []

      values.push(rule)
      fields.set(key, values)
    }
  }

  return fields
}

const meshFields = index(meshRules)
const cameraFields = index(cameraRules)
const spatialFields = new Set<string>(SpatialFields)

/** Dispatch supplied fields to their rules and semantic dependencies only. */
export function validateSpatialDescriptorFields(
  value: Record<string, unknown>,
  fields?: ReadonlySet<string>
): void {
  if (value.kind !== 'mesh' && value.kind !== 'camera') {
    throw new Error('Unsupported spatial descriptor kind')
  }

  if (!fields) {
    for (const rule of value.kind === 'mesh' ? meshRules : cameraRules) {
      rule.validate(value)
    }

    return
  }

  const rules = value.kind === 'mesh' ? meshFields : cameraFields
  const active = new Set<Rule>()

  for (const key of fields) {
    if (!spatialFields.has(key)) {
      throw new Error('Unsupported spatial descriptor field')
    }

    for (const rule of rules.get(key) ?? []) {
      active.add(rule)
    }
  }

  // Validate supplied camera vectors before their joint direction constraint.
  const checkDirection = active.delete(direction)

  for (const rule of active) {
    rule.validate(value)
  }

  if (checkDirection) {
    direction.validate(value)
  }
}

export const finiteTuple = (
  value: unknown,
  length: number
): value is number[] =>
  Array.isArray(value) &&
  value.length === length &&
  value.every(Number.isFinite)

export const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nonnegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const unit = (value: unknown): value is number =>
  nonnegative(value) && value <= 1

const color = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= 0xffffff

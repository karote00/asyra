import {
  validateSpatialDescriptorFields,
  finiteTuple,
  positive,
  record
} from './descriptor-validation.js'
import { readSpatialSurface } from './surface-contract.js'
import type {
  SpatialDescriptor,
  SpatialShape,
  SpatialInstance,
  SpatialQuaternion,
  SpatialVector
} from '@asyra/render-engine'
export type {
  SpatialDescriptor,
  SpatialShape,
  SpatialInstance,
  SpatialVector,
  SpatialQuaternion,
  SpatialSurface
} from '@asyra/render-engine'
export const SPATIAL_PROPERTY = 'spatialV0'

// Admission receipts belong to this owner. Complete input is admitted once;
// field updates retain handed-off values. Caller freezing is not an admission receipt.
const admittedShapes = new WeakSet<object>()
const admittedDescriptors = new WeakSet<object>()

import { SpatialMaterialDefaults } from './descriptor-fields.js'

/** Compare accepted geometry values, not caller-owned object identity. */
export function sameSpatialShape(a: SpatialShape, b: SpatialShape): boolean {
  if (a === b && admittedShapes.has(a)) {
    return true
  }

  const equal = (x: readonly number[], y: readonly number[]) => {
    if (x.length !== y.length) {
      return false
    }

    for (let i = 0; i < x.length; i++) {
      if (x[i] !== y[i]) {
        return false
      }
    }

    return true
  }

  switch (a.kind) {
    case 'box':
      return b.kind === 'box' && equal(a.size, b.size)
    case 'sphere':
      return b.kind === 'sphere' && a.radius === b.radius
    case 'capsule':
      return (
        b.kind === 'capsule' && a.radius === b.radius && a.length === b.length
      )
    case 'triangles':
      return (
        b.kind === 'triangles' &&
        equal(a.positions, b.positions) &&
        ((!a.normals && !b.normals) ||
          (!!a.normals && !!b.normals && equal(a.normals, b.normals))) &&
        ((!a.uvs && !b.uvs) || (!!a.uvs && !!b.uvs && equal(a.uvs, b.uvs))) &&
        ((!a.colors && !b.colors) ||
          (!!a.colors && !!b.colors && equal(a.colors, b.colors))) &&
        equal(a.indices, b.indices)
      )
  }
}

export function isSpatialShape(value: unknown): value is SpatialShape {
  if (!record(value)) {
    return false
  }

  if (value.kind === 'box') {
    return finiteTuple(value.size, 3) && value.size.every(positive)
  }

  if (value.kind === 'sphere') {
    return positive(value.radius)
  }

  if (value.kind === 'capsule') {
    return (
      positive(value.radius) &&
      typeof value.length === 'number' &&
      Number.isFinite(value.length) &&
      value.length >= 0
    )
  }

  if (value.kind !== 'triangles') {
    return false
  }

  const { positions, indices, colors, uvs, normals } = value

  if (
    !Array.isArray(positions) ||
    positions.length < 9 ||
    positions.length > 3000000 ||
    positions.length % 3 !== 0 ||
    !Array.isArray(indices) ||
    indices.length < 3 ||
    indices.length > 3000000 ||
    indices.length % 3 !== 0 ||
    (normals !== undefined &&
      (!Array.isArray(normals) || normals.length !== positions.length)) ||
    (colors !== undefined &&
      (!Array.isArray(colors) || colors.length !== positions.length)) ||
    (uvs !== undefined &&
      (!Array.isArray(uvs) || uvs.length !== (positions.length / 3) * 2))
  ) {
    return false
  }

  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- Profiled numeric admission avoids iterator overhead.
  for (let i = 0; i < positions.length; i++) {
    if (!Number.isFinite(positions[i])) {
      return false
    }
  }

  if (Array.isArray(colors)) {
    // eslint-disable-next-line @typescript-eslint/prefer-for-of -- Profiled numeric admission avoids iterator overhead.
    for (let i = 0; i < colors.length; i++) {
      const n = colors[i]

      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1) {
        return false
      }
    }
  }

  if (Array.isArray(uvs)) {
    // eslint-disable-next-line @typescript-eslint/prefer-for-of -- Profiled numeric admission avoids iterator overhead.
    for (let i = 0; i < uvs.length; i++) {
      if (!Number.isFinite(uvs[i])) {
        return false
      }
    }
  }

  if (Array.isArray(normals)) {
    for (let i = 0; i < normals.length; i += 3) {
      if (
        !Number.isFinite(normals[i]) ||
        !Number.isFinite(normals[i + 1]) ||
        !Number.isFinite(normals[i + 2])
      ) {
        return false
      }

      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2])

      if (!Number.isFinite(length) || Math.abs(length - 1) > 1e-4) {
        return false
      }
    }
  }

  const vertices = positions.length / 3

  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- Profiled numeric admission avoids iterator overhead.
  for (let i = 0; i < indices.length; i++) {
    const index = indices[i]

    if (!Number.isSafeInteger(index) || index < 0 || index >= vertices) {
      return false
    }
  }

  return true
}

export function readSpatialShape(value: unknown): SpatialShape {
  if (record(value) && admittedShapes.has(value)) {
    return value as SpatialShape
  }

  // Triangle payloads contain only flat numeric arrays. Capture accessors once,
  // detach those arrays directly, then validate the exact retained snapshot.
  let snapshot: unknown = record(value) ? { ...value } : value

  if (record(snapshot) && snapshot.kind === 'triangles') {
    for (const key of ['positions', 'colors', 'indices', 'uvs', 'normals']) {
      const source = snapshot[key]

      if (!Array.isArray(source)) {
        continue
      }

      if (source.length > 3000000) {
        throw new Error('Invalid spatial shape')
      }

      const copy = new Array<unknown>(source.length)

      for (let i = 0; i < source.length; i++) {
        copy[i] = source[i]
      }

      snapshot[key] = copy
    }
  } else {
    snapshot = structuredClone(snapshot)
  }

  if (!isSpatialShape(snapshot)) {
    throw new Error('Invalid spatial shape')
  }

  let shape: SpatialShape

  if (snapshot.kind === 'triangles') {
    shape = {
      kind: 'triangles',
      positions: Object.freeze(snapshot.positions),
      ...(snapshot.normals ? { normals: Object.freeze(snapshot.normals) } : {}),
      ...(snapshot.uvs ? { uvs: Object.freeze(snapshot.uvs) } : {}),
      ...(snapshot.colors ? { colors: Object.freeze(snapshot.colors) } : {}),
      indices: Object.freeze(snapshot.indices)
    }
  } else if (snapshot.kind === 'box') {
    shape = { kind: 'box', size: Object.freeze(snapshot.size) }
  } else if (snapshot.kind === 'sphere') {
    shape = { kind: 'sphere', radius: snapshot.radius }
  } else {
    shape = {
      kind: 'capsule',
      radius: snapshot.radius,
      length: snapshot.length
    }
  }

  Object.freeze(shape)
  admittedShapes.add(shape)

  return shape
}

const admittedInstances = new WeakSet<object>()

export function readSpatialInstances(
  value: unknown
): readonly SpatialInstance[] {
  if (Array.isArray(value) && admittedInstances.has(value)) {
    return value
  }

  const snapshot: unknown = structuredClone(value)

  if (
    !Array.isArray(snapshot) ||
    !snapshot.length ||
    snapshot.length > 60000 ||
    !snapshot.every(
      (item) =>
        record(item) &&
        typeof item.id === 'string' &&
        item.id.length > 0 &&
        finiteTuple(item.position, 3) &&
        finiteTuple(item.rotation, 4) &&
        Math.abs(Math.hypot(...item.rotation) - 1) <= 1e-8 &&
        item.yaw === undefined &&
        item.shear === undefined &&
        (item.scale === undefined ||
          (finiteTuple(item.scale, 3) && item.scale.every(positive)))
    )
  ) {
    throw new Error('Invalid spatial instances')
  }

  const ids = snapshot
    .filter((item) => item.id !== undefined)
    .map((item) => item.id)

  if (new Set(ids).size !== ids.length) {
    throw new Error('Duplicate spatial instance identity')
  }

  const instances = Object.freeze(
    snapshot.map((item) =>
      Object.freeze({
        id: item.id as string,
        position: Object.freeze([...item.position]) as SpatialVector,
        rotation: Object.freeze([...item.rotation]) as SpatialQuaternion,
        ...(item.scale === undefined
          ? {}
          : { scale: Object.freeze([...item.scale]) as SpatialVector })
      })
    )
  )

  admittedInstances.add(instances)

  return instances
}

export function readSpatialDescriptor(value: unknown): SpatialDescriptor {
  if (record(value) && admittedDescriptors.has(value)) {
    return value as SpatialDescriptor
  }

  if (record(value)) {
    const snapshot = { ...value }

    for (const key of ['position', 'target', 'rotation', 'scale']) {
      if (Array.isArray(snapshot[key])) {
        snapshot[key] = [...snapshot[key]]
      }
    }

    if (record(snapshot.distant)) {
      snapshot.distant = { ...snapshot.distant }
    }

    value = snapshot
  }

  if (!record(value)) {
    throw new Error('Invalid spatial descriptor or position')
  }

  validateSpatialDescriptorFields(value)
  const admittedOptics =
    value.kind === 'mesh' && record(value.optics)
      ? Object.freeze({ ...value.optics })
      : undefined

  const position = Object.freeze([...(value.position as number[])])
  const descriptor =
    value.kind === 'camera'
      ? {
          kind: 'camera',
          position,
          target: Object.freeze([...(value.target as number[])]),
          ...(value.up === undefined
            ? {}
            : {
                up: Object.freeze(
                  (value.up as number[]).map(
                    (v) => v / Math.hypot(...(value.up as number[]))
                  )
                )
              }),
          fov: value.fov,
          near: value.near,
          far: value.far
        }
      : {
          kind: 'mesh',
          position,
          rotation: Object.freeze([...(value.rotation as number[])]),
          ...(value.scale === undefined
            ? {}
            : { scale: Object.freeze([...(value.scale as number[])]) }),
          castShadow: value.castShadow ?? false,
          receiveShadow: value.receiveShadow ?? false,
          shape: readSpatialShape(value.shape),
          ...(value.instances === undefined
            ? {}
            : { instances: readSpatialInstances(value.instances) }),
          ...(record(value.distant)
            ? {
                distant: Object.freeze({
                  shape: readSpatialShape(value.distant.shape),
                  maxError: value.distant.maxError,
                  pixelError: value.distant.pixelError ?? 2
                })
              }
            : {}),
          ...(value.surface === undefined
            ? {}
            : { surface: readSpatialSurface(value.surface) }),
          ...(admittedOptics ? { optics: admittedOptics } : {}),
          roughness: value.roughness ?? 0.65,
          metalness: value.metalness ?? 0.12,
          environmentIntensity: value.environmentIntensity ?? 0,
          emissive: value.emissive ?? 0,
          emissiveIntensity: value.emissiveIntensity ?? 0,
          color: value.color,
          opacity: value.opacity,
          wireframe: value.wireframe,
          selectable: value.selectable
        }

  Object.freeze(descriptor)
  admittedDescriptors.add(descriptor)

  return descriptor as SpatialDescriptor
}

/** The retained 3D owner admits a field delta; unchanged data is already valid. */
export function updateSpatialDescriptor(
  previous: SpatialDescriptor,
  patch: Record<string, unknown>
): SpatialDescriptor {
  if (patch.kind !== undefined && patch.kind !== previous.kind) {
    return readSpatialDescriptor({ ...previous, ...patch })
  }

  const fields = new Set(Object.keys(patch))
  const next = { ...previous, ...patch } as unknown as Record<string, unknown>

  validateSpatialDescriptorFields(next, fields)
  if (next.kind === 'mesh') {
    for (const key of fields) {
      if (key in SpatialMaterialDefaults && next[key] === undefined) {
        next[key] = SpatialMaterialDefaults[key]
      }
    }

    if (fields.has('shape')) {
      next.shape = readSpatialShape(next.shape)
    }

    if (fields.has('instances') && next.instances !== undefined) {
      next.instances = readSpatialInstances(next.instances)
    }

    if (fields.has('surface') && next.surface !== undefined) {
      next.surface = readSpatialSurface(next.surface)
    }

    if (fields.has('distant') && record(next.distant)) {
      next.distant = {
        ...next.distant,
        shape: readSpatialShape(next.distant.shape),
        pixelError: next.distant.pixelError ?? 2
      }
    }
  }

  if (next.kind === 'camera' && fields.has('up') && Array.isArray(next.up)) {
    const length = Math.hypot(...next.up)

    next.up = next.up.map((value) => value / length)
  }

  const prior = previous as unknown as Record<string, unknown>

  if (
    [...fields].every((key) => {
      const before = prior[key],
        after = next[key]

      return (
        before === after ||
        (['position', 'rotation', 'scale', 'target', 'up'].includes(key) &&
          Array.isArray(before) &&
          Array.isArray(after) &&
          before.length === after.length &&
          before.every((value, index) => value === after[index]))
      )
    })
  ) {
    return previous
  }

  admittedDescriptors.add(next)

  return next as unknown as SpatialDescriptor
}

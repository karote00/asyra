import type * as THREE from 'three'
import type {
  RenderEngineObjectProperties,
  SpatialVector,
  SpatialQuaternion
} from '@asyra/render-engine'
import type { SpatialDescriptor } from './spatial-contract.js'
import {
  SpatialFieldKeys,
  SpatialCoordinateKeys,
  SpatialCoordinateUpdate
} from './field-properties.js'
import {
  assertSpatialPosition,
  assertSpatialRotation,
  assertSpatialScale
} from './descriptor-validation.js'

const poseFields = new Map([
  [SpatialFieldKeys.position, 'position'],
  [SpatialFieldKeys.rotation, 'rotation'],
  [SpatialFieldKeys.scale, 'scale']
] as const)

interface PoseTarget {
  spatial?: SpatialDescriptor
  visual: THREE.Object3D
  properties: Record<string, unknown>
  coordinates?: [number, number, number]
}

export function applyCoordinates(
  record: PoseTarget,
  spatial: Extract<SpatialDescriptor, { kind: 'mesh' }>,
  x?: number,
  y?: number,
  z?: number
): 'unchanged' | 'translated' {
  const { visual } = record

  // Use the validated numbers for both retention and native placement.
  if (x !== undefined) {
    record.properties[SpatialCoordinateKeys.x] = x
  }

  if (y !== undefined) {
    record.properties[SpatialCoordinateKeys.y] = y
  }

  if (z !== undefined) {
    record.properties[SpatialCoordinateKeys.z] = z
  }

  const point = visual.position

  if (
    (x === undefined || x === point.x) &&
    (y === undefined || y === point.y) &&
    (z === undefined || z === point.z)
  ) {
    return 'unchanged'
  }

  let retained = record.coordinates

  if (!retained || retained !== spatial.position) {
    retained = [point.x, point.y, point.z]
    record.coordinates = retained
    spatial.position = retained
  }

  point.set(x ?? point.x, y ?? point.y, z ?? point.z)
  point.toArray(retained)

  return 'translated'
}

/** The native owner retains its pose; field input never rebuilds geometry/material state. */
export function applyMeshPose(
  record: PoseTarget,
  patch: RenderEngineObjectProperties
): 'changed' | 'translated' | 'unchanged' | undefined {
  const { spatial, visual } = record

  if (spatial?.kind !== 'mesh') {
    return
  }

  const keys =
    patch instanceof SpatialCoordinateUpdate ? undefined : Object.keys(patch)

  // Read each supplied coordinate once. No writes until the entire patch
  // qualifies, including the last field of a partial or reordered group.
  if (!keys || (keys.length && keys.length <= 3)) {
    let x: number | undefined, y: number | undefined, z: number | undefined
    let coordinates = true

    if (!keys) {
      const fields = patch as SpatialCoordinateUpdate

      x = fields[SpatialCoordinateKeys.x]
      y = fields[SpatialCoordinateKeys.y]
      z = fields[SpatialCoordinateKeys.z]
    } else {
      for (const key of keys) {
        if (
          key !== SpatialCoordinateKeys.x &&
          key !== SpatialCoordinateKeys.y &&
          key !== SpatialCoordinateKeys.z
        ) {
          coordinates = false
          break
        }

        const value = patch[key]

        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new Error('Invalid mesh coordinate')
        }

        if (key === SpatialCoordinateKeys.x) {
          x = value
        } else if (key === SpatialCoordinateKeys.y) {
          y = value
        } else {
          z = value
        }
      }
    }

    if (coordinates) {
      return applyCoordinates(record, spatial, x, y, z)
    }
  }

  if (!keys) {
    return
  }

  if (keys.length === 1 && keys[0] === SpatialFieldKeys.position) {
    const position = patch[SpatialFieldKeys.position]

    assertSpatialPosition(position)
    record.properties[SpatialFieldKeys.position] = position
    spatial.position = position
    const { x, y, z } = visual.position

    if (position[0] === x && position[1] === y && position[2] === z) {
      return 'unchanged'
    }

    visual.position.fromArray(position)

    return 'translated'
  }

  if (!keys.length || keys.some((key) => !poseFields.has(key))) {
    return
  }

  let position: SpatialVector | undefined
  let rotation: SpatialQuaternion | undefined
  let scale: SpatialVector | undefined
  let hasScale = false

  for (const key of keys) {
    const value = patch[key]

    switch (poseFields.get(key)) {
      case 'position':
        assertSpatialPosition(value)
        position = value
        break
      case 'rotation':
        assertSpatialRotation(value)
        rotation = value
        break
      case 'scale':
        assertSpatialScale(value)
        scale = value
        hasScale = true
        break
    }
  }

  // All supplied values have passed the same rules as complete admission.
  Object.assign(record.properties, patch)
  let translated = false,
    linearChanged = false

  if (position) {
    translated =
      position[0] !== visual.position.x ||
      position[1] !== visual.position.y ||
      position[2] !== visual.position.z
    spatial.position = position
    visual.position.fromArray(position)
  }

  if (rotation) {
    const rotationChanged =
      rotation[0] !== visual.quaternion.x ||
      rotation[1] !== visual.quaternion.y ||
      rotation[2] !== visual.quaternion.z ||
      rotation[3] !== visual.quaternion.w

    spatial.rotation = rotation
    linearChanged ||= rotationChanged
    if (rotationChanged) {
      visual.quaternion.fromArray(rotation)
    }
  }

  if (hasScale) {
    const x = scale?.[0] ?? 1,
      y = scale?.[1] ?? 1,
      z = scale?.[2] ?? 1
    const scaleChanged =
      x !== visual.scale.x || y !== visual.scale.y || z !== visual.scale.z

    spatial.scale = scale
    linearChanged ||= scaleChanged
    if (scaleChanged) {
      visual.scale.set(x, y, z)
    }
  }

  if (linearChanged) {
    return 'changed'
  }

  return translated ? 'translated' : 'unchanged'
}

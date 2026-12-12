import type * as THREE from 'three'
import type {
  RenderEngineObjectProperties,
  SpatialVector,
  SpatialQuaternion
} from '@asyra/render-engine'
import type { SpatialDescriptor } from './spatial-contract.js'
import { SpatialFieldKeys } from './field-properties.js'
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

/** The native owner retains its pose; field input never rebuilds geometry/material state. */
export function applyMeshPose(
  spatial: SpatialDescriptor | undefined,
  visual: THREE.Object3D,
  patch: RenderEngineObjectProperties
): 'changed' | 'translated' | 'unchanged' | undefined {
  if (spatial?.kind !== 'mesh') {
    return
  }

  const keys = Object.keys(patch)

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

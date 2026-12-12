import * as THREE from 'three'
import type { SpatialDescriptor } from './spatial-contract.js'
import type { ReflectionEnvironment } from './reflection-environment.js'
import type { TransmissionCapture } from './transmission-capture.js'
import type { GraphicsDriver } from './three-engine.js'
import type { RenderEngineObjectProperties } from '@asyra/render-engine'
import {
  SpatialAppearanceFields,
  SpatialMaterialDefaults
} from './descriptor-fields.js'
import { SpatialFieldKeys } from './field-properties.js'
import { validateSpatialDescriptorFields } from './descriptor-validation.js'

type MeshData = Extract<SpatialDescriptor, { kind: 'mesh' }>
const fields = SpatialAppearanceFields
const appearanceKeys = new Map(
  [...fields, 'selectable' as const].map((key) => [SpatialFieldKeys[key], key])
)

/** Admit only supplied appearance fields before touching the retained native owner. */
export function readMeshAppearance(
  previous: SpatialDescriptor | undefined,
  patch: RenderEngineObjectProperties
) {
  if (previous?.kind !== 'mesh') {
    return
  }

  const keys = Object.keys(patch)

  if (!keys.length || keys.some((key) => !appearanceKeys.has(key))) {
    return
  }

  const supplied = new Set<keyof MeshData>()
  const values: Record<string, unknown> = {}

  for (const key of keys) {
    const field = appearanceKeys.get(key)

    if (!field) {
      throw new Error('Unknown appearance field')
    }

    supplied.add(field)
    values[field] = patch[key]
  }

  validateSpatialDescriptorFields({ ...values, kind: 'mesh' }, supplied)
  let changed = false
  let materialChanged = false

  for (const field of supplied) {
    if (values[field] === undefined && field in SpatialMaterialDefaults) {
      values[field] = SpatialMaterialDefaults[field]
    }

    if (values[field] !== previous[field]) {
      changed = true
      materialChanged ||= field !== 'selectable'
    }
  }

  return {
    values: values as Partial<MeshData>,
    supplied,
    changed,
    materialChanged
  }
}

export const spatialMaterialChanged = (
  next: MeshData,
  previous?: MeshData
): boolean => !previous || fields.some((key) => next[key] !== previous[key])

/** Native material writes follow the field delta; a pose edit never enters this owner. */
export function updateSpatialMaterial(
  mesh: THREE.Mesh,
  next: MeshData,
  previous: MeshData | undefined,
  reflections: ReflectionEnvironment,
  capture: TransmissionCapture,
  driver: GraphicsDriver,
  supplied?: ReadonlySet<keyof MeshData>
): void {
  const changed = (key: keyof MeshData) =>
    (!supplied || supplied.has(key)) &&
    (!previous || next[key] !== previous[key])

  const material = mesh.material as THREE.MeshPhysicalMaterial

  if (changed('castShadow')) {
    mesh.castShadow = next.castShadow ?? false
  }

  if (changed('receiveShadow')) {
    mesh.receiveShadow = next.receiveShadow ?? false
  }

  if (changed('color')) {
    material.color.setHex(next.color)
  }

  if (changed('opacity')) {
    const transparent = next.opacity < 1

    if (material.transparent !== transparent) {
      material.needsUpdate = true
    }

    material.opacity = next.opacity
    material.transparent = transparent
    material.depthWrite = !transparent
  }

  if (changed('wireframe')) {
    if (material.wireframe !== next.wireframe) {
      material.needsUpdate = true
    }

    material.wireframe = next.wireframe
  }

  if (changed('roughness')) {
    material.roughness = next.roughness ?? 0.65
  }

  if (changed('metalness')) {
    material.metalness = next.metalness ?? 0.12
  }

  if (changed('optics')) {
    const optics = next.optics
    const side = optics ? THREE.FrontSide : THREE.DoubleSide

    if (material.side !== side) {
      material.needsUpdate = true
    }

    material.side = side
    material.transmission = optics?.transmission ?? 0
    capture.apply(material, optics?.captureLayer)
    material.ior = optics?.ior ?? 1.5
    material.thickness = optics?.thickness ?? 0
    material.attenuationColor.setHex(optics?.attenuationColor ?? 0xffffff)
    material.attenuationDistance = optics?.attenuationDistance ?? Infinity
  }

  if (changed('environmentIntensity')) {
    reflections.apply(material, next.environmentIntensity ?? 0, driver)
  }

  if (changed('emissive')) {
    material.emissive.setHex(next.emissive ?? 0)
  }

  if (changed('emissiveIntensity')) {
    material.emissiveIntensity = next.emissiveIntensity ?? 0
  }

  for (const child of mesh.children) {
    if (child instanceof THREE.InstancedMesh) {
      updateSpatialMaterial(
        child,
        next,
        previous,
        reflections,
        capture,
        driver,
        supplied
      )
    }
  }
}

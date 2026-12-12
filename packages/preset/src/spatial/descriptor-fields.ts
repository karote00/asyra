/** Fields owned by the 3D descriptor contract and its retained render adapter. */
export const SpatialFields = [
  'kind',
  'position',
  'rotation',
  'scale',
  'shape',
  'instances',
  'distant',
  'surface',
  'optics',
  'roughness',
  'metalness',
  'environmentIntensity',
  'emissive',
  'emissiveIntensity',
  'color',
  'opacity',
  'wireframe',
  'selectable',
  'castShadow',
  'receiveShadow',
  'target',
  'up',
  'fov',
  'near',
  'far'
] as const

export type SpatialField = (typeof SpatialFields)[number]

export const SpatialAppearanceFields = [
  'color',
  'opacity',
  'wireframe',
  'roughness',
  'metalness',
  'optics',
  'environmentIntensity',
  'emissive',
  'emissiveIntensity',
  'castShadow',
  'receiveShadow'
] as const

export const SpatialMaterialDefaults: Record<string, number | boolean> = {
  castShadow: false,
  receiveShadow: false,
  roughness: 0.65,
  metalness: 0.12,
  environmentIntensity: 0,
  emissive: 0,
  emissiveIntensity: 0
}

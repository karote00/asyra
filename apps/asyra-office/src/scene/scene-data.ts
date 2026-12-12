import type { SpatialFrame } from '@asyra/preset/spatial'
import type { SpatialSurface } from '@asyra/preset/spatial-contract'
import type { Label } from './reference-scene'

export const formatVersion = 1
export const headerBytes = 8

export interface SceneData {
  assemblies: number
  labels: Label[]
  meshes: SpatialFrame['meshes']
}

type Mesh = SceneData['meshes'][number]

export interface SceneManifest extends Omit<SceneData, 'meshes' | 'labels'> {
  surfaces: SpatialSurface[]
  meshes: (Omit<Mesh, 'descriptor'> & {
    descriptor: Omit<Mesh['descriptor'], 'surface'> & { surface?: number }
  })[]
}

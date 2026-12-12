import { transformPoint } from '@asyra/fieldscope/greenhouse'
import type { WalkingRobotSource } from '../domain/walking-robot-source'
import type { SceneDemand } from './scene-demand'
import type { PreparedScene, SceneFruit } from '@asyra/fieldscope/site-geometry'
import type { SiteMesh } from '@asyra/fieldscope/site-projection'
import type { SpatialMesh } from '@asyra/fieldscope/spatial-layer'
import type { SpatialShape } from '@asyra/fieldscope/spatial-contract'
import type { Point3 } from '@asyra/fieldscope/greenhouse'
import type { SourceRegion } from '@asyra/fieldscope/source-occupancy'

export interface GeometryBounds {
  readonly min: Point3
  readonly max: Point3
}
export interface PreparedGeometry {
  readonly bounds: GeometryBounds
  readonly regions: readonly {
    readonly source: SourceRegion
    readonly bounds: GeometryBounds
  }[]
}
export interface GeometryWork {
  readonly membershipVisits: number
  readonly shapeBounds: number
  readonly vertexVisits: number
  readonly regionBounds: number
  readonly regionIndexVisits: number
}

type CropPart = SceneFruit['model']['parts'][number]
export interface GeometryMesh {
  readonly kind: 'farm'
  readonly frame: 'world'
  readonly origin: Readonly<SiteMesh>
  readonly shape: SpatialShape
  readonly prepared: PreparedGeometry
  readonly descriptor?: SpatialMesh
  readonly layer?: SiteMesh['layer']
  readonly partitions?: CropPart['partitions']
  readonly plants?: readonly SceneFruit['plant'][]
}
export interface WalkingObservationGeometryReceipt {
  readonly format: 'walking-observation-geometry/1'
  readonly scene: PreparedScene
  readonly demand: SceneDemand
  readonly source: WalkingRobotSource
}
export interface WalkingObservationGeometryOwners {
  isCurrentWalkingReceipt(receipt: WalkingObservationGeometryReceipt): boolean
  isCurrentScene(scene: PreparedScene): boolean
  isCurrentDemand(demand: SceneDemand): boolean
  isCurrentWalkingSource(source: WalkingRobotSource): boolean
}
type QueryReceipt = WalkingObservationGeometryReceipt
interface QueryGeometryProduct<R extends QueryReceipt> {
  readonly receipt: R
  readonly shapes: readonly SpatialShape[]
  readonly meshes: readonly GeometryMesh[]
  readonly fruits: PreparedScene['fruits']
  readonly work: GeometryWork
}
export type WalkingObservationGeometrySource =
  QueryGeometryProduct<WalkingObservationGeometryReceipt>
export type QueryGeometrySource = WalkingObservationGeometrySource

const placementKey = (position: readonly number[], yaw: number) =>
  `${position[0]}:${position[1]}:${position[2]}:${yaw}`

/** Shared source preparation, not a detector or collision decision provider. */
export class QueryGeometry {
  private source?: QueryGeometrySource

  readonly work = { membershipBuilds: 0 }

  private members = new Set<GeometryMesh>()

  private membershipChecks = 0

  private placements = 0

  constructor(private readonly owners: WalkingObservationGeometryOwners) {}

  get placementWork() {
    return Object.freeze({
      membershipChecks: this.membershipChecks,
      placements: this.placements
    })
  }

  private assertCurrent(receipt: QueryReceipt) {
    if (
      !('isCurrentWalkingReceipt' in this.owners) ||
      !this.owners.isCurrentWalkingReceipt(receipt) ||
      !this.owners.isCurrentScene(receipt.scene) ||
      !this.owners.isCurrentDemand(receipt.demand) ||
      receipt.demand.scene !== receipt.scene ||
      !this.owners.isCurrentWalkingSource(receipt.source)
    ) {
      throw new Error('Retired or invalid walking geometry receipt')
    }
  }

  prepareWalking(
    receipt: WalkingObservationGeometryReceipt
  ): WalkingObservationGeometrySource {
    return this.prepareSource(receipt)
  }

  private prepareSource<R extends QueryReceipt>(
    receipt: R
  ): QueryGeometryProduct<R> {
    this.assertCurrent(receipt)
    if (this.source?.receipt === receipt) {
      return this.source as QueryGeometryProduct<R>
    }

    const shapes = new Set<SpatialShape>()
    const meshes: GeometryMesh[] = []
    const members = new Set<GeometryMesh>()
    const work = {
      membershipVisits: 0,
      shapeBounds: 0,
      vertexVisits: 0,
      regionBounds: 0,
      regionIndexVisits: 0
    }
    const localBounds = new Map<SpatialShape, GeometryBounds>()
    const products = new Map<
      SpatialShape,
      Map<readonly SourceRegion[], PreparedGeometry>
    >()

    const prepareBounds = (
      shape: Extract<SpatialShape, { kind: 'triangles' }>,
      region?: SourceRegion
    ): GeometryBounds => {
      const min: [number, number, number] = [Infinity, Infinity, Infinity]
      const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
      const start = region?.indexStart ?? 0
      const end = region
        ? start + region.indexCount
        : shape.positions.length / 3

      if (region) {
        work.regionBounds++
      } else {
        work.shapeBounds++
      }

      for (let index = start; index < end; index++) {
        const offset = (region ? shape.indices[index] : index) * 3

        if (region) {
          work.regionIndexVisits++
        } else {
          work.vertexVisits++
        }

        for (let axis = 0; axis < 3; axis++) {
          min[axis] = Math.min(min[axis], shape.positions[offset + axis])
          max[axis] = Math.max(max[axis], shape.positions[offset + axis])
        }
      }

      return Object.freeze({ min: Object.freeze(min), max: Object.freeze(max) })
    }

    const parts = new Map<
      SpatialShape,
      { part: CropPart; model: SceneFruit['model'] }
    >()
    const models = new Set<SceneFruit['model']>()

    for (const fruit of receipt.scene.fruits) {
      if (models.has(fruit.model)) {
        continue
      }

      models.add(fruit.model)
      for (const part of fruit.model.parts) {
        if (parts.has(part.shape)) {
          throw new Error('Ambiguous crop shape ownership')
        }

        parts.set(part.shape, { part, model: fruit.model })
      }
    }

    const plants = new Map<
      SceneFruit['model'],
      Map<string, SceneFruit['plant']>
    >()

    for (const model of models) {
      const group = new Map<string, SceneFruit['plant']>()

      for (const plant of receipt.scene.plants) {
        if (
          plant.species !== model.species ||
          plant.variant !== model.variant
        ) {
          continue
        }

        const key = placementKey(plant.position, plant.yaw)

        if (group.has(key)) {
          throw new Error('Ambiguous plant placement')
        }

        group.set(key, plant)
      }

      plants.set(model, group)
    }

    const register = (mesh: Omit<GeometryMesh, 'prepared'>) => {
      if (mesh.shape.kind !== 'triangles') {
        throw new Error('Unsupported physical source shape')
      }

      let box = localBounds.get(mesh.shape)

      if (!box) {
        box = prepareBounds(mesh.shape)
        localBounds.set(mesh.shape, box)
      }

      let mappings = products.get(mesh.shape)

      if (!mappings) {
        mappings = new Map()
        products.set(mesh.shape, mappings)
      }

      let prepared = mappings.get(mesh.origin.regions)

      if (!prepared) {
        const shape = mesh.shape

        prepared = Object.freeze({
          bounds: box,
          regions: Object.freeze(
            mesh.origin.regions
              .filter((region) => region.kind !== 'sheet')
              .map((region) =>
                Object.freeze({
                  source: region,
                  bounds: prepareBounds(shape, region)
                })
              )
          )
        })
        mappings.set(mesh.origin.regions, prepared)
      }

      shapes.add(mesh.shape)
      const member = Object.freeze({ ...mesh, prepared })

      meshes.push(member)
      members.add(member)
      work.membershipVisits++
    }

    for (const mesh of receipt.scene.meshes) {
      if (mesh.layer === 'dimensions') {
        continue
      }

      const { descriptor } = mesh
      const crop = parts.get(descriptor.shape)
      let bindings: readonly SceneFruit['plant'][] | undefined

      if (mesh.layer === 'cucumbers' || mesh.layer === 'tomatoes') {
        if (!crop || !descriptor.instances) {
          throw new Error('Missing canonical crop ownership')
        }

        const group = plants.get(crop.model)

        bindings = Object.freeze(
          descriptor.instances.map((instance) => {
            const plant = group?.get(
              placementKey(instance.position, instance.yaw)
            )

            if (!plant) {
              throw new Error('Missing canonical plant instance')
            }

            return plant
          })
        )
      }

      register({
        kind: 'farm',
        frame: 'world',
        origin: mesh,
        descriptor,
        shape: descriptor.shape,
        layer: mesh.layer,
        ...(crop ? { partitions: crop.part.partitions, plants: bindings } : {})
      })
    }

    this.assertCurrent(receipt)
    const source = Object.freeze({
      receipt,
      shapes: Object.freeze([...shapes]),
      meshes: Object.freeze(meshes),
      fruits: receipt.scene.fruits,
      work: Object.freeze(work)
    })

    this.source = source as QueryGeometrySource
    this.work.membershipBuilds++
    this.members = members

    return source
  }

  read<T extends QueryGeometrySource>(source: T): T {
    if (source !== this.source) {
      throw new Error('Unissued or retired query geometry')
    }

    try {
      this.assertCurrent(source.receipt)
    } catch (error) {
      this.source = undefined
      this.members.clear()
      throw error
    }

    return source
  }

  /** Farm/dock world placement only; a working robot needs D's current pose. */
  placePoint(
    source: QueryGeometrySource,
    mesh: GeometryMesh,
    point: Point3,
    instance = 0
  ): Point3 {
    this.read(source)
    this.membershipChecks++
    if (!this.members.has(mesh)) {
      throw new Error('Unissued geometry mesh')
    }

    if (mesh.frame !== 'world' || !mesh.descriptor) {
      throw new Error('Current robot pose required')
    }

    if (
      !Number.isInteger(instance) ||
      instance < 0 ||
      point.length !== 3 ||
      !point.every(Number.isFinite)
    ) {
      throw new Error('Invalid placement input')
    }

    const descriptor = mesh.descriptor
    let local = point

    if (descriptor.instances) {
      const placement = descriptor.instances[instance]

      if (!placement) {
        throw new Error('Missing source instance')
      }

      const cosine = Math.cos(placement.yaw),
        sine = Math.sin(placement.yaw)

      local = [
        placement.position[0] + cosine * point[0] + sine * point[2],
        placement.position[1] + point[1],
        placement.position[2] - sine * point[0] + cosine * point[2]
      ]
    } else if (instance !== 0) {
      throw new Error('Unexpected source instance')
    }

    const position = transformPoint(descriptor, local)

    this.placements++

    return position
  }

  clear() {
    this.source = undefined
    this.members.clear()
  }
}

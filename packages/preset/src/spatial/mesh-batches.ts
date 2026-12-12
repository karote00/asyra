import * as THREE from 'three'
import { installTriangleDepth } from './triangle-depth.js'
import { SlotBounds } from './slot-bounds.js'
import type { SpatialDescriptor } from './spatial-contract.js'
type MeshData = Extract<SpatialDescriptor, { kind: 'mesh' }>

/** Backend command storage for one opaque batch, separate from its logical members. */
export interface SpatialBatchHost {
  object: THREE.Group
  invalidate(): void
}

interface Batch {
  host?: SpatialBatchHost
  key: string
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>
  slots: Map<object, number>
  handles: Map<number, object>
  free: number[]
  capacity: number
  extent: number
  bounds: SlotBounds
}
interface Placement {
  batch: Batch
  slot: number
  matrix: THREE.Matrix4
  linearBounds?: THREE.Box3
  shown: boolean
}
const sharedFields = [
  'shape',
  'color',
  'opacity',
  'wireframe',
  'roughness',
  'metalness',
  'emissive',
  'emissiveIntensity',
  'environmentIntensity',
  'castShadow',
  'receiveShadow'
] as const

/** Backend draw optimization. Logical handles and spatial queries remain unchanged. */
export class MeshBatches {
  private readonly groups = new Map<string, Batch>()

  private readonly placements = new Map<object, Placement>()

  private readonly dirty = new Set<Batch>()

  private readonly shapes = new WeakMap<object, string>()

  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0)

  private readonly empty = new THREE.Box3()

  private readonly bounds = new THREE.Box3()

  private readonly linear = new THREE.Matrix4()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly createHost?: () => SpatialBatchHost
  ) {}

  private key(data: MeshData): string {
    let shape = this.shapes.get(data.shape)

    if (!shape) {
      shape = JSON.stringify(data.shape)
      this.shapes.set(data.shape, shape)
    }

    return (
      shape + JSON.stringify(sharedFields.slice(1).map((field) => data[field]))
    )
  }

  set(
    handle: object,
    data: MeshData,
    source: THREE.Mesh,
    matrix: THREE.Matrix4,
    shown: boolean
  ) {
    if (
      data.opacity < 1 ||
      data.instances ||
      data.distant ||
      data.optics ||
      data.surface
    ) {
      this.remove(handle)
      source.visible = true

      return
    }

    let placement = this.placements.get(handle)
    const key = this.key(data)

    if (placement && placement.batch.key !== key) {
      this.remove(handle)
      placement = undefined
    }

    source.visible = false
    if (!placement) {
      let batch = this.groups.get(key)

      if (!batch) {
        const host = this.createHost?.()
        const geometry = source.geometry.clone()

        geometry.computeBoundingBox()
        if (Array.isArray(source.material)) {
          throw new Error('Spatial batch requires one material')
        }

        const mesh = new THREE.InstancedMesh(
          geometry,
          source.material.clone(),
          1
        )

        installTriangleDepth(mesh.material)
        mesh.instanceMatrix.onUpload(() =>
          mesh.instanceMatrix.clearUpdateRanges()
        )
        mesh.count = 0
        mesh.matrixAutoUpdate = false
        mesh.matrixWorldAutoUpdate = false
        // A retained command must include members that become visible on camera motion.
        mesh.frustumCulled = !host
        mesh.castShadow = source.castShadow
        mesh.receiveShadow = source.receiveShadow
        batch = {
          host,
          key,
          mesh,
          slots: new Map(),
          handles: new Map(),
          free: [],
          capacity: 1,
          extent: 0,
          bounds: new SlotBounds()
        }
        this.groups.set(key, batch)
        if (host) {
          host.object.matrixAutoUpdate = false
          host.object.matrixWorldAutoUpdate = false
          host.object.add(mesh)
          this.scene.add(host.object)
        } else {
          this.scene.add(mesh)
        }
      }

      const slot = batch.free.pop() ?? batch.extent++

      if (slot >= batch.capacity) {
        this.grow(batch)
      }

      batch.slots.set(handle, slot)
      batch.handles.set(slot, handle)
      batch.mesh.count = batch.extent
      placement = {
        batch,
        slot,
        matrix: new THREE.Matrix4(),
        shown: !shown
      }
      this.placements.set(handle, placement)
    }

    this.writePlacement(placement, matrix, shown)
  }

  /** Pose changes do not re-admit unchanged geometry or appearance. */
  updatePlacement(handle: object, matrix: THREE.Matrix4, shown: boolean): void {
    const placement = this.placements.get(handle)

    if (placement) {
      this.writePlacement(placement, matrix, shown)
    }
  }

  private writePlacement(
    placement: Placement,
    matrix: THREE.Matrix4,
    shown: boolean
  ): void {
    const changed =
      placement.shown !== shown || !placement.matrix.equals(matrix)

    if (!changed) {
      return
    }

    const { batch, slot } = placement

    if (!batch.mesh.geometry.boundingBox) {
      throw new Error('Missing batch geometry bounds')
    }

    const elements = matrix.elements
    const previous = placement.matrix.elements

    if (
      !placement.linearBounds ||
      elements[0] !== previous[0] ||
      elements[1] !== previous[1] ||
      elements[2] !== previous[2] ||
      elements[4] !== previous[4] ||
      elements[5] !== previous[5] ||
      elements[6] !== previous[6] ||
      elements[8] !== previous[8] ||
      elements[9] !== previous[9] ||
      elements[10] !== previous[10]
    ) {
      this.linear.copy(matrix).setPosition(0, 0, 0)
      placement.linearBounds ??= new THREE.Box3()
      placement.linearBounds
        .copy(batch.mesh.geometry.boundingBox)
        .applyMatrix4(this.linear)
    }

    placement.matrix.copy(matrix)
    placement.shown = shown

    batch.mesh.setMatrixAt(slot, shown ? matrix : this.zero)
    batch.mesh.instanceMatrix.addUpdateRange(slot * 16, 16)
    batch.mesh.instanceMatrix.needsUpdate = true
    this.bounds.copy(placement.linearBounds)
    this.bounds.min.x += elements[12]
    this.bounds.min.y += elements[13]
    this.bounds.min.z += elements[14]
    this.bounds.max.x += elements[12]
    this.bounds.max.y += elements[13]
    this.bounds.max.z += elements[14]
    batch.bounds.set(slot, shown ? this.bounds : this.empty)
    this.dirty.add(batch)
  }

  /** Finish only derived native work; accepted element changes are not coalesced. */
  flush() {
    for (const batch of this.dirty) {
      const ranges = batch.mesh.instanceMatrix.updateRanges

      ranges.sort((a, b) => a.start - b.start)
      let last = 0

      for (let index = 1; index < ranges.length; index++) {
        const previous = ranges[last],
          next = ranges[index]

        if (next.start <= previous.start + previous.count) {
          previous.count = Math.max(
            previous.count,
            next.start + next.count - previous.start
          )
        } else {
          ranges[++last] = next
        }
      }

      if (ranges.length) {
        ranges.length = last + 1
      }

      this.refreshBounds(batch)
      batch.host?.invalidate()
    }

    this.dirty.clear()
  }

  private refreshBounds(batch: Batch) {
    batch.mesh.boundingBox ??= new THREE.Box3()
    batch.mesh.boundingSphere ??= new THREE.Sphere()
    batch.mesh.boundingBox.copy(batch.bounds.value)
    batch.mesh.boundingBox.getBoundingSphere(batch.mesh.boundingSphere)
  }

  private grow(batch: Batch) {
    const old = batch.mesh

    batch.capacity *= 2
    const next = new THREE.InstancedMesh(
      old.geometry,
      old.material,
      batch.capacity
    )

    next.instanceMatrix.onUpload(() => next.instanceMatrix.clearUpdateRanges())
    next.matrixAutoUpdate = false
    next.matrixWorldAutoUpdate = false
    next.frustumCulled = !batch.host
    next.castShadow = old.castShadow
    next.receiveShadow = old.receiveShadow
    next.instanceMatrix.array.set(old.instanceMatrix.array)
    old.removeFromParent()
    old.dispose()
    batch.mesh = next
    batch.bounds.grow(batch.capacity)
    ;(batch.host?.object ?? this.scene).add(next)
  }

  remove(handle: object) {
    const placement = this.placements.get(handle)

    if (!placement) {
      return
    }

    const { batch, slot } = placement

    this.placements.delete(handle)
    batch.slots.delete(handle)
    batch.handles.delete(slot)
    if (!batch.slots.size) {
      this.dirty.delete(batch)
      this.groups.delete(batch.key)
      batch.mesh.removeFromParent()
      batch.host?.object.removeFromParent()
      batch.mesh.dispose()
      batch.mesh.geometry.dispose()
      batch.mesh.material.dispose()

      return
    }

    batch.free.push(slot)
    batch.mesh.setMatrixAt(slot, this.zero)
    batch.mesh.instanceMatrix.addUpdateRange(slot * 16, 16)
    batch.mesh.instanceMatrix.needsUpdate = true
    batch.bounds.set(slot, this.empty)
    this.dirty.add(batch)
  }

  has(handle: object) {
    return this.placements.has(handle)
  }

  candidates(ray: THREE.Ray): Set<object> {
    const hits = new Set<object>()

    for (const batch of this.groups.values()) {
      batch.bounds.query(ray, (slot) => {
        const handle = batch.handles.get(slot)

        if (handle) {
          hits.add(handle)
        }
      })
    }

    return hits
  }

  dispose() {
    for (const handle of this.placements.keys()) {
      this.remove(handle)
    }
  }
}

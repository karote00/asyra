import * as THREE from 'three'
import { installTriangleDepth } from './triangle-depth.js'
import type { SpatialDescriptor } from './spatial-contract.js'
type MeshData = Extract<SpatialDescriptor, { kind: 'mesh' }>

/** Backend command storage for one opaque batch, separate from its logical members. */
export interface SpatialBatchHost {
  object: THREE.Group
  invalidate(): void
}

/** Slot bounds have a retained reduction tree; a placement edit touches one leaf. */
class SlotBounds {
  private capacity = 1

  private nodes = [new THREE.Box3(), new THREE.Box3()]

  grow(capacity: number) {
    if (capacity <= this.capacity) {
      return
    }

    const nodes = Array.from({ length: capacity * 2 }, () => new THREE.Box3())

    for (let i = 0; i < this.capacity; i++) {
      nodes[capacity + i].copy(this.nodes[this.capacity + i])
    }

    for (let i = capacity - 1; i > 0; i--) {
      nodes[i].copy(nodes[i * 2]).union(nodes[i * 2 + 1])
    }

    this.capacity = capacity
    this.nodes = nodes
  }

  set(index: number, bounds: THREE.Box3) {
    let i = this.capacity + index

    this.nodes[i].copy(bounds)
    while (i > 1) {
      i = Math.floor(i / 2)
      this.nodes[i].copy(this.nodes[i * 2]).union(this.nodes[i * 2 + 1])
    }
  }

  query(ray: THREE.Ray, visit: (slot: number) => void) {
    const walk = (index: number) => {
      if (!ray.intersectsBox(this.nodes[index])) {
        return
      }

      if (index >= this.capacity) {
        visit(index - this.capacity)
      } else {
        walk(index * 2)
        walk(index * 2 + 1)
      }
    }

    walk(1)
  }

  get value() {
    return this.nodes[1]
  }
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
  descriptor: MeshData
  matrix: THREE.Matrix4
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

  private readonly shapes = new WeakMap<object, string>()

  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0)

  private readonly empty = new THREE.Box3()

  private readonly bounds = new THREE.Box3()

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

    if (
      placement &&
      sharedFields.some((field) => placement?.descriptor[field] !== data[field])
    ) {
      this.remove(handle)
      placement = undefined
    }

    source.visible = false
    if (!placement) {
      const key = this.key(data)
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
        descriptor: data,
        matrix: new THREE.Matrix4(),
        shown: !shown
      }
      this.placements.set(handle, placement)
    }

    const changed =
      placement.shown !== shown || !placement.matrix.equals(matrix)

    placement.descriptor = data
    if (!changed) {
      return
    }

    placement.matrix.copy(matrix)
    placement.shown = shown
    const { batch, slot } = placement

    batch.mesh.setMatrixAt(slot, shown ? matrix : this.zero)
    batch.mesh.instanceMatrix.addUpdateRange(slot * 16, 16)
    batch.mesh.instanceMatrix.needsUpdate = true
    if (!batch.mesh.geometry.boundingBox) {
      throw new Error('Missing batch geometry bounds')
    }

    this.bounds.copy(batch.mesh.geometry.boundingBox).applyMatrix4(matrix)
    batch.bounds.set(slot, shown ? this.bounds : this.empty)
    this.refreshBounds(batch)
    batch.host?.invalidate()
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
    this.refreshBounds(batch)
    batch.host?.invalidate()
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

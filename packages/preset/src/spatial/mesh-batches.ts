import * as THREE from 'three'
import { installTriangleDepth } from './triangle-depth.js'
import { SlotCoordinates } from './slot-coordinates.js'
import { SlotBounds } from './slot-bounds.js'
import type { SpatialDescriptor } from './spatial-contract.js'
type MeshData = Extract<SpatialDescriptor, { kind: 'mesh' }>

/** Backend command storage for one opaque batch, separate from its logical members. */
export interface SpatialBatchHost {
  object: THREE.Group
  invalidate(): void
  direction?(slot: number, box?: THREE.Box3, matrix?: THREE.Matrix4): void
}

interface Batch {
  host?: SpatialBatchHost
  key: string
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>
  slots: Map<object, number>
  handles: Map<number, object>
  free: number[]
  pendingSlots: number[]
  capacity: number
  extent: number
  coordinates: SlotCoordinates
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

  private readonly offset = new THREE.Vector3()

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
          pendingSlots: [],
          capacity: 1,
          extent: 0,
          coordinates: new SlotCoordinates(1),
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
  updatePlacement(
    handle: object,
    matrix: THREE.Matrix4,
    shown: boolean,
    translated = false
  ): void {
    const placement = this.placements.get(handle)

    if (placement) {
      this.writePlacement(placement, matrix, shown, translated)
    }
  }

  private writePlacement(
    placement: Placement,
    matrix: THREE.Matrix4,
    shown: boolean,
    translated = false
  ): void {
    this.invalidateCoordinates()
    placement.batch.coordinates.reset(placement.slot)
    const elements = matrix.elements
    const previous = placement.matrix.elements
    const changed =
      placement.shown !== shown ||
      (translated
        ? elements[12] !== previous[12] ||
          elements[13] !== previous[13] ||
          elements[14] !== previous[14]
        : !placement.matrix.equals(matrix))

    if (!changed) {
      return
    }

    const { batch, slot } = placement

    if (!batch.mesh.geometry.boundingBox) {
      throw new Error('Missing batch geometry bounds')
    }

    const linearChanged =
      !placement.linearBounds ||
      (!translated &&
        (elements[0] !== previous[0] ||
          elements[1] !== previous[1] ||
          elements[2] !== previous[2] ||
          elements[4] !== previous[4] ||
          elements[5] !== previous[5] ||
          elements[6] !== previous[6] ||
          elements[8] !== previous[8] ||
          elements[9] !== previous[9] ||
          elements[10] !== previous[10]))

    if (!placement.linearBounds || linearChanged) {
      this.linear.copy(matrix).setPosition(0, 0, 0)
      placement.linearBounds ??= new THREE.Box3()
      placement.linearBounds
        .copy(batch.mesh.geometry.boundingBox)
        .applyMatrix4(this.linear)
    }

    if (linearChanged || placement.shown !== shown) {
      if (shown) {
        batch.host?.direction?.(slot, batch.mesh.geometry.boundingBox, matrix)
      } else {
        batch.host?.direction?.(slot)
      }
    }

    if (translated) {
      placement.matrix.setPosition(elements[12], elements[13], elements[14])
    } else {
      placement.matrix.copy(matrix)
    }

    placement.shown = shown

    batch.mesh.setMatrixAt(slot, shown ? matrix : this.zero)
    batch.pendingSlots.push(slot)
    this.bounds
      .copy(placement.linearBounds)
      .translate(this.offset.setFromMatrixPosition(matrix))
    batch.bounds.set(slot, shown ? this.bounds : this.empty)
    this.dirty.add(batch)
  }

  /** Finish only derived native work; accepted element changes are not coalesced. */
  flush() {
    for (const batch of this.dirty) {
      const slots = batch.pendingSlots
      const attribute = batch.mesh.instanceMatrix

      // Queries can flush native transforms before the preceding ranges have
      // been consumed. Merge those with the new edits through the public API.
      for (const { start, count } of attribute.updateRanges) {
        for (let i = start; i < start + count; i += 16) {
          slots.push(i / 16)
        }
      }

      attribute.clearUpdateRanges()
      // New placements are usually visited in slot order. Out-of-order
      // writes, reused slots and outstanding upload ranges can break it.
      for (let i = 1; i < slots.length; i++) {
        if (slots[i] < slots[i - 1]) {
          slots.sort((a, b) => a - b)
          break
        }
      }

      let start = slots[0],
        end = start

      for (let i = 1; i < slots.length; i++) {
        const slot = slots[i]

        if (slot > end + 1) {
          attribute.addUpdateRange(start * 16, (end - start + 1) * 16)
          start = slot
        }

        end = slot
      }

      if (slots.length) {
        attribute.addUpdateRange(start * 16, (end - start + 1) * 16)
        attribute.needsUpdate = true
        slots.length = 0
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
    next.instanceMatrix.copyArray(old.instanceMatrix.array)
    old.removeFromParent()
    old.dispose()
    batch.mesh = next
    batch.coordinates = new SlotCoordinates(batch.capacity, batch.coordinates)
    batch.bounds.grow(batch.capacity)
    ;(batch.host?.object ?? this.scene).add(next)
  }

  remove(handle: object) {
    const placement = this.placements.get(handle)

    if (!placement) {
      return
    }

    const { batch, slot } = placement

    batch.host?.direction?.(slot)
    this.invalidateCoordinates()
    batch.coordinates.reset(slot)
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
    batch.pendingSlots.push(slot)
    batch.bounds.set(slot, this.empty)
    this.dirty.add(batch)
  }

  private revision = 0

  private coordinates?: {
    order: readonly object[]
    write: (
      axes: readonly number[],
      values: readonly Float64Array[],
      reverse: boolean
    ) => boolean
  }

  private invalidateCoordinates() {
    this.coordinates = undefined
    this.revision++
  }

  takeTranslation(handle: object) {
    const p = this.placements.get(handle)

    return p?.batch.coordinates.take(p.slot, p.matrix)
  }

  /** Bind handles to actual instance slots. Geometry, visibility, reallocation
   * and ordinary pose writes retire all previous admission evidence. */
  bindCoordinates<T extends object>(
    handles: readonly T[],
    eligible: (handle: T) => boolean
  ) {
    // A different traversal can name the very same live placements. Verify
    // every handle before using the existing partition and linear bounds.
    const current = this.coordinates

    if (current && current.order.length === handles.length) {
      const last = handles.length - 1
      const reverse = handles[0] !== current.order[0]

      if (
        handles.every(
          (handle, i) => current.order[reverse ? last - i : i] === handle
        )
      ) {
        return (axes: readonly number[], values: readonly Float64Array[]) =>
          current.write(axes, values, reverse)
      }
    }

    if (!handles.every(eligible)) {
      return
    }

    const groups = new Map<Batch, { indices: number[]; slots: number[] }>()
    const revision = this.revision

    for (let i = 0; i < handles.length; i++) {
      const p = this.placements.get(handles[i])

      if (!p?.shown || !p.linearBounds) {
        return
      }

      const { batch, slot } = p
      let group = groups.get(batch)

      if (!group) {
        group = { indices: [], slots: [] }
        groups.set(batch, group)
      }

      group.indices.push(i)
      group.slots.push(slot)
      batch.coordinates.bind(slot, p.linearBounds)
    }

    const write = (
      axes: readonly number[],
      values: readonly Float64Array[],
      reverse = false
    ) => {
      if (this.revision !== revision) {
        return false
      }

      for (const [batch, { indices, slots }] of groups) {
        batch.coordinates.write(
          indices,
          slots,
          axes,
          values,
          batch.mesh.instanceMatrix.array as Float32Array,
          batch.bounds,
          batch.pendingSlots,
          reverse ? handles.length : 0
        )
        this.dirty.add(batch)
      }

      return true
    }

    this.coordinates = { order: handles, write }

    return write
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

import {
  RenderContainer,
  RenderMesh,
  type RenderLayerRegistration
} from '@asyra/render'
import {
  SPATIAL_PROPERTY,
  readSpatialDescriptor,
  type SpatialDescriptor
} from './spatial-contract.js'

import { SpatialBoundsOwner, type SpatialBounds } from './bounds.js'

export const SPATIAL_LAYER_NAME = 'spatial-layer'

export type SpatialCamera = Extract<SpatialDescriptor, { kind: 'camera' }>
export type SpatialMesh = Extract<SpatialDescriptor, { kind: 'mesh' }>
export interface SpatialFrame {
  camera: SpatialCamera
  meshes: readonly {
    id: string
    elementId?: string
    descriptor: SpatialMesh
    visible: boolean
  }[]
}

class CameraProjection extends RenderContainer {
  constructor(private descriptor: SpatialCamera) {
    super()
  }

  override getEngineProperties() {
    return {
      ...super.getEngineProperties(),
      [SPATIAL_PROPERTY]: this.descriptor
    }
  }

  update(descriptor: SpatialCamera): void {
    this.descriptor = descriptor
    this.updateEngineProperties({ [SPATIAL_PROPERTY]: descriptor })
  }
}

type SpatialRecord = SpatialFrame['meshes'][number]

/** Derived output only. Full replacement and keyed deltas share one retained owner. */
export class SpatialLayer {
  readonly registration: RenderLayerRegistration

  private readonly layer = new RenderContainer()

  private readonly meshes = new Map<string, RenderMesh>()

  private readonly applied = new Map<string, SpatialMesh>()

  private readonly records = new Map<string, SpatialRecord>()

  private readonly pending = new Map<string, SpatialRecord | null>()

  private order: readonly string[] | null = null

  private camera: CameraProjection | null = null

  private pendingCamera: SpatialCamera | null = null

  private acceptedCamera: SpatialCamera | null = null

  private readonly subscribers = new Set<() => void>()

  private destroyed = false

  private readonly bounds = new SpatialBoundsOwner()

  constructor(
    private readonly invalidate: () => void = () => undefined,
    private readonly options: {
      name?: string
      readDescriptor?: typeof readSpatialDescriptor
    } = {}
  ) {
    const name = options.name ?? SPATIAL_LAYER_NAME

    this.layer.label = name
    this.registration = {
      name,
      layer: this.layer,
      zIndex: 0,

      subscribe: (changed) => {
        this.subscribers.add(changed)

        return () => {
          this.subscribers.delete(changed)
        }
      },

      shouldUpdate: () => this.requested(),

      update: () => this.flush()
    }
  }

  private notify(): void {
    this.invalidate()
    this.subscribers.forEach((changed) => changed())
  }

  private requested(): boolean {
    return (
      this.pending.size > 0 ||
      this.pendingCamera !== null ||
      this.order !== null
    )
  }

  private assertAlive(): void {
    if (this.destroyed) {
      throw new Error('Spatial layer is disposed')
    }
  }

  private admit(items: readonly SpatialRecord[]): SpatialRecord[] {
    if (!Array.isArray(items)) {
      throw new Error('Expected ordered spatial records')
    }

    const ids = new Set<string>()

    return Array.from(items, (item) => {
      const source = { ...item }

      if (typeof source.id !== 'string' || !source.id || ids.has(source.id)) {
        throw new Error('Spatial identities must be nonempty and unique')
      }

      if (
        source.elementId !== undefined &&
        (typeof source.elementId !== 'string' || !source.elementId)
      ) {
        throw new Error('Invalid projected element identity')
      }

      ids.add(source.id)
      const descriptor = this.readDescriptor(source.descriptor)

      if (descriptor.kind !== 'mesh' || typeof source.visible !== 'boolean') {
        throw new Error('Expected a mesh projection')
      }

      return Object.freeze({
        id: source.id,
        elementId: source.elementId,
        descriptor,
        visible: source.visible
      })
    })
  }

  private upsert(items: readonly SpatialRecord[]): void {
    for (const item of items) {
      const old = this.records.get(item.id)

      if (
        old &&
        old.descriptor === item.descriptor &&
        old.visible === item.visible &&
        old.elementId === item.elementId
      ) {
        continue
      }

      if (
        !old &&
        this.pending.get(item.id) === null &&
        this.meshes.has(item.id)
      ) {
        this.order = [...this.records.keys(), item.id]
      }

      this.records.set(item.id, item)
      this.pending.set(item.id, item)
    }
  }

  submit(frame: SpatialFrame): void {
    this.assertAlive()
    const camera = this.readDescriptor(frame.camera)

    if (camera.kind !== 'camera') {
      throw new Error('Expected a camera')
    }

    const items = this.admit(frame.meshes)
    const ids = items.map((item) => item.id),
      kept = new Set(ids)
    const previousOrder = [...this.records.keys()]
    const requested = this.requested()

    for (const id of this.records.keys()) {
      if (!kept.has(id)) {
        this.records.delete(id)
        this.pending.set(id, null)
      }
    }

    this.upsert(items)
    if (
      ids.length !== previousOrder.length ||
      ids.some((id, i) => id !== previousOrder[i])
    ) {
      this.order = ids
      this.records.clear()
      items.forEach((item) => this.records.set(item.id, item))
    }

    if (!this.sameCamera(camera)) {
      this.acceptedCamera = camera
      this.pendingCamera = camera
    }

    if (!requested && this.requested()) {
      this.notify()
    }
  }

  /** Upserts preserve existing order; new identities append. Removals are explicit. */
  updateMeshes(
    items: readonly SpatialRecord[],
    removed: readonly string[] = []
  ): void {
    this.assertAlive()
    const admitted = this.admit(items)

    if (
      !Array.isArray(removed) ||
      removed.some((id) => typeof id !== 'string' || !id)
    ) {
      throw new Error('Invalid removed spatial identity')
    }

    const deletions = new Set(removed)

    if (admitted.some((item) => deletions.has(item.id))) {
      throw new Error('Conflicting spatial delta')
    }

    const requested = this.requested()

    for (const id of deletions) {
      if (this.records.delete(id)) {
        this.pending.set(id, null)
      }
    }

    this.upsert(admitted)
    if (this.order) {
      this.order = [...this.records.keys()]
    }

    if (!requested && this.requested()) {
      this.notify()
    }
  }

  submitCamera(value: SpatialCamera): void {
    this.assertAlive()
    const camera = this.readDescriptor(value)

    if (camera.kind !== 'camera') {
      throw new Error('Expected a camera')
    }

    if (this.sameCamera(camera)) {
      return
    }

    const requested = this.requested()

    this.acceptedCamera = camera
    this.pendingCamera = camera
    if (!requested) {
      this.notify()
    }
  }

  getBounds(): SpatialBounds | null {
    this.assertAlive()

    return this.bounds.measure(
      [...this.records.values()]
        .filter((mesh) => mesh.visible)
        .map((mesh) => mesh.descriptor)
    )
  }

  private readDescriptor(value: unknown): SpatialDescriptor {
    return readSpatialDescriptor(
      this.options.readDescriptor ? this.options.readDescriptor(value) : value
    )
  }

  private sameCamera(camera: SpatialCamera): boolean {
    const previous = this.acceptedCamera

    return (
      !!previous &&
      camera.fov === previous.fov &&
      camera.near === previous.near &&
      camera.far === previous.far &&
      camera.position.every((n, i) => n === previous.position[i]) &&
      camera.target.every((n, i) => n === previous.target[i]) &&
      (camera.up ?? [0, 1, 0]).every(
        (n, i) => n === (previous.up ?? [0, 1, 0])[i]
      )
    )
  }

  dispose(): void {
    if (this.destroyed) {
      return
    }

    this.destroyed = true
    this.pending.clear()
    this.records.clear()
    this.order = null
    this.pendingCamera = null
    this.acceptedCamera = null
    this.subscribers.clear()
    this.bounds.dispose()
    this.meshes.forEach((mesh) => mesh.destroy())
    this.meshes.clear()
    this.applied.clear()
    this.camera?.destroy()
    this.camera = null
    this.layer.destroy()
  }

  private flush(): boolean {
    if (this.destroyed || !this.requested()) {
      return false
    }

    const camera = this.pendingCamera

    if (camera && !this.camera) {
      this.camera = new CameraProjection(camera)
      this.layer.addChildAt(this.camera, 0)
    } else if (camera && this.camera) {
      this.camera.update(camera)
    }

    this.pendingCamera = null
    for (const [id, item] of this.pending) {
      if (!item) {
        this.meshes.get(id)?.destroy()
        this.meshes.delete(id)
        this.applied.delete(id)
        continue
      }

      let mesh = this.meshes.get(id)

      if (!mesh) {
        mesh = new RenderMesh({ [SPATIAL_PROPERTY]: item.descriptor })
        this.layer.addChild(mesh)
        this.meshes.set(id, mesh)
      } else if (this.applied.get(id) !== item.descriptor) {
        mesh.update({ [SPATIAL_PROPERTY]: item.descriptor })
      }

      this.applied.set(id, item.descriptor)
      const identity = mesh.projectionIdentity

      if (identity?.visualId !== id || identity.elementId !== item.elementId) {
        mesh.projectionIdentity = { visualId: id, elementId: item.elementId }
      }

      const label = item.elementId ?? id

      if (mesh.label !== label) {
        mesh.label = label
      }

      if (mesh.visible !== item.visible) {
        mesh.visible = item.visible
      }
    }

    this.pending.clear()
    if (this.order) {
      const offset = this.camera ? 1 : 0

      this.order.forEach((id, i) => {
        const mesh = this.meshes.get(id)

        if (mesh && this.layer.children[i + offset] !== mesh) {
          this.layer.setChildIndex(mesh, i + offset)
        }
      })
      this.order = null
    }

    return true
  }
}

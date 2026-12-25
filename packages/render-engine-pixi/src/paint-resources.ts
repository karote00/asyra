import type {
  RenderEnginePaint,
  RenderEngineResourceDescriptor,
  RenderEngineResourceHandle
} from '@asyra/render-engine'
import type { Graphics } from 'pixi.js'
import {
  createPixiOwnedResource,
  getPixiGradientKeys,
  type LinearRamps,
  type PixiOwnedResource
} from './pixi-resources.js'

interface Paint {
  key?: string
  resource: PixiOwnedResource
  users: number
}

/** Handles are closed synchronously. Native instructions and masked text
 * retain their paint until Pixi replaces or destroys the owning graphic. */
export class PaintResources {
  private readonly handles = new Map<RenderEngineResourceHandle, Paint>()

  private readonly ramps: LinearRamps = new Map()

  private readonly gradients = new Map<string, Paint>()

  private readonly bindings = new WeakMap<Graphics, Set<Paint>>()

  get size() {
    return this.handles.size
  }

  create(
    handle: RenderEngineResourceHandle,
    descriptor: RenderEngineResourceDescriptor
  ) {
    const keys = getPixiGradientKeys(descriptor)
    const key = keys?.paint
    let paint = key === undefined ? undefined : this.gradients.get(key)

    if (!paint) {
      paint = {
        key,
        resource: createPixiOwnedResource(descriptor, this.ramps, keys?.ramp),
        users: 0
      }
      if (key !== undefined) {
        this.gradients.set(key, paint)
      }
    }

    paint.users++
    this.handles.set(handle, paint)
  }

  private require(handle: RenderEngineResourceHandle) {
    const entry = this.handles.get(handle)

    if (!entry) {
      throw new Error('Pixi render engine does not own resource handle')
    }

    return entry
  }

  resolve(graphic: Graphics, paint: RenderEnginePaint): unknown {
    if (!paint.resource) {
      return {
        ...(paint.color !== undefined ? { color: paint.color } : {}),
        ...(paint.alpha !== undefined ? { alpha: paint.alpha } : {})
      }
    }

    const entry = this.require(paint.resource)
    const value = entry.resource.value
    let held = this.bindings.get(graphic)

    if (!held) {
      held = new Set()
      this.bindings.set(graphic, held)
    }

    if (!held.has(entry)) {
      held.add(entry)
      entry.users++
    }

    return value
  }

  detach(graphic: Graphics) {
    const held = this.bindings.get(graphic)

    if (held) {
      this.bindings.delete(graphic)
    }

    return held
  }

  release(held?: Set<Paint>) {
    if (held) {
      for (const entry of held) {
        this.drop(entry)
      }
    }
  }

  close(handle: RenderEngineResourceHandle) {
    const entry = this.require(handle)

    this.handles.delete(handle)
    this.drop(entry)
  }

  private drop(entry: Paint) {
    if (--entry.users !== 0) {
      return
    }

    if (entry.key !== undefined) {
      this.gradients.delete(entry.key)
    }

    entry.resource.destroy?.()
  }

  destroy() {
    for (const handle of this.handles.keys()) {
      this.close(handle)
    }
  }
}

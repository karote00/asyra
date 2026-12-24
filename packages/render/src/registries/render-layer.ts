import { MapRegistry } from '@asyra/utils'
import { RenderContainer } from '../types/render-object.js'
import type { RenderLayerRegistration } from '../types/render-layer.js'

interface RegisteredLayer {
  readonly registration: RenderLayerRegistration
  readonly zIndex: number
}

export class RenderLayerRegistry {
  private readonly layers = new MapRegistry<string, RegisteredLayer>()

  private sortedLayers: RegisteredLayer[] | null = null

  register(
    registration: RenderLayerRegistration,
    _options: { override?: boolean } = {}
  ): void {
    const { name } = registration

    this.layers.register(
      name,
      { registration, zIndex: registration.zIndex ?? 0 },
      {
        duplicateErrorMessage: `Render layer "${name}" is already registered`
      }
    )
    this.sortedLayers = null
  }

  setOrder(name: string, zIndex: number): number | undefined {
    const current = this.layers.get(name)

    if (!current) {
      throw new Error(`Render layer "${name}" not found`)
    }

    if (!(current.registration.layer instanceof RenderContainer)) {
      throw new TypeError(`Render layer "${name}" has no visual container`)
    }

    if (!Number.isFinite(zIndex)) {
      throw new TypeError('Expected a finite layer order')
    }

    const previous = current.zIndex

    if (previous === zIndex) {
      return undefined
    }

    this.layers.set(name, { registration: current.registration, zIndex })
    this.sortedLayers = null

    return previous
  }

  unregister(name: string): boolean {
    if (!this.layers.has(name)) {
      console.warn(`Render layer "${name}" not found.`)

      return false
    }

    const didDelete = this.layers.delete(name)

    if (didDelete) {
      this.sortedLayers = null
    }

    return didDelete
  }

  get(name: string): RenderLayerRegistration | undefined {
    return this.layers.get(name)?.registration
  }

  has(name: string): boolean {
    return this.layers.has(name)
  }

  getAll(): readonly RegisteredLayer[] {
    if (!this.sortedLayers) {
      this.sortedLayers = this.layers
        .values()
        .sort((a, b) => a.zIndex - b.zIndex)
    }

    return this.sortedLayers
  }

  clear(): void {
    this.layers.clear()
    this.sortedLayers = null
  }
}

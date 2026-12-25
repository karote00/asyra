import { type RenderLayerRegistration } from '@asyra/render'
import { type Core } from '@asyra/core'
import type { Rect } from '@asyra/utils'
import { BoundsIndex, expandBounds } from '../domain/bounds-index'
import { worldBounds } from '../domain/bounds'
import { transformPoint } from '../domain/geometry'
import type { BoardNode } from '../domain/model'
import type { LabelLayout } from '../domain/text-layout'

// Native text resolution follows the viewport scale. Only materialize visible
// labels in their original scene nodes so clipping, order and rotation survive.
export class LabelViewport {
  private index = new BoundsIndex()

  private sizes = new Map<string, number>()

  private visible = new Set<string>()

  private window?: Rect

  private minZoom = 0

  private maxZoom = Infinity

  private capturing = false

  private readonly presenters = new Map<string, (visible: boolean) => void>()

  bind(id: string, present?: (visible: boolean) => void) {
    if (present) {
      this.presenters.set(id, present)
      present(this.visible.has(id))
    } else {
      this.presenters.delete(id)
    }
  }

  isVisible(id: string) {
    return this.visible.has(id)
  }

  constructor(
    private core: Pick<
      Core,
      'getCanvasBounds' | 'getViewportPosition' | 'getViewportScale'
    >
  ) {}

  layer(): RenderLayerRegistration {
    // Apply visibility before the scene layer flushes the current frame.
    return {
      layer: {},

      shouldUpdate: () => this.sizes.size > 0 || this.visible.size > 0,

      name: 'board-label-visibility',
      zIndex: -1,

      update: () => this.update()
    }
  }

  isTracked(id: string) {
    return this.sizes.has(id) || this.visible.has(id)
  }

  get hasLabels() {
    return this.sizes.size > 0
  }

  translate(dx: number, dy: number) {
    this.index.translate(dx, dy)
    if (this.window) {
      this.window.x += dx
      this.window.y += dy
    }
  }

  track(id: string, node?: BoardNode, layout?: LabelLayout) {
    if (!node) {
      this.visible.delete(id)
      this.presenters.delete(id)
    }

    if (!node || !layout?.text) {
      if (this.sizes.delete(id)) {
        this.index.delete(id)
        this.window = undefined
      }

      return
    }

    const origin = transformPoint(node, layout)
    const box = worldBounds({
      ...origin,
      width: layout.width,
      height: layout.height,
      rotation: node.rotation
    })

    this.index.set(id, expandBounds(box, node.fontSize))
    this.sizes.set(id, node.fontSize)
    this.window = undefined
  }

  update() {
    if (!this.sizes.size && !this.visible.size) {
      return false
    }

    const canvas = this.core.getCanvasBounds()
    const zoom = this.core.getViewportScale()
    const position = this.core.getViewportPosition()

    if (!canvas || !canvas.width || !canvas.height || this.capturing) {
      this.window = undefined

      return this.present(new Set(this.sizes.keys()))
    }

    const view = {
      x: -position.x / zoom,
      y: -position.y / zoom,
      width: canvas.width / zoom,
      height: canvas.height / zoom
    }
    const last = this.window

    if (
      last &&
      last.x <= view.x &&
      last.y <= view.y &&
      last.x + last.width >= view.x + view.width &&
      last.y + last.height >= view.y + view.height &&
      view.width >= last.width / 2 &&
      view.height >= last.height / 2 &&
      zoom >= this.minZoom &&
      zoom < this.maxZoom
    ) {
      return false
    }

    // A small overscan absorbs nearby pan samples. Reuse membership only
    // until a font crosses one CSS pixel. Device density changes texture
    // resolution, not the amount of document detail at the same zoom.
    const area = expandBounds(view, 48 / zoom)
    const next = new Set<string>()
    let min = 0,
      max = Infinity

    for (const id of this.index.query(area)) {
      const size = this.sizes.get(id)

      if (size === undefined) {
        throw new Error('Missing indexed label size')
      }

      const threshold = 1 / size

      if (zoom >= threshold) {
        min = Math.max(min, threshold)
        next.add(id)
      } else {
        max = Math.min(max, threshold)
      }
    }

    const changed = this.present(next)

    this.minZoom = min
    this.maxZoom = max
    this.window = area

    return changed
  }

  private present(next: Set<string>) {
    let changed = false

    for (const id of this.visible) {
      if (!next.has(id)) {
        this.presenters.get(id)?.(false)
        changed = true
      }
    }

    for (const id of next) {
      if (!this.visible.has(id)) {
        this.presenters.get(id)?.(true)
        changed = true
      }
    }

    this.visible = next

    return changed
  }

  capture<T>(read: () => T) {
    this.capturing = true
    try {
      this.update()

      return read()
    } finally {
      this.capturing = false
      this.update()
    }
  }

  dispose() {
    this.presenters.clear()
    this.visible.clear()
    this.sizes.clear()
    this.index.clear()
  }
}

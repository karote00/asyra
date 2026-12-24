import type { RenderEngineObjectHandle } from '@asyra/render-engine'
import { EventBoundary, type Container, type Point } from 'pixi.js'

/** Keep native shape, event-mode, mask and stacking tests for eligible branches. */
export class ScenePicking extends EventBoundary {
  readonly members: WeakMap<Container, RenderEngineObjectHandle> = new WeakMap()

  private candidates?: ReadonlySet<RenderEngineObjectHandle>

  pick(
    root: Container,
    x: number,
    y: number,
    candidates: ReadonlySet<RenderEngineObjectHandle>
  ) {
    this.rootTarget = root
    this.candidates = candidates
    try {
      return this.hitTest(x, y)
    } finally {
      this.candidates = undefined
    }
  }

  protected override hitPruneFn(node: Container, point: Point) {
    const handle = this.members.get(node)

    return (
      !!(handle && this.candidates && !this.candidates.has(handle)) ||
      super.hitPruneFn(node, point)
    )
  }
}

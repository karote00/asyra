import type { ConnectionRoute } from '../domain/routing'
import type { Core, RenderGraphics } from '@asyra/core'
import type { Point } from '../domain/model'
import { TRANSLATION_PROPERTY } from '../config/system-properties'

// Large selections use the same collective outline as the Preset. Below
// this detail limit the board also traces individual curves and connectors.
export const CONTOUR_LIMIT = 256

export class BoardTranslation {
  private reference?: RenderGraphics

  private workspace?: NonNullable<RenderGraphics['parent']>

  private restore?: () => void

  offset?: Point

  constructor(private core: Core) {}

  // The strategy can run before attachment. Resolve the live parent on
  // pointer down, never assume a particular engine's display tree.
  observe(graphic: RenderGraphics) {
    if (this.workspace) {
      return
    }

    if (this.reference?.parent) {
      this.workspace = this.findWorkspace()
    }

    this.reference = this.workspace ? undefined : graphic
  }

  private findWorkspace() {
    let root = this.reference?.parent
    const id = this.core.getCurrentWorkspaceId()

    while (root && root.label !== id) {
      root = root.parent
    }

    return root ?? undefined
  }

  invalidate() {
    this.restore?.()
    this.restore = undefined
  }

  dispose() {
    this.restore = undefined
    this.reference = undefined
    this.workspace = undefined
    this.offset = undefined
  }

  begin(ids: readonly string[]) {
    if (ids.length <= CONTOUR_LIMIT) {
      return
    }

    const root = this.workspace ?? this.findWorkspace()

    if (
      !root ||
      root.label !== this.core.getCurrentWorkspaceId() ||
      root.children.length !== ids.length
    ) {
      return
    }

    const selected = this.core.getUIProperty<Set<string>>('elementSelection')

    if (
      !selected ||
      selected.size !== ids.length ||
      !root.children.every((child) => selected.has(child.label))
    ) {
      return
    }

    const container = root
    const { x, y } = container
    const left = this.core.getUIProperty<number>('x'),
      top = this.core.getUIProperty<number>('y')

    const apply = (delta?: Point) => {
      const dx = delta?.x ?? 0,
        dy = delta?.y ?? 0

      if (
        dx === (this.offset?.x ?? 0) &&
        dy === (this.offset?.y ?? 0) &&
        !!delta === !!this.offset
      ) {
        return
      }

      this.restore = delta ? apply : undefined
      this.offset = delta
      if (!container.transformGroup) {
        container.transformGroup = true
      }

      container.position.set(x + dx, y + dy)
      if (this.core.getUIProperty('elementSelection') === selected) {
        if (typeof left === 'number') {
          this.core.setUIProperty('x', left + dx)
        }

        if (typeof top === 'number') {
          this.core.setUIProperty('y', top + dy)
        }
      }

      this.core.setSystemProperty(TRANSLATION_PROPERTY, delta ?? null)
    }

    return apply
  }
}

// Move only world-space snapshots. Local paths, arrowheads and text
// layout are invariant under a common translation.
export function translateRoutes(
  routes: Map<string, ConnectionRoute>,
  geometry: Map<string, readonly [Point, Point]>,
  dx: number,
  dy: number
) {
  const move = <T extends { x: number; y: number }>(p: T): T => ({
    ...p,
    x: p.x + dx,
    y: p.y + dy
  })

  for (const [id, route] of routes) {
    const endpoints = geometry.get(id)

    if (endpoints) {
      geometry.set(id, [move(endpoints[0]), move(endpoints[1])])
    }

    routes.set(id, {
      ...route,
      points: route.points.map(move),
      midpoint: move(route.midpoint),
      preferences: route.preferences.map(move),
      influence: move(route.influence)
    })
  }
}

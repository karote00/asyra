import { RenderGraphics } from '@asyra/render'
import {
  EntityTypes,
  getElementGeometryWorldBounds,
  transformGeometryPoint,
  type GeometryTransformMatrix,
  type SelectionDelta,
  type Rect
} from '@asyra/utils'
import type { PresetDependencies } from '../types.js'

type LocalBounds = Rect

export interface RenderElementShape {
  readonly __geometryLocalBounds?: LocalBounds | null
  readonly presentationSuppressed?: boolean
  getBounds: () => LocalBounds
  worldTransform: GeometryTransformMatrix
}

export const getElementType = (
  deps: Pick<PresetDependencies, 'sceneTree'>,
  elementId: string
) => deps.sceneTree.getElementById(elementId)?.get('type')

export function groupBounds(element: RenderElementShape) {
  const bounds = element.getBounds()
  const { x, y, width, height } = bounds

  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0
    ? bounds
    : null
}

type ParentTransforms = Map<
  NonNullable<RenderGraphics['parent']>,
  GeometryTransformMatrix
>

const getElementOverlayWorldBounds = (
  deps: Pick<PresetDependencies, 'sceneTree'>,
  elementId: string,
  element: RenderElementShape,
  parents?: ParentTransforms
): LocalBounds | null => {
  const local = element.__geometryLocalBounds

  // A retained shape already supplies its geometry. Containers can instead
  // depend on the current presentation of their children.
  if (
    (!parents ||
      !local ||
      !(element instanceof RenderGraphics) ||
      element.transformGroup) &&
    getElementType(deps, elementId) === EntityTypes.GROUP
  ) {
    return groupBounds(element)
  }

  if (local && element instanceof RenderGraphics) {
    const parent = parents && element.parent
    let outer = parent ? parents.get(parent) : undefined

    if (parent && !outer) {
      outer = parent.worldTransform
      parents.set(parent, outer)
    }

    const matrix = outer ? element.localTransform : element.worldTransform

    // Opposite corners suffice when both transforms preserve the axes.
    if (
      matrix.b === 0 &&
      matrix.c === 0 &&
      (!outer || (outer.b === 0 && outer.c === 0))
    ) {
      const sx = (outer?.a ?? 1) * matrix.a
      const sy = (outer?.d ?? 1) * matrix.d
      const tx = outer ? outer.a * matrix.tx + outer.tx : matrix.tx
      const ty = outer ? outer.d * matrix.ty + outer.ty : matrix.ty
      const x = sx * local.x + tx
      const y = sy * local.y + ty
      const right = sx * (local.x + local.width) + tx
      const bottom = sy * (local.y + local.height) + ty

      return {
        x: Math.min(x, right),
        y: Math.min(y, bottom),
        width: Math.abs(right - x),
        height: Math.abs(bottom - y)
      }
    }

    return getElementGeometryWorldBounds({
      __geometryLocalBounds: local,

      toGlobal: (point) => {
        const result = transformGeometryPoint(matrix, point)

        return outer ? transformGeometryPoint(outer, result) : result
      }
    })
  }

  return getElementGeometryWorldBounds(element)
}

interface OutlineMeasurement {
  bounds: Rect | null
  edges: { left?: string; right?: string; top?: string; bottom?: string }
  single?: string
  complete: boolean
  ancestors: Set<string>
  dependsOnChildren: boolean
  canTranslate: boolean
}

/** An invalid extreme needs the final selection, after all pending changes. */
export function extendSelection(
  deps: Pick<PresetDependencies, 'sceneTree' | 'render'>,
  scale: number,
  previous: OutlineMeasurement,
  delta: SelectionDelta
): OutlineMeasurement | undefined {
  if (
    !previous.complete ||
    !previous.bounds ||
    delta.previous.size <= 1 ||
    delta.current.size <= 1 ||
    delta.removed.some(
      (id) =>
        id === previous.edges.left ||
        id === previous.edges.right ||
        id === previous.edges.top ||
        id === previous.edges.bottom
    )
  ) {
    return
  }

  if (!delta.added.length) {
    return previous
  }

  return measureSelection(deps, delta.current, scale, {
    previous,
    added: delta.added
  })
}

export const measureSelection = (
  deps: Pick<PresetDependencies, 'sceneTree' | 'render'>,
  ids: ReadonlySet<string>,
  scale: number,
  extension?: { previous: OutlineMeasurement; added: readonly string[] }
): OutlineMeasurement => {
  const reuse = extension?.previous
  const prior = reuse?.bounds
  const edges: OutlineMeasurement['edges'] = reuse?.edges ?? {}
  let single: string | undefined
  let count = extension ? ids.size - extension.added.length : 0
  let minX = prior?.x ?? Infinity
  let minY = prior?.y ?? Infinity
  let maxX = prior ? prior.x + prior.width : -Infinity
  let maxY = prior ? prior.y + prior.height : -Infinity
  const parents: ParentTransforms = new Map()
  const ancestors = reuse?.ancestors ?? new Set<string>()
  let canTranslate = reuse?.canTranslate ?? ids.size > 1
  let dependsOnChildren = reuse?.dependsOnChildren ?? false

  const trackParent = (node: RenderGraphics['parent']) => {
    while (node) {
      const id = node.interactionIdentity

      if (id) {
        if (ancestors.has(id)) {
          break
        }

        ancestors.add(id)
        if (ids.has(id)) {
          canTranslate = false
        }
      }

      node = node.parent
    }
  }

  for (const id of extension?.added ?? ids) {
    if (ancestors.has(id)) {
      canTranslate = false
    }

    const element = deps.render.getElementById(id)

    if (element?.presentationSuppressed) {
      trackParent(element.parent)
      continue
    }

    if (!element) {
      continue
    }

    count++
    single = count === 1 ? id : undefined
    if (!element.__geometryLocalBounds || element.transformGroup) {
      dependsOnChildren = true
      canTranslate = false
    }

    if (
      ids.size === 1 ||
      !element.__geometryLocalBounds ||
      element.transformGroup ||
      !element.parent ||
      !(element instanceof RenderGraphics)
    ) {
      canTranslate = false
      trackParent(element.parent)
    }

    const bounds = getElementOverlayWorldBounds(
      deps,
      id,
      element,
      ids.size === 1 ? undefined : parents
    )

    if (bounds) {
      if (bounds.x < minX) {
        minX = bounds.x
        edges.left = id
      }

      if (bounds.y < minY) {
        minY = bounds.y
        edges.top = id
      }

      if (bounds.x + bounds.width > maxX) {
        maxX = bounds.x + bounds.width
        edges.right = id
      }

      if (bounds.y + bounds.height > maxY) {
        maxY = bounds.y + bounds.height
        edges.bottom = id
      }
    }
  }

  const bounds =
    Number.isFinite(minX) && Number.isFinite(minY)
      ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
      : null

  for (const [parent, matrix] of parents) {
    trackParent(parent)
    if (
      matrix.a !== scale ||
      matrix.d !== scale ||
      matrix.b !== 0 ||
      matrix.c !== 0
    ) {
      canTranslate = false
    }
  }

  return {
    bounds,
    single,
    edges,
    complete: count === ids.size,
    ancestors,
    dependsOnChildren,
    canTranslate: canTranslate && count === ids.size
  }
}

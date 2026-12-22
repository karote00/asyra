import {
  measurePlanarBounds,
  transformGroupOffset,
  type GroupBounds
} from './planar-bounds.js'

export { transformGroupOffset, type GroupBounds }

export const deriveGroupBounds = (
  rectangles: readonly GroupBounds[]
): GroupBounds => {
  const bounds = measurePlanarBounds(rectangles)

  if (!bounds) {
    throw new Error(
      '[Preset] Group operation requires finite 2D geometry: direct-child rectangle is invalid'
    )
  }

  return bounds
}

/** Plan a synchronous insertion against the current direct children. All
 * returned updates are expressed in the final parent basis. No scene writes. */
export const projectGroupInsertion = (
  parentId: string,
  incoming: readonly GroupBounds[],
  readGroup: (
    id: string
  ) => { children: readonly string[]; parentId?: string } | undefined,
  readBounds: (id: string) => GroupBounds
) => {
  const original = new Map<string, GroupBounds>()
  const projected = new Map<string, GroupBounds>()

  const rectangle = (id: string) => {
    const known = projected.get(id) ?? original.get(id)

    if (known) {
      return known
    }

    const value = readBounds(id)

    original.set(id, value)

    return value
  }

  let offset = { x: 0, y: 0 }
  const visited = new Set<string>()

  for (let id: string | undefined = parentId; id;) {
    if (visited.has(id)) {
      throw Error('Cycle in insertion ancestry')
    }

    visited.add(id)
    const group = readGroup(id)

    if (!group) {
      break
    }

    const current = rectangle(id)
    const children = group.children.map(rectangle)
    const bounds = deriveGroupBounds(
      id === parentId ? [...children, ...incoming] : children
    )

    if (id === parentId) {
      offset = { x: bounds.x, y: bounds.y }
    }

    if (
      !bounds.x &&
      !bounds.y &&
      current.width === bounds.width &&
      current.height === bounds.height
    ) {
      break
    }

    const shift = transformGroupOffset(current, bounds, false)

    projected.set(id, {
      ...current,
      x: current.x + shift.x,
      y: current.y + shift.y,
      width: bounds.width,
      height: bounds.height
    })
    if (bounds.x || bounds.y) {
      group.children.forEach((childId, i) => {
        const child = children[i]

        projected.set(childId, {
          ...child,
          x: child.x - bounds.x,
          y: child.y - bounds.y
        })
      })
    }

    id = group.parentId
  }

  const updates: { elementId: string; values: Record<string, number> }[] = []

  for (const [elementId, rect] of projected) {
    const before = original.get(elementId)

    if (!before) {
      throw Error('Missing insertion geometry')
    }

    const values: Record<string, number> = {}

    for (const field of ['x', 'y', 'width', 'height'] as const) {
      if (before[field] !== rect[field]) {
        values[field] = rect[field]
      }
    }

    if (Object.keys(values).length) {
      updates.push({ elementId, values })
    }
  }

  return { offset, updates }
}

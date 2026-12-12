import type { Vec } from './geometry'

type Branch =
  | { points: Vec[] }
  | { axis: number; plane: number; left: Branch; right: Branch }

function partition(points: Vec[]): Branch {
  if (points.length <= 16) {
    return { points }
  }

  const low = [...points[0]]
  const high = [...points[0]]

  for (const p of points) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], p[axis])
      high[axis] = Math.max(high[axis], p[axis])
    }
  }

  const spans = high.map((value, i) => value - low[i])
  const axis = spans.indexOf(Math.max(...spans))
  const middle = Math.floor(points.length / 2)

  points.sort((a, b) => a[axis] - b[axis])

  return {
    axis,
    plane: points[middle][axis],
    left: partition(points.slice(0, middle)),
    right: partition(points.slice(middle))
  }
}

/** One index per solid, after snapping. Each unique cut point belongs to one leaf. */
export function indexCutPoints(points: Iterable<Vec>) {
  const root = partition([...points])
  const tolerance = 2e-9

  return (a: Vec, b: Vec) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2]
    const length = dx * dx + dy * dy + dz * dz
    const inner: [number, Vec][] = []

    function visit(branch: Branch) {
      if ('plane' in branch) {
        const { axis, plane } = branch

        // Include both halves on a shared plane and expand by the distance test.
        if (Math.min(a[axis], b[axis]) <= plane + tolerance) {
          visit(branch.left)
        }

        if (Math.max(a[axis], b[axis]) >= plane - tolerance) {
          visit(branch.right)
        }

        return
      }

      for (const p of branch.points) {
        const x = p[0] - a[0],
          y = p[1] - a[1],
          z = p[2] - a[2]
        const t = (x * dx + y * dy + z * dz) / length

        if (t <= 1e-8 || t >= 1 - 1e-8) {
          continue
        }

        const errorX = x - t * dx

        if (
          Math.abs(errorX) < tolerance &&
          Math.hypot(errorX, y - t * dy, z - t * dz) < tolerance
        ) {
          inner.push([t, p])
        }
      }
    }

    if (length > 0) {
      visit(root)
    }

    return inner.sort((u, v) => u[0] - v[0])
  }
}

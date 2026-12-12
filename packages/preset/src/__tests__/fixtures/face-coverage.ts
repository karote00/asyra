import { intersectConvex, type PixelPoint } from './coverage-oracle.js'
import {
  polygonArea,
  type ProjectedFace
} from './general-coverage-reference.js'
import { clipPlane } from './visible-coverage.js'

type Plane = readonly [number, number, number]

const valueAt = (plane: Plane, p: PixelPoint) =>
  plane[0] * p[0] + plane[1] * p[1] + plane[2]

/** Independent source jobs; visibility is geometric, never inferred from sort order. */
export function resolveFaces(
  faces: readonly ProjectedFace[],
  x: number,
  y: number,
  background: readonly number[],
  baseLimit = 32
) {
  const pixel: PixelPoint[] = [
    [x, y],
    [x + 1, y],
    [x + 1, y + 1],
    [x, y + 1]
  ]
  const pixelPlanes: Plane[] = [
    [1, 0, -x],
    [-1, 0, x + 1],
    [0, 1, -y],
    [0, -1, y + 1]
  ]
  const admitted = faces
    .map((face) => {
      const polygon = intersectConvex(face.polygon, pixel)

      return {
        ...face,
        polygon,
        planes: face.polygon.map((a, i): Plane => {
          const b = face.polygon[(i + 1) % face.polygon.length]

          return [
            a[1] - b[1],
            b[0] - a[0],
            (b[1] - a[1]) * a[0] - (b[0] - a[0]) * a[1]
          ]
        }),
        near: Math.min(...polygon.map((p) => valueAt(face.depth, p)))
      }
    })
    .filter((face) => polygonArea(face.polygon) > 0)
    .sort((a, b) => a.near - b.near || a.id - b.id)
  // A whole-footprint foreground proof is stronger than a source-vertex depth
  // range. It removes only sources with zero possible visible area in this pixel.
  const prepared = admitted.filter(
    (face) =>
      !admitted.some((cover) => {
        if (face.id === cover.id) {
          return false
        }

        const difference: Plane = [
          face.depth[0] - cover.depth[0],
          face.depth[1] - cover.depth[1],
          face.depth[2] - cover.depth[2]
        ]
        const coplanar = difference.every((v) => v === 0)

        if (coplanar && cover.id > face.id) {
          return false
        }

        const planes = coplanar ? cover.planes : [...cover.planes, difference]

        return planes.every((plane) =>
          face.polygon.every((point) => valueAt(plane, point) >= 0)
        )
      })
  )

  if (!Number.isInteger(baseLimit) || baseLimit < 0 || baseLimit > 32) {
    throw new Error('Invalid base partition size')
  }

  // Favor broad projected spans near the front. Sorting by area alone can
  // leave a long foreground face to be split by hundreds of smaller masks.
  // Near rank is deterministic and independent of the camera's depth units.
  const baseline = prepared
    .map((face, rank) => ({
      face,
      priority: Math.sqrt(polygonArea(face.polygon)) / (rank + 1)
    }))
    .sort((a, b) => b.priority - a.priority || a.face.id - b.face.id)
    .slice(0, baseLimit)
    .map(({ face }) => face)
  const baseIds = new Set(baseline.map((face) => face.id))
  const color = [0, 0, 0]
  let coverage = 0,
    maximumPieces = 0,
    maximumWork = 0,
    planeTests = 0,
    totalWork = 0
  let partitionError = 0
  let partitionViolation: unknown = null
  const jobs: {
    id: number
    color: readonly number[]
    work: number
    sourceArea: number
    area: number
  }[] = []

  function visible(
    face: (typeof prepared)[number],
    occluders: typeof prepared,
    consume: (polygon: PixelPoint[], constraints: Plane[]) => void
  ) {
    const covers = occluders
      .flatMap((cover) => {
        if (cover.id === face.id) {
          return []
        }

        const difference: Plane = [
          face.depth[0] - cover.depth[0],
          face.depth[1] - cover.depth[1],
          face.depth[2] - cover.depth[2]
        ]
        const coplanar = difference.every((v) => v === 0)

        if (coplanar && cover.id > face.id) {
          return []
        }

        const planes = coplanar ? cover.planes : [...cover.planes, difference]
        let overlap = face.polygon

        for (const plane of planes) {
          planeTests++
          overlap = clipPlane(overlap, plane)
          if (overlap.length < 3) {
            break
          }
        }

        const area = polygonArea(overlap)

        return area > 0 ? [{ id: cover.id, planes, area }] : []
      })
      .sort((a, b) => b.area - a.area || a.id - b.id)
    const stack = [
      {
        polygon: face.polygon,
        next: 0,
        constraints: [...pixelPlanes, ...face.planes]
      }
    ]
    let area = 0,
      work = 0

    while (stack.length) {
      maximumPieces = Math.max(maximumPieces, stack.length)
      if (stack.length > 64 || ++work > 4096) {
        throw new Error('Source visibility exceeds bounded workspace or work')
      }

      const pending = stack.pop()

      if (!pending) {
        throw new Error('Source visibility lost its pending region')
      }

      let remainder = pending.polygon
      let constraints = pending.constraints

      for (let i = pending.next; i < covers.length; i++) {
        const { planes } = covers[i]
        let separate = false,
          inside = true

        for (const plane of planes) {
          planeTests++
          const values = remainder.map((p) => valueAt(plane, p))

          if (Math.max(...values) <= 0) {
            separate = true
            break
          }

          if (Math.min(...values) < 0) {
            inside = false
          }
        }

        if (separate) {
          continue
        }

        if (inside) {
          remainder = []
          break
        }

        let overlap = remainder

        for (const plane of planes) {
          overlap = clipPlane(overlap, plane)
        }

        if (!(polygonArea(overlap) > 0)) {
          continue
        }

        // Only intersecting masks partition the source. Disjoint masks retain
        // the original polygon rather than recursively splitting empty space.
        for (const plane of planes) {
          const outside = clipPlane(
            remainder,
            plane.map((v) => -v)
          )

          if (polygonArea(outside) > 0) {
            stack.push({
              polygon: outside,
              next: i + 1,
              constraints: [...constraints, [-plane[0], -plane[1], -plane[2]]]
            })
          }

          remainder = clipPlane(remainder, plane)
          constraints = [...constraints, plane]
          if (remainder.length < 3) {
            break
          }
        }

        remainder = []
        break
      }

      const remainingArea = polygonArea(remainder)

      area += remainingArea
      if (remainingArea > 0) {
        consume(remainder, constraints)
      }
    }

    maximumWork = Math.max(maximumWork, work)
    jobs.push({
      id: face.id,
      color: face.color,
      work,
      sourceArea: polygonArea(face.polygon),
      area
    })
    totalWork += work
  }

  const baseRegions: {
    polygon: PixelPoint[]
    color: readonly number[]
    covered: number
    constraints: Plane[]
  }[] = []

  for (const face of baseline) {
    visible(face, baseline, (polygon, constraints) =>
      baseRegions.push({ polygon, color: face.color, covered: 1, constraints })
    )
  }

  const maximumDepth = Math.max(
    0,
    ...prepared.flatMap((face) =>
      face.polygon.map((point) => valueAt(face.depth, point))
    )
  )
  const clear = {
    id: -1,
    polygon: pixel,
    planes: [],
    near: maximumDepth + Math.max(1, Math.abs(maximumDepth)),
    depth: [0, 0, maximumDepth + Math.max(1, Math.abs(maximumDepth))] as Plane,
    color: background as Plane
  }

  visible(clear, baseline, (polygon, constraints) =>
    baseRegions.push({ polygon, color: background, covered: 0, constraints })
  )
  const baseArea = baseRegions.reduce(
    (sum, region) => sum + polygonArea(region.polygon),
    0
  )

  if (Math.abs(baseArea - 1) > 1e-8 || baseRegions.length > 256) {
    throw new Error('Invalid base visibility partition')
  }

  for (const region of baseRegions) {
    const area = polygonArea(region.polygon)

    coverage += area * region.covered
    for (let channel = 0; channel < 3; channel++) {
      color[channel] += area * region.color[channel]
    }
  }

  const baseColor = [...color]

  for (const face of prepared) {
    if (baseIds.has(face.id)) {
      continue
    }

    visible(face, prepared, (piece) => {
      let partitionArea = 0
      const intersections: { polygon: PixelPoint[]; area: number }[] = []

      for (const region of baseRegions) {
        let overlap = piece

        for (const plane of region.constraints) {
          overlap = clipPlane(overlap, plane)
        }

        const area = polygonArea(overlap)

        if (area > 0) {
          intersections.push({ polygon: region.polygon, area })
        }

        partitionArea += area
        coverage += area * (1 - region.covered)
        for (let channel = 0; channel < 3; channel++) {
          color[channel] += area * (face.color[channel] - region.color[channel])
        }
      }

      const error = Math.abs(partitionArea - polygonArea(piece))

      if (error > partitionError) {
        partitionError = error
        partitionViolation = {
          id: face.id,
          piece,
          area: polygonArea(piece),
          partitionArea,
          intersections: intersections.slice(0, 5)
        }
      }
    })
  }

  const perSourceWork = new Map<number, number>()

  for (const job of jobs) {
    perSourceWork.set(job.id, (perSourceWork.get(job.id) ?? 0) + job.work)
  }

  maximumWork = Math.max(0, ...perSourceWork.values())

  return {
    color,
    coverage,
    maximumPieces,
    maximumWork,
    planeTests,
    totalWork,
    baseArea,
    partitionError,
    partitionViolation,
    baseColor,
    baseline: baseline.map((face) => face.id),
    baseRegions: baseRegions.length,
    jobs
  }
}

import {
  polygonArea,
  type ProjectedFace
} from './general-coverage-reference.js'
import { clipPlane } from './visible-coverage.js'
import type { PixelPoint } from './coverage-oracle.js'

type Plane = readonly [number, number, number]
interface Region {
  polygon: PixelPoint[]
  candidates: number[]
  chosen: number
  edge: number
  cover: number
  coverEdge: number
}

const edgePlane = (a: PixelPoint, b: PixelPoint): Plane => [
  a[1] - b[1],
  b[0] - a[0],
  a[0] * b[1] - a[1] * b[0]
]

const value = (plane: Plane, point: PixelPoint) =>
  plane[0] * point[0] + plane[1] * point[1] + plane[2]

/** Disjoint pixel regions with retained half-plane proofs; no source displacement. */
export function resolveRegions(
  faces: readonly ProjectedFace[],
  x: number,
  y: number,
  background: readonly number[],
  maximumColorError?: number
) {
  if (
    maximumColorError !== undefined &&
    (!Number.isFinite(maximumColorError) || maximumColorError < 0)
  ) {
    throw new Error('Color error budget must be finite and nonnegative')
  }

  const errorBudget = maximumColorError ?? 0
  const bounded = maximumColorError !== undefined

  faces = [...faces].sort((a, b) => a.id - b.id)

  const initial = {
    candidates: faces.map((_, i) => i),
    chosen: -1,
    edge: 0,
    cover: -1,
    coverEdge: 0
  }
  const stack: Region[] = [
    {
      ...initial,
      polygon: [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1]
      ]
    }
  ]
  const planes = faces.map((face) =>
    face.polygon.map((p, i) =>
      edgePlane(p, face.polygon[(i + 1) % face.polygon.length])
    )
  )
  const color = [0, 0, 0]
  const errorBounds = [0, 0, 0]
  let approximatedRegions = 0
  let area = 0,
    regions = 0,
    splits = 0,
    planeTests = 0,
    maximumStack = stack.length

  const estimates = new WeakMap<Region, { bound: number[]; shade: number[] }>()

  const estimate = (region: Region) => {
    const cached = estimates.get(region)

    if (cached) {
      return cached
    }

    const covered =
      region.chosen >= 0 && region.edge === planes[region.chosen].length
    const low = covered ? [Infinity, Infinity, Infinity] : [...background]
    const high = covered ? [-Infinity, -Infinity, -Infinity] : [...background]

    for (const id of region.candidates) {
      for (let channel = 0; channel < 3; channel++) {
        low[channel] = Math.min(low[channel], faces[id].color[channel])
        high[channel] = Math.max(high[channel], faces[id].color[channel])
      }
    }

    const weight = polygonArea(region.polygon)
    const result = {
      bound: high.map(
        (value, channel) => ((value - low[channel]) * weight) / 2
      ),
      shade: high.map((value, channel) => (value + low[channel]) / 2)
    }

    estimates.set(region, result)

    return result
  }

  const pendingError = bounded ? [...estimate(stack[0]).bound] : [0, 0, 0]

  const enqueue = (region: Region) => {
    stack.push(region)
    if (bounded) {
      estimate(region).bound.forEach((value, channel) => {
        pendingError[channel] += value
      })
    }

    maximumStack = Math.max(maximumStack, stack.length)
    if (stack.length > 4096) {
      throw new Error('Region workspace exceeded')
    }
  }

  const interval = (plane: Plane, points: readonly PixelPoint[]) => {
    planeTests += points.length
    const values = points.map((point) => value(plane, point))

    return [Math.min(...values), Math.max(...values)]
  }

  const split = (
    region: Region,
    plane: Plane,
    positive: Region,
    negative: Region
  ) => {
    splits++
    for (const [sign, child] of [
      [1, positive],
      [-1, negative]
    ] as const) {
      const polygon = clipPlane(
        region.polygon,
        plane.map((v) => v * sign)
      )

      if (polygonArea(polygon) > 0) {
        enqueue({ ...child, polygon })
      }
    }
  }

  const finish = (region: Region, shade: readonly number[]) => {
    const weight = polygonArea(region.polygon)

    area += weight
    for (let channel = 0; channel < 3; channel++) {
      color[channel] += weight * shade[channel]
    }
  }

  while (stack.length) {
    if (bounded && pendingError.every((value) => value <= errorBudget)) {
      for (const pending of stack) {
        finish(pending, estimate(pending).shade)
      }

      pendingError.forEach((value, channel) => {
        errorBounds[channel] = Math.max(0, value)
      })
      approximatedRegions += stack.length
      break
    }

    if (++regions > 100000) {
      throw new Error('Region work limit exceeded')
    }

    let next = stack.length - 1

    if (bounded && errorBudget > 0) {
      let largest = -Infinity

      for (let i = 0; i < stack.length; i++) {
        const bound = Math.max(...estimate(stack[i]).bound)

        if (bound > largest) {
          largest = bound
          next = i
        }
      }
    }

    let region = stack.splice(next, 1)[0]

    if (!region) {
      throw new Error('Missing region work item')
    }

    if (bounded) {
      estimate(region).bound.forEach((value, channel) => {
        pendingError[channel] -= value
      })
    }

    if (region.chosen < 0) {
      const active = region.candidates.filter(
        (id) =>
          !planes[id].some((plane) => interval(plane, region.polygon)[1] <= 0)
      )

      if (!active.length) {
        finish(region, background)
        continue
      }

      const center: PixelPoint = [
        region.polygon.reduce((sum, p) => sum + p[0], 0) /
          region.polygon.length,
        region.polygon.reduce((sum, p) => sum + p[1], 0) / region.polygon.length
      ]
      let chosen = active[0],
        nearest = Infinity,
        contains = false

      for (const id of active) {
        const inside = planes[id].every((plane) => value(plane, center) >= 0)
        const z = value(faces[id].depth, center)

        if (
          (inside && !contains) ||
          (inside === contains &&
            (z < nearest || (z === nearest && faces[id].id < faces[chosen].id)))
        ) {
          chosen = id
          nearest = z
          contains = inside
        }
      }

      region = {
        ...region,
        candidates: active,
        chosen,
        edge: 0,
        cover: -1,
        coverEdge: 0
      }
    }

    const chosen = region.chosen
    let divided = false

    for (let edge = region.edge; edge < planes[chosen].length; edge++) {
      const plane = planes[chosen][edge]

      if (interval(plane, region.polygon)[0] < 0) {
        split(
          region,
          plane,
          { ...region, edge: edge + 1 },
          {
            ...region,
            candidates: region.candidates.filter((id) => id !== chosen),
            chosen: -1,
            edge: 0,
            cover: -1,
            coverEdge: 0
          }
        )
        divided = true
        break
      }
    }

    if (divided) {
      continue
    }

    region = { ...region, edge: planes[chosen].length }
    const overlapRanges = new Map<number, number[] | null>()
    const frontAreas = new Map<number, number>()
    const currentRegion = region

    const overlapRangeFor = (other: number) => {
      if (overlapRanges.has(other)) {
        return overlapRanges.get(other) ?? null
      }

      const difference = faces[chosen].depth.map(
        (value, channel) => value - faces[other].depth[channel]
      ) as unknown as Plane
      const start = currentRegion.cover === other ? currentRegion.coverEdge : 0
      let overlap = [...currentRegion.polygon]

      for (
        let edge = start;
        edge < planes[other].length && overlap.length > 2;
        edge++
      ) {
        planeTests += overlap.length * 2
        overlap = clipPlane(overlap, planes[other][edge])
      }

      const range =
        overlap.length > 2 && polygonArea(overlap) > 0
          ? interval(difference, overlap)
          : null

      if (range && range[1] > 0) {
        planeTests += overlap.length * 2
        frontAreas.set(other, polygonArea(clipPlane(overlap, difference)))
      } else {
        frontAreas.set(other, 0)
      }

      overlapRanges.set(other, range)

      return range
    }

    if (bounded) {
      // Reuse geometric rejection before forming a possible-color range. A face
      // behind the already covering source cannot contribute any visible color.
      const sourceDepth = faces[chosen].depth
      const currentPolygon = region.polygon

      region = {
        ...region,
        candidates: region.candidates.filter((id) => {
          if (id === chosen) {
            return true
          }

          if (
            planes[id].some((plane) => interval(plane, currentPolygon)[1] <= 0)
          ) {
            return false
          }

          const difference = sourceDepth.map(
            (value, channel) => value - faces[id].depth[channel]
          ) as unknown as Plane
          const range = interval(difference, currentPolygon)

          if (
            range[1] <= 0 &&
            (range[0] !== 0 ||
              range[1] !== 0 ||
              faces[chosen].id < faces[id].id)
          ) {
            return false
          }

          const overlap = overlapRangeFor(id)

          return (
            overlap !== null &&
            !(
              overlap[1] <= 0 &&
              (overlap[0] !== 0 ||
                overlap[1] !== 0 ||
                faces[chosen].id < faces[id].id)
            )
          )
        })
      }
    }

    if (bounded) {
      const current = estimate(region)

      if (current.bound.every((value) => value === 0)) {
        finish(region, current.shade)
        continue
      }

      if (
        current.bound.every(
          (value, channel) => pendingError[channel] + value <= errorBudget
        )
      ) {
        enqueue(region)
        continue
      }
    }

    let remaining = region.candidates
    const competitors = remaining.filter((id) => id !== chosen)

    if (bounded && errorBudget === 0) {
      competitors.sort((a, b) => {
        if (a === region.cover) {
          return -1
        }

        if (b === region.cover) {
          return 1
        }

        return (
          (frontAreas.get(b) ?? 0) - (frontAreas.get(a) ?? 0) ||
          faces[a].id - faces[b].id
        )
      })
    } else if (region.cover >= 0 && competitors.includes(region.cover)) {
      competitors.splice(competitors.indexOf(region.cover), 1)
      competitors.unshift(region.cover)
    }

    for (const other of competitors) {
      const difference = faces[chosen].depth.map(
        (v, i) => v - faces[other].depth[i]
      ) as unknown as Plane
      const [near, far] = interval(difference, region.polygon)
      const tied = near === 0 && far === 0

      if (far <= 0 && (!tied || faces[chosen].id < faces[other].id)) {
        remaining = remaining.filter((id) => id !== other)
        continue
      }

      const start = region.cover === other ? region.coverEdge : 0
      const overlapRange = overlapRangeFor(other)

      if (
        !overlapRange ||
        (overlapRange[1] <= 0 &&
          (overlapRange[0] !== 0 ||
            overlapRange[1] !== 0 ||
            faces[chosen].id < faces[other].id))
      ) {
        remaining = remaining.filter((id) => id !== other)
        continue
      }

      for (let edge = start; edge < planes[other].length; edge++) {
        const plane = planes[other][edge]

        if (interval(plane, region.polygon)[0] < 0) {
          split(
            region,
            plane,
            {
              ...region,
              candidates: remaining,
              cover: other,
              coverEdge: edge + 1
            },
            {
              ...region,
              candidates: remaining.filter((id) => id !== other),
              cover: -1,
              coverEdge: 0
            }
          )
          divided = true
          break
        }
      }

      if (divided) {
        break
      }

      const front = {
        ...region,
        candidates: remaining.filter((id) => id !== chosen),
        chosen: other,
        edge: planes[other].length,
        cover: -1,
        coverEdge: 0
      }
      const back = {
        ...region,
        candidates: remaining.filter((id) => id !== other),
        cover: -1,
        coverEdge: 0
      }

      if (near >= 0) {
        enqueue(front)
      } else {
        split(region, difference, front, back)
      }

      divided = true
      break
    }

    if (!divided) {
      finish(region, faces[chosen].color)
    }
  }

  if (Math.abs(area - 1) > 1e-9) {
    throw new Error('Pixel regions do not conserve source area: ' + area)
  }

  return {
    color,
    area,
    regions,
    splits,
    planeTests,
    maximumStack,
    errorBounds,
    approximatedRegions
  }
}

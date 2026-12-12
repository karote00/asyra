import type { ProjectedFace } from './general-coverage-reference.js'
import { intersectConvex, type PixelPoint } from './coverage-oracle.js'

type Point = [number, number]
type Span = [number, number]
interface Boundary {
  a: PixelPoint
  b: PixelPoint
  span: Span
  pair?: [number, number]
  closing?: boolean
}
interface Interval {
  low: number
  high: number
  face: number
}

const cross = (a: PixelPoint, b: PixelPoint) => a[0] * b[1] - a[1] * b[0]

const delta = (a: PixelPoint, b: PixelPoint): Point => [
  a[0] - b[0],
  a[1] - b[1]
]

const value = (plane: readonly number[], p: PixelPoint) =>
  plane[0] * p[0] + plane[1] * p[1] + plane[2]

const pixel: Point[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1]
]

function clip(
  boundary: Boundary,
  polygon: readonly PixelPoint[],
  side = 0
): Span | null {
  let [low, high] = boundary.span
  const direction = delta(boundary.b, boundary.a)

  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i],
      q = polygon[(i + 1) % polygon.length],
      edge = delta(q, p)
    const a = cross(edge, delta(boundary.a, p)),
      b = cross(edge, delta(boundary.b, p))

    if (
      a === 0 &&
      b === 0 &&
      side * (edge[0] * direction[0] + edge[1] * direction[1]) < 0
    ) {
      return null
    }

    if (a < 0 && b < 0) {
      return null
    }

    if (a < 0 !== b < 0) {
      const t = a / (a - b)

      if (a < 0) {
        low = Math.max(low, t)
      } else {
        high = Math.min(high, t)
      }
    }

    if (high <= low) {
      return null
    }
  }

  return [low, high]
}

/** Boundary-local lower envelopes; no global event arrangement or sample grid. */
export function resolveEnvelope(
  input: readonly ProjectedFace[],
  x: number,
  y: number,
  background: readonly number[],
  divisions: 1 | 2 = 2
) {
  const projected = input
    .map((face) => ({
      ...face,
      polygon: face.polygon.map((p): Point => [p[0] - x, p[1] - y]),
      depth: [
        face.depth[0],
        face.depth[1],
        face.depth[2] + face.depth[0] * x + face.depth[1] * y
      ] as const
    }))
    .sort((a, b) => a.id - b.id)
  let admissionTests = 0
  const faces = projected.filter((face) => {
    const polygon = intersectConvex(face.polygon, pixel)

    if (polygon.length < 3) {
      return false
    }

    return !projected.some((candidate) => {
      if (candidate.id === face.id) {
        return false
      }

      admissionTests++
      const covered = polygon.every((p) =>
        candidate.polygon.every(
          (a, edge) =>
            cross(delta(candidate.polygon[(edge + 1) % 3], a), delta(p, a)) >= 0
        )
      )

      if (!covered) {
        return false
      }

      const difference = candidate.depth.map((v, i) => v - face.depth[i])
      const depths = polygon.map((p) => value(difference, p))

      return (
        depths.every((z) => z < 0) ||
        (difference.every((v) => v === 0) && candidate.id < face.id)
      )
    })
  })
  const colorKeys = faces.map((face) => face.color.join(','))
  const counts = new Map<string, number>()

  for (const key of colorKeys) {
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  let dominant = colorKeys[0]

  for (const key of colorKeys) {
    if ((counts.get(key) ?? 0) > (counts.get(dominant) ?? 0)) {
      dominant = key
    }
  }

  const order = faces
    .map((_, i) => i)
    .sort(
      (a, b) =>
        Number(colorKeys[a] === dominant) - Number(colorKeys[b] === dominant) ||
        faces[a].id - faces[b].id
    )
  const boundaries: Boundary[] = pixel.map((a, i) => ({
    a,
    b: pixel[(i + 1) % 4],
    span: [0, 1],
    closing: true
  }))
  const originalEdges = new Map<
    string,
    { face: number; a: PixelPoint; b: PixelPoint; za: number; zb: number }[]
  >()
  let certificateTests = 0

  const hidden = (boundary: Boundary, owners: readonly number[]) => {
    const endpoints = boundary.span.map((t): Point => [
      boundary.a[0] + t * (boundary.b[0] - boundary.a[0]),
      boundary.a[1] + t * (boundary.b[1] - boundary.a[1])
    ])
    const minimum = endpoints.map((p) =>
      Math.min(...owners.map((index) => value(faces[index].depth, p)))
    )

    return faces.some((face) => {
      certificateTests++
      const left = clip(boundary, face.polygon, 1),
        right = clip(boundary, face.polygon, -1)

      return (
        left &&
        right &&
        left[0] === boundary.span[0] &&
        left[1] === boundary.span[1] &&
        right[0] === boundary.span[0] &&
        right[1] === boundary.span[1] &&
        endpoints.every((p, i) => value(face.depth, p) < minimum[i])
      )
    })
  }

  for (let index = 0; index < faces.length; index++) {
    const face = faces[index]

    for (let i = 0; i < face.polygon.length; i++) {
      const a = face.polygon[i],
        b = face.polygon[(i + 1) % face.polygon.length]

      if (
        (a[0] === b[0] && (a[0] === 0 || a[0] === 1)) ||
        (a[1] === b[1] && (a[1] === 0 || a[1] === 1))
      ) {
        continue
      }

      const key = (
        a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1])
          ? [...a, ...b]
          : [...b, ...a]
      ).join(',')

      const entries = originalEdges.get(key) ?? []

      entries.push({
        face: index,
        a,
        b,
        za: face.vertexDepth?.[i] ?? value(face.depth, a),
        zb: face.vertexDepth?.[(i + 1) % 3] ?? value(face.depth, b)
      })
      originalEdges.set(key, entries)
    }
  }

  for (const entries of originalEdges.values()) {
    const first = entries[0]

    if (entries.length === 2) {
      const second = entries[1],
        left = faces[first.face],
        right = faces[second.face]
      const za = first.za,
        zb = first.zb
      const continuous =
        first.a.every((v, i) => v === second.b[i]) &&
        first.b.every((v, i) => v === second.a[i]) &&
        left.color.every((v, i) => v === right.color[i]) &&
        za === second.zb &&
        zb === second.za
      const coincident =
        continuous &&
        faces.some(
          (face) =>
            face.color.some((v, i) => v !== left.color[i]) &&
            value(face.depth, first.a) === za &&
            value(face.depth, first.b) === zb
        )

      if (continuous && !coincident) {
        continue
      }
    }

    const boundary: Boundary = { a: first.a, b: first.b, span: [0, 1] }
    const span = clip(boundary, pixel)

    if (
      span &&
      !hidden(
        { ...boundary, span },
        entries.map((entry) => entry.face)
      )
    ) {
      boundaries.push({ ...boundary, span })
    }
  }

  for (let i = 0; i < faces.length; i++) {
    for (let j = 0; j < i; j++) {
      if (faces[i].color.every((v, k) => v === faces[j].color[k])) {
        continue
      }

      const difference = faces[i].depth.map((v, k) => v - faces[j].depth[k])
      const cornerDepths = pixel.map((p) => value(difference, p))

      if (
        (difference[0] === 0 && difference[1] === 0) ||
        Math.min(...cornerDepths) > 0 ||
        Math.max(...cornerDepths) < 0
      ) {
        continue
      }

      const horizontal = Math.abs(difference[0]) < Math.abs(difference[1])
      const a: Point = horizontal
        ? [0, -difference[2] / difference[1]]
        : [-difference[2] / difference[0], 0]
      const b: Point = horizontal
        ? [1, -(difference[0] + difference[2]) / difference[1]]
        : [-(difference[1] + difference[2]) / difference[0], 1]
      let boundary: Boundary = { a, b, span: [0, 1], pair: [i, j] }

      for (const polygon of [pixel, faces[i].polygon, faces[j].polygon]) {
        const span = clip(boundary, polygon)

        if (!span) {
          boundary.span = [0, 0]
          break
        }

        boundary = { ...boundary, span }
      }

      if (boundary.span[1] > boundary.span[0] && !hidden(boundary, [i, j])) {
        boundaries.push(boundary)
      }
    }
  }

  let intervalTests = 0,
    maximumIntervals = 0
  const color = [...background]

  const interpolate = (boundary: Boundary, t: number): Point => [
    boundary.a[0] + t * (boundary.b[0] - boundary.a[0]),
    boundary.a[1] + t * (boundary.b[1] - boundary.a[1])
  ]

  for (
    let boundaryIndex = 0;
    boundaryIndex < boundaries.length;
    boundaryIndex++
  ) {
    const boundary = boundaries[boundaryIndex],
      direction = delta(boundary.b, boundary.a)
    const normal: Point = [-direction[1], direction[0]]
    const axis = Math.abs(direction[0]) >= Math.abs(direction[1]) ? 0 : 1

    if (direction[axis] === 0) {
      continue
    }

    let domains = [boundary.span]

    // Stable source-boundary ownership removes coincident intervals once.
    for (let j = 0; j < boundaryIndex && domains.length; j++) {
      const previous = boundaries[j]

      if (
        cross(direction, delta(previous.a, boundary.a)) !== 0 ||
        cross(direction, delta(previous.b, boundary.a)) !== 0
      ) {
        continue
      }

      const p = interpolate(previous, previous.span[0]),
        q = interpolate(previous, previous.span[1])
      const t0 = (p[axis] - boundary.a[axis]) / direction[axis],
        t1 = (q[axis] - boundary.a[axis]) / direction[axis]
      const low = Math.min(t0, t1),
        high = Math.max(t0, t1)

      domains = domains.flatMap(([a, b]): Span[] => {
        if (b <= low || a >= high) {
          return [[a, b]]
        }

        return [
          ...(a < low ? [[a, low] as Span] : []),
          ...(b > high ? [[high, b] as Span] : [])
        ]
      })
    }

    if (!domains.length) {
      continue
    }

    const integral = [0, 0, 0]

    for (let division = 0; division < divisions; division++) {
      const low =
        boundary.span[0] +
        ((boundary.span[1] - boundary.span[0]) * division) / divisions
      const high =
        boundary.span[0] +
        ((boundary.span[1] - boundary.span[0]) * (division + 1)) / divisions
      const divided = domains
        .map(([a, b]): Span => [Math.max(low, a), Math.min(high, b)])
        .filter(([a, b]) => b > a)

      for (const side of [1, -1]) {
        let envelope: Interval[] = divided.map(([low, high]) => ({
          low,
          high,
          face: -1
        }))

        if (!(boundary.closing && side < 0)) {
          for (const i of order) {
            const span = clip(boundary, faces[i].polygon, side)
            const terminal = colorKeys[i] === dominant

            if (!span) {
              continue
            }

            const next: Interval[] = []

            const append = (low: number, high: number, face: number) => {
              if (high <= low) {
                return
              }

              const previous = next.at(-1)

              if (
                previous &&
                previous.high === low &&
                (previous.face === face ||
                  (terminal &&
                    previous.face >= 0 &&
                    face >= 0 &&
                    colorKeys[previous.face] === dominant &&
                    colorKeys[face] === dominant))
              ) {
                previous.high = high
              } else {
                next.push({ low, high, face })
              }
            }

            for (const part of envelope) {
              intervalTests++
              const low = Math.max(part.low, span[0]),
                high = Math.min(part.high, span[1])

              if (high <= low) {
                append(part.low, part.high, part.face)
                continue
              }

              append(part.low, low, part.face)
              if (part.face < 0) {
                append(low, high, i)
              } else if (terminal && colorKeys[part.face] === dominant) {
                append(low, high, part.face)
              } else {
                const difference = faces[i].depth.map(
                  (v, k) => v - faces[part.face].depth[k]
                )
                const pair = boundary.pair
                const onBoundary = pair?.includes(i) && pair.includes(part.face)
                const start = onBoundary ? 0 : value(difference, boundary.a)
                const slope = onBoundary
                  ? 0
                  : difference[0] * direction[0] + difference[1] * direction[1]
                const derivative =
                  side * (difference[0] * normal[0] + difference[1] * normal[1])

                const choose = (t: number) => {
                  const z = start + slope * t

                  return z < 0 ||
                    (z === 0 &&
                      (derivative < 0 ||
                        (derivative === 0 &&
                          faces[i].id < faces[part.face].id)))
                    ? i
                    : part.face
                }

                const crossing = -start / slope

                if (crossing > low && crossing < high) {
                  append(low, crossing, choose((low + crossing) / 2))
                  append(crossing, high, choose((crossing + high) / 2))
                } else {
                  append(low, high, choose((low + high) / 2))
                }
              }

              append(high, part.high, part.face)
            }

            envelope = next
            maximumIntervals = Math.max(maximumIntervals, envelope.length)
          }
        }

        for (const part of envelope) {
          const shade = part.face < 0 ? background : faces[part.face].color

          for (let k = 0; k < 3; k++) {
            integral[k] += side * (part.high - part.low) * shade[k]
          }
        }
      }
    }

    const weight = cross(boundary.a, boundary.b) * 0.5

    for (let k = 0; k < 3; k++) {
      color[k] += weight * integral[k]
    }
  }

  return {
    color,
    boundaries: boundaries.length,
    intervalTests,
    certificateTests,
    admissionTests,
    retainedSources: faces.length,
    maximumIntervals
  }
}

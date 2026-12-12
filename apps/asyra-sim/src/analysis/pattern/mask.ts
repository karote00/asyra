import { hasExactOwnKeys, isPlainRecord } from '../../domain/records'
import { inRange } from '../lithography/model'

export interface Point {
  x: number
  y: number
}
export type Aperture =
  | ({ kind: 'rectangle'; width: number; height: number } & Point)
  | ({ kind: 'circle'; radius: number } & Point)
  | { kind: 'polygon'; vertices: Point[] }

export const field = { width: 8, height: 4 } as const

export type Resolution = 64 | 128 | 256

export function grid(columns: Resolution) {
  if (![64, 128, 256].includes(columns)) {
    throw Error('Unsupported mask resolution')
  }

  const rows = columns / 2

  return { columns, rows, pitch: field.width / columns, size: columns * rows }
}

export type Grid = ReturnType<typeof grid>

export function insideField(x: number, y: number) {
  return Math.abs(x) < field.width / 2 && Math.abs(y) < field.height / 2
}

function turn(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function overlap(a: number, b: number, c: number, d: number) {
  return Math.min(a, b) <= Math.max(c, d) && Math.min(c, d) <= Math.max(a, b)
}

function simple(vertices: Point[], pitch: number) {
  const n = vertices.length

  if (n < 3 || n > 64) {
    return false
  }

  for (const v of vertices) {
    if (
      !hasExactOwnKeys(v, ['x', 'y']) ||
      !Number.isFinite(v.x) ||
      !Number.isFinite(v.y) ||
      !insideField(v.x, v.y)
    ) {
      return false
    }
  }

  let area = 0

  for (let i = 0; i < n; i++) {
    const a = vertices[i],
      b = vertices[(i + 1) % n]

    if (
      Math.hypot(a.x - b.x, a.y - b.y) < pitch ||
      turn(a, b, vertices[(i + 2) % n]) === 0
    ) {
      return false
    }

    area += a.x * b.y - b.x * a.y

    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) {
        continue
      }

      const c = vertices[j],
        d = vertices[(j + 1) % n]

      if (
        overlap(a.x, b.x, c.x, d.x) &&
        overlap(a.y, b.y, c.y, d.y) &&
        turn(a, b, c) * turn(a, b, d) <= 0 &&
        turn(c, d, a) * turn(c, d, b) <= 0
      ) {
        return false
      }
    }
  }

  return Math.abs(area) >= 2 * pitch ** 2
}

// The admission test and rasterizer must agree even on oblique slivers.
// A scan line includes the left edge of each interval and excludes the right.
function rasterPolygon(vertices: Point[], pitch: number, mask?: Uint8Array) {
  const columns = field.width / pitch
  const rows = field.height / pitch

  if (!Number.isInteger(rows) || rows < 1 || rows > 128) {
    return false
  }

  let resolved = false

  const firstCenter = (x: number) => Math.ceil(x / pitch + columns / 2 - 0.5)

  for (let row = 0; row < rows; row++) {
    const y = (row + 0.5 - rows / 2) * pitch
    const crossings: number[] = []

    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const a = vertices[i],
        b = vertices[j]

      if (a.y > y !== b.y > y) {
        crossings.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y))
      }
    }

    crossings.sort((a, b) => a - b)
    for (let i = 0; i < crossings.length; i += 2) {
      const left = firstCenter(crossings[i])
      const right = firstCenter(crossings[i + 1])

      if (left < right) {
        if (!mask) {
          return true
        }

        resolved = true
        mask.fill(1, row * columns + left, row * columns + right)
      }
    }
  }

  return resolved
}

function validShape(
  shape: unknown,
  pitch: number,
  mask?: Uint8Array
): shape is Aperture {
  if (!isPlainRecord(shape)) {
    return false
  }

  if (shape.kind === 'polygon') {
    return (
      hasExactOwnKeys(shape, ['kind', 'vertices']) &&
      Array.isArray(shape.vertices) &&
      simple(shape.vertices, pitch) &&
      rasterPolygon(shape.vertices, pitch, mask)
    )
  }

  if (typeof shape.x !== 'number' || typeof shape.y !== 'number') {
    return false
  }

  if (shape.kind === 'circle') {
    return (
      hasExactOwnKeys(shape, ['kind', 'x', 'y', 'radius']) &&
      inRange(shape.radius, pitch, field.height / 2) &&
      insideField(
        Math.abs(shape.x) + shape.radius,
        Math.abs(shape.y) + shape.radius
      )
    )
  }

  return (
    shape.kind === 'rectangle' &&
    hasExactOwnKeys(shape, ['kind', 'x', 'y', 'width', 'height']) &&
    inRange(shape.width, 2 * pitch, field.width) &&
    inRange(shape.height, 2 * pitch, field.height) &&
    insideField(
      Math.abs(shape.x) + shape.width / 2,
      Math.abs(shape.y) + shape.height / 2
    )
  )
}

function resolveMask(
  shapes: unknown,
  pitch: number,
  mask?: Uint8Array
): shapes is Aperture[] {
  return (
    Array.isArray(shapes) &&
    shapes.length > 0 &&
    shapes.length <= 32 &&
    Array.from(shapes).every((s) => validShape(s, pitch, mask))
  )
}

export function validMask(
  shapes: unknown,
  pitch: number
): shapes is Aperture[] {
  return resolveMask(shapes, pitch)
}

function contains(
  shape: Exclude<Aperture, { kind: 'polygon' }>,
  x: number,
  y: number
) {
  if (shape.kind === 'circle') {
    return (x - shape.x) ** 2 + (y - shape.y) ** 2 <= shape.radius ** 2
  }

  return (
    Math.abs(x - shape.x) < shape.width / 2 &&
    Math.abs(y - shape.y) < shape.height / 2
  )
}

export function sampleMask(layout: Grid, shapes: Aperture[]) {
  const { pitch, columns, rows } = layout

  const values = new Uint8Array(layout.size)

  if (!resolveMask(shapes, pitch, values)) {
    throw Error('Invalid or unresolved mask geometry')
  }

  for (const shape of shapes) {
    if (shape.kind === 'polygon') {
      continue
    }

    let hits = 0

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        if (
          contains(
            shape,
            (x + 0.5 - columns / 2) * pitch,
            (y + 0.5 - rows / 2) * pitch
          )
        ) {
          values[y * columns + x] = 1
          hits++
        }
      }
    }

    if (!hits) {
      throw Error('Aperture is unresolved at this pitch')
    }
  }

  return values
}

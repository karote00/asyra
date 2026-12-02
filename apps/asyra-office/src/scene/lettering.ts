type Sample = [number, number, number]

/** Tessellate the half-coverage contour; counters and spaces remain bare wall. */
export function glyphTriangles(
  rgba: ArrayLike<number>,
  resolution: number,
  width: number,
  height: number
) {
  const positions: number[] = [],
    indices: number[] = []

  const sample = (x: number, y: number): Sample => [
    x,
    y,
    x < 0 || y < 0 || x >= resolution || y >= resolution
      ? 0
      : rgba[(y * resolution + x) * 4 + 3]
  ]

  const polygon = (points: Sample[]) => {
    if (points.length < 3) {
      return
    }

    const offset = positions.length / 3

    for (const [x, y] of points) {
      positions.push(x, y, 0)
    }

    for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]]
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

      if (Math.abs(area) > 1e-12) {
        indices.push(offset, offset + i + 1, offset + i)
      }
    }
  }

  const clip = (triangle: Sample[]) => {
    const output: Sample[] = []

    for (let i = 0; i < 3; i++) {
      const a = triangle[i],
        b = triangle[(i + 1) % 3]
      const insideA = a[2] >= 128,
        insideB = b[2] >= 128

      if (insideA) {
        output.push(a)
      }

      if (insideA !== insideB) {
        const t = (128 - a[2]) / (b[2] - a[2])

        output.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 128])
      }
    }

    polygon(output)
  }

  for (let y = -1; y < resolution; y++) {
    let runStart: number | undefined

    const flush = (end: number) => {
      if (runStart === undefined) {
        return
      }

      polygon([
        [runStart, y, 255],
        [end, y, 255],
        [end, y + 1, 255],
        [runStart, y + 1, 255]
      ])
      runStart = undefined
    }

    for (let x = -1; x < resolution; x++) {
      const a = sample(x, y),
        b = sample(x + 1, y),
        c = sample(x + 1, y + 1),
        d = sample(x, y + 1)

      if ([a, b, c, d].every((p) => p[2] >= 128)) {
        runStart ??= x
      } else {
        flush(x)
        if ([a, b, c, d].some((p) => p[2] >= 128)) {
          clip([a, b, c])
          clip([a, c, d])
        }
      }
    }

    flush(resolution)
  }

  if (!indices.length) {
    throw new Error('Lettering has no visible glyph coverage')
  }

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity

  for (const id of indices) {
    minX = Math.min(minX, positions[id * 3])
    maxX = Math.max(maxX, positions[id * 3])
    minY = Math.min(minY, positions[id * 3 + 1])
    maxY = Math.max(maxY, positions[id * 3 + 1])
  }

  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = ((positions[i] - minX) / (maxX - minX) - 0.5) * width
    positions[i + 1] =
      (0.5 - (positions[i + 1] - minY) / (maxY - minY)) * height
  }

  return { kind: 'triangles' as const, positions, indices }
}

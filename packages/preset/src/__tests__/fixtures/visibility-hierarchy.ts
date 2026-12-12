/** Test-only resident hierarchy; camera changes consume bounds without reprojection on CPU. */
export interface VisibilitySource {
  positions: ArrayLike<number>
  indices: ArrayLike<number>
  color: readonly number[]
}

export function packVisibilityTriangles(sources: readonly VisibilitySource[]) {
  const triangleCount = sources.reduce(
    (sum, source) => sum + source.indices.length / 3,
    0
  )

  if (
    !Number.isInteger(triangleCount) ||
    triangleCount < 1 ||
    triangleCount > 1000000
  ) {
    throw new Error('Visibility hierarchy triangle budget exceeded')
  }

  const triangles = new Float32Array(triangleCount * 12)
  const bounds = new Float32Array(triangleCount * 6)
  let triangle = 0

  for (const source of sources) {
    for (let index = 0; index < source.indices.length; index += 3, triangle++) {
      for (let corner = 0; corner < 3; corner++) {
        const vertex = source.indices[index + corner] * 3

        for (let axis = 0; axis < 3; axis++) {
          triangles[triangle * 12 + corner * 4 + axis] =
            source.positions[vertex + axis]
        }

        triangles[triangle * 12 + corner * 4 + 3] = source.color[corner]
      }

      for (let axis = 0; axis < 3; axis++) {
        const a = triangles[triangle * 12 + axis],
          b = triangles[triangle * 12 + axis + 4],
          c = triangles[triangle * 12 + axis + 8]

        bounds[triangle * 6 + axis] = Math.min(a, b, c)
        bounds[triangle * 6 + axis + 3] = Math.max(a, b, c)
      }
    }
  }

  return { triangles, bounds, triangleCount }
}

export function buildVisibilityHierarchy(sources: readonly VisibilitySource[]) {
  const { triangles, bounds, triangleCount } = packVisibilityTriangles(sources)
  const nodes = new Float32Array((triangleCount * 2 - 1) * 8)
  const ids = Array.from({ length: triangleCount }, (_, id) => id)
  let nodeCount = 0

  const build = (start: number, end: number): number => {
    const node = nodeCount++,
      offset = node * 8

    for (let axis = 0; axis < 3; axis++) {
      let low = Infinity,
        high = -Infinity

      for (let index = start; index < end; index++) {
        low = Math.min(low, bounds[ids[index] * 6 + axis])
        high = Math.max(high, bounds[ids[index] * 6 + axis + 3])
      }

      nodes[offset + axis] = low
      nodes[offset + axis + 4] = high
    }

    if (end - start === 1) {
      nodes[offset + 3] = -ids[start] - 1

      return node
    }

    let axis = 0

    for (let candidate = 1; candidate < 3; candidate++) {
      if (
        nodes[offset + candidate + 4] - nodes[offset + candidate] >
        nodes[offset + axis + 4] - nodes[offset + axis]
      ) {
        axis = candidate
      }
    }

    const ordered = ids
      .slice(start, end)
      .sort(
        (a, b) =>
          bounds[a * 6 + axis] +
            bounds[a * 6 + axis + 3] -
            (bounds[b * 6 + axis] + bounds[b * 6 + axis + 3]) || a - b
      )

    for (let i = 0; i < ordered.length; i++) {
      ids[start + i] = ordered[i]
    }

    const middle = start + Math.floor((end - start) / 2)

    nodes[offset + 3] = build(start, middle)
    nodes[offset + 7] = build(middle, end)

    return node
  }

  build(0, triangleCount)

  return { triangles, nodes, triangleCount, nodeCount }
}

/** Conservative cone test; it returns candidates, never an occlusion verdict. */
export function collectPixelCandidates(
  hierarchy: Pick<ReturnType<typeof buildVisibilityHierarchy>, 'nodes'>,
  matrix: readonly number[],
  width: number,
  height: number,
  x: number,
  y: number
) {
  const row = (axis: number) => [
    matrix[axis],
    matrix[axis + 4],
    matrix[axis + 8],
    matrix[axis + 12]
  ]

  const w = row(3),
    a = row(0),
    b = row(1),
    z = row(2)
  const left = (x / width) * 2 - 1,
    right = ((x + 1) / width) * 2 - 1,
    bottom = (y / height) * 2 - 1,
    top = ((y + 1) / height) * 2 - 1
  const planes = [
    a.map((v, i) => v - left * w[i]),
    a.map((v, i) => right * w[i] - v),
    b.map((v, i) => v - bottom * w[i]),
    b.map((v, i) => top * w[i] - v),
    z.map((v, i) => v + w[i]),
    z.map((v, i) => w[i] - v)
  ]
  const stack = [0],
    result: number[] = []

  while (stack.length) {
    const node = stack.pop() as number,
      offset = node * 8

    if (
      planes.some((plane) => {
        let upper = plane[3],
          magnitude = Math.abs(plane[3])

        for (let axis = 0; axis < 3; axis++) {
          const term =
            plane[axis] *
            hierarchy.nodes[offset + axis + (plane[axis] >= 0 ? 4 : 0)]

          upper += term
          magnitude += Math.abs(term)
        }

        return upper < -magnitude * 1e-6
      })
    ) {
      continue
    }

    const left = hierarchy.nodes[offset + 3]

    if (left < 0) {
      result.push(-left - 1)
    } else {
      stack.push(left, hierarchy.nodes[offset + 7])
    }
  }

  return result
}

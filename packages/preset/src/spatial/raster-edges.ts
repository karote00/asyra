import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

interface Point {
  a: number
  b: number
  t: number
  at: number
}

/** On low precision rasterizers both ends of a very long edge round together.
 * Split each face into strips on its original plane. Every shared edge uses
 * the same cut coordinates and interpolation direction, including seams. */
export function refineRasterEdges(source: BufferGeometry) {
  source.computeBoundingBox()
  const bounds = source.boundingBox

  if (!bounds) {
    return source
  }

  const size = bounds.getSize(new Vector3()).toArray()
  const length = Math.max(...size)
  const axis = size.indexOf(length)
  const cross = Math.max(size[(axis + 1) % 3], size[(axis + 2) % 3])
  // At subpixel width, bound the length over which endpoint rounding is
  // correlated. Cap the subdivisions independently of the authored units.
  // Every cut can add at most two triangles per face. Use a shared cut
  // count for the entire mesh so adjacent faces still meet at the same point.
  // Dense curved sections must not multiply their existing tessellation by 128.
  const faces = (source.index?.count ?? source.attributes.position.count) / 3
  const count = Math.min(
    64,
    1 + Math.floor(1536 / (2 * faces)),
    Math.ceil(length / (64 * cross))
  )

  if (!cross || count < 4) {
    return source
  }

  const start = bounds.min.getComponent(axis)
  // Stagger the interior cuts to avoid locking onto the fixed raster grid.
  const cuts = Array.from({ length: count - 1 }, (_, i) => {
    const phase = (((i + 1) * (Math.sqrt(5) - 1)) / 2) % 1

    return start + ((i + 1 + (phase - 0.5) / 2) / count) * length
  })
  const positions = source.attributes.position
  const attributes = Object.entries(source.attributes).map(
    ([name, attribute]) => ({
      name,
      attribute,
      data: [] as number[]
    })
  )

  const emit = ({ a, b, t }: Point) => {
    for (const { attribute, data } of attributes) {
      for (let k = 0; k < attribute.itemSize; k++) {
        const from = attribute.getComponent(a, k)

        data.push(from + (attribute.getComponent(b, k) - from) * t)
      }
    }
  }

  const vertex = (i: number) => {
    const a = source.index?.getX(i) ?? i

    return { a, b: a, t: 0, at: positions.getComponent(a, axis) }
  }

  const between = (from: Point, to: Point) => {
    const points: Point[] = []

    for (const at of cuts) {
      if (at > from.at && at < to.at) {
        points.push({
          a: from.a,
          b: to.a,
          t: (at - from.at) / (to.at - from.at),
          at
        })
      }
    }

    return points
  }

  const vertices = source.index?.count ?? positions.count

  for (let i = 0; i < vertices; i += 3) {
    const triangle = [vertex(i), vertex(i + 1), vertex(i + 2)]
    const [lo, mid, hi] = [...triangle].sort((a, b) => a.at - b.at)
    const forward = triangle[(triangle.indexOf(lo) + 1) % 3] === mid
    // Walk the two monotone boundaries, advancing one endpoint per triangle.
    const via = [...between(lo, mid), mid, ...between(mid, hi)]
    const direct = between(lo, hi)
    let left = lo,
      right = lo,
      l = 0,
      r = 0

    while (l < via.length || r < direct.length) {
      const advance =
        r === direct.length || (l < via.length && via[l].at <= direct[r].at)
      const next = advance ? via[l++] : direct[r++]

      if (left !== right) {
        emit(forward ? right : left)
        emit(forward ? left : right)
        emit(next)
      }

      if (advance) {
        left = next
      } else {
        right = next
      }
    }

    emit(forward ? right : left)
    emit(forward ? left : right)
    emit(hi)
  }

  const result = new BufferGeometry()

  for (const { name, attribute, data } of attributes) {
    result.setAttribute(
      name,
      new Float32BufferAttribute(data, attribute.itemSize)
    )
  }

  return result
}

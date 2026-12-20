// @vitest-environment node
import { expect, it } from 'vitest'
import furniture from '../../../../../assets/asyra-office/models/furniture/furniture-model-spec.json'
import { blenderUpholstery } from '../blender-upholstery'
import { requiredSpecValue } from '../specification'
import { catalogAsset } from '../catalog'
import { loungeRug } from '../lounge-accessories'
import { meshBounds } from '../../scene/room-furnishing-helpers'

// Scale the photographed pattern stations to the final five-view depth fit.
const chairRecipe = requiredSpecValue(
  furniture.modules.find((part) => part.moduleId === 'lounge-armchair'),
  'chair dimensions'
)

const fittedDepth = (patternY: number) =>
  (patternY * chairRecipe.size[1]) / 0.61

it('embeds the sofa seat undersides into the supporting base', () => {
  const parts = blenderUpholstery('two-seat-sofa')
  const base = meshBounds(parts.filter((part) => part.id === 'base'))
  const seats = parts.filter((part) => part.id.startsWith('seat-'))

  expect(seats).toHaveLength(2)
  for (const seat of seats) {
    expect(base[2][1] - meshBounds([seat])[2][0]).toBeGreaterThanOrEqual(0.01)
  }
})

it('raises the sofa arms towards the back instead of using constant-height rails', () => {
  for (const side of ['arm--1', 'arm-1']) {
    const mesh = requiredSpecValue(
      blenderUpholstery('two-seat-sofa').find((p) => p.id === side),
      side
    ).mesh
    const front: number[] = [],
      rear: number[] = []

    for (let i = 0; i < mesh.positions.length; i += 3) {
      const y = mesh.positions[i + 1],
        z = mesh.positions[i + 2]

      if (y < -0.2) {
        front.push(z)
      }

      if (y > 0.18) {
        rear.push(z)
      }
    }

    expect(Math.max(...rear) - Math.max(...front)).toBeGreaterThan(0.055)
  }
})

it('connects the orange chair arms and back into one continuous upholstered shell', () => {
  const parts = blenderUpholstery('lounge-armchair')
  const shell = requiredSpecValue(
    parts.find((p) => p.id === 'shell'),
    'shell'
  )

  expect(parts.some((p) => p.id === 'backrest')).toBe(false)
  expect(parts.some((p) => p.id === 'left-arm')).toBe(false)
  expect(parts.some((p) => p.id === 'seat-cushion')).toBe(true)
  const vertices = new Map<string, Set<string>>()

  for (let i = 0; i < shell.mesh.indices.length; i += 3) {
    const keys = shell.mesh.indices
      .slice(i, i + 3)
      .map((id) => shell.mesh.positions.slice(id * 3, id * 3 + 3).join(','))

    for (const key of keys) {
      if (!vertices.has(key)) {
        vertices.set(key, new Set())
      }

      for (const other of keys) {
        vertices.get(key)?.add(other)
      }
    }
  }

  const reached = new Set<string>()
  const pending = [requiredSpecValue(vertices.keys().next().value, 'vertex')]

  while (pending.length) {
    const key = pending.pop() as string

    if (reached.has(key)) {
      continue
    }

    reached.add(key)
    pending.push(...(vertices.get(key) ?? []))
  }

  expect(reached.size).toBe(vertices.size)
})

it('keeps the chair back convex across its width rather than recessed between raised rails', () => {
  const mesh = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((part) => part.id === 'shell'),
    'shell'
  ).mesh

  const rearAt = (x: number, z: number) => {
    const hits: number[] = []

    for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = mesh.indices
        .slice(i, i + 3)
        .map((id) => mesh.positions.slice(id * 3, id * 3 + 3))
      const det = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])

      if (Math.abs(det) < 1e-12) {
        continue
      }

      const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / det
      const v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / det

      if (u >= 0 && v >= 0 && u + v <= 1) {
        hits.push(a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))
      }
    }

    expect(hits.length).toBeGreaterThan(0)

    return Math.max(...hits)
  }

  // The side reference has a continuous reclining back, without a base ledge.
  expect(rearAt(0, 0.31)).toBeGreaterThan(rearAt(0, 0.21) - 0.01)

  for (const z of [0.25, 0.4, 0.55]) {
    const centre = rearAt(0, z)

    // Upper back is narrower than the lower shell in the source front/back views.
    const offsets =
      z > 0.5
        ? [-0.25, -0.23, 0.23, 0.25]
        : [-0.3, -0.28, -0.25, 0.25, 0.28, 0.3]

    for (const x of offsets) {
      expect(rearAt(x, z) - centre).toBeLessThan(0.005)
    }
  }
})

it('keeps coffee-table supports slender relative to its low circular top', () => {
  const legs = catalogAsset('round-coffee-table').filter((p) =>
    p.id.startsWith('leg-')
  )

  expect(legs).toHaveLength(3)
  for (const leg of legs) {
    const widths: number[] = []
    const mesh = leg.mesh

    for (let i = 0; i < mesh.indices.length; i += 3) {
      const ids = mesh.indices.slice(i, i + 3)

      for (let k = 0; k < 3; k++) {
        const a = mesh.positions.slice(ids[k] * 3, ids[k] * 3 + 3)
        const b = mesh.positions.slice(
          ids[(k + 1) % 3] * 3,
          ids[(k + 1) % 3] * 3 + 3
        )
        const t = (0.25 - a[2]) / (b[2] - a[2])

        if (t >= 0 && t <= 1) {
          widths.push(a[0] + t * (b[0] - a[0]))
        }
      }
    }

    expect(widths.length).toBeGreaterThan(12)
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.037)
  }
})

it('uses a cool grey-violet rug pile with a distinct darker bound edge', () => {
  const parts = loungeRug()
  const pile = requiredSpecValue(
    parts.find((p) => p.id === 'pile'),
    'pile'
  )
  const edge = requiredSpecValue(
    parts.find((p) => p.id === 'binding'),
    'binding'
  )
  const blue = pile.color & 255,
    red = pile.color >> 16

  expect(blue - red).toBeGreaterThan(12)
  expect(edge.color & 255).toBeLessThan(blue - 20)
})

it('prepares warm brown lounge tabletop albedo and near-black supports', async () => {
  const { composeOfficeSeating } = await import('../../scene/office-seating')
  let checked = false

  composeOfficeSeating({
    add: (id, _asset, parts) => {
      if (id !== 'lounge-coffee-table') {
        return
      }

      const top = requiredSpecValue(
        parts.find((p) => p.id === 'top'),
        'top'
      )
      const surface = requiredSpecValue(top.surface, 'wood')
      const pixel = (190 * 512 + 190) * 4

      expect(surface.albedo[pixel]).toBeLessThan(180)
      expect(surface.albedo[pixel] - surface.albedo[pixel + 2]).toBeGreaterThan(
        45
      )
      expect(
        parts
          .filter((p) => p.id.startsWith('leg-'))
          .every((p) => p.color >> 16 < 65)
      ).toBe(true)
      checked = true
    }
  })
  expect(checked).toBe(true)
})

it('rounds the arm crown across its thickness instead of retaining a flat slab', () => {
  const mesh = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((part) => part.id === 'shell'),
    'shell'
  ).mesh
  const segments: number[][][] = []

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const tri = mesh.indices
      .slice(i, i + 3)
      .map((id) => mesh.positions.slice(id * 3, id * 3 + 3))
    const points: number[][] = []

    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3]

      if ((a[1] + 0.18) * (b[1] + 0.18) >= 0) {
        continue
      }

      const t = (-0.18 - a[1]) / (b[1] - a[1])
      const point = [a[0] + t * (b[0] - a[0]), a[2] + t * (b[2] - a[2])]

      if (point[0] < -0.25 && point[1] > 0.38) {
        points.push(point)
      }
    }

    if (points.length === 2) {
      segments.push(points)
    }
  }

  const top = Math.max(
    ...segments.flatMap((segment) => segment.map((p) => p[1]))
  )

  const widthAt = (z: number) => {
    const xs = segments.flatMap(([a, b]) => {
      if ((a[1] - z) * (b[1] - z) > 0 || a[1] === b[1]) {
        return []
      }

      return [a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])]
    })

    expect(xs.length).toBeGreaterThanOrEqual(2)

    return Math.max(...xs) - Math.min(...xs)
  }

  // Rounded padded crown visible in FRONT and TOP; 713 mm full-width anchor.
  expect(top).toBeGreaterThan(0.39)
  expect(top).toBeLessThan(0.44)
  expect(widthAt(top - 0.003)).toBeLessThan(0.05)
  expect(widthAt(top - 0.02)).toBeGreaterThan(0.06)
})

it('follows the arm rise inferred from both projected side-view crowns', () => {
  const mesh = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((part) => part.id === 'shell'),
    'shell'
  ).mesh

  // The approved SIDE view is elevated: far and near crowns appear at different
  // screen heights. Their mean estimates the centre-plane rise. Do not mistake
  // the far crown for world height; FRONT/THREE-QUARTER provide the seat relation.
  for (const [pixelX, farY, nearY] of [
    [575, 165, 193],
    [630, 160, 187],
    [685, 146, 177],
    [740, 106, 149],
    [795, 51, 89],
    [850, 29, 42]
  ]) {
    const y = fittedDepth(-0.305 + ((pixelX - 494) * 0.61) / 419)
    const expected = ((453 - (farY + nearY) / 2) * 0.69) / 426
    const heights: number[] = []

    for (let i = 0; i < mesh.indices.length; i += 3) {
      const tri = mesh.indices
        .slice(i, i + 3)
        .map((id) => mesh.positions.slice(id * 3, id * 3 + 3))

      for (let j = 0; j < 3; j++) {
        const a = tri[j],
          b = tri[(j + 1) % 3]

        if ((a[1] - y) * (b[1] - y) >= 0) {
          continue
        }

        heights.push(a[2] + ((y - a[1]) / (b[1] - a[1])) * (b[2] - a[2]))
      }
    }

    expect(
      Math.abs(Math.max(...heights) - expected),
      `side column ${pixelX}`
    ).toBeLessThan(0.025)
  }
})

it('narrows the upper chair back to the front and back reference envelopes', () => {
  const mesh = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((p) => p.id === 'shell'),
    'shell'
  ).mesh

  // FRONT/BACK sheet spans differ through perspective; retain their combined
  // envelope plus 20 mm uncertainty instead of matching only the side outline.
  for (const [z, low, high] of [
    [0.5, 0.55, 0.64],
    [0.6, 0.49, 0.58],
    [0.65, 0.45, 0.54]
  ]) {
    const xs: number[] = []

    for (let i = 0; i < mesh.indices.length; i += 3) {
      const tri = mesh.indices
        .slice(i, i + 3)
        .map((id) => mesh.positions.slice(id * 3, id * 3 + 3))

      for (let j = 0; j < 3; j++) {
        const a = tri[j],
          b = tri[(j + 1) % 3]

        if ((a[2] - z) * (b[2] - z) >= 0) {
          continue
        }

        xs.push(a[0] + ((z - a[2]) / (b[2] - a[2])) * (b[0] - a[0]))
      }
    }

    const width = Math.max(...xs) - Math.min(...xs)

    expect(width, `back width at ${z} m`).toBeGreaterThan(low)
    expect(width, `back width at ${z} m`).toBeLessThan(high)
  }
})

it('rounds the back crown in side view instead of leaving a long flat roof', () => {
  const mesh = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((p) => p.id === 'shell'),
    'shell'
  ).mesh
  const ys: number[] = []

  for (let i = 0; i < mesh.positions.length; i += 3) {
    if (mesh.positions[i + 2] > 0.688) {
      ys.push(mesh.positions[i + 1])
    }
  }

  // The topmost SIDE silhouette is a compact curved crown, not a depth-wide slab.
  expect(ys.length).toBeGreaterThan(3)
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.065)
})

it('keeps the front and middle arm close above the cushion as shown in the reference', () => {
  const parts = blenderUpholstery('lounge-armchair')
  const mesh = requiredSpecValue(
    parts.find((p) => p.id === 'shell'),
    'shell'
  ).mesh
  const seat = meshBounds(parts.filter((p) => p.id === 'seat-cushion'))[2][1]

  // FRONT and THREE-QUARTER show a low padded arm beside the cushion.
  // SIDE shows two projected crowns, not a single world-height silhouette.
  for (const y of [-0.2, -0.08]) {
    const zs: number[] = []

    for (let i = 0; i < mesh.indices.length; i += 3) {
      const tri = mesh.indices
        .slice(i, i + 3)
        .map((id) => mesh.positions.slice(id * 3, id * 3 + 3))

      for (let j = 0; j < 3; j++) {
        const a = tri[j],
          b = tri[(j + 1) % 3]

        if ((a[1] - y) * (b[1] - y) < 0) {
          zs.push(a[2] + ((y - a[1]) / (b[1] - a[1])) * (b[2] - a[2]))
        }
      }
    }

    expect(zs.length).toBeGreaterThan(0)
    expect(Math.max(...zs) - seat).toBeGreaterThan(0.025)
    expect(Math.max(...zs) - seat).toBeLessThan(0.075)
  }
})

it('eases the rear arm into the crown without a second upward kink', () => {
  const mesh = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((part) => part.id === 'shell'),
    'shell'
  ).mesh

  const height = (y: number) => {
    const hits: number[] = []

    for (let i = 0; i < mesh.indices.length; i += 3) {
      const tri = mesh.indices
        .slice(i, i + 3)
        .map((id) => mesh.positions.slice(id * 3, id * 3 + 3))

      for (let j = 0; j < 3; j++) {
        const a = tri[j],
          b = tri[(j + 1) % 3]

        if ((a[1] - y) * (b[1] - y) < 0) {
          hits.push(a[2] + ((y - a[1]) / (b[1] - a[1])) * (b[2] - a[2]))
        }
      }
    }

    return Math.max(...hits)
  }

  // SIDE shows one easing arc after the rising rear arm. Allow 2 mm sampling
  // error over each 10 mm interval, but reject a new shoulder at the union.
  for (const y of [0.16, 0.17, 0.18, 0.19, 0.2, 0.21, 0.22, 0.23, 0.24]) {
    expect(height(y + 0.01) - 2 * height(y) + height(y - 0.01)).toBeLessThan(
      0.002
    )
  }
})

it('carries both outer panel returns down past the cushion to the base', () => {
  const shell = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((p) => p.id === 'shell'),
    'shell'
  ).mesh

  // The front panel line recedes towards the crest in the oblique photograph.
  for (const [z, y] of [
    [0.18, -0.285],
    [0.24, -0.278],
    [0.3, -0.268]
  ]) {
    const outerAt = (y: number, sign: number) => {
      let outer = 0

      for (let i = 0; i < shell.indices.length; i += 3) {
        const [a, b, c] = shell.indices
          .slice(i, i + 3)
          .map((id) => shell.positions.slice(id * 3, id * 3 + 3))
        const det =
          (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2])

        if (Math.abs(det) < 1e-12) {
          continue
        }

        const u =
          ((y - a[1]) * (c[2] - a[2]) - (z - a[2]) * (c[1] - a[1])) / det
        const v =
          ((b[1] - a[1]) * (z - a[2]) - (b[2] - a[2]) * (y - a[1])) / det

        if (u >= 0 && v >= 0 && u + v <= 1) {
          outer = Math.max(
            outer,
            sign * (a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]))
          )
        }
      }

      return outer
    }

    for (const sign of [-1, 1]) {
      const station = fittedDepth(y)
      const edge = outerAt(station, sign)

      expect(edge).toBeGreaterThan(0.32)
      expect(
        (outerAt(station - 0.006, sign) + outerAt(station + 0.006, sign)) / 2 -
          edge
      ).toBeGreaterThan(0.00045)
    }
  }
})

it('conceals the rear foot rims under the upholstery in the approved top view', () => {
  const chair = blenderUpholstery('lounge-armchair')
  const shell = requiredSpecValue(
    chair.find((p) => p.id === 'shell'),
    'shell'
  ).mesh
  const footprint = []

  for (let i = 0; i < shell.indices.length; i += 3) {
    footprint.push(
      shell.indices
        .slice(i, i + 3)
        .map((index) => shell.positions.slice(index * 3, index * 3 + 2))
    )
  }

  for (const foot of chair.filter((p) => ['foot-3', 'foot-4'].includes(p.id))) {
    const side = foot.id === 'foot-3' ? -1 : 1
    const points = foot.mesh.positions

    for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
      const score = (i: number) =>
        side * points[i] * Math.cos(angle) + points[i + 1] * Math.sin(angle)

      let rim = 0

      for (let i = 3; i < points.length; i += 3) {
        if (score(i) > score(rim)) {
          rim = i
        }
      }

      const x = points[rim],
        y = points[rim + 1]

      expect(
        footprint.some(([a, b, c]) => {
          const cross = (p: number[], q: number[]) =>
            (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])

          const edges = [cross(a, b), cross(b, c), cross(c, a)]

          return Math.min(...edges) > 0 || Math.max(...edges) < 0
        }),
        foot.id
      ).toBe(true)
    }
  }
})

it('shows the forward cushion and reclining rear contour of the side reference', () => {
  const chair = blenderUpholstery('lounge-armchair')
  const shell = requiredSpecValue(
    chair.find((p) => p.id === 'shell'),
    'shell'
  )
  const seat = requiredSpecValue(
    chair.find((p) => p.id === 'seat-cushion'),
    'seat'
  )

  expect(meshBounds([shell])[1][0] - meshBounds([seat])[1][0]).toBeGreaterThan(
    0.004
  )

  // At Z=170/560 mm the source rear edge shifts 43 px across a 419 px body.
  // Allow 12 mm for the elevated camera and the three-dimensional upholstery.
  const rearAt = (z: number) => {
    const ys = shell.mesh.positions.filter(
      (_, i, coords) => i % 3 === 1 && Math.abs(coords[i + 1] - z) < 0.007
    )

    return Math.max(...ys)
  }

  expect(
    Math.abs(rearAt(0.56) - rearAt(0.17) - (43 * chairRecipe.size[1]) / 419)
  ).toBeLessThan(0.012)
})

it('narrows the shell shoulders and seat towards the back of the top reference', () => {
  const chair = blenderUpholstery('lounge-armchair')

  const widthAt = (id: string, y: number) => {
    const mesh = requiredSpecValue(
      chair.find((part) => part.id === id),
      id
    ).mesh
    const xs: number[] = []

    for (let i = 0; i < mesh.indices.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = mesh.indices[i + j] * 3
        const b = mesh.indices[i + ((j + 1) % 3)] * 3
        const ay = mesh.positions[a + 1]
        const by = mesh.positions[b + 1]

        if ((ay - y) * (by - y) < 0) {
          const t = (y - ay) / (by - ay)

          xs.push(
            mesh.positions[a] + t * (mesh.positions[b] - mesh.positions[a])
          )
        }
      }
    }

    expect(xs.length).toBeGreaterThan(1)

    return Math.max(...xs) - Math.min(...xs)
  }

  // Width fractions traced at 15%, 25% and 40% from the rear, on the 532 px top silhouette.
  for (const [fraction, width] of [
    [0.15, 0.816],
    [0.25, 0.867],
    [0.4, 0.91]
  ]) {
    expect(
      Math.abs(
        widthAt('shell', fittedDepth(0.304 - fraction * 0.62)) / 0.713 - width
      )
    ).toBeLessThan(0.026)
  }

  // At the seat/back join the visible cushion is about four fifths of its front width.
  const taper = widthAt('seat-cushion', 0.105) / widthAt('seat-cushion', -0.23)

  expect(taper).toBeGreaterThan(0.77)
  expect(taper).toBeLessThan(0.89)
})

it('rolls both arm ends into padded inner flanks beside the seat', () => {
  const shell = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((part) => part.id === 'shell'),
    'shell'
  ).mesh

  // FRONT shows a generous opening between the ends and an inward return
  // further along both arms. TOP and the low oblique view show the same pads.
  const sectionAt = (y: number, z: number, side: number) => {
    const hits: number[] = []

    for (let i = 0; i < shell.indices.length; i += 3) {
      const [a, b, c] = shell.indices
        .slice(i, i + 3)
        .map((id) => shell.positions.slice(3 * id, 3 * id + 3))
      const det = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2])

      if (Math.abs(det) < 1e-12) {
        continue
      }

      const u = ((y - a[1]) * (c[2] - a[2]) - (z - a[2]) * (c[1] - a[1])) / det
      const v = ((z - a[2]) * (b[1] - a[1]) - (y - a[1]) * (b[2] - a[2])) / det
      const x = side * (a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]))

      if (u >= 0 && v >= 0 && u + v <= 1 && x > 0) {
        hits.push(x)
      }
    }

    expect(hits.length).toBeGreaterThanOrEqual(2)

    return [Math.min(...hits), Math.max(...hits)]
  }

  for (const side of [-1, 1]) {
    const tip = sectionAt(fittedDepth(-0.265), 0.38, side)
    const flank = sectionAt(fittedDepth(-0.15), 0.38, side)

    expect(tip[0] - flank[0]).toBeGreaterThan(0.037)
    const cap = sectionAt(fittedDepth(-0.25), 0.408, side)

    expect(cap[1] - cap[0]).toBeGreaterThan(0.018)
    const band = sectionAt(fittedDepth(-0.25), 0.38, side)

    expect(cap[1] - cap[0]).toBeLessThan(band[1] - band[0] - 0.015)
  }
})

it('uses the photographed wood figure on the four splayed feet', () => {
  const feet = blenderUpholstery('lounge-armchair').filter((part) =>
    part.id.startsWith('foot-')
  )
  const finish = requiredSpecValue(feet[0].surface, 'stained wood surface')

  expect(feet).toHaveLength(4)
  expect(feet.every((foot) => foot.surface === finish)).toBe(true)
  expect(
    new Set(finish.albedo.filter((_, index) => index % 4 === 0)).size
  ).toBeGreaterThan(24)
})

it('bows the cushion front forward and turns both cheeks back into the arm rolls', () => {
  const cushion = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find(
      (part) => part.id === 'seat-cushion'
    ),
    'seat'
  )

  const frontAt = (x: number) => {
    const { positions, indices } = cushion.mesh
    let front = Infinity

    for (let i = 0; i < indices.length; i += 3) {
      for (let edge = 0; edge < 3; edge++) {
        const a = indices[i + edge] * 3
        const b = indices[i + ((edge + 1) % 3)] * 3
        const fraction = (x - positions[a]) / (positions[b] - positions[a])

        if (fraction >= 0 && fraction <= 1) {
          front = Math.min(
            front,
            positions[a + 1] + fraction * (positions[b + 1] - positions[a + 1])
          )
        }
      }
    }

    expect(Number.isFinite(front)).toBe(true)

    return front
  }

  // TOP shows a shallow convex front followed by a much tighter cheek turn.
  const centre = frontAt(0)

  for (const sign of [-1, 1]) {
    const shoulder = frontAt(sign * 0.2)
    const cheek = frontAt(sign * 0.265)

    expect(shoulder - centre).toBeGreaterThan(0.001)
    expect(cheek - shoulder).toBeGreaterThan(0.005)
  }
})

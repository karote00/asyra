// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { addLoungeFurnishings } from '../lounge-furnishings'
import { placeParts, type AssetPart } from '../../assets/catalog'
import { requiredSpecValue } from '../../assets/specification'
import { toSpatial, type Vec } from '../../assets/geometry'
import { meshBounds } from '../room-furnishing-helpers'
import type { OfficeComposer } from '../office-interior'
import { composeOfficeSeating } from '../office-seating'

function compose() {
  const assemblies = new Map<string, AssetPart[]>()
  const labels: OfficeComposer['labels'] = []
  const composer: OfficeComposer = {
    add: (id, _asset, parts, position, rotation, scale) => {
      assemblies.set(
        id,
        placeParts(parts, position ?? [0, 0, 0], rotation, scale)
      )
    },

    block: vi.fn(),

    asset: vi.fn(),

    plant: vi.fn(),

    labels,

    label: (text, width, height, position, color, background, rotation = 0) => {
      labels.push({
        text,
        width,
        height,
        position,
        color: color ?? '#000000',
        background: background ?? '#ffffff',
        rotation
      })
    }
  }

  addLoungeFurnishings(composer, 0.82)
  composeOfficeSeating(composer)

  return { assemblies, labels, composer }
}

it('keeps the two throw pillows below the back cushions with independent leaning poses', () => {
  const { assemblies } = compose()
  const left = meshBounds(
    requiredSpecValue(assemblies.get('lounge-pillow-left'), 'left')
  )
  const right = meshBounds(
    requiredSpecValue(assemblies.get('lounge-pillow-right'), 'right')
  )

  expect(left[2][1] - left[2][0]).toBeLessThan(0.35)
  expect(right[2][1] - right[2][0]).toBeLessThan(0.35)
  expect(
    Math.abs(left[0][1] - left[0][0] - (right[0][1] - right[0][0]))
  ).toBeGreaterThan(0.003)
})

it('leaves physical clearance between the chair and the coffee tabletop', () => {
  const { assemblies } = compose()
  const table = requiredSpecValue(
    assemblies.get('lounge-coffee-table'),
    'table'
  )
  const top = meshBounds(table.filter((part) => part.id === 'top'))
  const cx = (top[0][0] + top[0][1]) / 2
  const cy = (top[1][0] + top[1][1]) / 2
  const radius = (top[0][1] - top[0][0]) / 2
  const chair = requiredSpecValue(assemblies.get('lounge-armchair'), 'chair')
  const distances: number[] = []

  for (const part of chair) {
    for (let i = 0; i < part.mesh.positions.length; i += 3) {
      const [x, y, z] = part.mesh.positions.slice(i, i + 3)

      if (z >= top[2][0] - 0.02 && z <= top[2][1] + 0.02) {
        distances.push(Math.hypot(x - cx, y - cy))
      }
    }
  }

  expect(distances.length).toBeGreaterThan(20)
  expect(Math.min(...distances) - radius).toBeGreaterThan(0.035)
})

describe('owner lounge reference contract', () => {
  it('places the sofa, inward-facing armchair and two separate pillows', () => {
    const { assemblies } = compose()

    for (const id of [
      'lounge-sofa',
      'lounge-armchair',
      'lounge-pillow-left',
      'lounge-pillow-right'
    ]) {
      expect(assemblies.has(id), id).toBe(true)
    }
  })
  it('uses six differently sized frames suspended by cloth and wall pegs', () => {
    const { assemblies } = compose()
    const sizes = new Set<string>()

    for (let i = 0; i < 6; i++) {
      const parts = requiredSpecValue(
        assemblies.get('lounge-photo-' + i),
        'frame'
      )

      expect(parts.some((p) => p.id === 'cloth-loop')).toBe(true)
      expect(parts.some((p) => p.id === 'wall-peg')).toBe(true)
      const b = meshBounds(parts)

      sizes.add(
        (b[0][1] - b[0][0]).toFixed(3) + ':' + (b[2][1] - b[2][0]).toFixed(3)
      )
    }

    expect(sizes.size).toBe(6)
  })
  it('uses sharp authored print sources instead of original eight-pixel crops', () => {
    const { labels } = compose()
    const prints = labels.filter((l) => l.artwork)

    expect(prints.length).toBeGreaterThanOrEqual(6)
    for (const label of prints) {
      expect(
        requiredSpecValue(label.artwork, 'artwork').resolution
      ).toBeGreaterThanOrEqual(256)
      expect(requiredSpecValue(label.artwork, 'artwork').source).not.toContain(
        'approved-office-reference'
      )
    }
  })
  it('uses a circular bound rug and a complete freestanding curved lamp', () => {
    const { assemblies } = compose()
    const rug = meshBounds(
      requiredSpecValue(assemblies.get('lounge-rug'), 'rug')
    )

    expect(rug[0][1] - rug[0][0]).toBeCloseTo(rug[1][1] - rug[1][0], 5)
    const lamp = assemblies.get('lounge-floor-lamp')

    expect(lamp?.map((p) => p.id)).toEqual(
      expect.arrayContaining(['base', 'curved-stem', 'shade', 'diffuser'])
    )
    expect(assemblies.has('lounge-sconce')).toBe(false)
  })
})

it('admits every lounge part through the shared spatial contract', () => {
  const { assemblies } = compose()

  for (const [id, parts] of assemblies) {
    for (const part of parts) {
      expect(() => toSpatial(part.mesh), id + ':' + part.id).not.toThrow()
    }
  }
})

it('grounds furniture, supports both pillows and leaves a gap to the rear wall', () => {
  const { assemblies } = compose()

  const bounds = (id: string) =>
    meshBounds(requiredSpecValue(assemblies.get(id), id))

  for (const id of [
    'lounge-sofa',
    'lounge-armchair',
    'lounge-floor-lamp',
    'lounge-rug'
  ]) {
    expect(bounds(id)[2][0], id).toBeCloseTo(0.38, 6)
  }

  const sofa = requiredSpecValue(assemblies.get('lounge-sofa'), 'sofa')
  const seatTop = meshBounds(
    sofa.filter((p) => p.id.startsWith('seat-cushion'))
  )[2][1]

  for (const id of ['lounge-pillow-left', 'lounge-pillow-right']) {
    expect(bounds(id)[2][0]).toBeCloseTo(seatTop, 6)
    expect(bounds(id)[0][0]).toBeGreaterThan(bounds('lounge-sofa')[0][0])
    expect(bounds(id)[0][1]).toBeLessThan(bounds('lounge-sofa')[0][1])
  }

  expect(bounds('lounge-sofa')[1][1]).toBeLessThan(0.5613434728681634 - 0.07)
  for (let i = 0; i < 6; i++) {
    const parts = requiredSpecValue(
      assemblies.get('lounge-photo-' + i),
      'frame'
    )
    const peg = meshBounds(parts.filter((p) => p.id === 'wall-peg'))

    expect(peg[1][1]).toBeGreaterThan(0.5613434728681634 - 0.07)
  }
})

it('retains both completed distant pillow regions through tilt and scene placement', async () => {
  const { throwPillow } = await import('../../assets/pillow')
  const { append, emptyMesh } = await import('../../assets/geometry')
  const { default: spec } =
    await import('../../../../../assets/asyra-office/models/lounge-furnishings/lounge-furnishings-spec.json')
  const { assemblies } = compose()
  const sources = throwPillow({
    scale: [spec.pillows.scale, spec.pillows.scale, spec.pillows.scale]
  })

  for (const [i, suffix] of ['left', 'right'].entries()) {
    const rotation = spec.pillows.rotations[i] as Vec
    const combined = emptyMesh()

    for (const source of sources) {
      append(combined, source.mesh, [0, 0, 0], rotation)
    }

    const bottom = Math.min(...combined.positions.filter((_, i) => i % 3 === 2))
    const actual = requiredSpecValue(
      assemblies.get('lounge-pillow-' + suffix),
      'pillow'
    )

    expect(actual.map((p) => p.id)).toEqual(['body', 'seam'])
    for (const source of sources) {
      const distant = requiredSpecValue(
        source.distant,
        'authored distant region'
      )
      const expected = emptyMesh()

      append(expected, distant.mesh, [0, 0, 0], rotation)
      const placed = placeParts(
        [{ ...source, mesh: expected, distant: undefined }],
        [
          spec.sofa.position[0] + spec.pillows.localX[i] * spec.sofa.scale,
          spec.sofa.position[1] + spec.pillows.localY * spec.sofa.scale,
          0.38 + spec.pillows.seatHeight * spec.sofa.scale - bottom
        ]
      )[0]
      const result = requiredSpecValue(
        actual.find((p) => p.id === source.id)?.distant,
        'placed region'
      )

      expect(result.mesh.positions).toEqual(placed.mesh.positions)
      expect(result.mesh.normals).toEqual(placed.mesh.normals)
      expect(result.maxError).toBeCloseTo(distant.maxError, 8)
    }
  }
})

it('prepares each distinct pillow pose once per tier and shares its immutable material', async () => {
  const geometry = await import('../../assets/geometry')
  const appendSpy = vi.spyOn(geometry, 'append')

  try {
    const { assemblies } = compose()
    const tilts = appendSpy.mock.calls.filter((call) =>
      [-18, -14].includes(call[3]?.[0] ?? 0)
    )

    expect(
      tilts.map((call) => call[1].indices.length / 3).sort((a, b) => a - b)
    ).toEqual([192, 192, 480, 480, 1024, 1024, 6400, 6400])
    expect(assemblies.get('lounge-pillow-left')?.[0].surface).toBe(
      assemblies.get('lounge-pillow-right')?.[0].surface
    )
  } finally {
    appendSpy.mockRestore()
  }
})

it('sizes the coffee table as a broad low companion to the sofa', () => {
  const { assemblies } = compose()
  const table = meshBounds(
    requiredSpecValue(assemblies.get('lounge-coffee-table'), 'table')
  )
  const sofa = meshBounds(
    requiredSpecValue(assemblies.get('lounge-sofa'), 'sofa')
  )
  const width = table[0][1] - table[0][0]

  expect(width / (sofa[0][1] - sofa[0][0])).toBeGreaterThan(0.55)
  expect(width / (sofa[0][1] - sofa[0][0])).toBeLessThan(0.61)
  expect(width).toBeCloseTo(table[1][1] - table[1][0], 6)
  expect(table[2][1] - table[2][0]).toBeCloseTo(0.35, 5)
})

it('omits the removed left display and stool with all attached contents', () => {
  const { assemblies, composer, labels } = compose()
  const ids = [...assemblies.keys()]

  expect(
    ids.filter(
      (id) =>
        id.startsWith('lounge-display-') ||
        id.startsWith('lounge-stool-') ||
        id === 'lounge-plant-stool'
    )
  ).toEqual([])
  expect(assemblies.has('lounge-coffee-table')).toBe(true)
  expect(assemblies.has('lounge-floor-flower-heads')).toBe(true)
  expect(
    vi
      .mocked(composer.plant)
      .mock.calls.find((call) => call[0] === 'lounge-floor-flowers')?.[1]
      .slice(1)
  ).toEqual([-1.23, 0.38])
  expect(labels.filter((label) => label.artwork)).toHaveLength(6)
})

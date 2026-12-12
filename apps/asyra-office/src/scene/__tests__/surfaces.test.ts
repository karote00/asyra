import { expect, it } from 'vitest'
import { requiredSpecValue } from '../../assets/specification'
import { createSurfaces } from '../surfaces'
it('preserves an authored high-resolution print through the live label surface path', async () => {
  const { vi } = await import('vitest')
  const { labelMeshes } = await import('../surfaces')
  const context = {
    fillText: vi.fn(),

    getImageData: () => ({ data: new Uint8ClampedArray(256 * 256 * 4) })
  }
  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)

  try {
    const artwork = {
      source: '/crisp.svg',
      corners: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1]
      ],
      resolution: 512
    }
    const [result] = labelMeshes(
      [
        {
          text: 'Better\nAgents\nHappier\nPeople',
          width: 1.114,
          height: 1.464,
          position: [0, 0, 0],
          rotation: 0,
          color: '#473c30',
          background: '#ede4d1',
          artwork
        }
      ],
      new Map([
        [
          '/crisp.svg',
          {
            width: 2,
            height: 2,
            data: new Uint8ClampedArray([
              0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255
            ])
          }
        ]
      ])
    )

    expect(result.descriptor.surface?.width).toBe(512)
    expect(result.descriptor.surface?.height).toBe(512)
    expect(result.descriptor.surface?.albedo).toHaveLength(512 * 512 * 4)
    expect(context.fillText).not.toHaveBeenCalled()
    expect(spy).not.toHaveBeenCalled()
  } finally {
    spy.mockRestore()
  }
})
it('constructs wall lettering from glyph runs without a rectangular backing or filled counters', async () => {
  const { vi } = await import('vitest')
  const { labelMeshes } = await import('../surfaces')
  const data = new Uint8ClampedArray(256 * 256 * 4)

  for (let y = 100; y < 160; y++) {
    for (let x = 100; x < 140; x++) {
      if (x < 105 || x >= 135 || y < 105 || y >= 155) {
        data[(y * 256 + x) * 4 + 3] = 255
      }
    }
  }

  const context = {
    fillRect: vi.fn(),
    fillText: vi.fn(),

    getImageData: () => ({ data })
  }
  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)

  try {
    const [result] = labelMeshes([
      {
        kind: 'lettering',
        text: 'O',
        width: 0.4,
        height: 0.6,
        position: [0, 0, 0],
        rotation: 0,
        color: '#504838',
        background: 'transparent'
      }
    ])
    const descriptor = result.descriptor

    expect(descriptor.kind).toBe('mesh')
    if (descriptor.kind !== 'mesh' || descriptor.shape.kind !== 'triangles') {
      throw new Error('Missing glyph triangles')
    }

    expect(descriptor.surface).toBeUndefined()
    expect(context.fillRect).not.toHaveBeenCalled()
    const { positions, indices } = descriptor.shape

    expect(indices.length).toBeGreaterThan(6)
    for (let i = 0; i < indices.length; i += 3) {
      const vertices = indices
        .slice(i, i + 3)
        .map((j) => positions.slice(j * 3, j * 3 + 2))

      // Every triangle belongs to the border of the O, never its empty counter.
      expect(
        vertices.every((p) => Math.abs(p[0]) < 0.1 && Math.abs(p[1]) < 0.15)
      ).toBe(false)
      const cx = vertices.reduce((s, p) => s + p[0], 0) / 3,
        cy = vertices.reduce((s, p) => s + p[1], 0) / 3

      expect(Math.abs(cx) < 0.1 && Math.abs(cy) < 0.15).toBe(false)
    }
  } finally {
    spy.mockRestore()
  }
})
it('generates valid byte-range material pixels without baking directional light', () => {
  const surfaces = createSurfaces()

  for (const surface of Object.values(surfaces)) {
    expect(
      surface.albedo.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    ).toBe(true)
    expect(
      surface.normals.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    ).toBe(true)
  }
})
it('maps the canvas top row to the top of a scene label', async () => {
  const { vi } = await import('vitest')
  const { labelMeshes } = await import('../surfaces')
  const context = {
    fillRect: vi.fn(),
    fillText: vi.fn(),

    getImageData: () => ({ data: new Uint8ClampedArray(256 * 256 * 4) })
  }
  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)

  try {
    const [label] = labelMeshes([
      {
        text: 'Office',
        width: 1,
        height: 0.5,
        position: [0, 0, 0],
        rotation: 0,
        color: '#fff',
        background: '#333'
      }
    ])
    const shape = label.descriptor.shape

    expect(shape.kind).toBe('triangles')
    if (shape.kind === 'triangles') {
      expect(shape.uvs).toEqual([0, 1, 1, 1, 1, 0, 0, 0])
    }
  } finally {
    spy.mockRestore()
  }
})

it('paints blue porcelain flowers on a light glaze with a continuous wrap and no baked relief', () => {
  const surface = createSurfaces()['porcelain-floral']

  expect(surface).toBeDefined()
  if (!surface) {
    throw new Error('Missing porcelain decoration')
  }

  let blue = 0

  for (let i = 0; i < surface.albedo.length; i += 4) {
    if (surface.albedo[i + 2] > surface.albedo[i] + 30) {
      blue++
    }
  }

  expect(surface.albedo.every((n, i) => i % 4 !== 3 || n === 255)).toBe(true)
  expect(
    surface.normals.every((n, i) => n === [128, 128, 255, 255][i % 4])
  ).toBe(true)
  expect(blue / (surface.width * surface.height)).toBeGreaterThan(0.08)
  expect(blue / (surface.width * surface.height)).toBeLessThan(0.4)
  for (let y = 0; y < surface.height; y++) {
    const first = y * surface.width * 4,
      last = first + (surface.width - 1) * 4

    expect(surface.albedo.slice(first, first + 4)).toEqual(
      surface.albedo.slice(last, last + 4)
    )
  }
})

it('antialiases the porcelain ink edges instead of retaining stair-step binary pixels', () => {
  const surface = createSurfaces()['porcelain-floral']

  if (!surface) {
    throw new Error('Missing porcelain surface')
  }

  const pixels = surface.albedo

  expect(
    pixels.some(
      (r, i) => i % 4 === 0 && r > 69 && r < 235 && pixels[i + 2] > r + 15
    )
  ).toBe(true)
})

it('provides distinct replaceable ingredient grains with neutral lighting and continuous seams', () => {
  const surfaces = createSurfaces()
  const firstPixels: number[][] = []

  for (const kind of [
    'granulated',
    'ground-spice',
    'dried-herbs',
    'peppercorns'
  ] as const) {
    const surface = surfaces[kind]

    if (!surface) {
      throw new Error('Missing ingredient surface: ' + kind)
    }

    expect(
      new Set(surface.albedo.filter((_, i) => i % 4 === 0)).size
    ).toBeGreaterThan(8)
    expect(
      surface.normals.every((v, i) => v === [128, 128, 255, 255][i % 4])
    ).toBe(true)
    for (let y = 0; y < surface.height; y++) {
      const start = y * surface.width * 4

      expect(surface.albedo.slice(start, start + 4)).toEqual(
        surface.albedo.slice(
          start + (surface.width - 1) * 4,
          start + surface.width * 4
        )
      )
    }

    firstPixels.push(surface.albedo.slice(0, 256))
  }

  expect(new Set(firstPixels.map((v) => JSON.stringify(v))).size).toBe(4)
})

it('provides the lounge rug with dense woven detail through the existing surface contract', async () => {
  const { loungeRug } = await import('../../assets/lounge-accessories')
  const surface = createSurfaces()[loungeRug()[0].material]

  expect(surface?.width).toBe(512)
  expect(
    new Set(surface?.normals.filter((_, i) => i % 4 === 0)).size
  ).toBeGreaterThan(4)
})

it('places a concentric dark disc inside half the rug radius and fine weave outside', () => {
  const surface = requiredSpecValue(
    createSurfaces()['woven-rug'],
    'rug surface'
  )

  const sample = (r: number, angle: number) => {
    const x = Math.floor((0.5 + 0.5 * r * Math.cos(angle)) * surface.width)
    const y = Math.floor((0.5 + 0.5 * r * Math.sin(angle)) * surface.height)

    return surface.albedo[(y * surface.width + x) * 4]
  }

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4

    expect(sample(0.48, angle)).toBeLessThan(170)
    expect(sample(0.52, angle)).toBeGreaterThan(200)
    expect(sample(0.9, angle)).toBeGreaterThan(200)
  }

  expect(sample(0, 0)).toBeLessThan(170)
  const flecks = Array.from({ length: 32 }, (_, i) => sample(0.7 + i / 256, 0))

  expect(new Set(flecks).size).toBeGreaterThan(8)
})

it('shades the seat at both arm contacts and varies the exposed nap', async () => {
  const { blenderUpholstery } = await import('../../assets/blender-upholstery')
  const chair = blenderUpholstery('lounge-armchair')
  const seat = requiredSpecValue(
    chair.find((p) => p.id === 'seat-cushion'),
    'seat'
  )
  const surface = requiredSpecValue(seat.surface, 'baked seat nap')
  const { positions, uvs, indices } = seat.mesh
  const middle: number[] = []
  const left: number[] = []
  const right: number[] = []

  // Sample equal areas along the actual tapered seat, independent of how
  // Blender decimates the flat faces and distributes its boundary vertices.
  for (let row = 0; row < 15; row++) {
    const y = -0.219 + row * 0.02
    const segments: number[][][] = []

    for (let i = 0; i < indices.length; i += 3) {
      const hits: number[][] = []

      for (let j = 0; j < 3; j++) {
        const a = indices[i + j]
        const b = indices[i + ((j + 1) % 3)]
        const ay = positions[a * 3 + 1]
        const by = positions[b * 3 + 1]

        if ((ay - y) * (by - y) >= 0) {
          continue
        }

        const t = (y - ay) / (by - ay)

        const lerp = (start: number, end: number) => start + (end - start) * t

        hits.push([
          lerp(positions[a * 3], positions[b * 3]),
          lerp(positions[a * 3 + 2], positions[b * 3 + 2]),
          lerp(uvs[a * 2], uvs[b * 2]),
          lerp(uvs[a * 2 + 1], uvs[b * 2 + 1])
        ])
      }

      if (hits.length === 2) {
        segments.push(hits)
      }
    }

    const halfWidth = Math.max(...segments.flatMap(([a, b]) => [a[0], b[0]]))

    for (const fraction of [
      -0.95, -0.92, -0.89, -0.55, -0.35, -0.15, 0.15, 0.35, 0.55, 0.89, 0.92,
      0.95
    ]) {
      const x = halfWidth * fraction
      let top = -Infinity
      let shade = 0

      for (const [a, b] of segments) {
        if ((x - a[0]) * (x - b[0]) > 0 || a[0] === b[0]) {
          continue
        }

        const t = (x - a[0]) / (b[0] - a[0])
        const z = a[1] + t * (b[1] - a[1])

        if (z > top) {
          top = z
          const u = Math.floor((a[2] + t * (b[2] - a[2])) * surface.width)
          const v = Math.floor((a[3] + t * (b[3] - a[3])) * surface.height)

          shade = surface.albedo[(v * surface.width + u) * 4]
        }
      }

      expect(top).toBeGreaterThan(0.315)
      if (Math.abs(fraction) < 0.8) {
        middle.push(shade)
      } else {
        const edge = fraction < 0 ? left : right

        edge.push(shade)
      }
    }
  }

  for (const group of [middle, left, right]) {
    group.sort((a, b) => a - b)
  }

  const median = (v: number[]) => v[Math.floor(v.length / 2)]

  expect(
    middle[Math.floor(0.9 * middle.length)] -
      middle[Math.floor(0.1 * middle.length)]
  ).toBeGreaterThan(8)
  for (const edge of [left, right]) {
    expect(median(middle) - median(edge)).toBeGreaterThan(16)
  }

  const repeated = blenderUpholstery('lounge-armchair')

  const shell = requiredSpecValue(chair[0].surface, 'baked shell nap')

  expect(repeated[0].surface).toBe(shell)
  expect(repeated[1].surface).toBe(surface)
  expect(shell).not.toBe(surface)
  for (const cover of [shell, surface]) {
    expect(cover.width).toBe(512)
    expect(Object.isFrozen(cover)).toBe(true)
    // Even at the edge of an island, filtering must not pick up black texels.
    expect(cover.albedo.every((value) => value > 64)).toBe(true)
    expect(cover.normals.some((value, i) => i % 4 === 0 && value > 130)).toBe(
      true
    )
  }
})

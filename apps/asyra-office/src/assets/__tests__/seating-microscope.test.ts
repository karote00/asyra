// @vitest-environment node
import { expect, it } from 'vitest'
import { teaChair } from '../tea-chair'
import { requiredSpecValue } from '../specification'

it('retains a broad tea-chair crown across the central half-width of the approved front sheet', () => {
  const positions = requiredSpecValue(
    teaChair().find((p) => p.id === 'shell'),
    'shell'
  ).mesh.positions

  for (const sign of [-1, 1]) {
    const heights: number[] = []

    for (let i = 0; i < positions.length; i += 3) {
      if (Math.abs(positions[i] - sign * 0.12) < 0.003) {
        heights.push(positions[i + 2])
      }
    }

    expect(Math.max(...heights)).toBeGreaterThan(0.64)
  }
})

it('loads closed Blender upholstery with finite unit normals and a matching source digest', async () => {
  const { createHash } = await import('node:crypto')
  const { readFileSync } = await import('node:fs')
  const { default: prepared } =
    await import('../generated/lounge-upholstery.json')
  const root = '../../assets/asyra-office/models/'
  const digest = createHash('sha256')
    .update(readFileSync(root + 'furniture/furniture-model-spec.json'))
    .update(readFileSync(root + 'textiles/textiles-model-spec.json'))
    .update(readFileSync('scripts/build-lounge-upholstery.py'))
    .update(
      readFileSync(
        root + 'furniture/source/side-source-reset/five-views-v3-wider.png'
      )
    )
    .digest('hex')

  expect(prepared.sourceSha256).toBe(digest)
  expect(prepared.generator).toBe('Blender background')
  const { append, emptyMesh } = await import('../geometry')

  for (const [id, parts] of Object.entries(prepared.assets)) {
    let closed = parts

    if (id === 'throw-pillow') {
      const mesh = emptyMesh()

      for (const part of parts) {
        append(mesh, part.mesh)
      }

      closed = [{ ...parts[0], mesh }] as typeof parts
    }

    for (const part of closed) {
      const mesh = part.mesh,
        edges = new Map<string, number>()

      for (let i = 0; i < mesh.indices.length; i += 3) {
        const tri = mesh.indices.slice(i, i + 3)

        expect(new Set(tri).size).toBe(3)
        for (let k = 0; k < 3; k++) {
          const a = mesh.positions.slice(tri[k] * 3, tri[k] * 3 + 3).join(','),
            b = mesh.positions
              .slice(tri[(k + 1) % 3] * 3, tri[(k + 1) % 3] * 3 + 3)
              .join(',')
          const key = a < b ? `${a}:${b}` : `${b}:${a}`

          edges.set(key, (edges.get(key) ?? 0) + 1)
        }
      }

      expect(
        [...edges.values()].every((n) => n === 2),
        part.id
      ).toBe(true)
      expect(mesh.positions.every(Number.isFinite)).toBe(true)
      expect(mesh.normals.length).toBe(mesh.positions.length)
      for (let i = 0; i < mesh.normals.length; i += 3) {
        expect(Math.hypot(...mesh.normals.slice(i, i + 3))).toBeCloseTo(1, 5)
      }
    }
  }
})

it('keeps the complete armchair below twenty thousand master triangles', async () => {
  const { catalogAsset } = await import('../catalog')
  const parts = catalogAsset('lounge-armchair')

  expect(
    parts.reduce((total, p) => total + p.mesh.indices.length / 3, 0)
  ).toBeLessThanOrEqual(20000)
  expect(parts.filter((p) => p.id.startsWith('foot-'))).toHaveLength(4)
})

it('maps both upholstery surface axes without collapsed seat-top UVs', async () => {
  const { blenderUpholstery } = await import('../blender-upholstery')
  const cushion = requiredSpecValue(
    blenderUpholstery('two-seat-sofa').find((p) => p.id === 'seat-cushion-1'),
    'seat'
  )
  const m = cushion.mesh

  for (let i = 0; i < m.indices.length; i += 3) {
    const ids = m.indices.slice(i, i + 3)

    if (!ids.every((id) => (m.normals?.[id * 3 + 2] ?? 0) > 0.9)) {
      continue
    }

    const [a, b, c] = ids.map((id) => m.uvs.slice(id * 2, id * 2 + 2))

    expect(
      Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    ).toBeGreaterThan(1e-12)
  }
})

it('loads independent upholstery parts without invoking procedural constructors', async () => {
  const { vi } = await import('vitest')
  const geometry = await import('../geometry')
  const { catalogAsset } = await import('../catalog')
  const { throwPillow } = await import('../pillow')
  const boxSpy = vi.spyOn(geometry, 'box'),
    latheSpy = vi.spyOn(geometry, 'lathe')

  try {
    const first = catalogAsset('two-seat-sofa')
    const second = catalogAsset('two-seat-sofa')

    first[0].color = 0xff0000
    first[0].mesh.positions[0] = 100
    expect(second[0].color).not.toBe(first[0].color)
    expect(second[0].mesh.positions[0]).not.toBe(100)
    expect(catalogAsset('lounge-armchair').map((p) => p.id)).toEqual([
      'shell',
      'seat-cushion',
      'foot-1',
      'foot-2',
      'foot-3',
      'foot-4'
    ])
    expect(throwPillow().map((part) => part.id)).toEqual(['body', 'seam'])
    expect(boxSpy).not.toHaveBeenCalled()
    expect(latheSpy).not.toHaveBeenCalled()
  } finally {
    boxSpy.mockRestore()
    latheSpy.mockRestore()
  }
})

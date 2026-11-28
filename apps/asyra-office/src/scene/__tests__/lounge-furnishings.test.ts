import { describe, expect, it, vi } from 'vitest'
import { addLoungeFurnishings } from '../lounge-furnishings'
import { placeParts, type AssetPart } from '../../assets/catalog'
import { requiredSpecValue } from '../../assets/specification'
import { toSpatial } from '../../assets/geometry'
import { meshBounds } from '../room-furnishing-helpers'
import type { OfficeComposer } from '../office-interior'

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

  return { assemblies, labels }
}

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

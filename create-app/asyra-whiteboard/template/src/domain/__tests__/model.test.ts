import { describe, it, expect } from 'vitest'
import { createValues, validatePatch, type BoardNode } from '../model'
import { arrowEndpoints, hitNode } from '../geometry'

const node = (id: string, patch = {}): BoardNode => ({
  id,
  parentId: 'root',
  ...createValues('rectangle', patch)
})

describe('board admission and binding geometry', () => {
  it('rejects invalid and unknown fields before a partial batch can write', () => {
    for (const patch of [
      { width: 0 },
      { opacity: 2 },
      { x: NaN },
      { borderStyle: 'stripe' },
      { unknown: true },
      { end: { targetId: 'a', u: 2, v: 0 } }
    ]) {
      expect(() => validatePatch(patch)).toThrow()
    }

    expect(
      validatePatch({ fill: 'none', borderStyle: 'dashed', text: '繁體中文' })
    ).toEqual({ fill: 'none', borderStyle: 'dashed', text: '繁體中文' })
  })
  it('resolves bound endpoints through target resize and rotation and uses the same path for hit testing', () => {
    const target = node('target', {
      x: 100,
      y: 50,
      width: 200,
      height: 100,
      rotation: Math.PI / 2
    })
    const arrow = node('arrow', {
      kind: 'arrow',
      start: { targetId: 'target', u: 1, v: 0.5 },
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 200 }
      ]
    })
    const nodes = new Map([
      [target.id, target],
      [arrow.id, arrow]
    ])
    const [start, end] = arrowEndpoints(arrow, nodes)

    expect(start.x).toBeCloseTo(50)
    expect(start.y).toBeCloseTo(250)
    expect(
      hitNode(arrow, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, [
        start,
        end
      ])
    ).toBe(true)
    expect(hitNode(arrow, { x: 900, y: 900 }, [start, end])).toBe(false)
  })
  it('keeps default point arrays independent and preserves authored text', () => {
    const a = createValues('note'),
      b = createValues('note')

    a.points.push({ x: 1, y: 2 })
    expect(b.points).toEqual([])
    expect(createValues('text', { text: '  Notes  ' }).text).toBe('  Notes  ')
  })
})

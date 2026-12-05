import { describe, expect, it } from 'vitest'
import { admitMember, admitMemberData, defaultMember } from '../member.js'

describe('semantic member admission', () => {
  it('keeps the Scene Tree name out of property data', () => {
    const { name: _name, ...data } = defaultMember

    expect(admitMemberData(data)).toEqual(data)
    expect(() => admitMemberData(defaultMember)).toThrow()
    expect(Object.isFrozen(admitMemberData(data).geometry)).toBe(true)
  })

  it('detaches and freezes valid semantic values without generating mesh output', () => {
    const input = structuredClone(defaultMember)
    const member = admitMember(input)

    expect(member).toEqual(defaultMember)
    expect(member).not.toBe(input)
    expect(Object.isFrozen(member.geometry)).toBe(true)
    expect(Object.isFrozen(member.position)).toBe(true)
    expect('positions' in member.geometry).toBe(false)
  })

  it.each([
    { position: [0, NaN, 0] },
    { position: Array(3) },
    { rotation: Array(4) },
    { rotation: [0, 0, 0, 2] },
    { color: -1 },
    { name: '' },
    { geometry: { ...defaultMember.geometry, height: -1 } },
    { geometry: { ...defaultMember.geometry, arbitrary: true } },
    { hidden: 'unsupported' },
    {
      geometry: {
        kind: 'wall',
        width: 10,
        height: 4,
        thickness: 0.3,
        openings: Array(1)
      }
    },
    {
      geometry: {
        kind: 'wall',
        width: 10,
        height: 4,
        thickness: 0.3,
        openings: [{ x: 1, y: 1, width: 1, height: 1, ignored: true }]
      }
    }
  ])('rejects invalid runtime and load input atomically: %j', (patch) => {
    expect(() => admitMember({ ...defaultMember, ...patch })).toThrow()
  })
})

it('normalizes signed zero at the canonical admission boundary for lossless JSON reopen', () => {
  const value = admitMember({
    ...defaultMember,
    position: [-0, 0, 0],
    rotation: [-0, 0, 0, 1]
  })

  expect(value).toEqual(JSON.parse(JSON.stringify(value)))
})

import { describe, it, expect } from 'vitest'
import { CreationTools, placementPoint } from '../tools.js'
import { admitMember } from '../member.js'

describe('model creation tools', () => {
  it('admits each existing default-sized member with unique tool and shortcut identities', () => {
    expect(
      CreationTools.map((tool) => parseInt(tool.member.fill.color.slice(1), 16))
    ).toEqual([0xaab5bc, 0x9caab0, 0xb1bbb9, 0x7f9caa, 0x7f9caa])
    expect(new Set(CreationTools.map((tool) => tool.id)).size).toBe(5)
    expect(new Set(CreationTools.map((tool) => tool.key)).size).toBe(5)
    CreationTools.forEach((tool) =>
      expect(admitMember(tool.member)).toEqual(tool.member)
    )
  })
  it('uses the admitted reference plane for perspective and side views', () => {
    expect(
      placementPoint(
        { origin: [4, 6, 8], direction: [0, -1, 0] },
        'perspective',
        [1, 2, 3]
      )
    ).toEqual([4, 2, 8])
    expect(
      placementPoint(
        { origin: [4, 6, 8], direction: [0, 0, -1] },
        'front',
        [1, 2, 3]
      )
    ).toEqual([4, 6, 3])
    expect(
      placementPoint(
        { origin: [-4, 6, 8], direction: [1, 0, 0] },
        'left',
        [1, 2, 3]
      )
    ).toEqual([1, 6, 8])
  })
  it('rejects unavailable, parallel, behind-camera and nonfinite placement', () => {
    expect(placementPoint(null, 'top', [0, 0, 0])).toBeNull()
    for (const direction of [
      [1, 0, 0],
      [0, 1, 0],
      [0, NaN, 0]
    ]) {
      expect(
        placementPoint(
          { origin: [0, 2, 0], direction },
          'perspective',
          [0, 0, 0]
        )
      ).toBeNull()
    }
  })
})

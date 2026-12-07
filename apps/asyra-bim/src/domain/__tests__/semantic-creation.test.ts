import { describe, expect, it } from 'vitest'
import { CreationTools } from '../tools.js'
import {
  createResize,
  resizeMember,
  defaultResizeMember,
  objectResizeFrame
} from '../resize.js'
import { GeometryPreparation } from '../../geometry/prepare.js'

describe('creation defaults and shared object-axis policy', () => {
  for (const tool of CreationTools) {
    it(`${tool.id} starts small, restores exact defaults and does not accumulate resize`, () => {
      const preparation = new GeometryPreparation()
      const source = createResize(
        tool.member,
        preparation.prepare(tool.member).shape,
        [3, 4, 5],
        objectResizeFrame(tool.member)
      )
      const seed = resizeMember(source, [0.1, 0.1, 0.1])
      const restored = defaultResizeMember(source)

      expect(seed.geometry).toEqual(tool.member.geometry)
      expect(restored.geometry).toEqual(tool.member.geometry)
      expect(restored.rotation).toEqual(tool.member.rotation)
      expect(restored.deformation).toEqual(tool.member.deformation)
      const first = resizeMember(source, [2, 5, 3])

      resizeMember(source, [-9, -3, 4])
      expect(resizeMember(source, [2, 5, 3])).toEqual(first)
      expect(first.position).toEqual([3, 4, 5])
      expect(first.deformation).not.toEqual(seed.deformation)
    })
  }
})

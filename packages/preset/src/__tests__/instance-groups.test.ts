// @vitest-environment node
import { expect, it } from 'vitest'
import { groupMeshes } from './fixtures/landmark-instance-probe.js'
import type { SpatialDescriptor } from '../spatial-contract.js'

type TriangleMesh = Extract<SpatialDescriptor, { kind: 'mesh' }>

it('groups exact geometry and material while preserving every source transform and instance identity', () => {
  const base: TriangleMesh = {
    kind: 'mesh',
    shape: {
      kind: 'triangles',
      positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
      indices: [0, 1, 2]
    },
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    color: 0x123456,
    opacity: 1,
    wireframe: false,
    selectable: true
  }
  const sources = Array.from({ length: 1000 }, (_, index): TriangleMesh => ({
    ...base,
    position: [index, 0, 0],
    scale: [1, index + 1, 1]
  }))
  const groups = groupMeshes(sources)

  expect(groups).toHaveLength(1)
  expect(groups[0].shape).toBe(base.shape)
  expect(groups[0].instances).toHaveLength(1000)
  for (let index = 0; index < sources.length; index++) {
    expect(groups[0].instances?.[index]).toEqual({
      id: String(index),
      position: sources[index].position,
      rotation: sources[index].rotation,
      scale: sources[index].scale
    })
    expect(sources[index].instances).toBeUndefined()
  }

  expect(
    groupMeshes([
      base,
      { ...base, color: 0 },
      { ...base, roughness: 0.1 },
      { ...base, selectable: false }
    ])
  ).toHaveLength(4)
})

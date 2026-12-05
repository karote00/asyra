import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { ModelProjection } from '../../derived-state/model'
import {
  boundsCorners,
  boxEdges,
  createSelectionFeedback
} from '../selection-feedback'

it('draws exactly the twelve distinct edges of the world bounds', () => {
  const points = boundsCorners({ min: [-2, 1, 4], max: [3, 9, 10] })

  expect(points).toHaveLength(8)
  expect(new Set(points.map((p) => p.join(','))).size).toBe(8)
  expect(boxEdges).toHaveLength(12)
  expect(new Set(boxEdges.map((p) => p.join(','))).size).toBe(12)
  for (const [a, b] of boxEdges) {
    expect(
      points[a].filter((value, axis) => value !== points[b][axis])
    ).toHaveLength(1)
  }
})

it('retains one aggregate box for 40000 selected members across camera refreshes', () => {
  const rows = new Map(
    Array.from({ length: 40000 }, (_, i) => [
      String(i),
      {
        bounds: { min: [i, 0, 0], max: [i + 1, 2, 3] }
      }
    ])
  )
  const projectSpatialPoint = vi.fn((point: number[]) => ({
    point: { x: point[0], y: point[1] },
    depth: 0
  }))
  const core = {
    projectSpatialPoint,
    unregisterRenderLayer: vi.fn()
  } as unknown as Core
  const read = vi.spyOn(rows, 'get')
  const ids = [...rows.keys()]
  const feedback = createSelectionFeedback(
    core,
    { rows } as unknown as ModelProjection,
    () => ({ ids, hover: null }),
    vi.fn()
  )

  feedback.registration.update?.()
  expect(feedback.snapshot()).toMatchObject({ selected: 40000, edges: 12 })
  expect(projectSpatialPoint).toHaveBeenCalledTimes(8)
  expect(projectSpatialPoint.mock.calls.map(([p]) => p[0])).toContain(40000)
  projectSpatialPoint.mockClear()
  read.mockClear()
  feedback.refresh(false)
  feedback.registration.update?.()
  expect(read).not.toHaveBeenCalled()
  expect(projectSpatialPoint).toHaveBeenCalledTimes(8)
  rows.set('39999', { bounds: { min: [39999, 0, 0], max: [50000, 2, 3] } })
  feedback.refresh()
  projectSpatialPoint.mockClear()
  feedback.registration.update?.()
  expect(projectSpatialPoint.mock.calls.map(([p]) => p[0])).toContain(50000)
  ids.pop()
  feedback.refresh()
  projectSpatialPoint.mockClear()
  feedback.registration.update?.()
  expect(Math.max(...projectSpatialPoint.mock.calls.map(([p]) => p[0]))).toBe(
    39999
  )
  feedback.dispose()
})

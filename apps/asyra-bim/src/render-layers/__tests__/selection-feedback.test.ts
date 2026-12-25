import { expect, it, vi } from 'vitest'
import { preparePositionExtents } from '../position-extents'
import type { Core } from '@asyra/core'
import { createMemberPicking } from '../../common-apis/selection.js'
import {
  MemberGeometry,
  groupCenter
} from '../../render-layers/member-geometry'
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

it('gives the selection drag priority only where the pointer ray meets its world box', () => {
  // With this oblique projection the enclosing rectangle spans [-2, 2] on
  // both axes, but every point in the box satisfies |screenX - screenY| <= 2.
  const projectSpatialPoint = vi.fn(([x, y, z]: number[]) => ({
    point: { x: x + z, y: y + z },
    depth: 0
  }))
  const getSpatialRayAtClientPoint = vi.fn(({ x, y }) => ({
    origin: [x + 5, y + 5, -5],
    direction: [-1, -1, 1]
  }))
  const core = {
    projectSpatialPoint,
    getSpatialRayAtClientPoint,
    pickSpatialAtClientPoint: vi.fn(({ x, y }) => ({
      kind: 'spatial',
      hit: { elementId: 'cylinder', point: [x + 3, y + 3, -3] }
    })),
    unregisterRenderLayer: vi.fn()
  } as unknown as Core
  const readBounds = vi.fn(() => ({ min: [-1, -1, -1], max: [1, 1, 1] }))
  const ids = new Set(['box'])
  const feedback = createSelectionFeedback(
    core,
    { readBounds } as unknown as MemberGeometry,
    () => ({ ids, hover: null })
  )
  const picking = createMemberPicking(
    core,
    () => [...ids],
    feedback.moveAnchor,
    () => true
  )

  try {
    const outside = { x: 1.5, y: -1.5 }
    const inside = { x: 1.5, y: 1.5 }

    expect(picking.hover(outside, null)).toBe('cylinder')
    expect(picking.moveTarget(outside, null)).toEqual({
      id: 'cylinder',
      plane: [4.5, 1.5, -3]
    })
    expect(picking.hover(inside, null)).toBe('cylinder')
    expect(picking.moveTarget(inside, null)).toEqual({
      id: 'box',
      plane: [0, 0, 0],
      selected: ['box'],
      clickId: 'cylinder'
    })
    expect(core.pickSpatialAtClientPoint).toHaveBeenCalledTimes(2)
    expect(readBounds).toHaveBeenCalledOnce()
    expect(getSpatialRayAtClientPoint).toHaveBeenCalledTimes(2)
    expect(projectSpatialPoint).not.toHaveBeenCalled()
  } finally {
    feedback.dispose()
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
  const ids = new Set(rows.keys())
  const model = new MemberGeometry({} as Core)

  model.rows.get = (id: string) =>
    ({
      linearBounds: rows.get(id)?.bounds,
      member: { position: [0, 0, 0] }
    }) as never
  const feedback = createSelectionFeedback(
    core,
    model,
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
  ids.delete('39999')
  feedback.refresh()
  projectSpatialPoint.mockClear()
  feedback.registration.update?.()
  expect(Math.max(...projectSpatialPoint.mock.calls.map(([p]) => p[0]))).toBe(
    39999
  )
  feedback.dispose()
})

it('retains group hover bounds across camera updates and invalidates changed descendants', () => {
  let hover: string | null = 'group'
  const readBounds = vi.fn(() => ({ min: [0, 0, 0], max: [10, 20, 30] }))
  const projectSpatialPoint = vi.fn((point: number[]) => ({
    point: { x: point[0], y: point[1] },
    depth: 0
  }))
  const feedback = createSelectionFeedback(
    { projectSpatialPoint, unregisterRenderLayer: vi.fn() } as unknown as Core,
    { rows: new Map(), readBounds } as unknown as MemberGeometry,
    () => ({ ids: new Set<string>(), hover })
  )

  feedback.registration.update?.()
  expect(feedback.snapshot()).toMatchObject({ hovered: 1, edges: 12 })
  expect(readBounds).toHaveBeenCalledTimes(1)
  feedback.refresh(false)
  feedback.registration.update?.()
  expect(readBounds).toHaveBeenCalledTimes(1)
  readBounds.mockReturnValue({ min: [0, 0, 0], max: [40, 20, 30] })
  feedback.refresh()
  feedback.registration.update?.()
  expect(readBounds).toHaveBeenCalledTimes(2)
  expect(projectSpatialPoint.mock.calls.map(([point]) => point[0])).toContain(
    40
  )
  hover = null
  feedback.refresh(false)
  feedback.registration.update?.()
  expect(feedback.snapshot()).toMatchObject({ hovered: 0, edges: 0 })
  feedback.dispose()
})

it('follows selected group descendants once per draw and ignores unrelated movement', () => {
  const ids = new Set(['group'])
  const readBounds = vi.fn(() => ({ min: [0, 0, 0], max: [1, 1, 1] }))
  const hierarchy = {
    rows: new Map([
      ['a', { parentId: 'nested' }],
      ['nested', { parentId: 'group' }]
    ])
  }
  const projectSpatialPoint = vi.fn(([x, y]: number[]) => ({
    point: { x, y },
    depth: 0
  }))
  const feedback = createSelectionFeedback(
    { projectSpatialPoint, unregisterRenderLayer: vi.fn() } as unknown as Core,
    { hierarchy, readBounds } as unknown as MemberGeometry,
    () => ({ ids, hover: null })
  )

  feedback.registration.update?.()
  expect(readBounds).toHaveBeenCalledExactlyOnceWith(ids)
  readBounds.mockClear()
  feedback.markBounds('unrelated')
  feedback.registration.update?.()
  expect(readBounds).not.toHaveBeenCalled()
  feedback.markBounds('a')
  feedback.markBounds('a')
  feedback.registration.update?.()
  expect(readBounds).toHaveBeenCalledExactlyOnceWith(ids)
  feedback.dispose()
})

it('uses complete applied positions for bounds and invalidates partial, repeated and mixed edits', () => {
  const ids = new Set(['a', 'b'])
  const readBounds = vi.fn(() => ({ min: [0, 0, 0], max: [1, 1, 1] }))
  const projectSpatialPoint = vi.fn(([x, y]: number[]) => ({
    point: { x, y },
    depth: 0
  }))
  const feedback = createSelectionFeedback(
    { projectSpatialPoint, unregisterRenderLayer: vi.fn() } as unknown as Core,
    { hierarchy: { rows: new Map() }, readBounds } as unknown as MemberGeometry,
    () => ({ ids, hover: null })
  )

  const flush = () => feedback.registration.update?.()

  flush()
  projectSpatialPoint.mockClear()
  readBounds.mockClear()
  const linear = { min: [-1, -2, -3], max: [1, 2, 3] } as const

  const move = (id: string, x: number) => feedback.markBounds(id, linear, 0, x)

  move('a', 3)
  move('b', 10)
  for (const id of ids) {
    feedback.markBounds(id, linear, 1, 1)
    feedback.markBounds(id, linear, 2, 2)
  }

  flush()
  expect(readBounds).not.toHaveBeenCalled()
  expect(projectSpatialPoint.mock.calls.map(([point]) => point)).toEqual(
    boundsCorners({ min: [2, -1, -1], max: [11, 3, 5] })
  )
  projectSpatialPoint.mockClear()
  move('a', 4)
  move('b', 11)
  flush()
  expect(readBounds).not.toHaveBeenCalled()
  expect(projectSpatialPoint.mock.calls.map(([point]) => point)).toEqual(
    boundsCorners({ min: [3, -1, -1], max: [12, 3, 5] })
  )
  move('a', 4)
  flush()
  move('a', 5)
  move('a', 6)
  move('b', 9)
  flush()
  move('a', 7)
  feedback.markBounds('b')
  flush()
  move('a', 8)
  move('b', 12)
  feedback.refresh()
  flush()
  expect(readBounds).toHaveBeenCalledTimes(4)
  feedback.dispose()
})

it('uses complete leaf coverage for a selection containing a group and a member', () => {
  const ids = new Set(['parent', 'c'])
  const readBounds = vi.fn(() => ({ min: [0, 0, 0], max: [1, 1, 1] }))
  const hierarchy = {
    rows: new Map([
      ['a', { parentId: 'nested' }],
      ['nested', { parentId: 'parent' }],
      ['b', { parentId: 'parent' }]
    ])
  }
  const projectSpatialPoint = vi.fn(([x, y]: number[]) => ({
    point: { x, y },
    depth: 0
  }))
  const feedback = createSelectionFeedback(
    { projectSpatialPoint, unregisterRenderLayer: vi.fn() } as unknown as Core,
    { hierarchy, readBounds } as unknown as MemberGeometry,
    () => ({ ids, members: ['a', 'b', 'c'], hover: null })
  )

  const flush = () => feedback.registration.update?.()

  const linear = { min: [0, 0, 0], max: [1, 1, 1] } as const

  flush()
  readBounds.mockClear()
  projectSpatialPoint.mockClear()
  feedback.markBounds('c', linear, 0, 3)
  feedback.markBounds('a', linear, 0, 7)
  feedback.markBounds('b', linear, 0, -4)
  flush()
  expect(readBounds).not.toHaveBeenCalled()
  expect(projectSpatialPoint.mock.calls.map(([p]) => p)).toEqual(
    boundsCorners({ min: [-4, 0, 0], max: [8, 1, 1] })
  )
  expect(feedback.snapshot().selected).toBe(2)
  feedback.markBounds('a', linear, 0, 1)
  feedback.markBounds('b', linear, 0, 3)
  flush()
  expect(readBounds).toHaveBeenCalledExactlyOnceWith(ids)
  feedback.dispose()
})

it('aggregates only a complete ordered sample without re-reading each selected leaf or its parents', () => {
  const readBounds = vi.fn(() => ({ min: [0, 0, 0], max: [10, 20, 30] }))
  const projectSpatialPoint = vi.fn((point: number[]) => ({
    point: { x: point[0], y: point[1] },
    depth: 0
  }))
  const ids = new Set(['group'])
  const members = ['a', 'b']
  const linearBoundsFor = vi.fn(() => ({ min: [-1, 0, -2], max: [1, 1, 3] }))
  const model = {
    readBounds,
    linearBoundsFor,
    hierarchy: { rows: new Map([['group', { group: true, members }]]) }
  } as unknown as MemberGeometry
  const feedback = createSelectionFeedback(
    { projectSpatialPoint, unregisterRenderLayer: vi.fn() } as unknown as Core,
    model,
    () => ({ ids, members, hover: null })
  )

  feedback.registration.update?.()
  projectSpatialPoint.mockClear()
  const graphics = members.map((label) => ({
    label
  })) as import('@asyra/render').RenderGraphics[]
  const after = [Float64Array.of(6, -5), Float64Array.of(-3, 9)] as const

  const order = {}

  expect(feedback.markPositions(graphics, ['x', 'z'], after, order)).toBe(true)
  expect(groupCenter(model, 'group', 0)).toBe(0.5)
  after[0][0] = 20
  expect(feedback.markPositions(graphics, ['x', 'z'], after, order)).toBe(true)
  expect(groupCenter(model, 'group', 0)).toBe(7.5)
  expect(groupCenter(model, 'group', 2)).toBe(3.5)
  feedback.registration.update?.()
  expect(readBounds).toHaveBeenCalledTimes(1)
  expect(linearBoundsFor).toHaveBeenCalledTimes(2)
  expect(projectSpatialPoint.mock.calls.map(([point]) => point)).toEqual(
    boundsCorners({ min: [-6, 0, -5], max: [21, 20, 12] })
  )
  const inverse = graphics.slice().reverse()
  const reversedValues = [
    Float64Array.of(8, 13),
    Float64Array.of(10, 14)
  ] as const

  expect(feedback.markPositions(inverse, ['z', 'x'], reversedValues, {})).toBe(
    true
  )
  expect(model.groupExtents?.get('group')?.indices).toEqual([1, 0])
  expect(groupCenter(model, 'group', 0)).toBe(12)
  expect(groupCenter(model, 'group', 2)).toBe(11)
  expect(linearBoundsFor).toHaveBeenCalledTimes(2)
  expect(
    feedback.markPositions(inverse, ['z'], [Float64Array.of(-4, 6)], {})
  ).toBe(true)
  expect(groupCenter(model, 'group', 2)).toBe(1.5)
  expect(groupCenter(model, 'group', 0)).toBe(12)
  expect(linearBoundsFor).toHaveBeenCalledTimes(2)
  const rebound = graphics.map((g) => ({ label: g.label })) as typeof graphics

  expect(feedback.markPositions(rebound, ['x', 'z'], after, {})).toBe(true)
  expect(linearBoundsFor).toHaveBeenCalledTimes(4)
  expect(readBounds).toHaveBeenCalledTimes(1)
  expect(
    feedback.markPositions(
      [graphics[1], graphics[1]],
      ['z', 'x'],
      reversedValues,
      {}
    )
  ).toBe(false)
  expect(feedback.markPositions(graphics.slice(1), ['x', 'z'], after)).toBe(
    false
  )
  expect(feedback.markPositions(graphics.reverse(), ['x', 'z'], after)).toBe(
    false
  )
  feedback.refresh()
  expect(groupCenter(model, 'group', 0)).toBe(5)
  expect(readBounds).toHaveBeenCalledTimes(2)
  expect(feedback.markPositions(graphics.reverse(), ['x', 'z'], after)).toBe(
    false
  )
  feedback.dispose()
})

it('shares one group reduction across bounds, the inspector axes and a selection until invalidated', () => {
  const members = ['a', 'b']
  const data = new Map(
    members.map((id, i) => [
      id,
      {
        linearBounds: { min: [-1, 0, -2], max: [1, 1, 3] },
        member: { position: [i * 10, 0, 0] }
      }
    ])
  )
  let reads = 0
  const model = Object.assign(new MemberGeometry({} as Core), {
    rows: {
      get(id: string) {
        if (data.has(id)) {
          reads++
        }

        return data.get(id)
      }
    },
    hierarchy: {
      rows: new Map<string, unknown>([
        ['g', { group: true, members }],
        ...members.map((id) => [id, { parentId: 'g' }] as [string, unknown])
      ])
    }
  }) as MemberGeometry

  const axes = () => [0, 1, 2].map((axis) => groupCenter(model, 'g', axis))

  expect(model.readBounds(['g'])).toEqual({ min: [-1, 0, -2], max: [11, 1, 3] })
  expect(axes()).toEqual([5, 0.5, 0.5])
  expect(reads).toBe(2)
  const entry = data.get('a')

  if (!entry) {
    throw new Error('Missing test member')
  }

  entry.member.position[0] = -8
  model.invalidateBounds('a')
  model.invalidateBounds('a')
  expect(reads).toBe(2)
  expect(axes()).toEqual([1, 0.5, 0.5])
  expect(reads).toBe(4)
})

it('skips group resolution only for the exact leaf selection', () => {
  const members = ['a', 'b']
  const graphics = members.map((label) => ({
    label
  })) as import('@asyra/core').RenderGraphics[]
  const get = vi.fn((id: string) =>
    id === 'group' ? { group: true, members: ['b'] } : undefined
  )
  const model = {
    hierarchy: { rows: { get } },

    linearBoundsFor: () => ({ min: [-1, -1, -1], max: [1, 1, 1] })
  } as unknown as MemberGeometry
  const direct = preparePositionExtents(
    model,
    graphics,
    members,
    new Set(members),
    {}
  )

  expect(direct?.groups.size).toBe(0)
  expect(get).not.toHaveBeenCalled()
  const grouped = preparePositionExtents(
    model,
    graphics,
    members,
    new Set(['a', 'group']),
    {}
  )

  expect(grouped?.groups.get('group')?.indices).toEqual([1])
  expect(get).toHaveBeenCalledWith('group')
})

it('shows touched bounds during a marquee and reuses the same projected geometry until invalidated', () => {
  const core = {
    projectSpatialPoint: ([x, y]: number[]) => ({ point: { x, y }, depth: 0 }),

    unregisterRenderLayer: vi.fn()
  } as unknown as Core
  const ids = new Set<string>()
  const bounds = vi.fn(() => ({ min: [1, 1, 1], max: [5, 5, 5] }))
  const readBounds = vi.fn(() => bounds())
  const model = {
    rows: new Map(
      ['a', 'locked', 'hidden'].map((id) => [
        id,
        {
          id,

          get bounds() {
            return bounds()
          }
        }
      ])
    ),

    hierarchy: {
      isVisible: (id: string) => id !== 'hidden',

      isLocked: (id: string) => id === 'locked'
    },
    readBounds
  } as unknown as MemberGeometry
  const feedback = createSelectionFeedback(core, model, () => ({
    ids,
    hover: null
  }))
  const box = { start: { x: 0, y: 0 }, end: { x: 2, y: 2 } }

  expect(feedback.marquee(box)).toEqual(['a'])
  feedback.registration.update?.()
  expect(feedback.snapshot()).toMatchObject({ selected: 0, edges: 12 })
  expect(feedback.marquee({ ...box, end: { x: -3, y: -3 } })).toEqual([])
  feedback.registration.update?.()
  expect(feedback.snapshot().edges).toBe(0)
  expect(readBounds).not.toHaveBeenCalled()
  expect(bounds).toHaveBeenCalledOnce()
  feedback.refresh()
  feedback.marquee(box)
  expect(bounds).toHaveBeenCalledTimes(2)
  feedback.marquee(null)
  feedback.registration.update?.()
  expect(feedback.snapshot().edges).toBe(0)
  expect(ids.size).toBe(0)
  feedback.dispose()
})

import { RenderGraphics } from '@asyra/core'
import { getElementGeometryLocalBounds } from '@asyra/utils'
import { expect, it, vi } from 'vitest'
import { prepareArrowPresentation } from '../../domain/arrow-label'
import { createValues } from '../../domain/model'
import { createBoardStrategy } from '../strategy'

it('retains the arrowhead across direct route updates and drops it on style changes', () => {
  const g = new RenderGraphics()
  const arrowPresentations = new Map()
  const strategy = createBoardStrategy(undefined, undefined, {
    arrowPresentations,
    translation: { observe: vi.fn() }
  })
  const data = {
    ...createValues('arrow'),
    id: 'link',
    x: 12,
    y: 15
  } as Parameters<typeof strategy>[1]

  const route = (x: number, y: number) => [
    { x, y },
    { x: 120, y },
    { x: 120, y: 0 },
    { x: 240, y: 0 }
  ]

  let points = [
    { x: 0, y: 0 },
    { x: 240, y: 0 }
  ]

  arrowPresentations.set(
    data.id,
    prepareArrowPresentation(points, undefined, 0.5, 2)
  )
  strategy(g, { ...data, resolvedPoints: points })
  const head = g.children[0]

  expect(strategy.directPropertyKeys).toContain('resolvedPoints')
  expect(head).toBeDefined()
  const line = vi.spyOn(g, 'lineTo')

  const update = (next: typeof points) => {
    arrowPresentations.set(
      data.id,
      prepareArrowPresentation(next, undefined, 0.5, 2)
    )
    strategy.updateProperty?.(g, 'resolvedPoints', points, next)
    points = next
  }

  update(route(35, 50))
  expect(g.children[0]).toBe(head)
  expect(head?.position.x).toBe(240)
  expect(line.mock.calls).toEqual([
    [120, 50],
    [120, 0],
    [240, 0]
  ])
  expect(
    getElementGeometryLocalBounds(
      g as Parameters<typeof getElementGeometryLocalBounds>[0]
    )
  ).toMatchObject({ x: 23, y: -12, width: 229, height: 74 })
  update(route(40, -25))
  expect(g.children[0]).toBe(head)
  expect(line.mock.calls.slice(-3)).toEqual([
    [120, -25],
    [120, 0],
    [240, 0]
  ])
  update([
    { x: 40, y: -25 },
    { x: 40, y: 25 }
  ])
  expect(head?.rotation).toBeCloseTo(Math.PI / 2)
  expect(head?.position.y).toBe(25)
  strategy.updateProperty?.(g, 'x', 12, 21)
  strategy.updateProperty?.(g, 'rotation', 0, 1)
  expect(g.x).toBe(21)
  expect(g.rotation).toBe(1)
  strategy(g, { ...data, resolvedPoints: points, borderStyle: 'dashed' })
  expect(g.children).toHaveLength(0)
})

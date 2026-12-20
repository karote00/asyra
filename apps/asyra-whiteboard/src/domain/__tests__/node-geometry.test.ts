// @vitest-environment node
import { expect, it } from 'vitest'
import { createNodeRegistry } from '../extensions'
import { prepareShape } from '../shape-path'
import { hitNode, resolveAnchor } from '../geometry'
import { resizeFromAnchor } from '../transform'
import { createValues } from '../model'

const definition = {
  id: 'ticket',
  name: 'Ticket',
  fields: {},
  polygon: [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5]
  ],
  ports: { out: [0.75, 0.25] },
  resize: { minWidth: 100, proportional: true }
} as const

it('uses the same projected outline for picking, rendering and bound ports', () => {
  const registry = createNodeRegistry([definition])
  const node = {
    id: 'a',
    parentId: '',
    ...createValues('rectangle', { x: 0, y: 0, width: 200, height: 100 }),
    nodeType: 'ticket'
  }
  const schema = registry.require('ticket')
  const { shapeOutline } = prepareShape(node, schema.polygon)

  expect(hitNode(node, { x: 5, y: 5 }, undefined, 1, shapeOutline)).toBe(false)
  expect(hitNode(node, { x: 100, y: 50 }, undefined, 1, shapeOutline)).toBe(
    true
  )
  expect(
    resolveAnchor(
      { targetId: 'a', u: 1, v: 0 },
      { x: 0, y: 0 },
      new Map([['a', node]]),
      undefined,
      registry.geometry
    )
  ).toEqual({ x: 150, y: 25 })
  expect(
    resizeFromAnchor(
      node,
      { x: 200, y: 100 },
      { x: 10, y: 5 },
      'se',
      false,
      schema.resize
    )
  ).toEqual({ width: 100, height: 50, x: 0, y: 0 })
})
it('rejects invalid custom geometry before registration', () => {
  for (const patch of [
    {
      polygon: [
        [0, 0],
        [1, 1],
        [0, 1]
      ]
    },
    { ports: { out: [1.5, 0.5] } },
    { resize: { minWidth: Infinity } }
  ] as const) {
    expect(() => createNodeRegistry([{ ...definition, ...patch }])).toThrow()
  }
})

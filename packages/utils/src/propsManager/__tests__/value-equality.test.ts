import { expect, it } from 'vitest'
import * as lodashModule from 'lodash'
import { arePropertyValuesEqual } from '../value-equality.js'

const isEqual = (lodashModule.default ?? lodashModule).isEqual

it('preserves numeric equality, order and length for property tuples', () => {
  const values = [
    [],
    [0],
    [-0],
    [NaN],
    [Infinity],
    [-Infinity],
    [0, 1, 2],
    [0, 1, 3],
    [NaN, -0, Infinity],
    [NaN, 0, Infinity]
  ]

  for (const left of values) {
    for (const right of values) {
      expect(arePropertyValuesEqual(left, right)).toBe(isEqual(left, right))
      expect(arePropertyValuesEqual(left, [...right])).toBe(
        isEqual(left, right)
      )
    }
  }
})

it('preserves generic equality for compound, sparse and cyclic values', () => {
  const cycleA: unknown[] = [1]
  const cycleB: unknown[] = [1]

  cycleA.push(cycleA)
  cycleB.push(cycleB)
  const values: unknown[] = [
    undefined,
    null,
    0,
    -0,
    NaN,
    1,
    '1',
    false,
    {},
    { x: 1 },
    { x: 1 },
    { x: [1, 2] },
    [],
    new Array(2),
    [undefined, undefined],
    [1, undefined],
    [1, '2'],
    [1, 2],
    [1, { x: 2 }],
    [1, { x: 2 }],
    cycleA,
    cycleB,
    new Float32Array([1, 2]),
    new Float32Array([1, 2]),
    new Date(10),
    new Date(10),
    new Date(11),
    new Map([['x', 1]]),
    new Map([['x', 1]]),
    new Set([1, 2]),
    new Set([2, 1]),
    Object.assign([1, 2], { extra: 3 }),
    Object.assign([1, 2], { extra: 4 })
  ]

  for (const left of values) {
    for (const right of values) {
      expect(arePropertyValuesEqual(left, right)).toBe(isEqual(left, right))
    }
  }
})

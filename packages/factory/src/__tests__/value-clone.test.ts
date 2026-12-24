import { describe, expect, it, vi } from 'vitest'
import {
  cloneValue,
  deepFreezeValue,
  isDeeplyFrozenValue
} from '../value-clone.js'

describe('Factory owned deep-freeze evidence', () => {
  it('does not traverse the same immutable graph again at later handoff layers', () => {
    const nested = { value: 1 }
    let nestedReads = 0
    const evidence = {}

    Object.defineProperty(evidence, 'nested', {
      enumerable: true,

      get: () => {
        nestedReads += 1

        return nested
      }
    })

    expect(deepFreezeValue(evidence)).toBe(evidence)
    expect(nestedReads).toBe(1)
    expect(Object.isFrozen(evidence)).toBe(true)
    expect(Object.isFrozen(nested)).toBe(true)

    expect(deepFreezeValue(evidence)).toBe(evidence)
    expect(nestedReads).toBe(1)
  })

  it('recognizes Factory-owned frozen evidence without a recursive scan', () => {
    const nested = { value: 1 }
    let nestedReads = 0
    const evidence = {}

    Object.defineProperty(evidence, 'nested', {
      enumerable: true,

      get: () => {
        nestedReads += 1

        return nested
      }
    })

    deepFreezeValue(evidence)
    const readsAfterOwnerFreeze = nestedReads

    expect(isDeeplyFrozenValue(evidence)).toBe(true)
    expect(nestedReads).toBe(readsAfterOwnerFreeze)
  })

  it('does not trust an externally shallow-frozen container as owner evidence', () => {
    const nested = { value: 1 }
    const external = Object.freeze({ nested })

    expect(isDeeplyFrozenValue(external)).toBe(false)
    expect(Object.isFrozen(nested)).toBe(false)
  })
})

describe('Factory value snapshots', () => {
  it('copies ordinary array items without defining a property descriptor per item', () => {
    const shared = { positions: [1, 2] }
    const source = [1, 'a', undefined, shared, shared]
    const define = vi.spyOn(Object, 'defineProperty')
    let copy: typeof source
    let definitions: number

    try {
      copy = cloneValue(source)
      definitions = define.mock.calls.filter(
        ([target]) => target === copy
      ).length
    } finally {
      define.mockRestore()
    }

    expect(definitions).toBe(0)
    expect(copy).toEqual(source)
    expect(copy[3]).toBe(copy[4])
    expect(copy[3]).not.toBe(shared)
    shared.positions.push(3)
    expect(copy[3]).toEqual({ positions: [1, 2] })
  })

  it('retains holes, explicit undefined, hidden entries, symbol keys and cycles', () => {
    const tag = Symbol('metadata')
    const source: unknown[] = new Array(7)

    source[1] = undefined
    Object.defineProperty(source, '2', { value: 'hidden' })
    source[3] = source
    Object.defineProperty(source, tag, { value: source, enumerable: true })
    const copy = cloneValue(source)

    expect(copy).toHaveLength(7)
    expect(0 in copy).toBe(false)
    expect(1 in copy).toBe(true)
    expect(Object.getOwnPropertyDescriptor(copy, '2')).toMatchObject({
      value: 'hidden',
      enumerable: false
    })
    expect(copy[3]).toBe(copy)
    expect(Reflect.get(copy, tag)).toBe(copy)
  })
})

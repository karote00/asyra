import { describe, it, expect, vi } from 'vitest'
import { Setter } from '../setter.js'
import type { ComputedAttrs } from '../sceneTree/instanceTypes.js'
import { EntityTypes } from '../sceneTree/index.js'

const deep = vi.hoisted(() => ({ clone: vi.fn(), compare: vi.fn() }))

vi.mock('lodash', async (load) => {
  const actual = await load<typeof import('lodash')>()
  const original = (actual as { default?: typeof actual }).default ?? actual
  const monitored = {
    ...original,

    cloneDeep: (value: unknown) => {
      deep.clone(value)

      return original.cloneDeep(value)
    },

    isEqual: (a: unknown, b: unknown) => {
      deep.compare(a, b)

      return original.isEqual(a, b)
    }
  }

  return { ...monitored, default: monitored }
})

// Mock data structure representing an element with required ComputedAttrs
interface MockElementData extends ComputedAttrs {
  children: string[]
  metadata: { name: string; visible: boolean }
}

describe('Setter - Change Tracking System', () => {
  describe('get/set operations', () => {
    it('keeps numeric changes scalar and preserves structural snapshots and equality', () => {
      const record = vi.fn()
      const setter = new Setter<MockElementData>(record)

      setter.data = {
        id: 'one',
        x: 0,
        children: []
      } as unknown as MockElementData
      deep.clone.mockClear()
      deep.compare.mockClear()
      for (const value of [-0, 2.5, Number.NaN, Number.NaN, 0]) {
        setter.set('x', value)
      }

      expect(record).toHaveBeenCalledTimes(3)
      expect(deep.clone).not.toHaveBeenCalled()
      expect(deep.compare).not.toHaveBeenCalled()
      const names = ['two']

      setter.set('children', names)
      names.push('three')
      expect(record.mock.calls[3][0].after).toEqual(['two'])
      expect(deep.clone).toHaveBeenCalledTimes(2)
      expect(deep.compare).toHaveBeenCalledOnce()
    })

    it('should demonstrate how element properties are accessed safely', () => {
      // Demonstrates: Safe property access with validation
      const changeCallback = vi.fn()
      const setter = new Setter<MockElementData>(changeCallback)

      setter.data = {
        id: 'rect-1',
        type: 'rect',
        name: 'Rectangle',
        x: 100,
        y: 200,
        width: 50,
        height: 30,
        rotation: 0,
        fills: [],
        strokes: [],
        children: [],
        metadata: { name: 'Rectangle', visible: true }
      }

      // Shows how properties are safely accessed
      expect(setter.get('x')).toBe(100)
      expect(setter.get('metadata')).toEqual({
        name: 'Rectangle',
        visible: true
      })
    })

    it('should prevent access to non-existent properties', () => {
      // Demonstrates: Type safety and error handling
      const changeCallback = vi.fn()
      const setter = new Setter<MockElementData>(changeCallback)

      setter.data = {
        id: 'test',
        type: 'rect',
        name: 'Test',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        rotation: 0,
        fills: [],
        strokes: [],
        children: [],
        metadata: { name: 'Test', visible: true }
      } as MockElementData

      expect(() => setter.get('nonExistent' as keyof MockElementData)).toThrow(
        'Not allow to get value which is not in entity data.'
      )
    })
  })

  describe('change tracking', () => {
    it('signals a semantic write before change callbacks and listeners', () => {
      const order: string[] = []
      const changeCallback = vi.fn(() => order.push('change'))
      const onCanonicalWrite = vi.fn(() => order.push('canonical'))
      const setter = new Setter<MockElementData>(
        changeCallback,
        onCanonicalWrite
      )

      setter.data = {
        id: 'rect-1',
        type: 'rect',
        name: 'Rectangle',
        x: 100,
        y: 200,
        width: 50,
        height: 30,
        rotation: 0,
        fills: [],
        strokes: [],
        children: [],
        metadata: { name: 'Rectangle', visible: true }
      }
      setter.on(() => order.push('listener'))

      setter.set('x', 150)
      setter.set('x', 150)

      expect(order).toEqual(['canonical', 'change', 'listener'])
      expect(onCanonicalWrite).toHaveBeenCalledTimes(1)
    })

    it('should demonstrate how element modifications are tracked for undo/redo', () => {
      // Demonstrates: Critical change tracking for transaction system
      const changeCallback = vi.fn()
      const setter = new Setter<MockElementData>(changeCallback)

      setter.data = {
        id: 'rect-1',
        type: 'rect',
        name: 'Rectangle',
        x: 100,
        y: 200,
        width: 50,
        height: 30,
        rotation: 0,
        fills: [],
        strokes: [],
        children: [],
        metadata: { name: 'Rectangle', visible: true }
      }

      // Modify position - this should be tracked for undo/redo
      setter.set('x', 150)

      expect(changeCallback).toHaveBeenCalledWith({
        id: 'rect-1',
        key: 'x',
        before: 100,
        after: 150
      })
    })

    it('should handle complex object changes with deep cloning', () => {
      // Demonstrates: How nested object changes are properly tracked
      const changeCallback = vi.fn()
      const setter = new Setter<MockElementData>(changeCallback)

      setter.data = {
        id: 'rect-1',
        type: 'rect',
        name: 'Rectangle',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        rotation: 0,
        fills: [],
        strokes: [],
        children: ['child-1', 'child-2'],
        metadata: { name: 'Rectangle', visible: true }
      }

      const newMetadata = { name: 'Updated Rectangle', visible: false }

      setter.set('metadata', newMetadata)

      expect(changeCallback).toHaveBeenCalledWith({
        id: 'rect-1',
        key: 'metadata',
        before: { name: 'Rectangle', visible: true },
        after: { name: 'Updated Rectangle', visible: false }
      })
    })

    it('should handle array modifications correctly', () => {
      // Demonstrates: How array changes (like children) are tracked
      const changeCallback = vi.fn()
      const setter = new Setter<MockElementData>(changeCallback)

      setter.data = {
        id: 'group-1',
        type: EntityTypes.GROUP,
        name: 'Group',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        rotation: 0,
        fills: [],
        strokes: [],
        children: ['child-1'],
        metadata: { name: 'Group', visible: true }
      }

      setter.set('children', ['child-1', 'child-2', 'child-3'])

      expect(changeCallback).toHaveBeenCalledWith({
        id: 'group-1',
        key: 'children',
        before: ['child-1'],
        after: ['child-1', 'child-2', 'child-3']
      })
    })
  })
})

it('honors late listeners, removal and registration during active delivery', () => {
  const setter = new Setter<MockElementData>(() => undefined)
  const change = { id: 'late', key: 'x', before: 0, after: 1 }
  const calls: number[] = []

  setter.emitChange(change)

  const second = () => calls.push(2)

  const stop = setter.on(() => {
    calls.push(1)
    stop()
    setter.on(second)
  })

  setter.emitChange(change)
  setter.emitChange(change)
  expect(calls).toEqual([1, 2, 2])
})

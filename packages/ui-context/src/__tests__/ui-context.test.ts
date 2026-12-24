import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UIContext } from '../ui-context.js'
import { propertyRegistry } from '../property-registry.js'
import { BehaviorSubject } from 'rxjs'
import { ComputedAttrs, MIXED_STRING } from '@asyra/utils'

describe('UIContext', () => {
  let uiContext: UIContext

  beforeEach(() => {
    vi.clearAllMocks()
    propertyRegistry.clear()

    uiContext = new UIContext()
  })

  it('should register properties and expose their subjects', () => {
    uiContext.registerProperty<number>('zoom', { defaultValue: 1 })

    const subject = uiContext.getSubject<number>('zoom')

    expect(subject).toBeInstanceOf(BehaviorSubject)
    expect(uiContext.get<number>('zoom')).toBe(1)
  })

  it('shares one ID read across pending fields and publishes in registration order', () => {
    const ui = new UIContext()
    const resolve = vi.fn(
      (id: string) =>
        ({
          id,
          x: Number(id),
          width: 10
        }) as ComputedAttrs
    )
    const getList = vi.fn((): ComputedAttrs[] => [])
    const selection = ui.observeSelection((selectedIds) => ({
      selectedIds,
      getComputed: resolve,

      get elements() {
        return getList()
      }
    }))
    const order: string[] = []

    for (const key of ['x', 'width']) {
      ui.registerProperty(key, {
        defaultValue: 0,
        aggregate: true,
        triggers: { onSelectionChange: true }
      })
      ui.onChange(key, () => order.push(key))
    }

    order.length = 0
    const ids = new Set(['1', '2', '3'])

    selection.select(ids)
    expect(order).toEqual(['x', 'width'])
    expect(ui.get('x')).toBe(MIXED_STRING)
    expect(ui.get('width')).toBe(10)
    expect(resolve.mock.calls.flat()).toEqual([...ids])
    expect(getList).not.toHaveBeenCalled()
    selection.select(new Set())
    expect(ui.get('width')).toBe(0)
    expect(resolve).toHaveBeenCalledTimes(3)
    selection.dispose()
    selection.select(ids)
    expect(ids.size).toBe(3)
    expect(resolve).toHaveBeenCalledTimes(3)
  })

  it('should sync values from a source observable', () => {
    const source$ = new BehaviorSubject<number>(1)

    uiContext.registerProperty<number>('zoom', {
      defaultValue: 1,
      source$: source$
    })

    source$.next(2)
    expect(uiContext.get<number>('zoom')).toBe(2)
  })

  it('should recompute aggregate properties with consistent values', () => {
    uiContext.registerProperty<number | string>('x', {
      defaultValue: 0,
      aggregate: true
    })

    const context = {
      selectedIds: new Set(['1', '2']),
      elements: [
        {
          id: '1',
          type: 'rect',
          name: 'rect 1',
          x: 10
        } as ComputedAttrs,
        {
          id: '2',
          type: 'rect',
          name: 'rect 2',
          x: 10
        } as ComputedAttrs
      ]
    }

    uiContext.recomputeProperties(['x'], context)
    expect(uiContext.get('x')).toBe(10)
  })

  it('should recompute aggregate properties with MIXED_STRING for mixed values', () => {
    uiContext.registerProperty<number | string>('x', {
      defaultValue: 0,
      aggregate: true
    })

    const context = {
      selectedIds: new Set(['1', '2']),
      elements: [
        {
          id: '1',
          type: 'rect',
          name: 'rect 1',
          x: 10
        } as ComputedAttrs,
        {
          id: '2',
          type: 'rect',
          name: 'rect 2',
          x: 15
        } as ComputedAttrs
      ]
    }

    uiContext.recomputeProperties(['x'], context)
    expect(uiContext.get('x')).toBe(MIXED_STRING)
  })

  it('stops the default aggregate at the first disagreement and reads later rows again when values converge', () => {
    uiContext.registerProperty<number | string>('left', {
      defaultValue: 0,
      emptyValue: 'empty',
      aggregate: true,
      aggregateKey: 'x'
    })
    const reads: number[] = []
    const values: (number | undefined)[] = [undefined, 0, 9, 3]
    const elements = values.map(
      (_, i) =>
        ({
          id: String(i),

          get x() {
            reads.push(i)

            return values[i]
          }
        }) as ComputedAttrs
    )

    const update = () => {
      reads.length = 0
      uiContext.recomputeProperties(['left'], {
        selectedIds: new Set(elements.map(({ id }) => id)),
        elements
      })

      return uiContext.get('left')
    }

    expect(update()).toBe(MIXED_STRING)
    expect(reads).toEqual([0, 1, 2])
    values[2] = 0
    expect(update()).toBe(MIXED_STRING)
    expect(reads).toEqual([0, 1, 2, 3])
    values[3] = 0
    expect(update()).toBe(0)
    values.fill(undefined)
    expect(update()).toBe('empty')
  })

  it('keeps structural equality, the original value and custom compute precedence', () => {
    uiContext.registerProperty('fills', { defaultValue: [], aggregate: true })
    const compute = vi.fn(() => 'custom')

    uiContext.registerProperty('caption', {
      defaultValue: '',
      aggregate: true,
      compute
    })
    const fills = [{ color: '#f00' }]
    const context = {
      selectedIds: new Set(['a', 'b']),
      elements: [
        { id: 'a', fills },
        { id: 'b', fills: [{ color: '#f00' }] }
      ] as unknown as ComputedAttrs[]
    }

    uiContext.recomputeProperties(['fills', 'caption'], context)
    expect(uiContext.get('fills')).toBe(fills)
    expect(uiContext.get('caption')).toBe('custom')
    expect(compute).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should apply empty values when selection is empty', () => {
    uiContext.registerProperty<number | string>('x', {
      defaultValue: 0,
      aggregate: true,
      emptyValue: 123
    })

    uiContext.recomputeProperties(['x'], {
      selectedIds: new Set(),
      elements: []
    })

    expect(uiContext.get('x')).toBe(123)
  })
})

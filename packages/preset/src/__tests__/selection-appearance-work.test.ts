// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { UIContext } from '@asyra/ui-context'
import { MIXED_STRING, type ComputedAttrs } from '@asyra/utils'
import { registerUIContextProperties } from '../ui/register-properties.js'
import type { PresetCoreAPIs } from '../types.js'

function appearance() {
  const ui = new UIContext()

  registerUIContextProperties({
    defineUIProperty: ui.registerProperty.bind(ui),

    getSystemPropertyObservable: () => undefined
  } as unknown as PresetCoreAPIs)

  return (key: string, elements: object[]) => {
    ui.recomputeProperties([key], {
      selectedIds: new Set(elements.map((_, i) => String(i))),
      elements: elements as ComputedAttrs[]
    })

    return ui.get(key)
  }
}

it.each(['fills', 'strokes'])(
  'reads %s only through the first conclusive disagreement',
  (key) => {
    const compute = appearance()
    const read = vi.fn()
    const row = {
      id: 'sample',
      kind: 'solid',
      color: '#ff0000',
      opacity: 1,
      width: 4
    }
    const different = { ...row, width: 8, color: '#ffffff' }
    const last = Object.defineProperty({}, key, { get: read })
    const first = { [key]: [row] }

    expect(compute(key, [first, { [key]: [different] }, last])).toBe(
      MIXED_STRING
    )
    expect(compute(key, [first, {}, last])).toBe(MIXED_STRING)
    expect(read).not.toHaveBeenCalled()
    expect(
      compute(key, [first, { [key]: [{ ...row, id: 'second' }] }])
    ).toMatchObject([{ ids: ['sample'] }])
    expect(compute(key, [{}, {}])).toEqual([])
    expect(compute(key, [])).toEqual([])
  }
)

it.each(['fills', 'strokes'])(
  'uses the leading %s IDs and only reopens mixed values on removal',
  (key) => {
    const ui = new UIContext()

    registerUIContextProperties({
      defineUIProperty: ui.registerProperty.bind(ui),

      getSystemPropertyObservable: () => undefined
    } as unknown as PresetCoreAPIs)
    const read = vi.fn((id: string) => [
      {
        id,
        kind: 'solid',
        color: id === 'other' ? '#123456' : '#ff0000',
        opacity: 1,
        width: id === 'other' ? 8 : 4
      }
    ])
    const updates = ui.observeSelection((selectedIds) => ({
      selectedIds,
      elements: [],

      getComputed: (id) =>
        ({
          get [key]() {
            return read(id)
          }
        }) as ComputedAttrs
    }))
    let previous = new Set(['a', 'b'])

    updates.select(previous)

    const select = (ids: string[]) => {
      const current = new Set(ids)

      read.mockClear()
      updates.select(current, {
        previous,
        current,
        added: ids.filter((id) => !previous.has(id)),
        removed: [...previous].filter((id) => !current.has(id))
      })
      previous = current
    }

    select(['c', 'a', 'b'])
    expect(ui.get(key)).toMatchObject([{ ids: ['c'] }])
    select(['c', 'a'])
    expect(read).not.toHaveBeenCalled()
    select(['other', 'c', 'a'])
    expect(ui.get(key)).toBe(MIXED_STRING)
    select(['other', 'c', 'a', 'd'])
    expect(read).not.toHaveBeenCalled()
    select(['c', 'a', 'd'])
    expect(ui.get(key)).toMatchObject([{ ids: ['c'] }])
    updates.dispose()
  }
)

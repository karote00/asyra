import { it, expect } from 'vitest'
import { fillFormats } from '../fill-formats.js'

it.each(fillFormats)(
  'round trips red and preserves opacity through $id',
  (format) => {
    const red = { h: 0, s: 1, v: 1, a: 0.4 }
    const result = format.fromValues(format.toValues(red), red)

    expect(result).toEqual(red)
  }
)
it.each([
  ['hex', ['no-color']],
  ['rgb', ['256', '0', '0']],
  ['hsl', ['0', '101', '50']]
] as const)('rejects invalid %s channels', (id, values) => {
  const format = fillFormats.find((item) => item.id === id)

  expect(format?.fromValues([...values], { h: 0, s: 0, v: 0, a: 1 })).toBeNull()
})

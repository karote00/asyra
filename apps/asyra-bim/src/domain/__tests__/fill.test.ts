import { it, expect } from 'vitest'
import { admitFill, solidFill } from '../fill.js'
import { admitMember, defaultMember } from '../member.js'

it('admits and freezes the supported shared solid Fill semantics', () => {
  expect(solidFill(0x336699)).toEqual({
    kind: 'solid',
    color: '#336699',
    opacity: 1
  })
  const fill = admitFill({ kind: 'solid', color: '#ABCDEF', opacity: 0.45 })

  expect(fill.color).toBe('#abcdef')
  expect(Object.isFrozen(fill)).toBe(true)
  expect(admitMember({ ...defaultMember, fill }).fill).toEqual(fill)
})
it.each([NaN, -1, 0x1000000, 1.5])('rejects invalid legacy RGB %s', (value) => {
  expect(() => solidFill(value)).toThrow()
})
it.each([
  { kind: 'gradient', color: '#ffffff', opacity: 1 },
  { kind: 'solid', color: '#12345g', opacity: 1 },
  { kind: 'solid', color: '#ffffff', opacity: NaN },
  { kind: 'solid', color: '#ffffff', opacity: -0.1 },
  { kind: 'solid', color: '#ffffff', opacity: 1.1 },
  { kind: 'solid', color: '#ffffff', opacity: 1, ignored: true }
])('rejects unsupported material data %j', (fill) => {
  expect(() => admitMember({ ...defaultMember, fill })).toThrow()
})

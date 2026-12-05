import { describe, expect, it } from 'vitest'
import { memberSchema } from '../schema.js'
import { defaultMember } from '../../domain/member.js'

describe('member property schema', () => {
  it('uses semantic admission for runtime and load validation', () => {
    const { name: _name, ...data } = defaultMember
    const field = memberSchema.fields[0]

    expect(field.validate?.(data)).toBe(true)
    expect(field.validate?.({ ...data, position: [0, Infinity, 0] })).toBe(
      false
    )
    expect(field.validate?.({ ...data, geometry: { kind: 'unknown' } })).toBe(
      false
    )
    expect(field.validate?.(null)).toBe(false)
    expect(field.validate?.(defaultMember)).toBe(false)
    expect(field.validate?.(field.defaultValue)).toBe(true)
  })
})

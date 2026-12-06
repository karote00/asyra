import { describe, expect, it } from 'vitest'
import { memberSchema } from '../schema.js'
import { defaultMember, memberPropertyFields } from '../../domain/member.js'

describe('member property schema', () => {
  it('admits each independently editable field and rejects invalid values', () => {
    expect(memberSchema.fields.map((field) => field.key)).toEqual(
      memberPropertyFields
    )
    for (const field of memberSchema.fields) {
      expect(field.validate?.(field.defaultValue)).toBe(true)
      expect(field.validate?.(null)).toBe(false)
      expect(field.validate?.(defaultMember)).toBe(false)
    }

    const position = memberSchema.fields.find(
      (field) => field.key === 'position'
    )

    expect(position?.validate?.([0, Infinity, 0])).toBe(false)
    expect(position?.validate?.(Array(3))).toBe(false)
    expect(position?.validate?.([0, 0])).toBe(false)
    expect(
      memberSchema.fields
        .find((field) => field.key === 'geometry')
        ?.validate?.({ kind: 'unknown' })
    ).toBe(false)
  })
})

import { describe, expect, it, vi } from 'vitest'
import type {
  Core,
  PropertyComponentDefinition,
  ComponentDefinition
} from '@asyra/core'
import { memberPropertySchemas, registerMemberSchema } from '../schema.js'
import { defaultMember, memberPropertyFields } from '../../domain/member.js'

describe('member property schema', () => {
  it('validates a position without freezing a duplicate admission result', () => {
    const freeze = vi.spyOn(Object, 'freeze')
    const valid = memberPropertySchemas.position.fields[0].validate?.([1, 2, 3])
    const calls = freeze.mock.calls.length

    freeze.mockRestore()
    expect(valid).toBe(true)
    expect(calls).toBe(0)
  })
  it('registers one independent owner for every semantic field and leaves metadata in Scene Tree', () => {
    const properties: PropertyComponentDefinition[] = []
    const components: ComponentDefinition[] = []
    const core = {
      definePropertyComponent: (definition: PropertyComponentDefinition) =>
        properties.push(definition),

      defineComponent: (definition: ComponentDefinition) =>
        components.push(definition)
    } as unknown as Core

    registerMemberSchema(core)
    expect(properties.map(({ valueKeys }) => valueKeys).sort()).toEqual(
      memberPropertyFields.map((field) => [field]).sort()
    )
    expect(new Set(properties.map(({ type }) => type)).size).toBe(
      memberPropertyFields.length
    )
    const member = components.find(({ type }) => type === 'model-member')

    expect(member?.properties).toHaveLength(memberPropertyFields.length)
    for (const relation of member?.properties ?? []) {
      expect(relation.alias).toHaveLength(1)
      expect(relation.schema?.fields.map(({ key }) => key)).toEqual(
        relation.alias
      )
    }
  })
  it('admits each independently editable field and rejects invalid values', () => {
    const fields = Object.values(memberPropertySchemas).flatMap(
      ({ fields }) => fields
    )

    expect(fields.map((field) => field.key).sort()).toEqual(
      [...memberPropertyFields].sort()
    )
    expect(
      memberPropertySchemas.geometry.fields.some(
        ({ key }) => key === 'position'
      )
    ).toBe(false)
    expect(memberPropertySchemas.position.fields.map(({ key }) => key)).toEqual(
      ['position']
    )
    for (const field of fields) {
      expect(field.validate?.(field.defaultValue)).toBe(true)
      expect(field.validate?.(null)).toBe(false)
      expect(field.validate?.(defaultMember)).toBe(false)
    }

    const position = memberPropertySchemas.position.fields.find(
      (field) => field.key === 'position'
    )

    expect(position?.validate?.([0, Infinity, 0])).toBe(false)
    expect(position?.validate?.(Array(3))).toBe(false)
    expect(position?.validate?.([0, 0])).toBe(false)
    expect(
      memberPropertySchemas.geometry.fields
        .find((field) => field.key === 'geometry')
        ?.validate?.({ kind: 'unknown' })
    ).toBe(false)
  })
})

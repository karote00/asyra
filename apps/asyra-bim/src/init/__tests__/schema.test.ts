import { describe, expect, it, vi } from 'vitest'
import type {
  Core,
  PropertyComponentDefinition,
  ComponentDefinition
} from '@asyra/core'
import { memberPropertySchemas, registerMemberSchema } from '../schema.js'
import { defaultMember, memberPropertyFields } from '../../domain/member.js'

describe('member property schema', () => {
  it('validates independent solid fill values on their single property component', () => {
    const [color, opacity] = memberPropertySchemas.fill.fields

    expect(color.key).toBe('fillColor')
    expect(opacity.key).toBe('fillOpacity')
    expect(color.validate?.('#ffiibb')).toBe(false)
    expect(color.validate?.('#aaff00')).toBe(true)
    for (const value of [NaN, Infinity, -1, 1.01, '1']) {
      expect(opacity.validate?.(value)).toBe(false)
    }

    for (const value of [0, 0.5, 1]) {
      expect(opacity.validate?.(value)).toBe(true)
    }
  })
  it('validates a position without freezing a duplicate admission result', () => {
    const freeze = vi.spyOn(Object, 'freeze')
    const valid = memberPropertySchemas.position.fields[0].validate?.(1)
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
      memberPropertyFields
        .map(
          (field) =>
            (
              ({
                position: ['x', 'y', 'z'],
                fill: ['fillColor', 'fillOpacity']
              }) as Record<string, string[]>
            )[field] ?? [field]
        )
        .sort()
    )
    expect(new Set(properties.map(({ type }) => type)).size).toBe(
      memberPropertyFields.length
    )
    const member = components.find(({ type }) => type === 'model-member')

    expect(member?.properties).toHaveLength(memberPropertyFields.length)
    for (const relation of member?.properties ?? []) {
      expect(relation.alias).toHaveLength(
        ({ memberPosition: 3, memberFill: 2 } as Record<string, number>)[
          relation.name
        ] ?? 1
      )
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
      memberPropertyFields
        .flatMap(
          (key) =>
            (
              ({
                position: ['x', 'y', 'z'],
                fill: ['fillColor', 'fillOpacity']
              }) as Record<string, string[]>
            )[key] ?? [key]
        )
        .sort()
    )
    expect(
      memberPropertySchemas.geometry.fields.some(
        ({ key }) => key === 'position'
      )
    ).toBe(false)
    expect(memberPropertySchemas.position.fields.map(({ key }) => key)).toEqual(
      ['x', 'y', 'z']
    )
    for (const field of fields) {
      expect(field.validate?.(field.defaultValue)).toBe(true)
      expect(field.validate?.(null)).toBe(false)
      expect(field.validate?.(defaultMember)).toBe(false)
    }

    for (const field of memberPropertySchemas.position.fields) {
      expect(field.kind).toBe('number')
      for (const invalid of [NaN, Infinity, -10001, 10001, [1, 2, 3], '10']) {
        expect(field.validate?.(invalid)).toBe(false)
      }

      expect(field.validate?.(-10000)).toBe(true)
      expect(field.validate?.(10000)).toBe(true)
    }

    expect(
      memberPropertySchemas.geometry.fields
        .find((field) => field.key === 'geometry')
        ?.validate?.({ kind: 'unknown' })
    ).toBe(false)
  })
})

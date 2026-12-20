// @vitest-environment node
import { equivalentDeliveredSchema } from './schema-equivalence'
import lodash from 'lodash'
import * as nativeSchemaOwner from '@asyra/ai-agent-runtime/schema'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'
import { expect, it, vi } from 'vitest'
import {
  resolvedSchema,
  exactResultAlternatives
} from './delivery-result-schema'

const { isEqual } = lodash

it('keeps the audit oracle independent when native schema conversion drops a constraint', () => {
  const converter = vi
    .spyOn(nativeSchemaOwner, 'nativeToolInputSchema')
    .mockImplementation(() => ({ type: 'number' }))

  try {
    const required = { type: 'number', minimum: 5 }
    const weakened = { type: 'number', minimum: 0 }

    expect(exactResultAlternatives(required)).not.toEqual(
      exactResultAlternatives(weakened)
    )
    expect(converter).not.toHaveBeenCalled()
  } finally {
    converter.mockRestore()
  }
})

it('compares complete owner unions independent of nesting and rejects destructive contract edits', () => {
  const success = {
    type: 'object',
    additionalProperties: false,
    required: ['status', 'count'],
    properties: {
      status: { const: 'complete' },
      count: { type: 'integer', minimum: 0 }
    }
  }
  const failed = {
    type: 'object',
    additionalProperties: false,
    required: ['status', 'message'],
    properties: { status: { const: 'failed' }, message: { type: 'string' } }
  }
  const owner = { anyOf: [success, failed] }

  expect(
    exactResultAlternatives({ anyOf: [{ anyOf: [failed, success] }] })
  ).toEqual(exactResultAlternatives(owner))
  expect(
    exactResultAlternatives({
      type: 'object',
      required: ['result'],
      additionalProperties: false,
      properties: { result: { anyOf: [success, { anyOf: [failed, success] }] } }
    })
  ).toEqual(
    exactResultAlternatives({
      type: 'object',
      required: ['result'],
      additionalProperties: false,
      properties: { result: owner }
    })
  )
  expect(
    exactResultAlternatives({
      type: 'object',
      required: ['result'],
      additionalProperties: false,
      properties: {
        result: { anyOf: [{ anyOf: [failed, success], required: ['count'] }] }
      }
    })
  ).not.toEqual(
    exactResultAlternatives({
      type: 'object',
      required: ['result'],
      additionalProperties: false,
      properties: { result: owner }
    })
  )
  for (const broken of [
    { anyOf: [success] },
    { anyOf: [success, failed, {}] },
    { anyOf: [{ ...success, required: ['status'] }, failed] },
    {
      anyOf: [
        {
          ...success,
          properties: { ...success.properties, count: { type: 'number' } }
        },
        failed
      ]
    }
  ]) {
    expect(exactResultAlternatives(broken)).not.toEqual(
      exactResultAlternatives(owner)
    )
  }
})

it('audits unordered requirements without losing required fields or value constraints', () => {
  const owner = {
    type: 'object',
    additionalProperties: false,
    properties: {
      count: { type: 'integer', minimum: 1 },
      status: { enum: ['complete', 'partial'] }
    },
    required: ['status', 'count']
  }
  const equivalent = { ...owner, required: ['count', 'status'] }

  expect(resolvedSchema(owner)).toEqual(resolvedSchema(equivalent))
  for (const value of [
    { count: 1 },
    { status: 'complete' },
    { count: '1', status: 'complete' },
    { count: 0, status: 'complete' },
    { count: 1, status: 'failed' },
    { count: 1, status: 'complete', extra: true }
  ]) {
    expect(operationInputIssue(value, equivalent)).toBeDefined()
  }

  expect(
    operationInputIssue({ count: 1, status: 'partial' }, equivalent)
  ).toBeUndefined()
  for (const changed of [
    { ...owner, required: ['count'] },
    { ...owner, additionalProperties: true },
    {
      ...owner,
      properties: { ...owner.properties, count: { type: 'number', minimum: 1 } }
    },
    {
      ...owner,
      properties: {
        ...owner.properties,
        status: { enum: ['complete', 'failed'] }
      }
    }
  ]) {
    expect(resolvedSchema(changed)).not.toEqual(resolvedSchema(owner))
  }

  const observed = owner

  expect(
    operationInputIssue({ count: 1, status: 'complete' }, observed)
  ).toBeUndefined()
  expect(
    operationInputIssue(
      {
        count: 1,
        status: 'complete',
        toolOutcome: { status: 'success', settlement: 'completed', issues: [] }
      },
      observed
    )
  ).toBeDefined()
})

it('compares distributed inclusive branches without dropping their common constraints', () => {
  const count = { type: 'integer', minimum: 1 }
  const text = { type: 'string', minLength: 2 }
  const common = { description: 'Bounded value', not: { const: null } }
  const separate = {
    anyOf: [
      { ...common, anyOf: [count] },
      { ...common, anyOf: [text, count] }
    ]
  }
  const grouped = { anyOf: [{ ...common, anyOf: [count, text] }] }

  expect(equivalentDeliveredSchema(separate, grouped)).toBe(true)
  expect(equivalentDeliveredSchema(grouped, { anyOf: [count, text] })).toBe(
    false
  )
  expect(
    equivalentDeliveredSchema({ allOf: [count, { allOf: [count] }] }, count)
  ).toBe(true)
  expect(equivalentDeliveredSchema({ oneOf: [count, count] }, count)).toBe(
    false
  )
})

it('compares recursive delivered graphs without reference-index identities or hidden constraint loss', () => {
  const source = {
    type: 'object',
    properties: {
      value: { type: 'string', maxLength: 3 },
      children: { type: 'array', items: { $ref: '#' } }
    }
  }
  const delivered = {
    $ref: '#/$defs/node',
    $defs: {
      node: {
        type: 'object',
        properties: {
          value: { $ref: '#/$defs/text' },
          children: { $ref: '#/$defs/children' }
        }
      },
      text: { type: 'string', maxLength: 3 },
      children: { type: 'array', items: { $ref: '#/$defs/node' } }
    }
  }

  expect(equivalentDeliveredSchema(delivered, source)).toBe(true)
  expect(equivalentDeliveredSchema(source, delivered)).toBe(true)
  const changed = structuredClone(delivered)

  changed.$defs.text.maxLength = 4
  expect(equivalentDeliveredSchema(changed, source)).toBe(false)
  const sibling = {
    $ref: '#/$defs/value',
    maxLength: 2,
    $defs: { value: { type: 'string' } }
  }

  expect(
    equivalentDeliveredSchema(sibling, {
      allOf: [{ type: 'string' }, { maxLength: 2 }]
    })
  ).toBe(true)
  expect(equivalentDeliveredSchema(sibling, { type: 'string' })).toBe(false)
  expect(
    equivalentDeliveredSchema(
      { const: { required: ['a', 'b'] } },
      { const: { required: ['b', 'a'] } }
    )
  ).toBe(false)
  expect(() =>
    equivalentDeliveredSchema({ $ref: '#/$defs/missing' }, {})
  ).toThrow(/Missing schema reference/)
})

it('does not multiply leaf comparisons through nested equivalent inclusive branches', () => {
  let reads = 0
  const leftLeaf = {
    const: {
      get value() {
        reads++

        return 'literal'
      }
    }
  }
  const rightLeaf = { const: { value: 'literal' } }

  expect(equivalentDeliveredSchema(leftLeaf, rightLeaf)).toBe(true)
  const leafReads = reads
  let left: unknown = leftLeaf
  let right: unknown = rightLeaf

  for (let level = 0; level < 12; level++) {
    left = {
      anyOf: [{ type: 'null' }, { type: 'object', properties: { next: left } }]
    }
    right = {
      anyOf: [{ type: 'null' }, { type: 'object', properties: { next: right } }]
    }
  }

  reads = 0
  expect(equivalentDeliveredSchema(left, right)).toBe(true)
  expect(reads).toBe(leafReads)
})

it('keeps literal arrays ordered and preserves reference sibling intersections in the audit', () => {
  const literal = { const: { required: ['a', 'b'], $ref: 'literal' } }

  expect(exactResultAlternatives(literal)).not.toEqual(
    exactResultAlternatives({
      const: { required: ['b', 'a'], $ref: 'literal' }
    })
  )
  expect(
    exactResultAlternatives({ enum: [{ required: ['a', 'b'] }] })
  ).not.toEqual(exactResultAlternatives({ enum: [{ required: ['b', 'a'] }] }))
  const bounded = {
    $ref: '#/$defs/base',
    minimum: 0,
    $defs: { base: { type: 'number', minimum: 5 } }
  }

  expect(exactResultAlternatives(bounded)).not.toEqual(
    exactResultAlternatives({ type: 'number', minimum: 0 })
  )
  expect(
    exactResultAlternatives({ oneOf: [{ type: 'number' }, { type: 'number' }] })
  ).not.toEqual(exactResultAlternatives({ oneOf: [{ type: 'number' }] }))
})

it('rejects an extra permissive result branch in the delivered contract audit', () => {
  const canonical = {
    type: 'object',
    properties: { count: { type: 'integer', minimum: 0 } },
    required: ['count'],
    additionalProperties: false
  }
  const acceptsCanonical = isEqual(
    exactResultAlternatives({ anyOf: [canonical, {}] }),
    exactResultAlternatives(canonical)
  )

  expect(operationInputIssue({ count: -1 }, canonical)).toBeDefined()
  expect(
    operationInputIssue({ count: -1 }, { anyOf: [canonical, {}] })
  ).toBeUndefined()
  expect(acceptsCanonical).toBe(false)
})

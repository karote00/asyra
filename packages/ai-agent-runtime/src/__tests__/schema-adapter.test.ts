import { expect, it, vi } from 'vitest'
import {
  operationSchemaIssue,
  operationInputIssue as checkInput
} from '../schema/validation.js'
import { createAiToolContract, inspectAiToolResult } from '../index.js'
import {
  modelToolResultSchemas,
  requireProjectableToolResults,
  operationContractIssue,
  operationInputIssue,
  nativeToolInputSchema,
  projectToolDelivery
} from '@asyra/ai-agent-runtime/schema'

it('checks an immutable root once and still validates each value and reference context', () => {
  const schema = {
    $ref: '#/$defs/count',
    $defs: { count: { type: 'integer', minimum: 1 } }
  }
  const { inputSchema } = createAiToolContract({
    name: 'read',
    revision: 1,
    description: 'Read a count',
    inputSchema: schema,
    outputSchema: true,
    effect: 'read',
    resources: [],
    lifecycle: { cancellation: 'cooperative', retry: 'never', output: 'value' }
  })
  const keys = vi.spyOn(Object, 'keys')
  let reads = 0

  try {
    expect(operationSchemaIssue(inputSchema)).toBeUndefined()
    expect(checkInput(1, inputSchema)).toBeUndefined()
    expect(checkInput(0, inputSchema)).toBeDefined()
    reads = keys.mock.calls.filter(([node]) => node === inputSchema).length
  } finally {
    keys.mockRestore()
  }

  expect(reads).toBe(1)
  expect(operationSchemaIssue(inputSchema, {})).toBeDefined()
  expect(operationSchemaIssue(schema)).toBeUndefined()
  schema.$defs.count.type = 'unknown'
  expect(operationSchemaIssue(schema)).toBeDefined()
  expect(checkInput(1, inputSchema)).toBeUndefined()
})

it('checks every exposed failure alternative with the same reference scope as delivery', () => {
  const hidden = {
    $defs: {
      value: {
        properties: {
          work: { type: 'number', 'x-model-visibility': 'internal' }
        }
      }
    },
    allOf: [{ $ref: '#/$defs/value' }],
    minProperties: 1
  }
  const view = { path: '', outputSchema: { type: 'string' } }

  for (const check of [requireProjectableToolResults, modelToolResultSchemas]) {
    for (const field of [
      'outputSchema',
      'partialOutputSchema',
      'recoveryOutputSchema'
    ]) {
      const owner = { outputSchema: true, [field]: hidden }

      expect(() => check(owner)).toThrow(/hidden-field/)
      expect(() =>
        check({ ...owner, delivery: { ...view, path: '/view' } })
      ).toThrow(/hidden-field/)
      expect(() => check({ ...owner, delivery: view })).not.toThrow()
    }

    expect(() =>
      check({ delivery: { path: '', outputSchema: hidden } })
    ).toThrow(/hidden-field/)
    expect(() =>
      check({
        outputSchema: { anyOf: [{ items: { oneOf: [hidden.$defs.value] } }] }
      })
    ).toThrow(/hidden-field/)
    expect(() =>
      check({ outputSchema: { properties: { child: { $ref: '#' } } } })
    ).not.toThrow()
  }
})

it('preserves complete internal results while selecting an independent provider view', () => {
  const contract = createAiToolContract({
    name: 'reserve',
    revision: 1,
    description: 'Reserve inventory',
    inputSchema: { type: 'object' },
    outputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        secret: { type: 'string', 'x-model-visibility': 'internal' }
      },
      required: ['id', 'secret']
    },
    effect: 'read',
    resources: [],
    lifecycle: { cancellation: 'cooperative', retry: 'never', output: 'value' }
  })
  const value = { id: 'reservation-1', secret: 'internal' }
  const outcome = { status: 'success', settlement: 'completed' } as const

  expect(
    inspectAiToolResult(contract, value, {
      outcome,
      validate: operationContractIssue
    }).status
  ).not.toBe('invalid')
  expect(projectToolDelivery(contract, value, outcome).value).toEqual({
    id: 'reservation-1'
  })
  expect(value.secret).toBe('internal')
  expect(
    inspectAiToolResult(
      contract,
      { id: 'reservation-1' },
      { outcome, validate: operationContractIssue }
    ).status
  ).toBe('invalid')
})

it('preserves equality, Unicode and sibling constraints through the optional schema entry', () => {
  expect(
    operationInputIssue({ b: 2, a: 1 }, { const: { a: 1, b: 2 } })
  ).toBeUndefined()
  expect(
    operationInputIssue([{ a: 1 }, { a: 1 }], { uniqueItems: true })
  ).toBeDefined()
  expect(
    operationInputIssue('😀', { type: 'string', maxLength: 1 })
  ).toBeUndefined()
  const schema = {
    type: 'object',
    properties: { count: { type: 'integer', minimum: 1 } },
    required: ['count'],
    anyOf: [{ required: ['count'] }]
  }

  expect(
    operationInputIssue({ count: 0 }, nativeToolInputSchema(schema))
  ).toBeDefined()
  expect(
    operationInputIssue({ count: 1 }, nativeToolInputSchema(schema))
  ).toBeUndefined()
})

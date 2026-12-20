// @vitest-environment node
import { isRecord } from '@asyra/utils'
import { createDeliveryAuditFixture } from './delivery-audit-fixture'
import { setImmediate } from 'node:timers/promises'
import { workflowInputScopes } from '../design-workflow-discovery'
import * as workflowOwner from '../design-workflow-discovery'
import { readCompleteInformation } from './tool-contract-assertions'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'
import { afterEach, expect, it, vi } from 'vitest'
import {
  originalUsageProjection,
  usageProjection,
  originalScopeProjection,
  scopeProjection,
  observedUsageSource,
  assertScopedParameters
} from './delivery-usage-trace'

// Allow the Vitest progress channel to drain between synchronous probes.
afterEach(() => setImmediate())

it.each([
  'unchanged',
  'equivalent-reference',
  'equivalent-intersection',
  'equivalent-union',
  'weaken-message',
  'open-draft',
  'expose-host-control',
  'remove-operation'
])(
  'checks canonical scope preservation through discovery - %s',
  async (fault) => {
    const current = createDeliveryAuditFixture()
    const name = 'design_workflow.prepare_and_apply_design'
    const definition = current.host
      .definitions()
      .find((item) => item.registeredName === name)

    if (!definition) {
      throw new Error('Missing workflow registration')
    }

    const choices = workflowInputScopes(definition.inputSchema)

    if (!choices) {
      throw new Error('Missing workflow choices')
    }

    const scope = { operation: 'draft', nodeTypes: choices.nodeTypes }
    let reached = 0

    scopeProjection.mockImplementation((input, selection) => {
      const selected = structuredClone(
        originalScopeProjection(input, selection)
      )

      if (
        !isRecord(selected.properties) ||
        !isRecord(selected.$defs) ||
        !isRecord(selected.$defs.readyDraft) ||
        !isRecord(selected.properties.message)
      ) {
        throw new Error('Missing selected workflow constraints')
      }

      reached++
      if (fault === 'weaken-message') {
        selected.properties.message.maxLength = 2000
      } else if (fault === 'open-draft') {
        selected.$defs.readyDraft.additionalProperties = true
      } else if (fault === 'expose-host-control') {
        selected.properties.delivery = { const: 'status' }
      } else if (fault === 'remove-operation') {
        delete selected.oneOf
      } else if (fault === 'equivalent-reference') {
        selected.$defs.auditMessage = selected.properties.message
        selected.properties.message = { $ref: '#/$defs/auditMessage' }
      } else if (fault === 'equivalent-intersection') {
        selected.properties.message = {
          allOf: [{ allOf: [selected.properties.message] }]
        }
      } else if (fault === 'equivalent-union') {
        selected.properties.message = {
          anyOf: [
            selected.properties.message,
            { anyOf: [selected.properties.message] }
          ]
        }
      }

      return selected
    })
    try {
      const responseText = await readCompleteInformation(
        async (input, tool) =>
          (
            await current.host.invoke({
              name: 'design_operations.' + tool,
              input
            })
          ).text,
        {
          names: [name],
          view: 'usage',
          scopes: { [name]: { inputScope: scope } }
        },
        'read_design_resources'
      )
      const response = JSON.parse(responseText).tools?.[0]

      expect(response, responseText).toBeDefined()
      expect(reached).toBeGreaterThan(0)
      expect(response.execution.kind).toBe('host-operation')

      if (fault === 'weaken-message') {
        const invocation = response.invocationExample.invocation
        const input = {
          ...invocation.arguments.operations[0].arguments,
          message: 'x'.repeat(1001)
        }

        expect(operationInputIssue(input, definition.inputSchema)).toContain(
          'string is too long'
        )
        expect(
          operationInputIssue(input, response.usageGuide.parameters)
        ).toBeUndefined()
      }

      const audit = () =>
        assertScopedParameters(
          response.usageGuide.parameters,
          definition.inputSchema,
          scope
        )

      if (
        [
          'weaken-message',
          'open-draft',
          'expose-host-control',
          'remove-operation'
        ].includes(fault)
      ) {
        expect(audit).toThrow(
          /Selected contract must preserve canonical scope constraints/
        )
      } else {
        audit()
      }

      expect(current.execute).not.toHaveBeenCalled()
    } finally {
      scopeProjection.mockReset()
      scopeProjection.mockImplementation(originalScopeProjection)
      await current.dispose()
    }
  }
)

it.each(
  ['parameters', 'results'].flatMap((field) =>
    ['accepts healthy', 'rejects corrupted'].map((expectation) => [
      expectation,
      field
    ])
  )
)(
  '%s calculation %s in the shared delivered-contract audit',
  async (expectation, field) => {
    const current = createDeliveryAuditFixture()

    const read = async () => {
      const text = await readCompleteInformation(
        async (input, tool) =>
          (
            await current.host.invoke({
              name: 'design_operations.' + tool,
              input
            })
          ).text,
        {
          names: ['design_operations.record_design_calculations'],
          view: 'usage',
          includeResultSchema: true
        },
        'read_design_resources'
      )

      return JSON.parse(text).tools[0].usageGuide
    }

    const rewrite = (value: unknown): unknown => {
      if (Array.isArray(value)) {
        return value.map(rewrite)
      }

      if (!isRecord(value)) {
        return value
      }

      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [
          key,
          key === 'maxLength' && child === 1000 ? 2000 : rewrite(child)
        ])
      )
    }

    try {
      if (expectation === 'rejects corrupted') {
        usageProjection.mockImplementation((input) => {
          const projected = originalUsageProjection(input)

          if (field === 'results' && Array.isArray(projected.anyOf)) {
            return { ...projected, anyOf: [...projected.anyOf, {}] }
          }

          const rewritten =
            field === 'parameters' ? rewrite(projected) : projected

          if (!isRecord(rewritten)) {
            throw new Error('Malformed audit fault')
          }

          return rewritten
        })
      }

      const delivered = await read()
      const probe =
        field === 'parameters'
          ? {
              calculations: [{ id: 'probe', value: 1, unit: 'a'.repeat(1001) }]
            }
          : {}

      if (expectation === 'accepts healthy') {
        expect(operationInputIssue(probe, delivered[field])).toBeDefined()
        expect(() => observedUsageSource(delivered[field])).not.toThrow()
      } else {
        expect(operationInputIssue(probe, delivered[field])).toBeUndefined()
        expect(() => observedUsageSource(delivered[field])).toThrow(
          /Delivered schema must preserve source constraints/
        )
      }

      expect(current.execute).not.toHaveBeenCalled()
    } finally {
      usageProjection.mockReset()
      usageProjection.mockImplementation(originalUsageProjection)
      await current.dispose()
    }
  }
)

it.each(['none', 'weaken-input', 'open-result'])(
  'detects %s at the actual discovery-to-owner handoff with independent semantics',
  async (fault) => {
    const current = createDeliveryAuditFixture()
    const original = originalUsageProjection

    const rewrite = (value: unknown): unknown => {
      if (Array.isArray(value)) {
        return value.map(rewrite)
      }

      if (!isRecord(value)) {
        return value
      }

      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [
          key,
          key === 'maxLength' && child === 1000 ? 2000 : rewrite(child)
        ])
      )
    }

    usageProjection.mockImplementation((input) => {
      const value = original(input)

      if (fault === 'weaken-input') {
        const rewritten = rewrite(value)

        if (!isRecord(rewritten)) {
          throw new Error('Malformed fault fixture')
        }

        return rewritten
      }

      if (fault === 'open-result' && Array.isArray(value.anyOf)) {
        return { ...value, anyOf: [...value.anyOf, {}] }
      }

      return value
    })
    try {
      const text = await readCompleteInformation(
        async (input, tool) =>
          (
            await current.host.invoke({
              name: 'design_operations.' + tool,
              input
            })
          ).text,
        {
          names: ['design_operations.record_design_facts'],
          view: 'usage',
          includeResultSchema: true
        },
        'read_design_resources'
      )
      const guide = JSON.parse(text).tools[0].usageGuide
      const facts = [{ id: 'source', statement: 'Requested dimensions' }]
      const settled = await current.host.invoke({
        name: 'design_operations.record_design_facts',
        input: { facts }
      })

      expect(settled.outcome).toMatchObject({
        status: 'success',
        settlement: 'completed'
      })
      expect(JSON.parse(settled.text).facts).toEqual(facts)

      const assertSemantics = () => {
        for (const [length, accepted] of [
          [1000, true],
          [1001, false]
        ] as const) {
          expect(
            operationInputIssue(
              { facts: [{ id: 'source', statement: 'a'.repeat(length) }] },
              guide.parameters
            ) === undefined,
            'Declared fact character boundary'
          ).toBe(accepted)
        }

        expect(
          operationInputIssue(JSON.parse(settled.text), guide.results)
        ).toBeUndefined()
        expect(
          operationInputIssue({}, guide.results),
          'Missing owner result must reject'
        ).toBeDefined()
      }

      if (fault === 'none') {
        assertSemantics()
      } else {
        expect(assertSemantics).toThrow(
          fault === 'weaken-input'
            ? /Declared fact character boundary/
            : /Missing owner result must reject/
        )
      }

      expect(current.execute).not.toHaveBeenCalled()
    } finally {
      usageProjection.mockReset()
      usageProjection.mockImplementation(original)
      await current.dispose()
    }
  }
)

it.each(['none', 'omit-parts'])(
  'detects %s in delivered operation scopes without deriving expectations from the selector',
  async (fault) => {
    const original = workflowOwner.workflowInputScopes
    const selector = vi
      .spyOn(workflowOwner, 'workflowInputScopes')
      .mockImplementation((input) => {
        const scopes = original(input)

        return scopes && fault === 'omit-parts'
          ? {
              ...scopes,
              operations: scopes.operations.filter(
                (operation) => operation !== 'parts'
              )
            }
          : scopes
      })
    const current = createDeliveryAuditFixture()

    try {
      const text = await readCompleteInformation(
        async (input, tool) =>
          (
            await current.host.invoke({
              name: 'design_operations.' + tool,
              input
            })
          ).text,
        { names: ['design_workflow.prepare_and_apply_design'], view: 'usage' },
        'read_design_resources'
      )

      const assertScopes = () =>
        expect(
          JSON.parse(text).tools[0].inputScopes.operations,
          'All declared workflow operations must remain selectable'
        ).toEqual(['draft', 'repair', 'parts'])

      if (fault === 'none') {
        assertScopes()
      } else {
        expect(assertScopes).toThrow(
          /All declared workflow operations must remain selectable/
        )
      }

      expect(selector).toHaveBeenCalled()
      expect(current.execute).not.toHaveBeenCalled()
    } finally {
      selector.mockRestore()
      await current.dispose()
    }
  }
)

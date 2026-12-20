// @vitest-environment node
import { isRecord } from '@asyra/utils'
import { createDeliveryAuditFixture } from './delivery-audit-fixture'
import { setImmediate } from 'node:timers/promises'
import { workflowInputScopes } from '../design-workflow-discovery'
import { readCompleteInformation } from './tool-contract-assertions'
import { basicApiContracts } from '../../src/ai/basic-api-catalog'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { localToolFailureSchema } from '../local-tool-invocation'
import { afterAll, afterEach, expect, it } from 'vitest'
import { resolvedSchema } from './delivery-result-schema'
import {
  observedUsageSource,
  schemaProperty,
  assertScopedParameters
} from './delivery-usage-trace'
import { deliveryCatalog } from './delivery-catalog'

// Allow the Vitest progress channel to drain between synchronous probes.
afterEach(() => setImmediate())

const fixture = createDeliveryAuditFixture()
const { runtime, execute, operations, host } = fixture
const native = host.groups.flatMap(({ name: namespace, owner }) =>
  owner.definitions.map((definition) => ({ namespace, owner, definition }))
)

afterAll(() => fixture.dispose())
const catalog = deliveryCatalog(host)

it('retains an explicit per-API audit inventory from actual registrations when requested', () => {
  const registered = catalog().definitions.map((item) => item.registeredName)
  const expected = native.map(
    ({ namespace, definition }) => namespace + '.' + definition.name
  )

  expect(registered.sort()).toEqual(expected.sort())
  if (!process.env.API_DELIVERY_AUDIT) {
    return
  }

  writeFileSync(
    resolve('../../tmp/api-delivery-audit.json'),
    JSON.stringify(
      {
        actions: runtime.actionDefinitions.map((d) => ({
          name: d.name,
          description: d.description,
          inputSchema: d.inputSchema,
          outputSchema: d.outputSchema
        })),
        basics: basicApiContracts,
        registrations: catalog().definitions,
        native: native.map(({ definition: d }) => ({
          name: d.name,
          description: d.description,
          inputSchema: d.inputSchema,
          outputSchema: d.outputSchema
        }))
      },
      null,
      2
    )
  )
})

it.each(native)(
  '$definition.name delivers observed usage parameters and results through its advertised route - case %#',
  async ({ definition, namespace }) => {
    const query = operations.definitions.find(
      (d) => d.name === 'read_design_resources'
    )

    if (!query) {
      throw new Error('Missing discovery definition')
    }

    const args = {
      names: [`${namespace}.${definition.name}`],
      view: 'usage',
      includeResultSchema: true
    }
    const text = await readCompleteInformation(
      async (input, requestedTool) =>
        (
          await host.invoke({
            name: 'design_operations.' + requestedTool,
            input
          })
        ).text,
      args,
      'read_design_resources'
    )
    const registeredDefinition = catalog().byName.get(
      `${namespace}.${definition.name}`
    )

    if (!registeredDefinition) {
      throw new Error('Missing host registration')
    }

    const menu = JSON.parse(text)

    if (namespace === 'design_knowledge') {
      expect(menu.missingNames).toEqual([registeredDefinition.registeredName])
      expect(menu.tools).toEqual([])
      expect(registeredDefinition.inputSchema).toEqual(definition.inputSchema)
      const input = { ids: ['colors'] }

      expect(
        operationInputIssue(input, registeredDefinition.inputSchema)
      ).toBeUndefined()
      // Successful knowledge responses are exercised at their separately published
      // provider entries. This reader must return neither tool nor advice here.
      expect(menu.code).toBe('IDENTITY_UNRESOLVED')
      expect(execute).not.toHaveBeenCalled()

      return
    }

    const entry = menu.tools[0]

    expect(entry, text.slice(0, 1000)).toBeDefined()

    const scopes = workflowInputScopes(registeredDefinition.inputSchema)

    if (scopes) {
      expect(entry.inputScopes).toEqual(scopes)
      expect(entry.definition.nextAction).toBe('select-operation-scope')
      const selections = scopes.operations.flatMap((operation) => [
        { operation, optionalInputs: undefined },
        {
          operation,
          optionalInputs: ['layout', 'relations', 'sharedFills']
        }
      ])

      for (const { operation, optionalInputs } of selections) {
        const inputScope = {
          operation,
          ...(scopes.nodeTypes.length ? { nodeTypes: scopes.nodeTypes } : {}),
          ...(optionalInputs ? { optionalInputs } : {})
        }
        const selected = JSON.parse(
          await readCompleteInformation(
            async (input, requestedTool) =>
              (
                await host.invoke({
                  name: 'design_operations.' + requestedTool,
                  input
                })
              ).text,
            {
              ...args,
              scopes: Object.fromEntries(
                args.names.map((name) => [name, { inputScope }])
              )
            },
            'read_design_resources'
          )
        ).tools[0]
        const invocation = selected.invocationExample?.invocation

        if (invocation) {
          expect(
            operationInputIssue(
              selected.execution.kind === 'host-operation'
                ? invocation.arguments.operations[0].arguments
                : invocation.arguments,
              selected.usageGuide.parameters
            ),
            `${definition.name}:${operation}`
          ).toBeUndefined()
        }

        assertScopedParameters(
          selected.usageGuide.parameters,
          registeredDefinition.inputSchema,
          inputScope,
          selected.execution.kind === 'registered-tool'
        )
        observedUsageSource(selected.usageGuide.results)
        expect(selected.usageGuide.results.anyOf).toEqual(expect.any(Array))
        const rejected = await host.invoke({
          name: `${namespace}.${definition.name}`,
          input: null
        })
        // Registered tools are checked through the actual advertised outer route.
        const boundary =
          selected.execution.kind === 'registered-tool'
            ? await host.invoke({
                name: 'tool_library.invoke_tool',
                input: {
                  ...selected.execution.arguments,
                  revision: 0,
                  input: {}
                }
              })
            : rejected

        expect(
          operationInputIssue(
            JSON.parse(boundary.text),
            selected.usageGuide.results
          ),
          `${definition.name}:${operation} rejection`
        ).toBeUndefined()
      }
    } else {
      const registered = entry.execution.kind === 'registered-tool'
      const parameterSource = observedUsageSource(entry.usageGuide.parameters)

      if (!isRecord(parameterSource)) {
        throw new Error('Missing actual parameter source')
      }

      const parameters = registered
        ? schemaProperty(parameterSource, 'input')
        : parameterSource

      expect(
        resolvedSchema(parameters, parameterSource),
        definition.name
      ).toEqual(resolvedSchema(registeredDefinition.inputSchema))
      expect(entry.definition.nextAction).toBe(
        'execute-with-delivered-contract'
      )
      observedUsageSource(entry.usageGuide.results)
      // Exercise the advertised error consumer as well as observing its schema.
      const rejected = registered
        ? await host.invoke({
            name: 'tool_library.invoke_tool',
            input: { ...entry.execution.arguments, revision: 0, input: {} }
          })
        : await host.invoke({
            name: registeredDefinition.registeredName,
            input: null
          })

      expect(rejected.outcome.settlement).toBe('not-started')
      expect(
        operationInputIssue(JSON.parse(rejected.text), entry.usageGuide.results)
      ).toBeUndefined()
    }

    expect(execute).not.toHaveBeenCalled()
  }
)

it.each(catalog().definitions)(
  '$registeredName rejects invalid library input and enforces its composition boundary - case %#',
  async (registration) => {
    const invoked = await host.invoke({
      name: 'tool_library.invoke_tool',
      input: {
        name: registration.registeredName,
        revision: registration.revision,
        input: null
      }
    })

    expect(invoked.success, registration.registeredName).toBe(false)
    expect(invoked.outcome.settlement).toBe('not-started')
    const composable =
      registration.composition === 'allowed' ||
      registration.composition === 'request'
    const canonicalAction = runtime.actionDefinitions.some(
      (action) => action.name === registration.name
    )
    const controlOnly = !composable && !canonicalAction
    const composed = await host.invoke({
      name: 'design_operations.execute_design',
      input: {
        operations: [
          {
            id: 'probe',
            name: registration.registeredName,
            arguments: controlOnly ? {} : 42
          }
        ]
      }
    })

    expect(composed.success, registration.registeredName).toBe(false)
    expect(composed.outcome.settlement).toBe('not-started')
    if (controlOnly) {
      expect(composed.text).toMatch(/compos|native control|recipe/i)
    }

    expect(execute).not.toHaveBeenCalled()
  }
)

it.each(catalog().definitions)(
  '$registeredName declares its actual admission failure without dispatch - case %#',
  async (registration) => {
    if (registration.namespace === 'design_knowledge') {
      const reply = await host.invoke({
        name: registration.registeredName,
        input: null
      })
      const result = JSON.parse(reply.text)

      expect(reply.success).toBe(false)
      expect(result).toMatchObject({
        code: 'TOOL_INPUT_INVALID',
        toolOutcome: { status: 'failed', settlement: 'not-started' }
      })
      expect(
        operationInputIssue(result, localToolFailureSchema)
      ).toBeUndefined()
      expect(execute).not.toHaveBeenCalled()

      return
    }

    const scopes = workflowInputScopes(registration.inputSchema)
    const inputScope = scopes
      ? {
          operation: scopes.operations[0],
          ...(scopes.nodeTypes.length ? { nodeTypes: scopes.nodeTypes } : {})
        }
      : undefined
    const query = {
      names: [registration.registeredName],
      view: 'usage',
      includeResultSchema: true,
      ...(inputScope
        ? { scopes: { [registration.registeredName]: { inputScope } } }
        : {})
    }
    const entry = JSON.parse(
      await readCompleteInformation(
        async (input, requestedTool) =>
          (
            await host.invoke({
              name: 'design_operations.' + requestedTool,
              input
            })
          ).text,
        query,
        'read_design_resources'
      )
    ).tools[0]
    const registered = entry.execution.kind === 'registered-tool'
    const reply = await host.invoke({
      name: registered
        ? 'tool_library.invoke_tool'
        : registration.registeredName,
      input: registered
        ? { ...entry.execution.arguments, revision: 0, input: {} }
        : null
    })

    expect(reply.success).toBe(false)
    expect(JSON.parse(reply.text).toolOutcome.settlement).toBe('not-started')
    expect(entry.usageGuide.results.anyOf).toEqual(expect.any(Array))
    expect(
      operationInputIssue(JSON.parse(reply.text), entry.usageGuide.results),
      registration.registeredName
    ).toBeUndefined()
    expect(execute).not.toHaveBeenCalled()
  }
)

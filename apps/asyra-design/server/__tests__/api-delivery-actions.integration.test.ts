// @vitest-environment node
import { isRecord } from '@asyra/utils'
import { createDeliveryAuditFixture } from './delivery-audit-fixture'
import { setImmediate } from 'node:timers/promises'
import { readCompleteInformation } from './tool-contract-assertions'
import { basicApiContracts } from '../../src/ai/basic-api-catalog'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'
import { invokeLocalTool } from '../local-tool-invocation'
import { afterAll, afterEach, expect, it } from 'vitest'
import { resolvedSchema } from './delivery-result-schema'
import { observedUsageSource } from './delivery-usage-trace'
import { deliveryCatalog } from './delivery-catalog'

// Allow the Vitest progress channel to drain between synchronous probes.
afterEach(() => setImmediate())

// A qualified wrapper can cache the same usage page. Trace the cold producer
// on its own host, independently of the direct Basic API probes.
const actionUsageFixture = createDeliveryAuditFixture()

afterAll(() => actionUsageFixture.dispose())

const direct = createDeliveryAuditFixture()

afterAll(() => direct.dispose())

const { runtime, signal } = direct
const { host, preparation, actions, execute, operations } = actionUsageFixture
const catalog = deliveryCatalog(host)
const admittedActions = preparation.modelActions(actions)

it.each(runtime.actionDefinitions)(
  '$name selected action usage retains parameters independently of its effect - case %#',
  async (action) => {
    const query = operations.definitions.find(
      (d) => d.name === 'read_design_resources'
    )

    if (!query) {
      throw new Error('Missing discovery definition')
    }

    const args = {
      names: [action.name],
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
    const entry = JSON.parse(text).apis[0]

    expect(entry, text.slice(0, 1000)).toBeDefined()
    expect(entry.usageGuide).toBeDefined()
    const admitted = admittedActions.find((entry) => entry.name === action.name)

    if (!admitted) {
      throw new Error('Missing admitted action')
    }

    const parameterSource = observedUsageSource(
      entry.usageGuide.operationParameters ?? entry.usageGuide.parameters
    )

    if (!isRecord(parameterSource)) {
      throw new Error('Missing actual action parameter source')
    }

    // Follow the declared route, not an assumed conversion for every action.
    // Final responses use the action contract; explicit native observers use
    // their registered wrapper; batch operations use their admitted arguments.
    if (entry.execution.kind === 'host-operation') {
      const owner = catalog().byName.get(entry.execution.operation)

      expect(
        owner,
        'Published operation must have its actual registered owner'
      ).toBeDefined()
      expect(resolvedSchema(parameterSource)).toEqual(
        resolvedSchema(owner?.inputSchema)
      )
    } else {
      expect(['batch-action', 'final-response']).toContain(entry.execution.kind)
      expect(resolvedSchema(parameterSource)).toEqual(
        resolvedSchema(admitted.inputSchema)
      )
    }

    observedUsageSource(entry.usageGuide.results)
    if ('delivery' in admitted && admitted.delivery) {
      expect(entry.outputFields).not.toContain('/properties/modelResult')
      expect(entry.result).toBeUndefined()
      // A view missing its owner-required fields must not pass through a
      // permissive internal resource branch.
      expect(
        operationInputIssue({}, entry.usageGuide.results),
        action.name
      ).toBeDefined()
    }

    if (!('delivery' in admitted && admitted.delivery)) {
      const canonical = basicApiContracts.find(
        (contract) => contract.name === action.name
      )

      if (canonical) {
        expect(entry.result).toEqual(canonical.result)
      }
    }

    expect(entry.definition.nextAction).toBe('execute-with-delivered-contract')
    expect(execute).not.toHaveBeenCalled()
  }
)

it.each(basicApiContracts)(
  '$name delivers the same owner parameters and an executable batch route - case %#',
  async (contract) => {
    const { operations } = direct
    const definition = operations.definitions.find(
      (d) => d.name === 'read_design_resources'
    )

    if (!definition) {
      throw new Error('Missing discovery owner')
    }

    let response = JSON.parse(
      (
        await invokeLocalTool(
          operations,
          definition,
          { names: [contract.name], view: 'usage', includeResultSchema: true },
          signal
        )
      ).text
    )
    let serialized = ''

    while (response.contentDelivery) {
      serialized += response.contentDelivery.text
      const next = response.contentDelivery.next

      if (!next) {
        break
      }

      response = JSON.parse(
        (await invokeLocalTool(operations, definition, next.arguments, signal))
          .text
      )
    }

    const tool = (serialized ? JSON.parse(serialized) : response).apis[0]

    expect(tool, JSON.stringify(response).slice(0, 1600)).toBeDefined()
    expect(tool.name).toBe(contract.name)
    expect(tool.execution.kind).toBe('batch-action')
    expect(tool.description).toBe(contract.description)
    if (tool.invocationExample?.invocation) {
      const invocation = tool.invocationExample.invocation
      const target = operations.definitions.find(
        (d) => d.name === invocation.tool
      )

      if (!target) {
        throw new Error('Missing invocation owner')
      }

      expect(target).toBeDefined()
      expect(
        operationInputIssue(invocation.arguments, target.inputSchema)
      ).toBeUndefined()
    }
  }
)

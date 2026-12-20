// @vitest-environment node
import { equivalentDeliveredSchema } from './schema-equivalence'
import { isRecord } from '@asyra/utils'
import { createDeliveryAuditFixture } from './delivery-audit-fixture'
import { setImmediate } from 'node:timers/promises'
import { readCompleteInformation } from './tool-contract-assertions'
import { basicApiContracts } from '../../src/ai/basic-api-catalog'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'
import { invokeLocalTool } from '../local-tool-invocation'
import { afterAll, afterEach, expect, it } from 'vitest'
import { deliveryCatalog } from './delivery-catalog'

// Allow the Vitest progress channel to drain between synchronous probes.
afterEach(() => setImmediate())

const fixture = createDeliveryAuditFixture()
const { runtime, actions, preparation, execute, operations, signal, host } =
  fixture
const native = host.groups.flatMap(({ name: namespace, owner }) =>
  owner.definitions.map((definition) => ({ namespace, owner, definition }))
)

afterAll(() => fixture.dispose())
const catalogForHost = deliveryCatalog(host)

it.each(runtime.actionDefinitions)(
  '$name rejects malformed input at its real App boundary - case %#',
  async (action) => {
    expect(operationInputIssue(null, action.inputSchema)).toBeTruthy()
    await expect(action.execute(null as never, { signal })).rejects.toThrow()
    expect(action.outputSchema, action.name).toBeDefined()
    expect(action.description.trim().length).toBeGreaterThan(0)
    const schema = action.inputSchema as { examples?: unknown[] }

    for (const example of schema.examples ?? []) {
      expect(
        operationInputIssue(example, action.inputSchema),
        action.name
      ).toBeUndefined()
    }
  }
)

it.each(native)(
  '$definition.name rejects malformed input without dispatch - case %#',
  async ({ owner, definition }) => {
    const reply = JSON.parse(
      (await invokeLocalTool(owner, definition, null, signal)).text
    )

    expect(reply.toolOutcome.status).toBe('failed')
    expect(reply.toolOutcome.settlement).toBe('not-started')
    expect(execute).not.toHaveBeenCalled()
    for (const example of (definition.inputSchema as { examples?: unknown[] })
      .examples ?? []) {
      expect(
        operationInputIssue(example, definition.inputSchema),
        definition.name
      ).toBeUndefined()
    }
  }
)

it('requires independent operation-scope coverage for every opted-in registered owner', () => {
  const scopedOwners = catalogForHost()
    .definitions.filter(
      (definition) =>
        isRecord(definition.inputSchema) &&
        Object.hasOwn(definition.inputSchema, 'x-design-input-scope')
    )
    .map((definition) => definition.registeredName)
    .sort()

  // Current selected-operation specification: this is the only opted-in owner.
  // New owners require independent scope semantics before catalog totals can pass.
  expect(scopedOwners).toEqual(['design_workflow.prepare_and_apply_design'])
})

it('executes a delivered final-response contract through its real control owner without a batch', async () => {
  const definition = operations.definitions.find(
    (d) => d.name === 'read_design_resources'
  )

  if (!definition) {
    throw new Error('Missing discovery definition')
  }

  const args = {
    names: ['report_outcome'],
    view: 'usage',
    includeResultSchema: true
  }
  const text = await readCompleteInformation(
    async (input, requestedTool) =>
      (
        await invokeLocalTool(
          operations,
          definition.name === requestedTool
            ? definition
            : (() => {
                throw new Error('Unknown continuation tool: ' + requestedTool)
              })(),
          input,
          signal
        )
      ).text,
    args,
    definition.name
  )
  const tool = JSON.parse(text).apis[0]

  expect(tool.execution.kind).toBe('final-response')
  const input = {
    outcome: 'unsupported',
    message: 'This request is outside the available capability.'
  }

  expect(operationInputIssue(input, tool.usageGuide.parameters)).toBeUndefined()
  expect(
    operationInputIssue(
      { ...input, message: '   ' },
      tool.usageGuide.parameters
    )
  ).toBeDefined()
  const owner = runtime.actionDefinitions.find(
    (d) => d.name === tool.execution.action
  )

  if (!owner) {
    throw new Error('Missing final response owner')
  }

  const reply = await owner.execute(input as never, { signal } as never)

  expect(reply).toMatchObject({
    status: 'no-change',
    outcome: 'unsupported',
    message: input.message
  })
  const unicodeInput = { ...input, message: '\u{2000B}'.repeat(1000) }

  expect(
    operationInputIssue(unicodeInput, tool.usageGuide.parameters)
  ).toBeUndefined()
  expect(await owner.execute(unicodeInput, { signal })).toMatchObject({
    status: 'no-change',
    outcome: 'unsupported',
    message: unicodeInput.message
  })
  expect(
    operationInputIssue(
      { ...unicodeInput, message: unicodeInput.message + '\u{2000B}' },
      tool.usageGuide.parameters
    )
  ).toBeDefined()
  expect(execute).not.toHaveBeenCalled()
})

it.each(['export_document', 'api_core_getCurrentWorkspaceId'])(
  '%s rejects null ordinary arguments consistently before dispatch',
  async (name) => {
    const registration = catalogForHost().definitions.find(
      (tool) => tool.name === name
    )

    if (!registration) {
      throw new Error('Missing audit registration: ' + name)
    }

    expect(
      operationInputIssue({ arguments: null }, registration.inputSchema)
    ).toBeTruthy()
    const before = execute.mock.calls.length
    const reply = await host.invoke({
      name: 'design_operations.execute_design',
      input: {
        operations: [
          { id: 'invalid', name: registration.registeredName, arguments: null }
        ]
      }
    })

    expect(execute.mock.calls.length, reply.text).toBe(before)
    expect(reply.outcome.settlement, reply.text).toBe('not-started')
    expect(reply.outcome.status, reply.text).toBe('failed')
  }
)

it('exposes only current result delivery controls across the registered tool inventory', () => {
  const retiredTools = [
    'run_recipe',
    'execute_design_batch',
    'describe_design_apis'
  ]

  const inspect = (value: unknown, path: string): void => {
    if (!isRecord(value)) {
      return
    }

    if (isRecord(value.properties)) {
      expect(value.properties, path).not.toHaveProperty('response')
      expect(value.properties, path).not.toHaveProperty('includeTargets')
      inspect(value.properties.arguments, path + '/arguments')
    }

    for (const key of ['anyOf', 'oneOf', 'allOf']) {
      if (Array.isArray(value[key])) {
        value[key].forEach((child, index) =>
          inspect(child, path + '/' + key + '/' + index)
        )
      }
    }
  }

  const deliveryOwners = new Set([
    'execute_design',
    'prepare_and_apply_design',
    'apply_prepared_design'
  ])

  for (const definition of catalogForHost().definitions) {
    expect(retiredTools).not.toContain(definition.name)
    if (deliveryOwners.has(definition.name)) {
      inspect(definition.inputSchema, definition.registeredName)
    }
  }

  for (const action of fixture.designs.modelActions(fixture.actions)) {
    if (deliveryOwners.has(action.name)) {
      inspect(action.inputSchema, action.name)
    }
  }
})

it('delivers the complete execution input for every independently registered action and native tool through exact search', async () => {
  const { definitions: catalog } = catalogForHost()
  const measurements: { query: string; pages: number; bytes: number }[] = []
  const allTools = catalog.filter(
    (tool) => tool.namespace !== 'design_knowledge'
  )
  const visibleNames = native
    .filter((tool) => tool.namespace !== 'design_knowledge')
    .map((tool) => tool.namespace + '.' + tool.definition.name)

  expect(allTools.map((tool) => tool.registeredName)).toEqual(
    expect.arrayContaining(visibleNames)
  )

  const check = async (
    query: string,
    category: string | undefined,
    kind: 'apis' | 'tools',
    expected: unknown
  ) => {
    let pages = 0
    const text = await readCompleteInformation(
      async (input, tool) => {
        const response = await host.invoke({
          name: 'design_operations.' + tool,
          input
        })

        pages++
        expect(response.outcome.status, query).toBe('success')

        return response.text
      },
      category ? { query, category } : { query },
      'search_design_tools'
    )
    const page = JSON.parse(text)

    expect(page.count, query).toBe(1)
    const item = page[kind][0]

    expect(item.operationParameters, query).toBeDefined()
    const routeOwner =
      kind === 'apis' && item.execution.kind === 'host-operation'
        ? catalog.find(
            (tool) => tool.registeredName === item.execution.operation
          )?.inputSchema
        : expected

    expect(routeOwner, query).toBeDefined()
    if (!isRecord(routeOwner)) {
      throw new Error('Missing admitted input for ' + query)
    }

    const {
      'x-design-discovery': _metadata,
      'x-design-input-scope': _scopes,
      ...ordinary
    } = routeOwner

    expect(
      equivalentDeliveredSchema(item.operationParameters, ordinary),
      query
    ).toBe(true)
    measurements.push({ query, pages, bytes: Buffer.byteLength(text) })
  }

  for (const action of preparation.modelActions(actions)) {
    const basic = basicApiContracts.find((entry) => entry.name === action.name)

    await check(
      basic?.operation ?? action.name,
      basic?.category ?? 'design',
      'apis',
      action.inputSchema
    )
  }

  for (const tool of allTools) {
    await check(tool.registeredName, undefined, 'tools', tool.inputSchema)
  }

  process.stdout.write(
    JSON.stringify({
      measurement: 'search-catalog',
      actions: actions.length,
      tools: allTools.length,
      searches: measurements.length,
      paged: measurements.filter((m) => m.pages > 1),
      maximum: Math.max(...measurements.map((m) => m.pages))
    }) + '\n'
  )
  expect(execute).not.toHaveBeenCalled()
}, 0)

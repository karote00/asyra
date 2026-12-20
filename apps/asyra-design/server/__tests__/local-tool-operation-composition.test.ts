// @vitest-environment node
import recordedInputRejection from './fixtures/recorded-101/input-rejection-20261112.json'
import { createLocalKnowledgeTools } from '../local-knowledge'
import { readCompleteInformation } from './tool-contract-assertions'
import { expect, it, vi } from 'vitest'
import {
  createAiToolContract,
  type AiToolStoreEntry
} from '@asyra/ai-agent-runtime'
vi.mock('../../src/contexts', () => ({ default: {} }))
vi.mock('../../src/common-apis', () => ({}))
import { createBasicApiActions } from '../../src/ai/basic-api-actions'
import { createDesignReviewAction } from '../../src/ai/review-action'
import { createLocalOperationTools } from '../local-operation-tools'
import { createLocalToolHost } from '../local-tool-host'
import { createDesignCheckResults } from '../design-check-results'
import { AiActionNames } from '../../src/constants/ai-actions'
import { AiDesignToolIds } from '../../src/constants/ai-design'
import {
  createBatchExchange,
  requireBatchSuccess
} from '@asyra/ai-agent-runtime/node'
import { observeActionBatch } from '../local-action-observation'
import type { ExecuteAiBatch } from '@asyra/ai-agent-runtime'

const literal = (value: unknown) => ({ kind: 'literal', value })

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['width'],
  properties: { width: { type: 'number' } }
}
const proposal = {
  format: 1,
  name: 'create-selected-part',
  revision: 1,
  description:
    'Create a fresh editable part and select the acknowledged result.',
  inputSchema,
  outputSchema: { type: 'null' },
  steps: [
    {
      id: 'create',
      tool: 'design_operations.api_element_createElements',
      revision: 13,
      input: {
        kind: 'object',
        fields: {
          inspection: literal('defer'),
          arguments: {
            kind: 'object',
            fields: {
              createOptions: {
                kind: 'array',
                items: [
                  {
                    kind: 'object',
                    fields: {
                      type: literal('rect'),
                      width: { kind: 'input', path: '/width' },
                      height: literal(20)
                    }
                  }
                ]
              }
            }
          }
        }
      }
    },
    {
      id: 'select',
      tool: 'design_operations.api_selection_selectElements',
      revision: 5,
      input: {
        kind: 'object',
        fields: {
          arguments: {
            kind: 'object',
            fields: {
              elementIds: {
                kind: 'step',
                step: 'create',
                path: '/actionResults/0/result/appliedElementIds'
              }
            }
          }
        }
      }
    }
  ],
  output: literal(null)
}

const fixture = () => {
  let changed: ((change: { elementIds: string[] }) => void) | undefined
  const create = vi.fn(() => {
    changed?.({ elementIds: ['created-id'] })

    return ['created-id'] as (string | null)[]
  })
  const select = vi.fn()
  const actions = createBasicApiActions(
    () => ({
      core: {},
      element: { createElements: create },
      selection: { selectElements: select },
      fill: {},
      stroke: {},
      hierarchy: {},
      viewport: {}
    }),
    {
      observe: (listener) => {
        changed = listener

        return () => {
          changed = undefined
        }
      },

      resolve: () => 'live'
    }
  )

  actions.push(
    createDesignReviewAction(
      async () => ({
        complete: true,
        truncated: false,
        checkedElements: 1,
        measuredTextCount: 0,
        measuredTextIds: [],
        findings: [],
        evidence: { sessionId: 'composition-fixture', revision: 1 }
      }),
      () => true
    )
  )
  const entries = new Map<string, AiToolStoreEntry>()
  const signal = new AbortController().signal
  const host = createLocalToolHost({
    requestId: 'request',
    signal,
    capacity: 10,
    receiptCapacity: 10,
    artifactCapacity: 10,
    limits: {
      bytes: 24000,
      steps: 10,
      bindings: 100,
      bindingDepth: 32,
      issues: 10
    },
    store: {
      read: async (key) => entries.get(key),

      list: async () => [...entries.values()],

      write: async (input) => {
        if (entries.get(input.key)?.version !== input.expectedVersion) {
          throw new Error('Conflict')
        }

        const entry = {
          key: input.key,
          record: input.record,
          version: crypto.randomUUID()
        }

        entries.set(input.key, entry)

        return entry
      }
    },

    createGroups: () => [
      {
        name: 'design_knowledge',
        description: 'Advisory read owner',
        owner: createLocalKnowledgeTools('request', async () => [
          {
            id: 'design',
            revision: 1,
            markdown:
              '---\n{"description":"Design advice","provenance":["Test authored advice"]}\n---\nUse current tools.'
          }
        ])
      },
      {
        name: 'design_operations',
        description: 'Registered design operations',
        owner: createLocalOperationTools(
          actions.map(createAiToolContract),
          {
            modelActions: (value) => value,

            resolveBatch: (value) => value
          },
          async (batch) => ({
            context: null,
            actionResults: await Promise.all(
              batch.actions.map(async (call) => {
                const action = actions.find(
                  (action) => action.name === call.name
                )

                if (!action) {
                  throw new Error('Unknown action')
                }

                return {
                  actionId: call.id,
                  actionName: call.name,
                  result: JSON.parse(
                    JSON.stringify(
                      await action.execute(call.arguments, {
                        signal,

                        runMutation: async (work, settled) => {
                          const value = work()

                          settled?.(value)

                          return value
                        }
                      })
                    )
                  )
                }
              })
            )
          }),
          {
            getNativeTools: () => host.definitions(),

            getNativeToolsRevision: () => host.revision
          }
        )
      }
    ]
  })
  let id = 0

  const invoke = async (name: string, input: unknown) =>
    JSON.parse((await host.invoke({ name, input, callId: String(++id) })).text)

  return { host, invoke, create, select }
}

it('delivers recipe dependencies only on request with the same executable parameters', async () => {
  const app = fixture()

  try {
    const names = ['element.createElements', 'selection.selectElements']

    const read = (extra: Record<string, unknown>) =>
      app.invoke('design_operations.read_design_resources', {
        names,
        view: 'parameters',
        ...extra
      })

    const ordinary = await read({})

    expect(ordinary.apis).toHaveLength(2)
    expect(
      ordinary.apis.map(
        (entry: { recipeDependency?: unknown }) => entry.recipeDependency
      )
    ).toEqual([undefined, undefined])
    const authoring = await read({ includeRecipeDependency: true })

    for (const [i, entry] of ordinary.apis.entries()) {
      expect(authoring.apis[i].recipeDependency.name).toBe(
        proposal.steps[i].tool
      )
      expect(authoring.apis[i].operationParameters).toEqual(
        entry.operationParameters
      )
      expect(
        authoring.apis[i].definition.refresh.arguments.includeRecipeDependency
      ).toBe(true)
    }
  } finally {
    await app.host.dispose()
  }
})

it('composes actual canonical basic operations and hands creation identities through secured browser dispatch', async () => {
  const app = fixture()

  try {
    const admitted = await app.invoke('tool_library.submit_tool', {
      submissionId: 'create-selected',
      proposal
    })

    expect(admitted, JSON.stringify(admitted)).toMatchObject({ ok: true })
    const result = await app.invoke('tool_library.invoke_tool', {
      name: proposal.name,
      revision: 1,
      input: { width: 17 }
    })

    expect(result, JSON.stringify(result)).toMatchObject({
      execution: { status: 'success', value: null },
      storage: { status: 'saved' }
    })
    expect(app.create).toHaveBeenCalledExactlyOnceWith([
      { type: 'rect', width: 17, height: 20 }
    ])
    expect(app.select).toHaveBeenCalledExactlyOnceWith(['created-id'])
    const semantic = await app.invoke(
      'design_operations.read_design_resources',
      { names: ['element.createElements'], includeRecipeDependency: true }
    )

    expect(semantic.apis[0].recipeDependency).toEqual({
      name: proposal.steps[0].tool,
      revision: proposal.steps[0].revision,
      execution: {
        kind: 'registered-tool',
        namespace: 'tool_library',
        tool: 'invoke_tool',
        arguments: {
          name: proposal.steps[0].tool,
          revision: proposal.steps[0].revision
        }
      },
      definition: {
        tool: 'read_design_resources',
        arguments: { names: [proposal.steps[0].tool] }
      }
    })
    const lookup = JSON.parse(
      await readCompleteInformation(
        async (input, requestedTool) =>
          JSON.stringify(
            await app.invoke('design_operations.' + requestedTool, input)
          ),
        { names: [proposal.steps[0].tool] },
        'read_design_resources'
      )
    )

    expect(lookup.tools[0]).toMatchObject({
      registeredName: proposal.steps[0].tool,
      revision: proposal.steps[0].revision,
      composition: 'allowed',
      execution: {
        kind: 'registered-tool',
        namespace: 'tool_library',
        tool: 'invoke_tool'
      }
    })
    const definition = app.host
      .definitions()
      .find((item) => item.registeredName === proposal.steps[0].tool)

    expect(definition?.execution).toMatchObject({
      kind: 'registered-tool',
      namespace: 'tool_library',
      tool: 'invoke_tool',
      arguments: {
        name: proposal.steps[0].tool,
        revision: proposal.steps[0].revision
      }
    })
  } finally {
    await app.host.dispose()
  }
})

it('rejects a saved dependency identity replaced by the canonical mutation scope contract', async () => {
  const app = fixture()

  try {
    const replaced = structuredClone(proposal)

    replaced.steps[0].revision = 2
    const result = await app.invoke('tool_library.submit_tool', {
      submissionId: 'replaced-mutation-contract',
      proposal: replaced
    })

    expect(result).toMatchObject({
      code: 'TOOL_INPUT_INVALID',
      settlement: 'not-started'
    })
    expect(result.inputIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'dependency', path: '/steps/0' })
      ])
    )
    expect(app.create).not.toHaveBeenCalled()
    expect(app.select).not.toHaveBeenCalled()
  } finally {
    await app.host.dispose()
  }
})

it('stops a composed successor when the canonical creation receipt reports unavailable items', async () => {
  const app = fixture()

  app.create.mockReturnValue([null])
  try {
    const admitted = await app.invoke('tool_library.submit_tool', {
      submissionId: 'failed-create',
      proposal
    })

    expect(admitted, JSON.stringify(admitted)).toMatchObject({ ok: true })
    const result = await app.invoke('tool_library.invoke_tool', {
      name: proposal.name,
      revision: 1,
      input: { width: 17 }
    })

    expect(result.execution.status).not.toBe('success')
    expect(app.select).not.toHaveBeenCalled()
    expect(app.create).toHaveBeenCalledTimes(1)
    expect(result.storage).toBeUndefined()
  } finally {
    await app.host.dispose()
  }
})

// Cross-owner review: use the production API adapter rather than inventing its
// result envelope in the server fixture. Public owner methods are the only stub.
const inspectionHandoffFixture = () => {
  const checked: string[] = []
  const validated: string[] = []
  const values = new Map<string, unknown>()
  const changes = new Map<
    string,
    { elementIds: string[]; removed?: string[] }
  >()
  let changed: ((change: { elementIds: string[] }) => void) | undefined
  const removed = new Set<string>()
  const calls: string[] = []
  const state = {
    current: true,
    validationFailure: false,
    checkFailure: false,
    mismatchedReceipt: false,
    mismatchedMutation: false,
    missingMutationScope: false,
    incompleteMutationScope: false,
    unavailable: false,
    findings: [] as unknown[]
  }

  const methods = (owner: string) =>
    new Proxy(
      {},
      {
        get:
          (_target, key) =>
          (..._args: unknown[]) => {
            const name = `${owner}.${String(key)}`

            calls.push(name)
            const change = changes.get(name)

            if (change) {
              change.removed?.forEach((id) => removed.add(id))
              changed?.({
                elementIds: [...change.elementIds, ...(change.removed ?? [])]
              })
            }

            const value = values.get(name)

            if (value instanceof Error) {
              throw value
            }

            return value
          }
      }
    )

  const actions = createBasicApiActions(
    () => ({
      core: methods('core'),
      element: methods('element'),
      selection: methods('selection'),
      hierarchy: methods('hierarchy'),
      viewport: methods('viewport'),
      fill: methods('fill'),
      stroke: methods('stroke')
    }),
    {
      observe: (listener) => {
        changed = listener

        return () => {
          changed = undefined
        }
      },

      resolve: (id) => (removed.has(id) ? 'removed' : 'live')
    }
  )
  const signal = new AbortController().signal
  const checkResults = createDesignCheckResults()
  const definitions = [
    ...actions.map(createAiToolContract),
    ...[
      AiActionNames.REVIEW_DESIGN,
      AiActionNames.VALIDATE_INSPECTION_EVIDENCE
    ].map((name) => ({ name, description: name, inputSchema: {} }))
  ]

  const dispatch: ExecuteAiBatch = async (batch) => ({
    context: {},
    actionResults: await Promise.all(
      batch.actions.map(async (call) => {
        let result: unknown

        if (call.name === AiActionNames.REVIEW_DESIGN) {
          const target = String(
            (call.arguments as { elementId: string }).elementId
          )

          checked.push(target)
          if (state.checkFailure) {
            throw new Error('Mechanical service unavailable')
          }

          result = {
            available: !state.unavailable,
            complete: true,
            findings: state.findings,
            evidence: { sessionId: 'handoff', receiptId: target, revision: 1 }
          }
        } else if (call.name === AiActionNames.VALIDATE_INSPECTION_EVIDENCE) {
          const evidence = (
            call.arguments as { evidence: { receiptId: string } }
          ).evidence

          validated.push(evidence.receiptId)
          if (state.validationFailure) {
            throw new Error('Validation transport unavailable')
          }

          result = {
            current: state.current,
            validatedAt: { sessionId: 'consumer-validation', revision: 1 }
          }
        } else {
          const action = actions.find((action) => action.name === call.name)

          if (!action) {
            throw new Error('Unknown canonical action')
          }

          result = await action.execute(call.arguments, {
            signal,

            runMutation: async (work, settled) => {
              const value = work()

              settled?.(value)

              return value
            }
          })
        }

        if (
          state.missingMutationScope &&
          result &&
          typeof result === 'object'
        ) {
          delete (result as Record<string, unknown>).mutationScope
        }

        if (
          state.incompleteMutationScope &&
          call.name.startsWith('api_') &&
          result &&
          typeof result === 'object'
        ) {
          const scope = (result as { mutationScope?: { complete: boolean } })
            .mutationScope

          if (scope) {
            scope.complete = false
          }
        }

        let actionId = call.id

        if (state.mismatchedMutation && call.name.startsWith('api_')) {
          actionId = 'wrong-write'
        } else if (
          state.mismatchedReceipt &&
          call.name === AiActionNames.REVIEW_DESIGN
        ) {
          actionId = 'different-call'
        }

        return {
          actionId,
          actionName: call.name,
          result: JSON.parse(JSON.stringify(result))
        }
      })
    )
  })

  const observation = vi.fn()
  const owner = createLocalOperationTools(
    definitions,
    {
      modelActions: (value) => value,

      resolveBatch: (value) => value,

      checkResults
    },
    async (batch) =>
      requireBatchSuccess(
        batch,
        await observeActionBatch(
          batch,
          async (submitted) => {
            const receipt = await dispatch(submitted)
            const exchange = createBatchExchange()

            return exchange.execute(submitted, signal, (frame) => {
              if (!exchange.accept(frame.receiptToken, receipt)) {
                throw new Error(
                  'Canonical receipt transport rejected the fixture'
                )
              }
            })
          },
          definitions,
          'inspection-parent',
          observation
        ),
        0
      )
  )

  const api = (name: string) => `api_${name.replace('.', '_')}`

  const invoke = async (name: string, args: unknown) =>
    JSON.parse(await owner.call(name, args, signal))

  const write = (name: string, args: unknown) =>
    invoke(api(name), {
      arguments: args,
      inspection: 'defer'
    })

  const review = (elementId: string) =>
    invoke(AiActionNames.REVIEW_DESIGN, {
      arguments: { elementId }
    })

  const read = (ids?: string[]) =>
    invoke(AiDesignToolIds.READ_DESIGN_CHECKS, {
      view: 'details',
      includePassed: true,
      ...(ids ? { ids } : {})
    })

  const done = () => {
    const result = owner.settleOutcome({
      batchId: 'done',
      actions: [
        {
          id: 'done',
          name: AiActionNames.REPORT_OUTCOME,
          arguments: { outcome: 'completed' },
          summary: 'Done'
        }
      ]
    }).actions[0].arguments

    if (!result || typeof result !== 'object' || !('outcome' in result)) {
      throw Error('Missing final outcome')
    }

    return result.outcome
  }

  return {
    owner,
    api,
    invoke,
    write,
    review,
    read,
    done,
    checked,
    validated,
    observation,
    values,
    changes,
    calls,
    state,
    signal,
    checkResults
  }
}

it.each([
  [
    'core.updateElementProperties',
    { updates: [{ elementId: 'a', values: { width: 20 } }] },
    { acceptedIds: ['a'], changed: true },
    ['a']
  ],
  [
    'element.updateElementProperties',
    { elementIds: ['a', 'b'], values: { width: 20 } },
    { acceptedIds: ['a', 'b'], changed: true },
    ['a', 'b']
  ],
  [
    'core.patchElementProperties',
    { patches: [{ elementId: 'a', values: { width: 20 }, records: [] }] },
    { acceptedIds: ['a'], changed: true },
    ['a']
  ],
  [
    'element.patchElementProperties',
    { patches: [{ elementId: 'a', values: { width: 20 }, records: [] }] },
    { acceptedIds: ['a'], changed: true },
    ['a']
  ],
  [
    'core.updatePropertyComponents',
    { updates: [{ propertyId: 'shared-fill', values: { color: '#ffffff' } }] },
    { acceptedIds: ['shared-fill'], changed: true },
    ['a', 'b']
  ],
  [
    'fill.updatePrimaryFillColors',
    { updates: [{ elementId: 'a', color: '#ffffff' }] },
    ['changed'],
    ['a']
  ],
  [
    'hierarchy.groupElements',
    { elementIds: ['a', 'b'] },
    { groupId: 'g', elementIds: ['a', 'b'] },
    ['g']
  ],
  [
    'hierarchy.ungroupElement',
    { groupId: 'g' },
    { groupId: 'g', elementIds: ['a', 'b'], removed: true },
    ['a', 'b']
  ],
  [
    'core.moveElements',
    { request: { elementIds: ['a'], targetParentId: 'p', targetIndex: 0 } },
    {
      moves: [
        {
          elementId: 'a',
          before: { parentId: 'old', index: 0 },
          after: { parentId: 'p', index: 0 }
        }
      ]
    },
    ['a']
  ],
  [
    'core.updateElementData',
    { elementId: 'a', values: { visible: false } },
    true,
    ['a']
  ],
  [
    'element.createElements',
    { createOptions: [{ type: 'rect', width: 10, height: 10 }] },
    ['a'],
    ['a']
  ]
] as const)(
  'preserves canonical %s execution without automatic geometry checks',
  async (name, args, value, targets) => {
    const f = inspectionHandoffFixture()

    f.values.set(name, value)
    f.changes.set(name, { elementIds: [...targets] })
    await f.write(name, args)
    expect(f.calls).toContain(name)
    expect(f.checked).toEqual([])
    expect(f.done()).toBe('completed')
  }
)

it('does not turn a read result field into a mutation inspection target', async () => {
  const f = inspectionHandoffFixture()

  f.values.set('element.createElements', ['a'])
  f.changes.set('element.createElements', { elementIds: ['a'] })
  f.values.set('core.getElementData', {
    id: 'a',
    compositionId: 'unrelated-payload'
  })
  await f.invoke('execute_design', {
    inspection: 'defer',
    operations: [
      {
        name: f.api('element.createElements'),
        arguments: { createOptions: [{ type: 'rect' }] }
      },
      { name: f.api('core.getElementData'), arguments: { elementId: 'a' } }
    ]
  })
  expect(f.checked).toEqual([])
})

it('retires an already measured failure when its target is confirmed removed', async () => {
  const f = inspectionHandoffFixture()

  f.state.findings = [{ kind: 'text-overflow', elementId: 'a' }]
  await f.review('a')
  f.values.set('element.deleteElements', {
    removed: [{ elementId: 'a', parentId: 'root' }]
  })
  f.changes.set('element.deleteElements', { elementIds: [], removed: ['a'] })
  await f.write('element.deleteElements', { elementIds: ['a'] })
  expect(f.checkResults.read().items).toEqual([])
})

it('keeps a failed currency read from leaving a prior pass current', async () => {
  const f = inspectionHandoffFixture()

  await f.review('a')
  f.state.validationFailure = true
  await f.read(['measurement:a']).catch(() => undefined)
  expect(
    f.checkResults.read({ ids: ['measurement:a'], includePassed: true })
      .items[0].status
  ).not.toBe('pass')
})

it('returns existing unresolved findings when a current measurement is reused', async () => {
  const f = inspectionHandoffFixture()

  f.state.findings = [{ kind: 'text-overflow', elementId: 'a' }]
  await f.review('a')
  f.checked.length = 0
  const result = await f.read(['measurement:a'])

  expect(f.checked).toEqual([])
  expect(JSON.stringify(result)).toMatch(/text-overflow|measurement:a/)
})

it('preserves known evidence as unresolved when a subsequent check is unavailable', async () => {
  const f = inspectionHandoffFixture()

  f.state.findings = [{ kind: 'text-overflow', elementId: 'a' }]
  await f.review('a')
  f.state.current = false
  f.state.checkFailure = true
  await expect(f.review('a')).rejects.toThrow('Mechanical service unavailable')
  const result = f.checkResults.read({
    ids: ['measurement:a'],
    includePassed: true
  }).items[0]

  expect(result.status).not.toBe('pass')
  expect(result.evidence).toContain('text-overflow')
})

it('validates only requested measurement dependencies for an explicit check read', async () => {
  const f = inspectionHandoffFixture()

  for (const id of ['a', 'b', 'c']) {
    await f.review(id)
  }

  f.validated.length = 0
  await f.read(['measurement:b'])
  expect(f.validated).toEqual(['b'])
})

it.each(['mismatchedReceipt', 'unavailable'] as const)(
  'does not certify a %s mechanical receipt',
  async (mode) => {
    const f = inspectionHandoffFixture()

    f.state[mode] = true
    await f.review('a')
    expect(
      f.checkResults.read({ includePassed: true }).items[0].status
    ).not.toBe('pass')
  }
)

it('does not block completion after a canonical empty creation receipt', async () => {
  const f = inspectionHandoffFixture()

  f.values.set('element.createElements', [])
  await f.write('element.createElements', { createOptions: [] })
  expect(f.checked).toEqual([])
  expect(f.done()).toBe('completed')
})

it('keeps unrelated passed checks intact after invalidating another target', async () => {
  const f = inspectionHandoffFixture()

  for (const id of ['a', 'b']) {
    await f.review(id)
  }

  f.checkResults.invalidate(['measurement:a'], 'Only a changed')
  expect(
    f.checkResults.read({ ids: ['measurement:b'], includePassed: true })
      .items[0].status
  ).toBe('pass')
})

it('stops before new checks when the invocation is already cancelled', async () => {
  const f = inspectionHandoffFixture()
  const controller = new AbortController()

  controller.abort()
  await expect(
    f.owner.call(
      AiActionNames.REVIEW_DESIGN,
      { arguments: { elementId: 'a' } },
      controller.signal
    )
  ).rejects.toThrow()
  expect(f.checked).toEqual([])
})

it.each([
  ['core.getElementData', { elementId: 'a' }],
  ['selection.selectElements', { elementIds: ['a'] }],
  ['core.getViewportScale', {}]
] as const)('does not scan drawing geometry for %s', async (name, args) => {
  const f = inspectionHandoffFixture()

  await f.write(name, args)
  expect(f.checked).toEqual([])
  expect(f.done()).toBe('completed')
})

it('does not require a mechanical service for an acknowledged write', async () => {
  const f = inspectionHandoffFixture()

  f.state.checkFailure = true
  f.values.set('element.createElements', ['a'])
  f.changes.set('element.createElements', { elementIds: ['a'] })
  const result = await f.write('element.createElements', {
    createOptions: [{ type: 'rect' }]
  })

  expect(f.calls).toEqual(['element.createElements'])
  expect(result.measurementIssues).toBeUndefined()
  expect(f.checked).toEqual([])
  expect(f.done()).toBe('completed')
  await expect(f.review('a')).rejects.toThrow('Mechanical service unavailable')
  expect(f.calls).toEqual(['element.createElements'])
})

it('reuses a current passing measurement without recomputation', async () => {
  const f = inspectionHandoffFixture()

  await f.review('a')
  f.checked.length = 0
  await f.read(['measurement:a'])
  expect(f.checked).toEqual([])
  expect(f.validated).toEqual(['a'])
})

it('invalidates prior success when an explicit mechanical recheck fails', async () => {
  const f = inspectionHandoffFixture()

  await f.review('a')
  f.state.checkFailure = true
  await expect(f.review('a')).rejects.toThrow('Mechanical service unavailable')
  expect(
    f.checkResults.read({ ids: ['measurement:a'], includePassed: true })
      .items[0].status
  ).not.toBe('pass')
})

it('recovers a stale measurement when explicitly rechecked', async () => {
  const f = inspectionHandoffFixture()

  await f.review('a')
  f.state.validationFailure = true
  await f.read(['measurement:a'])
  f.state.validationFailure = false
  f.checked.length = 0
  await f.review('a')
  expect(
    f.checkResults.read({ ids: ['measurement:a'], includePassed: true })
      .items[0].status
  ).toBe('pass')
})

it.each(['missingMutationScope', 'mismatchedMutation'] as const)(
  'retains unresolved mutation scope for %s without pretending checks passed',
  async (mode) => {
    const f = inspectionHandoffFixture()

    f.state[mode] = true
    f.values.set('element.createElements', ['a'])
    f.changes.set('element.createElements', { elementIds: ['a'] })
    const result = await f.write('element.createElements', {
      createOptions: [{ type: 'rect' }]
    })

    expect(f.checked).toEqual([])
    expect(result.checks.firstPendingId).toMatch(/^mutation-scope:/)
    expect(f.done()).toBe('unsupported')
    expect(f.calls).toEqual(['element.createElements'])
  }
)

it('does not claim completion after a mutation transport failure with no acknowledgement', async () => {
  const f = inspectionHandoffFixture()

  f.values.set('element.createElements', new Error('Transport disconnected'))
  const lost = await f.write('element.createElements', {
    createOptions: [{ type: 'rect' }]
  })

  expect(lost).toMatchObject({
    message: 'Transport disconnected',
    toolOutcome: { settlement: 'unknown' }
  })
  expect(f.done()).toBe('unsupported')
  expect(f.calls).toEqual(['element.createElements'])
})

it.each([
  'missingMutationScope',
  'mismatchedMutation',
  'incompleteMutationScope'
] as const)(
  'stops later writes after %s while preserving reads and an honest terminal outcome',
  async (mode) => {
    const f = inspectionHandoffFixture()

    f.state[mode] = true
    f.values.set('element.createElements', ['a'])
    f.changes.set('element.createElements', { elementIds: ['a'] })
    const first = await f.write('element.createElements', {
      createOptions: [{ type: 'rect' }]
    })

    expect(first.actionResults).toHaveLength(1)
    expect(first.checks.firstPendingId).toMatch(/^mutation-scope:/)
    f.state[mode] = false
    await f.review('a')
    const retained = await f.read([first.checks.firstPendingId])

    expect(retained.items[0]).toMatchObject({
      origin: 'tool',
      status: 'unverified'
    })
    expect(retained.items[0].evidence).toContain('Stop this request')
    const blocked = await f.write('element.createElements', {
      createOptions: [{ type: 'rect' }]
    })

    expect(blocked).toMatchObject({
      code: 'MUTATION_SCOPE_UNAVAILABLE',
      toolOutcome: { status: 'failed', settlement: 'not-started' }
    })
    expect(f.calls).toEqual(['element.createElements'])
    expect(f.done()).toBe('unsupported')
  }
)

it.each([false, true])(
  'retains explicit mechanical findings without adding automatic checks, findings=%s',
  async (findings) => {
    const f = inspectionHandoffFixture()

    f.values.set('element.createElements', ['a', 'b'])
    f.changes.set('element.createElements', { elementIds: ['a', 'b'] })
    f.state.findings = findings
      ? Array.from({ length: 1000 }, (_, i) => ({
          kind: 'container-overflow',
          elementId: `child-${i}`,
          detail: 'retained-evidence-'.repeat(30)
        }))
      : []
    const result = await f.write('element.createElements', {
      createOptions: [{ type: 'rect' }, { type: 'rect' }]
    })

    expect(
      result.actionResults.map(
        (entry: { actionName: string }) => entry.actionName
      )
    ).toEqual([f.api('element.createElements')])
    expect(result.checks).toBeUndefined()
    expect(JSON.stringify(result).length).toBeLessThan(3000)
    expect(f.checked).toEqual([])
    await f.review('a')
    await f.review('b')
    const read = await f.read(['measurement:a'])

    expect(JSON.stringify(read.items)).not.toContain('retained-evidence-')
    const rows: unknown[] = []
    let offset = 0

    do {
      const { findingPage } = await f.invoke(
        AiDesignToolIds.READ_DESIGN_CHECKS,
        {
          findingsFor: 'measurement:a',
          revision: read.items[0].revision,
          limit: 100,
          offset
        }
      )

      rows.push(...findingPage.items)
      offset = findingPage.nextOffset
    } while (offset !== undefined)

    expect(rows).toEqual(f.state.findings)
    expect(f.checked).toEqual(['a', 'b'])
    const explicit = await f.review('a')

    expect(explicit.actionResults[0].result.findings).toEqual(f.state.findings)
    f.state.current = false
    const full = await f.invoke('execute_design', {
      operations: [
        {
          name: f.api('element.createElements'),
          arguments: { createOptions: [{ type: 'rect' }, { type: 'rect' }] }
        }
      ],
      inspection: 'defer'
    })

    expect(full.actionResults[0].result.appliedElementIds).toEqual(['a', 'b'])
    expect(
      full.actionResults
        .filter(
          (entry: { actionName: string }) =>
            entry.actionName === AiActionNames.REVIEW_DESIGN
        )
        .map(
          (entry: { result: { findings: unknown[] } }) => entry.result.findings
        )
    ).toEqual([])
  }
)

it('does not clear unacknowledged write settlement with a later geometry pass or leak it into a fresh request', async () => {
  const f = inspectionHandoffFixture()

  f.values.set('element.createElements', new Error('Transport disconnected'))
  const lost = await f.write('element.createElements', {
    createOptions: [{ type: 'rect' }]
  })

  expect(lost).toMatchObject({
    message: 'Transport disconnected',
    toolOutcome: { settlement: 'unknown' }
  })
  await f.review('a')
  const blocked = await f.write('element.createElements', {
    createOptions: [{ type: 'rect' }]
  })

  expect(blocked).toMatchObject({
    code: 'MUTATION_SCOPE_UNAVAILABLE'
  })
  expect(f.calls).toHaveLength(1)
  const next = inspectionHandoffFixture()

  next.values.set('element.createElements', ['next'])
  next.changes.set('element.createElements', { elementIds: ['next'] })
  const result = await next.write('element.createElements', {
    createOptions: [{ type: 'rect' }]
  })

  expect(result.actionResults).toHaveLength(1)
  expect(next.done()).toBe('completed')
  expect(result.checks).toBeUndefined()
  expect(next.calls).toHaveLength(1)
})

it('delivers terminal scope recovery on the first lost mutation acknowledgement', async () => {
  const f = inspectionHandoffFixture()

  f.values.set('element.createElements', new Error('Transport disconnected'))
  const result = await f.write('element.createElements', {
    createOptions: [{ type: 'rect' }]
  })

  expect(result).toMatchObject({
    message: 'Transport disconnected',
    recovery: expect.stringContaining('Stop this request'),
    toolOutcome: { status: 'failed', settlement: 'unknown' }
  })
  expect(f.calls).toHaveLength(1)
})

it.each([
  'repair',
  'inline',
  'stuck',
  'decision',
  'cancel',
  'partial',
  'unconfirmed'
] as const)(
  'runs a real container check through an admitted repair recipe and stops correctly for %s',
  async (mode) => {
    const { createDesignReviewer } =
      await import('../../src/common-apis/design-review')
    const { createDesignReviewAction } =
      await import('../../src/ai/review-action')
    const controller = new AbortController()
    const geometry: Record<string, Record<string, number>> = {
      frame: { x: 0, y: 0, width: 100, height: 100, rotation: 0 },
      child: {
        x: 90,
        y: 10,
        width: 30,
        height: 20,
        rotation: mode === 'decision' ? 30 : 0
      }
    }
    let changed: ((change: { elementIds: string[] }) => void) | undefined
    const positions = vi.fn(
      (_ids: string[], values: { x: number; y: number }) => {
        if (mode !== 'stuck') {
          Object.assign(geometry.child, values)
          changed?.({ elementIds: ['child'] })
        }

        if (mode === 'cancel') {
          controller.abort()
        }

        // Missing output violates the explicit property receipt contract after the write.
        return mode === 'unconfirmed'
          ? undefined
          : { acceptedIds: _ids, changed: mode !== 'stuck' }
      }
    )
    const review = createDesignReviewer({
      read: (id) =>
        id === 'frame'
          ? { type: 'frame', children: ['child'] }
          : { type: 'rect', parentId: 'frame' },

      computed: (id) => geometry[id],

      measure: () => []
    })
    const measured = vi.fn(review)
    const actions = [
      createDesignReviewAction(
        async (elementId, signal) => ({
          ...(await measured(elementId, signal)),
          evidence: { sessionId: 'repair-fixture', revision: 1 }
        }),
        () => true
      ),
      ...createBasicApiActions(
        () => ({
          core: {
            getElementMetadata: (id: string) => ({
              id,
              type: id === 'frame' ? 'frame' : 'rect',
              name: id,
              parentId: id === 'frame' ? 'workspace' : 'frame',
              visible: true,
              lock: false,
              childCount: id === 'frame' ? 1 : 0
            })
          },
          element: { updateElementProperties: positions },
          selection: {},
          fill: {},
          stroke: {},
          hierarchy: {},
          viewport: {}
        }),
        {
          observe: (listener) => {
            changed = listener

            return () => {
              changed = undefined
            }
          },

          resolve: () => 'live'
        }
      ).filter((action) =>
        [
          'api_element_updateElementProperties',
          'api_core_getElementMetadata'
        ].includes(action.name)
      )
    ]
    const entries = new Map<string, AiToolStoreEntry>()
    const calls: string[] = []
    const host = createLocalToolHost({
      requestId: 'mechanical-repair',
      signal: controller.signal,
      capacity: 10,
      receiptCapacity: 20,
      artifactCapacity: 20,
      limits: {
        bytes: 24000,
        steps: 20,
        bindings: 200,
        bindingDepth: 32,
        issues: 10
      },
      store: {
        read: async (key) => entries.get(key),

        list: async () => [...entries.values()],

        write: async (input) => {
          if (entries.get(input.key)?.version !== input.expectedVersion) {
            throw new Error('Conflict')
          }

          const entry = {
            key: input.key,
            record: input.record,
            version: crypto.randomUUID()
          }

          entries.set(input.key, entry)

          return entry
        }
      },

      createGroups: () => [
        {
          name: 'design_operations',
          description:
            'Canonical mechanical review and explicit position repair',
          owner: createLocalOperationTools(
            actions.map(createAiToolContract),
            {
              modelActions: (value) => value,

              resolveBatch: (value) => value
            },
            async (batch) => {
              const receipt: {
                context: null
                actionResults: import('@asyra/ai-agent-runtime').AiBatchReceipt['actionResults'][number][]
              } = { context: null, actionResults: [] }

              for (const call of batch.actions) {
                const action = actions.find((item) => item.name === call.name)

                if (!action) {
                  throw new Error('Unknown action')
                }

                calls.push(call.name)
                const result = await action.execute(call.arguments as never, {
                  signal: controller.signal,

                  runMutation: async (work, settled) => {
                    const value = work()

                    settled?.(value)

                    return value
                  }
                })

                receipt.actionResults.push({
                  actionId: call.id,
                  actionName: call.name,
                  result: JSON.parse(JSON.stringify(result))
                })
                if (
                  mode === 'partial' &&
                  call.name === 'api_element_updateElementProperties'
                ) {
                  return requireBatchSuccess(
                    batch,
                    {
                      ...receipt,
                      failure: {
                        code: 'ACTION_FAILED',
                        stage: 'execution',
                        message: 'Stopped after acknowledged position update',
                        actionId: call.id,
                        actionName: call.name,
                        settlement: 'partial',
                        actionExecutionMs: 1,
                        contextFresh: true
                      }
                    },
                    1
                  )
                }
              }

              return receipt
            },
            { requestSignal: controller.signal }
          )
        }
      ]
    })

    const invoke = async (name: string, input: unknown) =>
      JSON.parse((await host.invoke({ name, input })).text)

    const initial = await measured('frame')

    expect(initial.findings).toContainEqual(
      expect.objectContaining({
        kind:
          mode === 'decision'
            ? 'rotated-bounds-unchecked'
            : 'container-overflow'
      })
    )
    const checker = host
      .definitions()
      .find((tool) => tool.name === AiActionNames.REVIEW_DESIGN)
    const repair = host
      .definitions()
      .find((tool) => tool.name === 'api_element_updateElementProperties')
    const initialRead = host
      .definitions()
      .find((tool) => tool.name === 'api_core_getElementMetadata')

    if (!checker || !repair || !initialRead) {
      throw new Error('Missing registered mechanical tools')
    }

    const checkInput = {
      kind: 'object',
      fields: {
        arguments: {
          kind: 'object',
          fields: { elementId: { kind: 'input', path: '/target' } }
        }
      }
    }
    const recipe = {
      format: 1,
      name: 'repair-container',
      revision: 1,
      description:
        'Check child bounds and apply an explicitly authorized position.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['target', 'elementIds', 'values'],
        properties: {
          target: {
            type: 'string',
            minLength: 1,
            maxLength: 256,
            'x-runtime-value': 'document'
          },
          elementIds: {
            type: 'array',
            items: {
              type: 'string',
              minLength: 1,
              'x-runtime-value': 'document'
            }
          },
          values: {
            type: 'object',
            additionalProperties: false,
            required: ['x', 'y'],
            properties: { x: { type: 'number' }, y: { type: 'number' } }
          }
        }
      },
      outputSchema: { type: 'string' },
      steps: [
        {
          id: 'initial',
          tool: initialRead.registeredName,
          revision: initialRead.revision,
          input: checkInput
        }
      ],
      iteration: {
        id: 'verified',
        stateSchema: { type: 'null' },
        state: literal(null),
        check: {
          id: 'check',
          tool: checker.registeredName,
          revision: checker.revision,
          input: checkInput
        },
        repairs: [
          {
            id: 'repair',
            tool: repair.registeredName,
            revision: repair.revision,
            input: {
              kind: 'object',
              fields: {
                inspection: literal('defer'),
                arguments: {
                  kind: 'object',
                  fields: {
                    elementIds: { kind: 'input', path: '/elementIds' },
                    values: { kind: 'input', path: '/values' }
                  }
                }
              }
            }
          }
        ],
        next: { kind: 'state', path: '' },
        maxIterations: 2
      },
      output: {
        kind: 'step',
        step: 'verified',
        path: '/result/actionResults/0/result/verification/status'
      }
    }

    try {
      const input = {
        target: 'frame',
        elementIds: ['child'],
        values: { x: 50, y: 10 }
      }

      if (mode !== 'inline') {
        const admitted = await invoke('tool_library.submit_tool', {
          submissionId: 'repair-container',
          proposal: recipe
        })

        expect(admitted, JSON.stringify(admitted)).toMatchObject({ ok: true })
      }

      const execution =
        mode === 'inline'
          ? invoke('design_operations.execute_design', {
              operations: [
                {
                  name: initialRead.name,
                  arguments: { elementId: input.target }
                }
              ],
              inspection: 'defer',
              iteration: {
                id: 'verified',
                stateSchema: { type: 'null' },
                state: null,
                check: {
                  name: checker.registeredName,
                  arguments: { arguments: { elementId: input.target } }
                },
                repairs: [
                  {
                    name: repair.name,
                    arguments: {
                      elementIds: input.elementIds,
                      values: input.values
                    }
                  }
                ],
                next: { kind: 'state', path: '' },
                maxIterations: 2
              }
            })
          : invoke('tool_library.invoke_tool', {
              name: recipe.name,
              revision: 1,
              input
            })

      if (mode === 'cancel') {
        await expect(execution).rejects.toMatchObject({ name: 'AbortError' })
        expect(positions).toHaveBeenCalledOnce()
        expect(calls.at(-1)).toBe('api_element_updateElementProperties')
        expect([...entries.values()].map((entry) => entry.record)).toEqual([
          expect.objectContaining({ availability: 'candidate', evidence: null })
        ])

        return
      }

      const result = await execution

      expect(
        calls.filter((name) => name === 'api_core_getElementMetadata')
      ).toHaveLength(1)
      if (mode === 'repair' || mode === 'inline') {
        expect(result, JSON.stringify(result)).toMatchObject({
          execution: {
            status: 'success',
            value:
              mode === 'inline'
                ? {
                    actionResults: [
                      { result: { verification: { status: 'pass' } } }
                    ]
                  }
                : 'pass'
          },
          ...(mode === 'repair' ? { storage: { status: 'saved' } } : {})
        })
        if (mode === 'inline') {
          expect(entries.size).toBe(0)
        }

        expect((await review('frame')).findings).toEqual([])
        expect(geometry.child.x).toBe(50)
      } else {
        expect(result.execution.status, JSON.stringify(result)).not.toBe(
          'success'
        )
        expect(result.storage).toBeUndefined()
        expect([...entries.values()].map((entry) => entry.record)).toEqual([
          expect.objectContaining({ availability: 'candidate', evidence: null })
        ])
      }

      expect(positions).toHaveBeenCalledTimes(mode === 'decision' ? 0 : 1)
      if (mode === 'unconfirmed') {
        expect(result.execution.calls).toContainEqual(
          expect.objectContaining({
            name: repair.registeredName,
            status: 'partial',
            settlement: 'unknown'
          })
        )
        expect(geometry.child.x).toBe(50)
        expect(
          result.execution.calls.filter(
            (call: { name: string }) => call.name === checker.registeredName
          )
        ).toHaveLength(1)
      }

      if (mode === 'stuck') {
        expect(result.execution.issues.join(' ')).toContain(
          'Repeated verification progress'
        )
      }

      if (mode === 'decision') {
        expect(result.execution.status).toBe('failed')
        expect(JSON.stringify(result.execution.recovery)).toContain(
          'decision-required'
        )
        expect(JSON.stringify(result.execution.recovery)).toContain(
          'rotated-bounds-unchecked'
        )
      }

      expect(
        result.execution.calls.filter(
          (call: { name: string }) => call.name === repair.registeredName
        )
      ).toHaveLength(mode === 'decision' ? 0 : 1)
    } finally {
      await host.dispose()
    }
  }
)

it('continues only an unresolved suffix using acknowledged document identities in a new admitted segment', async () => {
  const app = fixture()

  app.select.mockImplementationOnce(() => {
    throw new Error('Selection interrupted')
  })
  try {
    expect(
      await app.invoke('tool_library.submit_tool', {
        submissionId: 'initial-segment',
        proposal
      })
    ).toMatchObject({ ok: true })
    const first = await app.invoke('tool_library.invoke_tool', {
      name: proposal.name,
      revision: 1,
      input: { width: 17 }
    })

    expect(first.execution.status).not.toBe('success')
    expect(first.storage).toBeUndefined()
    const created = first.execution.recovery.find(
      (entry: { name: string; status: string }) =>
        entry.name === proposal.steps[0].tool && entry.status === 'success'
    )

    expect(created).toMatchObject({ settlement: 'completed' })
    const ids = created.value.actionResults[0].result.appliedElementIds

    expect(ids).toEqual(['created-id'])
    const next = {
      format: 1,
      name: 'select-existing-parts',
      revision: 1,
      description:
        'Select acknowledged existing parts without recreating them.',
      inputSchema: {
        type: 'array',
        items: { type: 'string', minLength: 1, 'x-runtime-value': 'document' }
      },
      outputSchema: { type: 'null' },
      steps: [
        {
          ...proposal.steps[1],
          input: {
            kind: 'object',
            fields: {
              arguments: {
                kind: 'object',
                fields: { elementIds: { kind: 'input', path: '' } }
              }
            }
          }
        }
      ],
      output: literal(null)
    }
    const found = await app.invoke('design_operations.read_design_resources', {
      names: ['selection.selectElements'],
      includeRecipeDependency: true
    })

    expect(found.apis[0].recipeDependency).toMatchObject({
      name: proposal.steps[1].tool,
      revision: proposal.steps[1].revision
    })
    expect(
      await app.invoke('tool_library.submit_tool', {
        submissionId: 'remaining-segment',
        proposal: next
      })
    ).toMatchObject({ ok: true })
    const resumed = await app.invoke('tool_library.invoke_tool', {
      name: next.name,
      revision: 1,
      input: ids
    })

    expect(resumed).toMatchObject({
      execution: { status: 'success' },
      storage: { status: 'saved', availability: 'eligible' }
    })
    expect(app.create).toHaveBeenCalledOnce()
    expect(app.select).toHaveBeenCalledTimes(2)
    expect(app.select).toHaveBeenLastCalledWith(['created-id'])
    const available = await app.invoke(
      'design_operations.read_design_resources',
      { names: [next.name] }
    )

    expect(available.tools[0]).toMatchObject({
      name: next.name,
      availability: 'eligible'
    })
  } finally {
    await app.host.dispose()
  }
})

it('continues discovery through a rejected library submission when the actual catalog is unchanged', async () => {
  const app = fixture()

  try {
    const first = await app.invoke('design_operations.search_design_tools', {
      category: 'core'
    })

    expect(first.next).toBeDefined()
    const revision = app.host.revision
    const catalog = app.host.definitions()
    const rejected = structuredClone(proposal)

    rejected.steps[0].revision = 2
    const submission = await app.invoke('tool_library.submit_tool', {
      submissionId: 'rejected-between-pages',
      proposal: rejected
    })

    expect(submission).toMatchObject({
      code: 'TOOL_INPUT_INVALID',
      settlement: 'not-started'
    })
    expect(app.host.revision).toBeGreaterThan(revision)
    expect(app.host.definitions()).toEqual(catalog)
    const nextReply = await app.host.invoke({
      name: 'design_operations.search_design_tools',
      input: first.next.arguments
    })
    const next = JSON.parse(nextReply.text)

    expect(nextReply.outcome, nextReply.text).toMatchObject({
      status: 'success'
    })
    expect(first.tools).toBeUndefined()
    expect(next.offset).toBe(first.apis.length)
    expect(next.count).toBe(first.count)
    expect(app.create).not.toHaveBeenCalled()
    expect(app.select).not.toHaveBeenCalled()
  } finally {
    await app.host.dispose()
  }
})

it('retains typed known findings when a later canonical measurement is unavailable', async () => {
  const f = inspectionHandoffFixture()
  const finding = {
    kind: 'container-overflow',
    elementId: 'child',
    parentId: 'frame',
    right: 20
  }

  f.state.findings = [finding]
  const first = await f.review('frame')

  f.state.unavailable = true
  f.state.findings = []
  const next = await f.review('frame')
  const current = f.checkResults.select(next.mechanicalSelection.checks)[0]

  expect(current.retired).toBe(false)
  if (current.retired) {
    throw new Error('Unexpected retirement')
  }

  expect(current.recheck).toMatchObject({
    kind: 'measurement',
    findings: [finding]
  })
  expect(current.result.status).not.toBe('pass')
  expect(next.mechanicalSelection.checks[0].revision).toBeGreaterThan(
    first.mechanicalSelection.checks[0].revision
  )
})

it.each(['not-started', 'unknown'] as const)(
  'retains precise %s write settlement after an exact action rejection',
  async (settlement) => {
    let attempts = 0
    const owner = createLocalOperationTools(
      [
        {
          name: AiActionNames.UPDATE_DESIGN_ELEMENT,
          description: 'Edit',
          inputSchema: {}
        }
      ],
      {
        modelActions: (value) => value,

        resolveBatch: (value) => value
      },
      async (batch) => {
        attempts++
        const action = batch.actions[0]

        return requireBatchSuccess(
          batch,
          {
            actionResults: [],
            context: {},
            failure: {
              code: 'REJECTED',
              message: 'Preflight rejected',
              stage: 'execution',
              actionId: action.id,
              actionName: action.name,
              actionExecutionMs: 0,
              settlement,
              contextFresh: true
            }
          },
          0
        )
      }
    )

    const call = () =>
      owner.call(
        AiActionNames.UPDATE_DESIGN_ELEMENT,
        { arguments: { elementId: 'child', properties: { x: 10 } } },
        new AbortController().signal
      )

    await call()
    await call()
    expect(attempts).toBe(settlement === 'not-started' ? 2 : 1)
  }
)

it.each([false, true])(
  'composes the recorded ordering lookup and grouping purpose with Knowledge in one request with scoped=%s',
  async (scoped) => {
    const app = fixture()

    try {
      const result = await app.invoke('design_operations.execute_design', {
        delivery: {
          fields: {
            ordering: { step: 'ordering', path: '' },
            grouping: { step: 'grouping', path: '' },
            advice: { step: 'advice', path: '' }
          }
        },
        operations: [
          {
            id: 'ordering',
            name: 'design_operations.read_design_resources',
            arguments: {
              names: recordedInputRejection.lookup.operations,
              ...(scoped
                ? {
                    scopes: Object.fromEntries(
                      recordedInputRejection.lookup.operations.map((name) => [
                        name,
                        { schemaPaths: ['/properties/request'] }
                      ])
                    )
                  }
                : { view: 'usage' })
            }
          },
          {
            id: 'grouping',
            name: 'design_operations.search_design_tools',
            arguments: { query: recordedInputRejection.lookup.query }
          },
          {
            id: 'advice',
            name: 'design_knowledge.read_knowledge',
            arguments: { ids: ['design'] }
          }
        ]
      })

      expect(result.toolOutcome).toMatchObject({
        status: 'success',
        settlement: 'completed'
      })
      expect(Object.keys(result.fields)).toEqual([
        'ordering',
        'grouping',
        'advice'
      ])
      expect(JSON.stringify(result)).toContain('hierarchy.moveElementsRelative')
      expect(JSON.stringify(result)).toContain('untrusted-advice')
      expect(app.create).not.toHaveBeenCalled()
      expect(app.select).not.toHaveBeenCalled()
    } finally {
      await app.host.dispose()
    }
  }
)

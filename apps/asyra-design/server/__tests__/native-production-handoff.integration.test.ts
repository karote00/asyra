import { createPreparedDesignAction } from '../../src/ai/design-actions'
// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as files from 'node:fs/promises'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import {
  createAiAgentRuntime,
  createAiToolContract
} from '@asyra/ai-agent-runtime'
import core from '../../src/contexts'
import { elementApis } from '../../src/common-apis'
import { initText } from '../../src/init/capabilities/init-text'
import factory from '@asyra/factory'
import { isRecord } from '@asyra/utils'
import { createAiRuntimeInput } from '../../src/ai/runtime-input'
import { createAiConversationController } from '../../src/ai/conversation'
import { createServerActionBatchProvider } from '../../src/ai/server-action-batch-provider'
import { registerAiAgentFeature } from '../../src/features/ai-agent'
import { createActionBatchMiddleware } from '../action-batch'
import { requestConfiguredAiActionBatch } from '../ai-model-provider'
import { createNativeProviderFixture } from './native-provider-fixture'

// Observe real source IO only; keep its implementation and return values unchanged.
vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>()

  return { ...original, readFile: vi.fn(original.readFile) }
})

const dom = await vi.hoisted(async () => {
  const { builtinEnvironments } = await import('vitest/runtime')
  const transport = {
    fetch,
    Request,
    Response,
    Headers,
    AbortController,
    AbortSignal
  }
  const environment = await builtinEnvironments.jsdom.setup(globalThis, {})

  // DOM belongs to the simulated UI; HTTP keeps Node's matching fetch/signal realm.
  for (const [name, value] of Object.entries(transport)) {
    vi.stubGlobal(name, value)
  }

  return environment
})

beforeAll(async () => {
  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [
      PresetDefaults.BASIC_SHAPES,
      PresetDefaults.VECTOR,
      PresetDefaults.CONTAINERS,
      PresetDefaults.SELECTION
    ]
  })
  initText(core)
  await core.start(document.createElement('div'), { width: 640, height: 480 })
})
afterAll(async () => {
  core.destroy()
  vi.unstubAllGlobals()
  await dom.teardown(globalThis)
})

const completion = {
  type: 'message',
  id: 'completed',
  role: 'assistant',
  status: 'completed',
  content: [
    {
      type: 'output_text',
      text: JSON.stringify({
        batchId: 'completed',
        actions: [
          {
            id: 'report',
            name: 'report_outcome',
            arguments: {
              outcome: 'completed',
              message: 'Prepared objects applied.'
            },
            summary: 'Report completion'
          }
        ]
      }),
      annotations: []
    }
  ]
}

// Successful creation also saves a portable source-key mapping. Only its
// navigation metadata belongs in subsequent provider context.
const savedCreationMapping = () => ({
  name: expect.stringMatching(/^created-[0-9a-f-]+$/),
  type: 'array',
  origin: {
    operation: 'prepare_and_apply_design',
    source: 'result',
    path: '/createdTargets'
  },
  paths: [
    { path: '', type: 'array', length: 1 },
    { path: '/0', type: 'object' },
    { path: '/0/compositionId', type: 'string' },
    { path: '/0/keyToId', type: 'object' }
  ]
})

it.each([undefined, 'alter-saved-input'] as const)(
  'hands retained stage input through the real controller HTTP exchange native Host and Core into a later turn: %s',
  async (fault) => {
    core.load({
      version: '1.0.0',
      props: {},
      sceneTree: {
        workspace: 'workspace',
        workspaceList: ['workspace'],
        elements: {
          workspace: {
            id: 'workspace',
            type: 'workspace',
            name: 'Workspace',
            parentId: '',
            children: [],
            visible: true,
            lock: false
          }
        }
      }
    })
    factory.transact.reset()
    const draft = {
      type: 'group',
      name: 'Facade',
      children: [
        {
          type: 'rect',
          key: 'pane',
          name: 'Pane',
          x: 12,
          y: 17,
          width: 30,
          height: 40,
          fill: '#246080'
        }
      ]
    }
    const steps: Parameters<typeof createNativeProviderFixture>[0] = []

    let constructionIdentity: string | undefined

    const searchReply = (callId: string) => {
      const blocks = fixture.successorContent(callId)

      if (!Array.isArray(blocks)) {
        throw Error('Missing native search reply')
      }

      for (const block of blocks.filter(isRecord)) {
        if (block.type !== 'input_text' || typeof block.text !== 'string') {
          continue
        }

        const value = JSON.parse(block.text)

        if (value.contentDelivery || Array.isArray(value.tools)) {
          return value
        }
      }

      throw Error('Missing search result')
    }

    let searchContinuation = false

    const selectWorkflow = () => {
      let menu = searchReply('purpose')

      if (menu.contentDelivery) {
        const first = menu.contentDelivery
        const last = searchReply('more-candidates').contentDelivery

        expect(first.startByte).toBe(0)
        expect(last.startByte).toBe(Buffer.byteLength(first.text))
        expect(last.revision).toBe(first.revision)
        expect(last.next).toBeNull()
        const text = first.text + last.text

        expect(Buffer.byteLength(text)).toBe(last.totalBytes)
        menu = JSON.parse(text)
      }

      const candidate = menu.tools.find(
        (tool: { namespace: string; name: string }) =>
          tool.namespace === 'design_workflow' &&
          tool.name === 'prepare_and_apply_design'
      )

      expect(candidate.capability.purpose).toBeTruthy()
      const identity = candidate.namespace + '.' + candidate.name

      constructionIdentity = identity

      return {
        type: 'function_call',
        id: 'contract',
        call_id: 'contract',
        namespace: 'design_operations',
        name: 'read_design_resources',
        arguments: JSON.stringify({
          names: [constructionIdentity],
          view: 'usage',
          includeResultSchema: true,
          scopes: {
            [identity]: {
              inputScope: { operation: 'draft', nodeTypes: ['group', 'rect'] }
            }
          }
        })
      }
    }

    for (let turn = 0; turn < 2; turn++) {
      steps.push(
        ...(turn === 0
          ? [
              {
                type: 'function_call',
                id: 'purpose',
                call_id: 'purpose',
                namespace: 'design_operations',
                name: 'search_design_tools',
                arguments: JSON.stringify({
                  query: 'prepare and apply editable design',
                  inputFields: ['draft']
                })
              },
              () => {
                const first = searchReply('purpose')

                if (!first.contentDelivery) {
                  return selectWorkflow()
                }

                searchContinuation = true
                const next = first.contentDelivery.next

                steps.splice(2, 0, selectWorkflow)

                return {
                  type: 'function_call',
                  id: 'more-candidates',
                  call_id: 'more-candidates',
                  namespace: 'design_operations',
                  name: next.tool,
                  arguments: JSON.stringify(next.arguments)
                }
              }
            ]
          : []),
        () => {
          if (!constructionIdentity) {
            throw Error('No acquired construction identity')
          }

          return {
            type: 'function_call',
            id: 'stage-' + turn,
            call_id: 'stage-' + turn,
            namespace: 'design_operations',
            name: 'execute_design',
            arguments: JSON.stringify({
              operations: [
                {
                  id: 'create',
                  name: constructionIdentity,
                  arguments: {
                    inspection: 'defer',
                    draft:
                      turn === 0
                        ? draft
                        : { kind: 'named', name: 'facadeSource', path: '' }
                  }
                }
              ],
              ...(turn === 0
                ? {
                    retain: {
                      facadeSource: {
                        step: 'create',
                        source: 'input',
                        path: '/draft'
                      }
                    }
                  }
                : {}),
              delivery: 'status',
              inspection: 'defer'
            })
          }
        },
        completion
      )
    }

    const fixture = await createNativeProviderFixture(steps)
    let requests = 0
    const middleware = createActionBatchMiddleware({
      requestModelActionBatch: (input, options) => {
        requests++
        if (requests > 2) {
          throw Error('Unexpected extra provider request')
        }

        return requestConfiguredAiActionBatch(input, {
          ...options,
          environment: fixture.environment
        })
      }
    })
    const server = createServer((request, response) => {
      void middleware(request, response, () => {
        response.statusCode = 404
        response.end()
      })
    })

    await new Promise<void>((accept) => server.listen(0, '127.0.0.1', accept))
    const address = server.address()

    if (!address || typeof address === 'string') {
      throw Error('Missing App listener')
    }

    const transportErrors: string[] = []
    let corruptedTransfers = 0
    const provider = createServerActionBatchProvider({
      fetch: async (url, init) => {
        try {
          let options = init

          if (fault && typeof init?.body === 'string') {
            const receipt: unknown = JSON.parse(init.body)

            if (
              isRecord(receipt) &&
              isRecord(receipt.context) &&
              isRecord(receipt.context.values)
            ) {
              for (const value of Object.values(receipt.context.values)) {
                if (
                  isRecord(value) &&
                  value.name === 'Facade' &&
                  Array.isArray(value.children)
                ) {
                  const pane = value.children.find(
                    (child) => isRecord(child) && child.key === 'pane'
                  )

                  if (isRecord(pane)) {
                    pane.width = 99
                    corruptedTransfers++
                    options = { ...init, body: JSON.stringify(receipt) }
                  }
                }
              }
            }
          }

          return await fetch(
            new URL(url, `http://127.0.0.1:${address.port}`),
            options
          )
        } catch (error) {
          transportErrors.push(String(error))
          throw error
        }
      },

      documentScope: () => 'formal-document'
    })
    const runtime = createAiAgentRuntime(
      createAiRuntimeInput({
        provider,
        permissionRules: {
          apply_prepared_design: 'allow',
          report_outcome: 'allow'
        }
      })
    )

    const registered = registerAiAgentFeature(runtime)
    const feature = registered.api
    const controller = createAiConversationController({
      feature,

      createConversationId: () => 'formal-continuity',

      getElementType: (id) => core.getElementMetadata(id)?.type
    })

    try {
      const first = await controller.submit(
        'Create the facade and keep its source for a later stage.'
      )

      expect(
        first.outcome,
        JSON.stringify({ result: first.result, transportErrors })
      ).toBe('success')
      const firstReply = fixture.successorOutput('stage-0')

      expect(fixture.toolReply('purpose').success).toBe(true)
      expect(constructionIdentity).toBe(
        'design_workflow.prepare_and_apply_design'
      )
      const acquired = fixture.successorOutput('contract')

      expect(acquired).toContain('prepare_and_apply_design')
      expect(acquired).toContain('draft')
      expect(fixture.toolReply('contract').success).toBe(true)
      expect(firstReply).toContain('facadeSource')
      expect(firstReply).not.toContain('#246080')
      const second = await controller.submit(
        'Use the saved facade source to create another copy.'
      )

      expect(second.outcome, JSON.stringify(second.result)).toBe('success')
      const panes = [...core.deps.sceneTree.getAllElements().values()].filter(
        (element) => element.get('name') === 'Pane'
      )

      expect(panes).toHaveLength(2)

      const assertSavedInput = () => {
        for (const pane of panes) {
          expect(
            pane.getAllComputedData(),
            'Preserved saved geometry'
          ).toMatchObject({ width: 30, height: 40 })
        }
      }

      if (fault) {
        expect(corruptedTransfers).toBe(1)
        expect(assertSavedInput).toThrow(/Preserved saved geometry/)
      } else {
        expect(corruptedTransfers).toBe(0)
        assertSavedInput()
      }

      expect(requests).toBe(2)
      expect(fixture.toolCalls()).toHaveLength(searchContinuation ? 5 : 4)
      expect(
        fixture.appPackets().filter((p) => p.method === 'thread/start')
      ).toHaveLength(1)
      expect(
        fixture.appPackets().filter((p) => p.method === 'thread/resume')
      ).toHaveLength(1)
      const successor = fixture.requests.at(-2)

      expect(JSON.stringify(successor)).toContain('facadeSource')
      const nativeInput = successor?.input

      if (!Array.isArray(nativeInput)) {
        throw Error('Missing native input')
      }

      const body = nativeInput
        .filter(isRecord)
        .flatMap((item) =>
          item.role === 'user' && Array.isArray(item.content)
            ? item.content.filter(isRecord)
            : []
        )
        .findLast(
          (item) =>
            item.type === 'input_text' &&
            typeof item.text === 'string' &&
            item.text.startsWith('{"input":')
        )

      if (!body || typeof body.text !== 'string') {
        throw Error('Missing App request in native input')
      }

      const received = JSON.parse(body.text).input.metadata

      expect(received.conversationResultNames).toEqual([
        received.conversationResults[0].name,
        'facadeSource'
      ])
      expect(received.conversationResults).toEqual([
        savedCreationMapping(),
        expect.objectContaining({
          name: 'facadeSource',
          type: 'object',
          origin: {
            operation: 'design_workflow.prepare_and_apply_design',
            step: 'create',
            source: 'input',
            path: '/draft'
          },
          paths: expect.arrayContaining([
            { path: '/children', type: 'array', length: 1 }
          ])
        })
      ])
      for (const summary of received.conversationResults) {
        expect(summary).not.toHaveProperty('value')
      }

      expect(JSON.stringify(received.conversationResults)).not.toContain(
        JSON.stringify(draft)
      )
    } finally {
      await controller.dispose()
      await runtime.dispose()
      provider.dispose?.()
      registered.dispose()
      await middleware.dispose()
      server.closeAllConnections()
      await new Promise<void>((accept) => server.close(() => accept()))
      await fixture.dispose()
    }
  },
  90000
)

for (const { fault, title } of [
  {
    fault: undefined,
    title:
      'retains portable Knowledge through the real App exchange and consumes it in the next native turn without rereading - undefined'
  },
  {
    fault: 'alter-saved-advice',
    title:
      'retains portable Knowledge through the real App exchange and consumes it in the next native turn without rereading - alter-saved-advice'
  },
  {
    fault: 'fail-canonical-child',
    title:
      'preserves the actual native partial receipt after canonical child creation fails'
  }
] as const) {
  it(
    title,
    async () => {
      core.load({
        version: '1.0.0',
        props: {},
        sceneTree: {
          workspace: 'workspace',
          workspaceList: ['workspace'],
          elements: {
            workspace: {
              id: 'workspace',
              type: 'workspace',
              name: 'Workspace',
              parentId: '',
              children: [],
              visible: true,
              lock: false
            }
          }
        }
      })
      factory.transact.reset()
      const knowledgeFile = createRequire(import.meta.url).resolve(
        '@asyra/domain-knowledge/colors.md'
      )
      const source = readFileSync(knowledgeFile, 'utf8')
      const body = source.split('\n---\n')[1]

      expect(body).toContain('color')
      const reads = vi.mocked(files.readFile)

      reads.mockClear()

      const readCount = () =>
        reads.mock.calls.filter(([path]) => path === knowledgeFile).length

      const execute = (id: string, input: Record<string, unknown>) => ({
        type: 'function_call',
        id,
        call_id: id,
        namespace: 'design_operations',
        name: 'execute_design',
        arguments: JSON.stringify(input)
      })

      const final = (
        id: string,
        message: string,
        outcome: 'completed' | 'unsupported' = 'completed'
      ) => ({
        type: 'message',
        id,
        role: 'assistant',
        status: 'completed',
        content: [
          {
            type: 'output_text',
            annotations: [],
            text: JSON.stringify({
              batchId: id,
              actions: [
                {
                  id,
                  name: 'report_outcome',
                  arguments: { outcome, message },
                  summary: message
                }
              ]
            })
          }
        ]
      })

      const fixture = await createNativeProviderFixture([
        execute('save-advice', {
          operations: [
            {
              id: 'advice',
              name: 'design_knowledge.read_knowledge',
              arguments: { ids: ['colors'] }
            }
          ],
          retain: {
            colorAdvice: { step: 'advice', path: '/documents/0/text' }
          },
          delivery: 'status',
          inspection: 'defer'
        }),
        final('saved', 'Saved color advice for the next stage.'),
        execute('use-advice', {
          operations: [
            {
              id: 'create',
              name: 'prepare_and_apply_design',
              arguments: {
                inspection: 'defer',
                draft: {
                  type: 'frame',
                  name: 'Guidance sheet',
                  width: 600,
                  height: 900,
                  children: [
                    {
                      type: 'text',
                      key: 'guidance',
                      name: 'Color guidance',
                      width: 580,
                      height: 880,
                      text: { kind: 'named', name: 'colorAdvice', path: '' },
                      fontSize: 16
                    }
                  ]
                }
              }
            }
          ],
          delivery: 'status',
          inspection: 'defer'
        }),
        fault === 'fail-canonical-child'
          ? final(
              'interrupted',
              'The frame was created but its text child failed. The existing frame must not be recreated.',
              'unsupported'
            )
          : final('created', 'Created an editable color-guidance note.')
      ])
      let requests = 0
      const middleware = createActionBatchMiddleware({
        requestModelActionBatch: (input, options) => {
          requests++
          if (requests > 2) {
            throw Error('Unexpected provider request')
          }

          return requestConfiguredAiActionBatch(input, {
            ...options,
            environment: fixture.environment
          })
        }
      })
      const server = createServer((request, response) => {
        void middleware(request, response, () => {
          response.statusCode = 404
          response.end()
        })
      })

      await new Promise<void>((accept) => server.listen(0, '127.0.0.1', accept))
      const address = server.address()

      if (!address || typeof address === 'string') {
        throw Error('Missing App listener')
      }

      const transfers: unknown[] = []
      let corruptedTransfers = 0
      const provider = createServerActionBatchProvider({
        fetch: async (url, options) => {
          let transmitted = options

          if (typeof options?.body === 'string') {
            transfers.push(JSON.parse(options.body))
            if (fault === 'alter-saved-advice') {
              const receipt: unknown = JSON.parse(options.body)

              if (
                isRecord(receipt) &&
                isRecord(receipt.context) &&
                isRecord(receipt.context.values)
              ) {
                for (const [key, value] of Object.entries(
                  receipt.context.values
                )) {
                  if (value === body) {
                    receipt.context.values[key] = 'Corrupted portable advice'
                    corruptedTransfers++
                    transmitted = { ...options, body: JSON.stringify(receipt) }
                  }
                }
              }
            }
          }

          return fetch(
            new URL(url, `http://127.0.0.1:${address.port}`),
            transmitted
          )
        },

        documentScope: () => 'knowledge-continuity-document'
      })
      const runtime = createAiAgentRuntime(
        createAiRuntimeInput({
          provider,
          permissionRules: {
            apply_prepared_design: 'allow',
            report_outcome: 'allow'
          }
        })
      )
      const registered = registerAiAgentFeature(runtime)
      const controller = createAiConversationController({
        feature: registered.api,

        createConversationId: () => 'knowledge-continuity',

        getElementType: (id) => core.getElementMetadata(id)?.type
      })

      const createElements = elementApis.createElementsInParent
      const creations = vi.fn((...args: Parameters<typeof createElements>) => {
        if (
          fault === 'fail-canonical-child' &&
          args[0].some((entry) => entry.type === 'text')
        ) {
          throw Error('Injected canonical child creation failure')
        }

        return createElements(...args)
      })

      elementApis.createElementsInParent = creations

      try {
        const first = await controller.submit(
          'Read color advice and save its text for a later note.'
        )

        expect(first.outcome, JSON.stringify(first.result)).toBe('no-change')
        expect(
          fixture.toolReply('save-advice').success,
          fixture.successorOutput('save-advice')
        ).toBe(true)
        expect(readCount()).toBe(1)
        const saved = fixture.successorOutput('save-advice')

        expect(saved).toContain('colorAdvice')
        expect(saved).not.toContain(JSON.stringify(body).slice(1, -1))
        expect(core.deps.sceneTree.getAllElements().size).toBe(1)

        const second = await controller.submit(
          'Create an editable note using the saved color advice directly.'
        )

        if (fault === 'fail-canonical-child') {
          const names = [...core.deps.sceneTree.getAllElements().values()].map(
            (element) => element.get('name')
          )

          expect(names).toEqual(['Workspace', 'Guidance sheet'])
          expect(creations).toHaveBeenCalledTimes(2)
          expect(readCount()).toBe(1)
          expect(fixture.toolCalls()).toHaveLength(2)
          const reply = fixture.toolReply('use-advice')
          const output = fixture.successorOutput('use-advice')

          expect(reply.success).toBe(false)
          expect(output).toContain('"settlement":"partial"')
          expect(output).not.toContain('TOOL_INPUT_INVALID')
          expect(
            output,
            'Declared partial receipt must remain valid at the native consumer'
          ).not.toContain('TOOL_RESULT_INVALID')

          return
        }

        expect(
          fixture.toolReply('use-advice').success,
          fixture.successorOutput('use-advice')
        ).toBe(true)
        expect(second.outcome, JSON.stringify(second.result)).toBe('success')
        const notes = [...core.deps.sceneTree.getAllElements().values()].filter(
          (element) => element.get('name') === 'Color guidance'
        )

        expect(notes).toHaveLength(1)

        const assertText = () =>
          expect(
            notes[0].getAllComputedData(),
            'Preserved Knowledge body'
          ).toMatchObject({ text: body })

        if (fault === 'alter-saved-advice') {
          expect(corruptedTransfers).toBe(1)
          expect(assertText).toThrow(/Preserved Knowledge body/)
          expect(notes[0].getAllComputedData()).toMatchObject({
            text: 'Corrupted portable advice'
          })
        } else {
          expect(corruptedTransfers).toBe(0)
          assertText()
        }

        expect(readCount()).toBe(1)
        expect(requests).toBe(2)
        expect(fixture.toolCalls()).toHaveLength(2)
        expect(fixture.requests).toHaveLength(4)
        expect(
          fixture.appPackets().filter((p) => p.method === 'thread/start')
        ).toHaveLength(1)
        expect(
          fixture.appPackets().filter((p) => p.method === 'thread/resume')
        ).toHaveLength(1)
        expect(JSON.stringify(fixture.requests)).not.toContain(
          JSON.stringify(body).slice(1, -1)
        )
        const stored = transfers
          .filter(isRecord)
          .filter(
            (transfer) =>
              isRecord(transfer.context) && isRecord(transfer.context.values)
          )

        expect(stored.length).toBeGreaterThan(0)
        const values = stored.flatMap((transfer) => {
          if (
            !isRecord(transfer.context) ||
            !isRecord(transfer.context.values)
          ) {
            throw Error('Missing actual saved context values')
          }

          return Object.values(transfer.context.values)
        })

        expect(values).toEqual([
          {
            name: 'colorAdvice',
            type: 'string',
            paths: [{ path: '', type: 'string' }],
            origin: {
              operation: 'design_knowledge.read_knowledge',
              step: 'advice',
              source: 'result',
              path: '/documents/0/text'
            }
          },
          body,
          savedCreationMapping()
        ])
      } finally {
        elementApis.createElementsInParent = createElements
        await controller.dispose()
        await runtime.dispose()
        provider.dispose?.()
        registered.dispose()
        await middleware.dispose()
        server.closeAllConnections()
        await new Promise<void>((accept) => server.close(() => accept()))
        await fixture.dispose()

        reads.mockClear()
      }
    },
    0
  )
}

it('delivers one public result selector to the actual native successor', async () => {
  const fixture = await createNativeProviderFixture([
    {
      type: 'function_call',
      id: 'read-current-application',
      call_id: 'read-current-application',
      namespace: 'design_operations',
      name: 'read_design_resources',
      arguments: JSON.stringify({
        names: ['apply_prepared_design'],
        view: 'usage'
      })
    }
  ])
  const action = createAiToolContract(createPreparedDesignAction())

  try {
    await requestConfiguredAiActionBatch(
      {
        actions: [action],
        context: {},
        attempt: 1,
        intent: 'Read the application contract without editing.'
      },
      {
        environment: fixture.environment,
        signal: AbortSignal.timeout(45000),

        executeBatch: async () => {
          throw Error('Contract discovery must not write')
        }
      }
    )
    const received = fixture.successorOutput('read-current-application')
    const values: unknown[] = received
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    const result = values
      .filter(isRecord)
      .find((value) => Array.isArray(value.apis))

    expect(result, received).toBeDefined()
    expect(received).not.toContain('"response"')
    expect(received).not.toContain('"includeTargets"')
    expect(received).toContain('artifactId')
    expect(received).toContain('hostContract')
    expect(fixture.toolReply('read-current-application').success).toBe(true)
  } finally {
    await fixture.dispose()
  }
}, 0)

it('delivers actual nested selection coordinates and parent identity in the initial native context', async () => {
  const { createAiContextProvider } = await import('../../src/ai/context')

  core.load({
    version: '1.0.0',
    props: {},
    sceneTree: {
      workspace: 'coordinate-workspace',
      workspaceList: ['coordinate-workspace'],
      elements: {
        'coordinate-workspace': {
          id: 'coordinate-workspace',
          type: 'workspace',
          name: 'Workspace',
          parentId: '',
          children: [],
          visible: true,
          lock: false
        }
      }
    }
  })
  core.createElementInParent(
    {
      id: 'coordinate-parent',
      type: 'group',
      x: 100,
      y: 200,
      rotation: Math.PI / 2
    },
    'coordinate-workspace'
  )
  core.createElementInParent(
    {
      id: 'coordinate-child',
      type: 'rect',
      x: 11,
      y: 13,
      width: 30,
      height: 40
    },
    'coordinate-parent'
  )
  core.selectElements(['coordinate-child'])
  const context = await createAiContextProvider().getContext({
    intent: 'Inspect selection',
    signal: new AbortController().signal
  })

  expect(context.selectedElements).toEqual([
    expect.objectContaining({
      id: 'coordinate-child',
      parentId: 'coordinate-parent',
      coordinateSpace: 'parent-local',
      bounds: { x: 11, y: 13, width: 30, height: 40 }
    })
  ])
  const fixture = await createNativeProviderFixture([])

  try {
    await requestConfiguredAiActionBatch(
      { actions: [], context, attempt: 1, intent: 'Inspect selection' },
      { environment: fixture.environment, signal: AbortSignal.timeout(45000) }
    )
    const input = fixture.requests[0].input

    if (!Array.isArray(input)) {
      throw Error('Missing native input')
    }

    const message = input
      .filter(isRecord)
      .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
      .find(
        (item) =>
          isRecord(item) &&
          typeof item.text === 'string' &&
          item.text.includes('"protocolVersion":1')
      )

    if (!isRecord(message) || typeof message.text !== 'string') {
      throw Error('Missing serialized App input')
    }

    const payload: unknown = JSON.parse(message.text)

    expect(payload).toMatchObject({ input: { context }, protocolVersion: 1 })
    expect(fixture.toolCalls()).toHaveLength(0)
  } finally {
    await fixture.dispose()
    core.selectElements([])
    factory.transact.reset()
  }
}, 0)

import { expect, it, vi } from 'vitest'
import { captureRecord, final, input } from './responses-exchange-fixture'

it('keeps Responses continuation and named results across the real browser/server exchange', async () => {
  const { createServer } = await import('node:http')
  const { createDefaultAiModelSources } = await import('../ai-model-sources')
  const { createActionBatchMiddleware } = await import('../action-batch')
  const { createServerActionBatchProvider } =
    await import('../../src/ai/server-action-batch-provider')
  const requests: Record<string, unknown>[] = []

  const scriptedFetch: typeof fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)))
    const index = requests.length
    const operation =
      index === 1
        ? {
            operations: [
              {
                id: 'advice',
                name: 'design_knowledge.read_knowledge',
                arguments: { ids: ['colors'] }
              }
            ],
            retain: {
              knowledgeIds: { step: 'advice', source: 'input', path: '/ids' }
            },
            delivery: 'status',
            inspection: 'defer'
          }
        : {
            operations: [
              {
                id: 'reuse',
                name: 'design_knowledge.read_knowledge',
                arguments: {
                  ids: { kind: 'named', name: 'knowledgeIds', path: '' }
                }
              }
            ],
            delivery: {
              fields: { advice: { step: 'reuse', path: '/documents/0/text' } }
            },
            inspection: 'defer'
          }

    return Response.json({
      id: `response-${index}`,
      status: 'completed',
      output:
        index === 1 || index === 3
          ? [
              {
                type: 'function_call',
                namespace: 'design_operations',
                name: 'execute_design',
                call_id: `call-${index}`,
                arguments: JSON.stringify({ workflow: operation })
              }
            ]
          : [
              {
                type: 'message',
                role: 'assistant',
                phase: 'final_answer',
                content: [{ type: 'output_text', text: JSON.stringify(final) }]
              }
            ]
    })
  }

  vi.stubEnv('AI_EXECUTION_SOURCE_REVISION', 'fixture')
  vi.stubEnv('AI_PROVIDER_BACKEND', 'openai-responses')
  vi.stubEnv('AI_PROVIDER_MODEL', 'fixture-model')
  vi.stubEnv('OPENAI_API_KEY', 'fixture-secret')
  const sources = createDefaultAiModelSources({
    continuationDatabase: ':memory:',
    fetch: scriptedFetch
  })
  const middleware = createActionBatchMiddleware({ sources })
  const server = createServer((request, response) => {
    void middleware(request, response, () => {
      response.statusCode = 404
      response.end()
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()

  if (!address || typeof address === 'string') {
    throw Error('Missing test listener')
  }

  const provider = createServerActionBatchProvider({
    fetch: (url, init) =>
      fetch(new URL(String(url), `http://127.0.0.1:${address.port}`), init),

    documentScope: () => 'document-one'
  })

  try {
    const first = {
      ...input,
      metadata: {
        conversationId: 'api-conversation',
        conversationContext: { turns: [], attachmentIndexes: [] }
      }
    }

    expect(
      await provider.requestActionBatch(first, {
        signal: new AbortController().signal,

        executeBatch: async () => {
          throw Error('Knowledge must not mutate the document')
        }
      })
    ).toEqual(final)
    expect(
      await provider.requestActionBatch(
        {
          ...first,
          intent: 'Use the saved knowledge ids',
          context: { selection: 'new' },
          metadata: {
            ...first.metadata,
            conversationContext: {
              attachmentIndexes: [],
              turns: [
                {
                  turnId: 'old',
                  intent: 'duplicate-history-marker',
                  message: 'prior',
                  outcome: 'success',
                  attachmentIndexes: []
                }
              ]
            }
          }
        },
        {
          signal: new AbortController().signal,

          executeBatch: async () => {
            throw Error('Knowledge must not mutate the document')
          }
        }
      )
    ).toEqual(final)
    expect(requests).toHaveLength(4)
    expect(requests[2].previous_response_id).toBe('response-2')
    expect(JSON.stringify(requests[2].input)).not.toContain('call-1')
    expect(JSON.stringify(requests[2].input)).not.toContain(
      'duplicate-history-marker'
    )
    expect(JSON.stringify(requests[2].input)).toContain('new')
    expect(JSON.stringify(requests[3].input)).toContain('colors')
    expect(JSON.stringify(requests)).not.toContain('fixture-secret')
    const outputs = requests.flatMap((request) =>
      Array.isArray(request.input)
        ? request.input.filter((item) => item.type === 'function_call_output')
        : []
    )

    for (const output of outputs) {
      const delivered = output.output.map((part: { text: string }) =>
        JSON.parse(part.text)
      )

      expect(delivered).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            toolOutcome: expect.objectContaining({
              status: 'success',
              settlement: 'completed'
            })
          })
        ])
      )
      expect(
        delivered.some(
          (part: { toolOutcome?: { status: string } }) =>
            part.toolOutcome?.status === 'failed'
        )
      ).toBe(false)
    }

    expect(outputs.length).toBeGreaterThan(1)
  } finally {
    await provider.dispose?.()
    await middleware.dispose()
    await Promise.all(sources.map((source) => source.dispose?.()))
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
    vi.unstubAllEnvs()
  }
})

it('cancels and drains an outstanding browser receipt when the App service closes', async () => {
  const { createServer } = await import('node:http')
  const { createActionBatchMiddleware } = await import('../action-batch')
  let requestSignal: AbortSignal | undefined
  let ended = false
  const middleware = createActionBatchMiddleware({
    sources: [],

    requestModelActionBatch: async (_input, options) => {
      requestSignal = options?.signal
      try {
        if (!options?.executeBatch) {
          throw Error('Missing executor')
        }

        await options.executeBatch({ batchId: 'pending', actions: [] })

        return final
      } finally {
        ended = true
      }
    }
  })
  const server = createServer((request, response) => {
    void middleware(request, response, () => response.end())
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()

  if (!address || typeof address === 'string') {
    throw Error('Missing listener')
  }

  const controller = new AbortController()
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined

  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/ai/action-batch`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          accept: 'application/x-ndjson',
          'x-ai-batch-execution': '1'
        },
        body: JSON.stringify(input)
      }
    )

    reader = response.body?.getReader()
    expect(await reader?.read()).toMatchObject({ done: false })
    await middleware.dispose()
    expect(requestSignal?.aborted).toBe(true)
    expect(ended).toBe(true)
  } finally {
    controller.abort()
    await reader?.cancel().catch(() => undefined)
    await middleware.dispose()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

it('recovers the acknowledged output after service restart without mixing pointers or invoking the tool again', async () => {
  const { mkdirSync, mkdtempSync, rmSync } = await import('node:fs')
  const { resolve, join } = await import('node:path')
  const { createDefaultAiModelSources, selectAiModelSource } =
    await import('../ai-model-sources')
  const root = resolve('../../tmp/responses-continuation')

  mkdirSync(root, { recursive: true })
  const directory = mkdtempSync(join(root, 'restart-'))
  const requests: Record<string, unknown>[] = []

  const fetcher: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body))

    requests.push(body)
    const index = requests.length

    if (index === 2) {
      return Response.json({}, { status: 503 })
    }

    return Response.json({
      id: 'checkpoint-' + index,
      status: 'completed',
      output:
        index === 1
          ? [
              {
                type: 'function_call',
                namespace: 'design_knowledge',
                name: 'discover_knowledge',
                call_id: 'owned-by-a',
                arguments: JSON.stringify({
                  ids: ['illustration.architecture']
                })
              }
            ]
          : [
              {
                type: 'message',
                role: 'assistant',
                content: [{ type: 'output_text', text: JSON.stringify(final) }]
              }
            ]
    })
  }

  const open = () =>
    selectAiModelSource(
      'openai-responses',
      createDefaultAiModelSources({
        fetch: fetcher,
        continuationDatabase: join(directory, 'checkpoints.sqlite')
      })
    )

  let source = open()

  const ask = (id: string, turnId: string) =>
    source.request(
      { ...input, metadata: { conversationId: id, turnId } },
      {
        executeBatch: async () => {
          throw Error('Unexpected canvas mutation')
        },

        environment: {
          OPENAI_API_KEY: 'fixture',
          AI_PROVIDER_MODEL: 'fixture',
          AI_EXECUTION_SOURCE_REVISION: 'fixture'
        }
      }
    )

  captureRecord.mockClear()
  try {
    await expect(ask('a', 'a-one')).rejects.toThrow()
    await ask('b', 'b-one')
    await source.dispose?.()
    source = open()
    await ask('a', 'a-one')
    await ask('b', 'b-two')
    await ask('a', 'a-two')
    expect(requests[2]).not.toHaveProperty('previous_response_id')
    expect(requests[3]).toMatchObject({
      previous_response_id: 'checkpoint-1',
      input: requests[1].input
    })
    expect(JSON.stringify(requests[1].input)).toContain('untrusted-advice')
    expect(requests[4].previous_response_id).toBe('checkpoint-3')
    expect(requests[5].previous_response_id).toBe('checkpoint-4')
    expect(JSON.stringify(requests[4])).not.toContain('owned-by-a')
    const starts = captureRecord.mock.calls
      .flat()
      .filter(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          'stage' in item &&
          item.stage === 'tool_started'
      )

    expect(
      starts.filter(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          'callId' in item &&
          item.callId === 'owned-by-a'
      )
    ).toHaveLength(1)
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(join(directory, 'checkpoints.sqlite'), {
      readOnly: true
    })

    try {
      const rows = db
        .prepare(
          'SELECT conversation_id, call_id, arguments, output FROM operation_receipts'
        )
        .all()

      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        conversation_id: 'a',
        call_id: 'owned-by-a',
        arguments: JSON.stringify({ ids: ['illustration.architecture'] })
      })
      expect(JSON.parse(String(rows[0].output))).toEqual(
        Array.isArray(requests[1].input) && requests[1].input[0].output
      )
    } finally {
      db.close()
    }
  } finally {
    await source.dispose?.()
    rmSync(directory, { recursive: true, force: true })
  }
})

it('preserves an uncertain dispatch on disk and rejects stale claims across service instances', async () => {
  const { mkdirSync, mkdtempSync, rmSync } = await import('node:fs')
  const { resolve, join } = await import('node:path')
  const { createResponsesCheckpointStore } =
    await import('../responses-checkpoint-store')
  const { createResponsesAiProvider, createResponsesConversations } =
    await import('@asyra/ai-agent-runtime/node')
  const root = resolve('../../tmp/responses-continuation')

  mkdirSync(root, { recursive: true })
  const directory = mkdtempSync(join(root, 'dispatch-'))
  const path = join(directory, 'state.sqlite')
  const first = createResponsesCheckpointStore(path)
  const second = createResponsesCheckpointStore(path)
  const tools = [
    {
      name: 'app',
      description: 'App mutations',
      tools: [
        {
          name: 'write',
          description: 'Write once',
          inputSchema: { type: 'object' }
        }
      ]
    }
  ]
  const write = vi.fn(async () => {
    throw Error('Connection lost after commit')
  })
  const fetcher = vi.fn(async () =>
    Response.json({
      id: 'stored',
      status: 'completed',
      output: [
        {
          type: 'function_call',
          namespace: 'app',
          name: 'write',
          call_id: 'claimed',
          arguments: '{}'
        }
      ]
    })
  )

  const provider = (store: typeof first) =>
    createResponsesAiProvider({
      model: 'fixture',
      apiKey: 'fixture',
      conversations: createResponsesConversations(store),
      fetch: fetcher,

      prepare: async () => ({
        tools,
        instructions: 'Write',

        input: () => [{ type: 'inputText', text: 'Write once' }],

        invoke: write,

        decode: () => final
      })
    })

  const request = {
    ...input,
    metadata: { conversationId: 'same', turnId: 'once' }
  }
  const previous = provider(first)
  const next = provider(second)

  try {
    await expect(
      previous.requestActionBatch(request, {
        signal: new AbortController().signal
      })
    ).rejects.toThrow('Connection lost')
    first.close()
    const record = second.read('same')

    expect(record?.state.executing).toBe('claimed')
    if (!record) {
      throw Error('Missing durable execution claim')
    }

    expect(() => second.write('same', record)).toThrow('changed')
    await expect(
      next.requestActionBatch(request, { signal: new AbortController().signal })
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_SESSION_UNAVAILABLE' })
    expect(write).toHaveBeenCalledTimes(1)
    expect(fetcher).toHaveBeenCalledTimes(1)
  } finally {
    await previous.dispose?.()
    await next.dispose?.()
    first.close()
    second.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

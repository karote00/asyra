// @vitest-environment node
import {
  projectAiActivity,
  summarizeAiTurn,
  canRetryAiTurn
} from '../presentation'
import * as contextProjection from '../conversation-context-projection'
import { describe, expect, it, vi } from 'vitest'
import {
  AiConversationError,
  createAiConversationController,
  type AiConversationFeature
} from '../conversation'
import { createDeferred } from './deferred'
import { createAiActions } from '../actions'
import { observeAiAction } from '../runtime-input'
import { isRecord } from '@asyra/utils'

const observedCreation = async (result: Record<string, unknown>) => {
  const definition = createAiActions().find(
    (action) => action.name === 'insert_vector_composition'
  )

  if (!definition) {
    throw Error('Missing registered creation owner')
  }

  const descriptor = (id: string, type: string) => ({
    id,
    type,
    name: id,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    props: {
      position: id + '-position',
      dimension: id + '-dimension',
      fills: id + '-fills',
      strokes: id + '-strokes'
    },
    fills: [],
    strokes: [],
    visible: true,
    lock: false,
    children: []
  })

  const execute = vi.fn(async () =>
    Array.isArray(result.appliedElementIds)
      ? { ...result, modelResult: result }
      : result
  )
  const action = observeAiAction({ ...definition, execute })

  try {
    const observed = await action.execute(
      {
        artifactVersion: 1,
        compositionRole: 'shape',
        elementCount: 1,
        groupBounds: { x: 0, y: 0, width: 10, height: 10 },
        groupDescriptor: descriptor('group', 'group'),
        parent: 'workspace',
        pointCount: 0,
        roleToElementIds: { shape: ['shape'] },
        skipped: [],
        slices: [
          {
            descriptors: [descriptor('shape', 'rect')],
            pointCount: 0,
            roles: ['shape']
          }
        ]
      },
      { signal: new AbortController().signal }
    )

    if (!isRecord(observed)) {
      throw Error('Expected observed creation receipt')
    }

    return observed
  } finally {
    expect(execute).toHaveBeenCalledTimes(1)
  }
}

const executed = (
  result: Record<string, unknown>,
  actionName = 'insert_vector_composition'
) => ({
  actionResults: [
    {
      actionId: 'action-1',
      actionName,
      result
    }
  ],
  status: 'executed'
})

const createFeature = (
  execute: AiConversationFeature['execute']
): AiConversationFeature => ({
  cancel: vi.fn(() => true),
  execute: vi.fn(execute)
})

it('keeps inherited reference images out of text replies while retaining provider context across answers and retry', async () => {
  const attachment = {
    dataUrl: 'data:image/png;base64,YQ==',
    mediaType: 'image/png' as const,
    name: 'reference.png',
    size: 1
  }
  const question = executed(
    {
      action: 'request_drawing_detail_choice',
      clarification: {
        kind: 'drawing-detail',
        optionIds: ['balanced', 'maximum']
      },
      status: 'no-change'
    },
    'request_drawing_detail_choice'
  )
  const pending = createDeferred<unknown>()
  const feature = createFeature(
    vi
      .fn()
      .mockResolvedValueOnce(question)
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValueOnce({
        status: 'failed',
        stage: 'provider',
        code: 'AI_PROVIDER_TRANSPORT_FAILED'
      })
      .mockResolvedValue({ status: 'executed', actionResults: [] })
  )
  const controller = createAiConversationController({
    feature,
    getElementType: vi.fn()
  })

  await controller.submit({
    intent: 'Draw the reference at 240 by 240',
    attachments: [attachment]
  })
  const answer = controller.submit('That is fine')

  expect(controller.getSnapshot().activeTurn?.attachments).toEqual([])
  expect(controller.getSnapshot().activeTurn?.originalIntent).toBe(
    'Draw the reference at 240 by 240'
  )
  expect(feature.execute).toHaveBeenLastCalledWith(
    expect.objectContaining({
      metadata: expect.objectContaining({ imageAttachments: [attachment] })
    })
  )
  pending.resolve(question)
  expect((await answer).attachments).toEqual([])
  const failed = await controller.submit('Balanced, please')

  expect(failed.attachments).toEqual([])
  expect(feature.execute).toHaveBeenLastCalledWith(
    expect.objectContaining({
      metadata: expect.objectContaining({ imageAttachments: [attachment] })
    })
  )
  await controller.retry(failed.turnId)
  expect(feature.execute).toHaveBeenLastCalledWith(
    expect.objectContaining({
      metadata: expect.objectContaining({ imageAttachments: [attachment] })
    })
  )
  await controller.submit('Draw a new circle')
  expect(feature.execute).toHaveBeenLastCalledWith(
    expect.objectContaining({
      metadata: expect.objectContaining({
        imageAttachments: [attachment],
        conversationContext: expect.objectContaining({ attachmentIndexes: [] })
      })
    })
  )
})

describe('Asyra Design AI conversation controller', () => {
  it('retains ordered safe progress with the settled turn and brackets history correlation', async () => {
    const history = {
      beginTurn: vi.fn(),
      endTurn: vi.fn()
    }
    const feature = createFeature(async (request) => {
      request.progressObserver({
        attempt: 1,
        phase: 'context',
        summary: 'Understanding the request'
      })
      request.progressObserver({
        actionCount: 1,
        attempt: 1,
        phase: 'execution',
        summary: 'Applying changes'
      })

      return executed({
        appliedElementIds: ['secret-canonical-id'],
        skipped: [],
        status: 'complete'
      })
    })
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-progress',

      feature,
      getElementType: vi.fn(),
      history
    })

    await expect(controller.submit('draw')).resolves.toMatchObject({
      progress: [
        {
          phase: 'context',
          summary: 'Understanding the request'
        },
        {
          phase: 'execution',
          summary: 'Applying changes'
        }
      ],
      turnId: 'conversation-progress:turn:1'
    })
    expect(history.beginTurn).toHaveBeenCalledWith(
      'conversation-progress:turn:1'
    )
    expect(history.endTurn).toHaveBeenCalledWith('conversation-progress:turn:1')
  })

  it('owns stable instance-local conversation and ordered turn records', async () => {
    const feature = createFeature(async () =>
      executed({
        appliedElementIds: ['face-1', 'eye-left-1', 'eye-right-1'],
        compositionId: 'group-1',
        roleToElementIds: {
          face: ['face-1'],
          'left-eye': ['eye-left-1'],
          'right-eye': ['eye-right-1']
        },
        skipped: [],
        status: 'complete'
      })
    )
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-a',

      feature,
      getElementType: vi.fn(() => 'oval')
    })

    await expect(
      controller.submit('  draw a cat face  ')
    ).resolves.toMatchObject({
      conversationId: 'conversation-a',
      intent: 'draw a cat face',
      outcome: 'success',
      turnId: 'conversation-a:turn:1'
    })
    await expect(
      controller.submit('make the eyes bigger')
    ).resolves.toMatchObject({
      conversationId: 'conversation-a',
      turnId: 'conversation-a:turn:2'
    })

    expect(controller.getSnapshot()).toMatchObject({
      activeTurn: null,
      conversationId: 'conversation-a',
      disposed: false,
      settledTurns: [
        {
          turnId: 'conversation-a:turn:1'
        },
        {
          turnId: 'conversation-a:turn:2'
        }
      ]
    })
    expect(Object.isFrozen(controller.getSnapshot())).toBe(true)
    expect(Object.isFrozen(controller.getSnapshot().settledTurns)).toBe(true)
  })

  it('carries immutable detached image attachments through the active turn, Feature metadata, and settlement', async () => {
    const pending = createDeferred<Record<string, unknown>>()
    const feature = createFeature(() => pending.promise)
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-attachment',

      feature,
      getElementType: vi.fn()
    })
    const sourceAttachment = {
      dataUrl: 'data:image/png;base64,dGFiYnk=',
      mediaType: 'image/png' as const,
      name: 'tabby.png',
      size: 5
    }
    const settlement = controller.submit({
      attachments: [sourceAttachment],
      intent: '  draw from this image  '
    })

    const active = controller.getSnapshot().activeTurn

    expect(active).toMatchObject({
      attachments: [
        {
          mediaType: 'image/png',
          name: 'tabby.png',
          size: 5
        }
      ],
      intent: 'draw from this image'
    })
    expect(Object.isFrozen(active?.attachments)).toBe(true)
    expect(Object.isFrozen(active?.attachments[0])).toBe(true)
    expect(feature.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        intent: 'draw from this image',
        metadata: expect.objectContaining({
          imageAttachments: [
            {
              dataUrl: 'data:image/png;base64,dGFiYnk=',
              mediaType: 'image/png',
              name: 'tabby.png',
              size: 5
            }
          ]
        })
      })
    )

    sourceAttachment.name = 'changed-after-submit.png'
    pending.resolve(
      executed({
        appliedElementIds: [],
        skipped: [],
        status: 'no-change'
      })
    )
    await expect(settlement).resolves.toMatchObject({
      attachments: [
        {
          name: 'tabby.png'
        }
      ],
      intent: 'draw from this image'
    })
  })

  it('rejects missing text and invalid detached image descriptors before Feature execution', async () => {
    const feature = createFeature(async () => ({
      status: 'failed'
    }))
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-invalid-attachment',

      feature,
      getElementType: vi.fn()
    })

    await expect(
      controller.submit({
        attachments: [
          {
            dataUrl: 'data:image/png;base64,dGFiYnk=',
            mediaType: 'image/png',
            name: 'tabby.png',
            size: 5
          }
        ],
        intent: '   '
      })
    ).rejects.toMatchObject({
      code: 'AI_CONVERSATION_INVALID_INTENT'
    })
    await expect(
      controller.submit({
        attachments: [
          {
            dataUrl: 'data:text/plain;base64,bm90LWltYWdl',
            // @ts-expect-error Deliberately invalid wire input must be rejected at runtime.
            mediaType: 'text/plain',
            name: 'notes.txt',
            size: 9
          }
        ],
        intent: 'draw this'
      })
    ).rejects.toMatchObject({
      code: 'AI_CONVERSATION_INVALID_ATTACHMENT'
    })
    expect(feature.execute).not.toHaveBeenCalled()
  })

  it('records monotonic elapsed time from accepted submission through settlement', async () => {
    let now = 2_000
    const feature = createFeature(async () => {
      now = 3_250

      return executed({
        appliedElementIds: ['face-1'],
        skipped: [],
        status: 'complete'
      })
    })
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-duration',

      feature,
      getElementType: vi.fn(),

      now: () => now
    })

    await expect(controller.submit('draw')).resolves.toMatchObject({
      durationMs: 1_250,
      outcome: 'success'
    })
    expect(controller.getSnapshot().settledTurns).toMatchObject([
      {
        durationMs: 1_250,
        turnId: 'conversation-duration:turn:1'
      }
    ])
  })

  it('excludes approval waiting from execution duration', async () => {
    let time = 1000
    const feature = createFeature(async ({ progressObserver }) => {
      time = 1500
      progressObserver({
        attempt: 1,
        phase: 'confirmation',
        summary: 'Waiting for confirmation'
      })
      time = 11500
      progressObserver({
        attempt: 1,
        phase: 'execution',
        summary: 'Applying changes'
      })
      time = 12000

      return executed({ status: 'complete' })
    })
    const controller = createAiConversationController({
      feature,
      getElementType: vi.fn(),

      now: () => time
    })

    await expect(controller.submit('draw')).resolves.toMatchObject({
      durationMs: 1000,
      waitingDurationMs: 10000
    })
  })

  it('contains presentation observer failures without changing turn execution', async () => {
    const feature = createFeature(async () =>
      executed({
        appliedElementIds: [],
        skipped: [],
        status: 'no-change'
      })
    )
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-observer',

      feature,
      getElementType: vi.fn()
    })

    expect(() =>
      controller.subscribe(() => {
        throw new Error('presentation failed')
      })
    ).not.toThrow()
    await expect(controller.submit('request')).resolves.toMatchObject({
      outcome: 'no-change'
    })
    expect(feature.execute).toHaveBeenCalledOnce()
  })

  it('rejects whitespace and overlap without creating another task queue', async () => {
    const pending = createDeferred<Record<string, unknown>>()
    const feature = createFeature(() => pending.promise)
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-b',

      feature,
      getElementType: vi.fn()
    })

    await expect(controller.submit('   ')).rejects.toMatchObject({
      code: 'AI_CONVERSATION_INVALID_INTENT'
    })
    const first = controller.submit('draw a cat face')

    await expect(controller.submit('second turn')).rejects.toEqual(
      expect.objectContaining<Partial<AiConversationError>>({
        code: 'AI_CONVERSATION_TURN_ACTIVE'
      })
    )
    expect(feature.execute).toHaveBeenCalledOnce()

    pending.resolve({
      code: 'AI_PROVIDER_TRANSPORT_FAILED',
      stage: 'provider',
      status: 'failed'
    })
    await first
  })

  it('revalidates canonical target hints before every follow-up request', async () => {
    const targetTypes = new Map([
      ['group-1', 'group'],
      ['eye-left-1', 'oval'],
      ['eye-right-1', 'oval'],
      ['whisker-gone', 'vector']
    ])
    const getElementType = vi.fn((elementId: string) =>
      targetTypes.get(elementId)
    )
    const feature = createFeature(async (request) => {
      if (request.intent === 'draw a cat face') {
        return executed({
          appliedElementIds: [
            'face-1',
            'eye-left-1',
            'eye-right-1',
            'whisker-gone'
          ],
          compositionId: 'group-1',
          roleToElementIds: {
            'left-eye': ['eye-left-1'],
            'right-eye': ['eye-right-1'],
            whiskers: ['whisker-gone']
          },
          skipped: [],
          status: 'complete'
        })
      }

      return executed(
        {
          appliedElementIds: ['eye-left-1', 'eye-right-1'],
          skipped: [],
          status: 'complete'
        },
        'update_composition_elements'
      )
    })
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-c',

      feature,
      getElementType
    })

    await controller.submit('draw a cat face')
    targetTypes.delete('whisker-gone')
    await controller.submit('make the eyes bigger')

    expect(feature.execute).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        intent: 'make the eyes bigger',
        metadata: {
          aiTargets: {
            compositionId: 'group-1',
            roleToElementIds: {
              'left-eye': ['eye-left-1'],
              'right-eye': ['eye-right-1']
            }
          },
          conversationContext: {
            attachmentIndexes: [],
            turns: [
              {
                turnId: 'conversation-c:turn:1',
                intent: 'draw a cat face',
                message: 'Updated 4 editable elements.',
                outcome: 'success',
                attachmentIndexes: []
              }
            ]
          },
          conversationId: 'conversation-c',
          turnId: 'conversation-c:turn:2'
        }
      })
    )
    expect(getElementType).toHaveBeenCalledWith('whisker-gone')
  })

  it('maps partial and no-change execution without inventing a successful mutation', async () => {
    const feature = createFeature(async (request) => {
      if (request.intent === 'partial') {
        return executed({
          appliedElementIds: ['face-1'],
          skipped: [{ reason: 'duplicate-role', role: 'face' }],
          status: 'partial'
        })
      }

      return executed({
        appliedElementIds: [],
        skipped: [{ reason: 'missing-target' }],
        status: 'no-change'
      })
    })
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-d',

      feature,
      getElementType: vi.fn()
    })

    await expect(controller.submit('partial')).resolves.toMatchObject({
      outcome: 'partial'
    })
    await expect(controller.submit('no change')).resolves.toMatchObject({
      outcome: 'no-change'
    })
  })

  it.each([
    { statuses: ['failed'], outcome: 'failed' },
    { statuses: ['no-change', 'failed'], outcome: 'failed' },
    { statuses: ['complete', 'failed'], outcome: 'partial' }
  ])(
    'retains API receipt failures: $statuses',
    async ({ statuses, outcome }) => {
      const feature = createFeature(async () => ({
        status: 'executed',
        actionResults: statuses.map((status, index) => ({
          actionId: `action-${index}`,
          actionName: 'basic_element_createElements',
          result: {
            status,
            value: status === 'failed' ? [null] : ['element-1']
          }
        }))
      }))
      const controller = createAiConversationController({
        feature,
        getElementType: vi.fn()
      })

      await expect(
        controller.submit('Create the requested elements')
      ).resolves.toMatchObject({ outcome })
    }
  )

  it('clears target hints after successful composition deletion', async () => {
    const feature = createFeature(async (request) => {
      if (request.intent === 'create') {
        return executed({
          appliedElementIds: ['face-1'],
          compositionId: 'group-1',
          roleToElementIds: {
            face: ['face-1']
          },
          skipped: [],
          status: 'complete'
        })
      }

      return executed(
        {
          appliedElementIds: ['group-1', 'face-1'],
          skipped: [],
          status: 'complete'
        },
        'remove_ai_composition'
      )
    })
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-e',

      feature,
      getElementType: vi.fn((elementId) =>
        elementId === 'group-1' ? 'group' : 'oval'
      )
    })

    await controller.submit('create')
    await controller.submit('delete')

    expect(controller.getSnapshot().targetHints).toEqual({
      compositionId: null,
      roleToElementIds: {}
    })
  })

  it('routes cancellation through Feature System and contains late settlement after disposal', async () => {
    const pending = createDeferred<Record<string, unknown>>()
    const feature = createFeature(() => pending.promise)
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-f',

      feature,
      getElementType: vi.fn()
    })
    const settlement = controller.submit('draw a cat face')

    expect(controller.cancel('user-cancelled')).toBe(true)
    expect(feature.cancel).toHaveBeenCalledWith('user-cancelled')
    const disposal = controller.dispose()

    pending.resolve(
      executed({
        appliedElementIds: ['late-shape'],
        compositionId: 'late-group',
        roleToElementIds: {
          face: ['late-shape']
        },
        status: 'complete'
      })
    )

    await expect(settlement).resolves.toMatchObject({
      outcome: 'cancelled'
    })
    await disposal
    expect(controller.getSnapshot()).toMatchObject({
      activeTurn: null,
      disposed: true,
      settledTurns: []
    })
    expect(controller.getSnapshot().targetHints).toEqual({
      compositionId: null,
      roleToElementIds: {}
    })
  })

  it('correlates confirmation lifecycle to the active turn without owning its decision', async () => {
    const pending = createDeferred<Record<string, unknown>>()
    const feature = createFeature(() => pending.promise)
    const confirmation = {
      beginTurn: vi.fn(),
      cancel: vi.fn(() => true),
      endTurn: vi.fn()
    }
    const controller = createAiConversationController({
      confirmation,

      createConversationId: () => 'conversation-confirmation',

      feature,
      getElementType: vi.fn()
    })
    const settlement = controller.submit('delete')

    expect(confirmation.beginTurn).toHaveBeenCalledWith(
      'conversation-confirmation:turn:1'
    )
    expect(controller.cancel('panel-closed')).toBe(true)
    expect(confirmation.cancel).toHaveBeenCalledWith('panel-closed')
    pending.resolve({
      reason: 'aborted',
      status: 'cancelled'
    })

    await settlement
    expect(confirmation.endTurn).toHaveBeenCalledWith(
      'conversation-confirmation:turn:1'
    )
  })

  it.each([
    [{ reason: 'aborted', status: 'cancelled' }, 'cancelled'],
    [
      {
        code: 'AI_PROVIDER_TRANSPORT_FAILED',
        stage: 'provider',
        status: 'failed'
      },
      'failed'
    ]
  ] as const)('maps terminal result %j to %s', async (result, outcome) => {
    const controller = createAiConversationController({
      createConversationId: () => 'conversation-g',

      feature: createFeature(async () => result),
      getElementType: vi.fn()
    })

    await expect(controller.submit('request')).resolves.toMatchObject({
      outcome
    })
  })
})

it('rejects stale or unknown reply targets before provider work', async () => {
  const feature = createFeature(async () => executed({ status: 'no-change' }))
  const conversation = createAiConversationController({
    feature,
    getElementType: vi.fn()
  })
  const first = await conversation.submit('Draw a 240x240 logo')

  await conversation.submit('Another request')
  for (const replyToTurnId of [first.turnId, 'unknown']) {
    await expect(
      conversation.submit({ intent: 'Balanced', replyToTurnId })
    ).rejects.toMatchObject({ code: 'AI_CONVERSATION_INVALID_REPLY' })
  }

  expect(feature.execute).toHaveBeenCalledTimes(2)
})

describe('conversation recovery admission', () => {
  it('rejects replay of a partially applied result', async () => {
    const controller = createAiConversationController({
      feature: {
        cancel: () => false,

        execute: async () => ({
          status: 'executed',
          actionResults: [
            {
              actionName: 'insert_vector_composition',
              result: { status: 'partial' }
            }
          ]
        })
      },

      getElementType: () => undefined
    })
    const turn = await controller.submit('draw')

    await expect(controller.retry(turn.turnId)).rejects.toMatchObject({
      code: 'AI_CONVERSATION_UNSAFE_RETRY'
    })
  })
})

it('retains native design targets and revalidates each distinct object once per follow-up', async () => {
  const types = new Map([
    ['f', 'frame'],
    ['t', 'text'],
    ['r', 'rect'],
    ['w', 'workspace']
  ])
  const getElementType = vi.fn((id: string) => types.get(id))
  const feature = createFeature(async (request) =>
    request.intent === 'create'
      ? executed(
          {
            compositionId: 'f',
            roleToElementIds: {
              root: ['f'],
              heading: ['t'],
              card: ['r'],
              duplicate: ['t'],
              invalid: ['w']
            },
            appliedElementIds: ['f', 't', 'r'],
            status: 'complete'
          },
          'apply_prepared_design'
        )
      : executed({ status: 'no-change' })
  )
  const controller = createAiConversationController({ feature, getElementType })

  await controller.submit('create')
  getElementType.mockClear()
  await controller.submit('Revise the heading')
  expect(feature.execute).toHaveBeenLastCalledWith(
    expect.objectContaining({
      metadata: expect.objectContaining({
        aiTargets: {
          compositionId: 'f',
          roleToElementIds: {
            root: ['f'],
            heading: ['t'],
            card: ['r'],
            duplicate: ['t']
          }
        }
      })
    })
  )
  expect(getElementType).toHaveBeenCalledTimes(4)
  types.delete('t')
  await controller.submit('Organize the remaining design')
  expect(feature.execute).toHaveBeenLastCalledWith(
    expect.objectContaining({
      metadata: expect.objectContaining({
        aiTargets: {
          compositionId: 'f',
          roleToElementIds: { root: ['f'], card: ['r'] }
        }
      })
    })
  )
})

it('starts new conversations without losing prior messages or target context', async () => {
  let id = 0
  const feature = createFeature(async () =>
    executed(
      {
        compositionId: 'f',
        roleToElementIds: { heading: ['t'] },
        status: 'complete'
      },
      'apply_prepared_design'
    )
  )
  const controller = createAiConversationController({
    feature,

    getElementType: (id) => (id === 'f' ? 'frame' : 'text'),

    createConversationId: () => `chat-${++id}`
  })

  await controller.submit('Create the first design')
  const first = controller.getSnapshot()

  controller.newConversation()
  expect(controller.getSnapshot()).toMatchObject({
    conversationId: 'chat-2',
    settledTurns: [],
    targetHints: { compositionId: null, roleToElementIds: {} }
  })
  controller.newConversation()
  expect(controller.getSnapshot().conversationId).toBe('chat-2')
  controller.selectConversation(first.conversationId)
  expect(controller.getSnapshot().settledTurns).toEqual(first.settledTurns)
  expect(controller.getSnapshot().targetHints).toEqual(first.targetHints)
  await controller.submit('Revise the heading')
  expect(controller.getSnapshot().settledTurns[1].turnId).toBe('chat-1:turn:2')
  expect(() => controller.selectConversation('missing')).toThrow()
})
it('guards navigation during work and keeps navigation snapshots stable during progress', async () => {
  const pending = createDeferred<unknown>()
  let progress:
    | Parameters<AiConversationFeature['execute']>[0]['progressObserver']
    | undefined
  const feature = createFeature((request) => {
    progress = request.progressObserver

    return pending.promise
  })
  const controller = createAiConversationController({
    feature,

    getElementType: () => undefined
  })
  const listener = vi.fn()

  controller.subscribeNavigation(listener)
  const task = controller.submit('Draw a scene')
  const snapshot = controller.getNavigationSnapshot(),
    calls = listener.mock.calls.length

  progress?.({ phase: 'provider', attempt: 1, summary: 'Requesting actions' })
  expect(controller.getNavigationSnapshot()).toBe(snapshot)
  expect(listener).toHaveBeenCalledTimes(calls)
  expect(() => controller.newConversation()).toThrow()
  expect(() => controller.selectConversation(snapshot.conversationId)).toThrow()
  pending.resolve(executed({ status: 'no-change' }))
  await task
  expect(controller.getNavigationSnapshot().busy).toBe(false)
  await controller.dispose()
  expect(() => controller.newConversation()).toThrow()
})

it('uses the same lifecycle decisions for recorded progress and the visible turn', async () => {
  const feature = createFeature(async ({ progressObserver }) => {
    const work = {
      phase: 'provider' as const,
      attempt: 1,
      summary: 'Working',
      message: 'Adding windows',
      activity: {
        kind: 'work' as const,
        callId: 'windows',
        sequence: 1,
        phase: 'provider' as const
      }
    }

    expect(progressObserver(work)).toMatchObject({
      reason: 'scoped-owner-phase'
    })
    expect(
      progressObserver({
        phase: 'settlement',
        attempt: 1,
        summary: 'Saving the drawing'
      })
    ).toMatchObject({ reason: 'lifecycle-control' })
    expect(
      progressObserver({ ...work, activity: { ...work.activity, sequence: 2 } })
    ).toMatchObject({
      status: 'rejected',
      reason: 'illegal-lifecycle-transition'
    })
    const active = controller.getSnapshot().activeTurn

    if (!active) {
      throw new Error('Expected an active turn before settlement')
    }

    expect(projectAiActivity(active.progress).current.label).toBe(
      'Saving the drawing'
    )

    return executed({ status: 'complete' })
  })
  const controller = createAiConversationController({
    feature,
    getElementType: vi.fn()
  })

  await controller.submit('Draw windows')
  const turn = controller.getSnapshot().settledTurns[0]

  expect(
    projectAiActivity(turn.progress, { outcome: turn.outcome }).current.label
  ).toBe('Finished')
  await controller.dispose()
})

it('retains the original activity objective through a failed clarification and retry', async () => {
  const question = executed(
    {
      action: 'request_drawing_detail_choice',
      clarification: {
        kind: 'drawing-detail',
        optionIds: ['balanced', 'maximum']
      },
      status: 'no-change'
    },
    'request_drawing_detail_choice'
  )
  const activePurposes: string[] = []

  const continueRequest: AiConversationFeature['execute'] = async ({
    progressObserver
  }) => {
    const initial = controller.getSnapshot().activeTurn

    if (!initial) {
      throw new Error('Missing active continuation')
    }

    activePurposes.push(initial.originalIntent)
    progressObserver({
      attempt: 1,
      phase: 'provider',
      summary: 'Active',
      message: 'Build the roof',
      activity: { kind: 'work', callId: 'roof', sequence: 1, phase: 'applying' }
    })
    progressObserver({
      attempt: 1,
      phase: 'provider',
      summary: 'Completed',
      toolStatus: 'completed',
      activity: {
        kind: 'system',
        callId: 'roof',
        sequence: 2,
        phase: 'applying'
      }
    })
    const active = controller.getSnapshot().activeTurn

    if (!active) {
      throw new Error('Missing active continuation')
    }

    expect(
      projectAiActivity(active.progress, { purpose: active.originalIntent })
        .current
    ).toEqual({
      label: 'Operation ended - outcome unconfirmed',
      message: 'Build the roof'
    })

    return {
      status: 'failed',
      stage: 'provider',
      code: 'AI_PROVIDER_TRANSPORT_FAILED'
    }
  }

  const feature = createFeature(
    vi.fn().mockResolvedValueOnce(question).mockImplementation(continueRequest)
  )
  const controller = createAiConversationController({
    feature,
    getElementType: vi.fn()
  })

  await controller.submit('Draw a detailed tower')
  const failed = await controller.submit('Maximum detail, please')

  await controller.retry(failed.turnId)
  expect(activePurposes).toEqual([
    'Draw a detailed tower',
    'Draw a detailed tower'
  ])
})

it('reads current activity without replaying old progress and preserves point-in-time history', async () => {
  const pending = createDeferred<unknown>()
  let request: Parameters<AiConversationFeature['execute']>[0] | undefined
  const feature = createFeature((value) => {
    request = value

    return pending.promise
  })
  const controller = createAiConversationController({
    feature,
    getElementType: vi.fn()
  })
  const done = controller.submit('Draw the tower')
  let reads = 0
  const first = {
    attempt: 1,

    get phase() {
      reads++

      return 'execution' as const
    },

    summary: 'Preparing windows',
    message: 'Preparing windows'
  }

  request?.progressObserver(first)
  const snapshot = controller.getSnapshot()
  const id = snapshot.activeTurn?.turnId ?? ''

  reads = 0
  for (let i = 0; i < 300; i++) {
    request?.progressObserver({
      phase: 'execution',
      attempt: 1,
      summary: `Preparing part ${i}`,
      message: `Preparing part ${i}`
    })
    const activity = controller.getActivity(id, { purpose: 'Draw the tower' })

    expect(activity.current.label).toBeTruthy()
    controller.getSnapshot()
  }

  expect(reads).toBe(0)
  expect(snapshot.activeTurn?.progress).toEqual([first])
  expect(controller.getSnapshot().activeTurn?.progress).toHaveLength(301)
  expect(controller.getActivity(id).entries.length).toBeGreaterThan(0)
  pending.resolve({ status: 'executed', actionResults: [] })
  await done
  expect(
    controller.getActivity(id, { outcome: 'success' }).current.label
  ).toBeTruthy()
  await controller.dispose()
})

describe('request conversation continuity', () => {
  const image = {
    dataUrl: 'data:image/png;base64,YQ==',
    mediaType: 'image/png' as const,
    name: 'brand.png',
    size: 1
  }

  const answer = (message: string) =>
    executed(
      { outcome: 'completed', message, status: 'no-change' },
      'report_outcome'
    )

  const question = (text: string) =>
    executed(
      {
        action: 'request_clarification',
        status: 'no-change',
        clarification: { kind: 'question', question: text }
      },
      'request_clarification'
    )

  it('delivers exact prior requirements and original image once after ordinary completion', async () => {
    const feature = createFeature(async () =>
      answer('Created the brand layout.')
    )
    const controller = createAiConversationController({
      feature,
      getElementType: vi.fn()
    })
    const first = await controller.submit({
      intent: 'Use the reference, width 640 and blue.',
      attachments: [image]
    })

    await controller.submit({
      intent: 'Make it simpler; change blue to green.',
      attachments: [image]
    })
    const request = vi.mocked(feature.execute).mock.calls[1][0]

    expect(request.metadata).toMatchObject({
      imageAttachments: [image],
      conversationContext: {
        turns: [
          {
            turnId: first.turnId,
            intent: first.intent,
            message: 'Created the brand layout.',
            attachmentIndexes: [0]
          }
        ],
        attachmentIndexes: [0]
      }
    })
    await controller.submit(
      'Keep the revised color and increase the title size.'
    )
    expect(vi.mocked(feature.execute).mock.calls[2][0].metadata).toMatchObject({
      imageAttachments: [image],
      conversationContext: {
        turns: [
          { intent: first.intent },
          { intent: 'Make it simpler; change blue to green.' }
        ],
        attachmentIndexes: []
      }
    })
    expect(controller.getSnapshot().settledTurns[2].attachments).toEqual([])
  })

  it('preserves both exact questions, intervening answers and answer links in a fresh request', async () => {
    const feature = createFeature(
      vi
        .fn()
        .mockResolvedValueOnce(question('Change the group or only its title?'))
        .mockResolvedValueOnce(
          question('Keep the current width or use 800 pixels?')
        )
        .mockResolvedValue(answer('Updated.'))
    )
    const controller = createAiConversationController({
      feature,
      getElementType: vi.fn()
    })
    const first = await controller.submit('Refine this card.')
    const second = await controller.submit('The latter.')

    await controller.submit('Keep it.')
    expect(vi.mocked(feature.execute).mock.calls[2][0].metadata).toMatchObject({
      conversationContext: {
        turns: [
          {
            turnId: first.turnId,
            intent: 'Refine this card.',
            question: {
              message: 'Change the group or only its title?',
              choices: []
            }
          },
          {
            turnId: second.turnId,
            intent: 'The latter.',
            replyToTurnId: first.turnId,
            question: {
              message: 'Keep the current width or use 800 pixels?',
              choices: []
            }
          }
        ]
      }
    })
  })

  it('isolates navigation and never serializes historical execution handles or progress', async () => {
    const feature = createFeature(async () => ({
      ...answer('Ready.'),
      inspectionId: 'expired-inspection',
      artifactId: 'expired-artifact',
      geometry: [1, 2, 3]
    }))
    const controller = createAiConversationController({
      feature,
      getElementType: vi.fn()
    })
    const first = await controller.submit({
      intent: 'Use this reference.',
      attachments: [image]
    })

    controller.newConversation()
    await controller.submit('Give advice only.')
    expect(
      vi.mocked(feature.execute).mock.calls[1][0].metadata
    ).not.toHaveProperty('conversationContext')
    expect(
      vi.mocked(feature.execute).mock.calls[1][0].metadata
    ).not.toHaveProperty('imageAttachments')
    controller.selectConversation(first.conversationId)
    await controller.submit('Refine it.')
    const metadata = vi.mocked(feature.execute).mock.calls[2][0].metadata

    expect(metadata).toHaveProperty(
      'conversationContext.turns.0.intent',
      'Use this reference.'
    )
    expect(metadata).toHaveProperty('imageAttachments.0.name', 'brand.png')
    expect(JSON.stringify(metadata)).not.toMatch(
      /expired-inspection|expired-artifact|geometry/
    )
  })

  it('rejects oversized context before Feature execution instead of dropping a requirement', async () => {
    const feature = createFeature(async () => answer('Ready.'))
    const controller = createAiConversationController({
      feature,
      getElementType: vi.fn()
    })

    await controller.submit('x'.repeat(120 * 1024))
    const failed = await controller.submit('y'.repeat(16 * 1024))

    expect(feature.execute).toHaveBeenCalledTimes(1)
    expect(failed.outcome).toBe('failed')
    expect(failed.result).toMatchObject({
      code: 'AI_CONVERSATION_CONTEXT_LIMIT',
      stage: 'context'
    })
  })
})

it('projects immutable context once per submission, never during progress or snapshot reads', async () => {
  const projection = vi.spyOn(contextProjection, 'projectConversationContext')
  const pending = createDeferred<unknown>()
  const feature = createFeature(
    vi
      .fn()
      .mockResolvedValueOnce({ status: 'executed', actionResults: [] })
      .mockImplementationOnce(() => pending.promise)
  )
  const controller = createAiConversationController({
    feature,
    getElementType: vi.fn()
  })

  await controller.submit('Keep the blue brand color.')
  const second = controller.submit('Make the title larger.')
  const request = vi.mocked(feature.execute).mock.calls[1][0]
  const before = JSON.stringify(request.metadata)

  expect(projection).toHaveBeenCalledTimes(2)
  for (let index = 0; index < 8; index += 1) {
    request.progressObserver({
      attempt: 1,
      phase: 'provider',
      summary: 'Working'
    })
    controller.getSnapshot()
    controller.getNavigationSnapshot()
  }

  expect(projection).toHaveBeenCalledTimes(2)
  expect(JSON.stringify(request.metadata)).toBe(before)
  expect(
    Object.isFrozen(
      (request.metadata as Record<string, unknown>).conversationContext
    )
  ).toBe(true)
  pending.resolve({ status: 'executed', actionResults: [] })
  await second
  projection.mockRestore()
})

it('explains source-image budget failures without blind retry or Feature execution', async () => {
  const feature = createFeature(async () => ({
    status: 'executed',
    actionResults: []
  }))
  const controller = createAiConversationController({
    feature,
    getElementType: vi.fn()
  })
  const failed = await controller.submit({
    intent: 'Draw this.',
    attachments: [
      {
        mediaType: 'image/png',
        dataUrl: 'data:image/png;base64,' + 'A'.repeat(8 * 1024 * 1024),
        name: 'large.png',
        size: 6 * 1024 * 1024
      }
    ]
  })

  expect(feature.execute).not.toHaveBeenCalled()
  expect(summarizeAiTurn(failed).message).toContain('Start a new conversation')
  expect(canRetryAiTurn(failed)).toBe(false)
})

describe('settled conversation context delivery', () => {
  const report = (message: string) =>
    executed(
      { status: 'no-change', outcome: 'completed', message },
      'report_outcome'
    )

  const historyFrom = (feature: AiConversationFeature, index: number) =>
    (
      vi.mocked(feature.execute).mock.calls[index][0].metadata as {
        conversationContext?: {
          turns: {
            turnId: string
            intent: string
            replyToTurnId?: string
            message: string
            outcome: string
          }[]
          attachmentIndexes: number[]
        }
      }
    ).conversationContext

  const requireHistory = (feature: AiConversationFeature, index: number) => {
    const history = historyFrom(feature, index)

    if (!history) {
      throw new Error('Expected settled conversation history')
    }

    return history
  }

  it('delivers complete prior advice once without carrying raw execution data', async () => {
    const result = report(
      'Use matte silver, a cool blue facade and continuous reflections. No background.'
    )

    Object.defineProperty(result, 'diagnostics', {
      get: () => {
        throw new Error('Raw result traversal')
      },

      enumerable: true
    })
    const feature = createFeature(async () => result)
    const controller = createAiConversationController({
      feature,

      getElementType: () => undefined
    })

    try {
      const first = await controller.submit(
        'Propose a glass and metal illustration, without drawing.'
      )

      await controller.submit(
        'Keep that direction but change the glass to green.'
      )
      expect(historyFrom(feature, 0)).toBeUndefined()
      expect(historyFrom(feature, 1)).toEqual({
        turns: [
          {
            turnId: first.turnId,
            intent: first.intent,
            message: summarizeAiTurn(first).message,
            outcome: 'no-change',
            attachmentIndexes: []
          }
        ],
        attachmentIndexes: []
      })
      expect(historyFrom(feature, 1)?.turns[0].message).toContain(
        'continuous reflections'
      )
      expect(vi.mocked(feature.execute).mock.calls[1][0].intent).toBe(
        'Keep that direction but change the glass to green.'
      )
      expect(feature.execute).toHaveBeenCalledTimes(2)
      expect(Object.keys(requireHistory(feature, 1).turns[0])).toEqual([
        'turnId',
        'intent',
        'message',
        'outcome',
        'attachmentIndexes'
      ])
      expect(controller.getSnapshot().settledTurns[0]).toBe(first)
    } finally {
      await controller.dispose()
    }
  })

  it('isolates new conversations and restores only the selected conversation', async () => {
    const feature = createFeature(async () => report('Proposal'))
    let id = 0
    const controller = createAiConversationController({
      feature,

      getElementType: () => undefined,

      createConversationId: () => `context-${++id}`
    })

    try {
      const first = await controller.submit('A standalone icon')

      controller.newConversation()
      await controller.submit('A different poster')
      expect(historyFrom(feature, 1)).toBeUndefined()
      controller.selectConversation(first.conversationId)
      await controller.submit('Continue the icon')
      expect(historyFrom(feature, 2)?.turns.map((turn) => turn.intent)).toEqual(
        ['A standalone icon']
      )
    } finally {
      await controller.dispose()
    }
  })

  it.each([
    { status: 'cancelled', transaction: { status: 'committed' } },
    {
      status: 'failed',
      stage: 'execution',
      transaction: { status: 'committed' }
    },
    {
      status: 'failed',
      stage: 'execution',
      transaction: { status: 'rolled-back' }
    },
    {
      status: 'failed',
      stage: 'provider',
      code: 'AI_PROVIDER_TRANSPORT_FAILED'
    }
  ])(
    'preserves authoritative settlement without replay: $status $transaction.status',
    async (result) => {
      const feature = createFeature(
        vi
          .fn()
          .mockResolvedValueOnce(result)
          .mockResolvedValue(report('Next answer'))
      )
      const controller = createAiConversationController({
        feature,

        getElementType: () => undefined
      })

      try {
        const first = await controller.submit('Draw once')

        await controller.submit(
          'Explain the current outcome without changing it'
        )
        expect(historyFrom(feature, 1)?.turns[0]).toEqual({
          turnId: first.turnId,
          intent: first.intent,
          message: summarizeAiTurn(first).message,
          outcome: first.outcome,
          attachmentIndexes: []
        })
        expect(feature.execute).toHaveBeenCalledTimes(2)
      } finally {
        await controller.dispose()
      }
    }
  )

  it('preserves answered questions and their original objective across a safe retry', async () => {
    const feature = createFeature(
      vi
        .fn()
        .mockResolvedValueOnce(
          executed(
            {
              action: 'request_clarification',
              status: 'no-change',
              clarification: { kind: 'question', question: 'Which tone?' }
            },
            'request_clarification'
          )
        )
        .mockResolvedValueOnce({
          status: 'failed',
          stage: 'provider',
          code: 'AI_PROVIDER_TRANSPORT_FAILED'
        })
        .mockResolvedValue(report('Use the selected tone'))
    )
    const controller = createAiConversationController({
      feature,

      getElementType: () => undefined
    })

    try {
      await controller.submit('Design a restrained book cover')
      const failed = await controller.submit('Warm tones')

      await controller.retry(failed.turnId)
      const history = requireHistory(feature, 2)

      expect(history.turns.map((turn) => turn.intent)).toEqual([
        'Design a restrained book cover',
        'Warm tones'
      ])
      expect(history.turns[1].replyToTurnId).toBe(history.turns[0].turnId)
      expect(history.turns[0].message).toBe('Which tone?')
      expect(history.turns[1].outcome).toBe('failed')
      expect(feature.execute).toHaveBeenCalledTimes(3)
    } finally {
      await controller.dispose()
    }
  })
})

it.each(
  ['detail-child', 'independent-root'].flatMap((root) =>
    ['complete', 'partial'].map((status) => ({ root, status }))
  )
)(
  'updates the latest creation hint from a validated $status $root receipt without retaining old roles',
  async ({ root: nextRoot, status }) => {
    const feature = createFeature(async (request) =>
      executed(
        await observedCreation(
          request.intent === 'initial'
            ? {
                compositionId: 'building',
                appliedElementIds: ['body'],
                roleToElementIds: { body: ['body'] },
                skipped: [],
                status: 'complete'
              }
            : {
                compositionId: nextRoot,
                appliedElementIds: [nextRoot, 'detail'],
                roleToElementIds: {},
                skipped: [],
                status
              }
        )
      )
    )
    const controller = createAiConversationController({
      createConversationId: () => 'target-counterexample',

      feature,

      getElementType: () => 'group'
    })

    await controller.submit('initial')
    await controller.submit('detail')
    await controller.submit('follow-up')
    expect(feature.execute).toHaveBeenLastCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          aiTargets: {
            compositionId: nextRoot,
            roleToElementIds: {}
          }
        })
      })
    )
  }
)

it.each([
  {
    compositionId: 'building',
    roleToElementIds: { body: ['body'] },
    status: 'complete'
  },
  { compositionId: 'detail', appliedElementCount: 3, status: 'complete' }
])(
  'rejects an incomplete successful creation receipt at the registered boundary - case %#',
  async (result) => {
    await expect(observedCreation(result)).rejects.toMatchObject({
      stage: 'output'
    })
  }
)

describe('cross-branch settlement and continuation regressions', () => {
  const clarification = () => ({
    actionId: 'question',
    actionName: 'request_clarification',
    result: {
      action: 'request_clarification',
      status: 'no-change',
      clarification: { kind: 'question', question: 'Which color?' }
    }
  })

  it.each(['no-change', 'complete'])(
    'continues a terminal question after a %s receipt',
    async (status) => {
      const feature = createFeature(
        vi.fn().mockResolvedValue({
          status: 'executed',
          actionResults: [
            {
              actionId: 'prior',
              actionName: 'read_design_context',
              result: { status }
            },
            clarification()
          ]
        })
      )
      const controller = createAiConversationController({
        feature,
        getElementType: vi.fn()
      })
      const first = await controller.submit('Refine this card.')

      expect(summarizeAiTurn(first).message).toBe('Which color?')
      await controller.submit('Blue.')
      expect(
        vi.mocked(feature.execute).mock.calls[1][0].metadata
      ).toMatchObject({
        conversationContext: {
          turns: [{ question: { message: 'Which color?', choices: [] } }]
        }
      })
      expect(controller.getSnapshot().settledTurns[1].replyToTurnId).toBe(
        first.turnId
      )
    }
  )

  it.each(['failed', 'cancelled', 'ambiguous', 'nonterminal'])(
    'does not admit a %s question as an answer target',
    async (kind) => {
      const question = clarification()
      let actionResults = [question]

      if (kind === 'ambiguous') {
        actionResults = [question, { ...question, actionId: 'other' }]
      }

      const result = {
        status: kind === 'failed' || kind === 'cancelled' ? kind : 'executed',
        actionResults:
          kind === 'nonterminal'
            ? [
                ...actionResults,
                { actionName: 'read_design_context', result: {} }
              ]
            : actionResults
      }
      const feature = createFeature(async () => result)
      const controller = createAiConversationController({
        feature,
        getElementType: vi.fn()
      })
      const first = await controller.submit('Refine this card.')

      await expect(
        controller.submit({ intent: 'Blue.', replyToTurnId: first.turnId })
      ).rejects.toMatchObject({ code: 'AI_CONVERSATION_INVALID_REPLY' })
    }
  )

  it('keeps retry image provenance on the original message and provider indexes', async () => {
    const image = {
      dataUrl: 'data:image/png;base64,AAAA',
      mediaType: 'image/png' as const,
      name: 'reference.png',
      size: 3
    }
    const feature = createFeature(async () => ({
      status: 'failed',
      stage: 'provider',
      code: 'AI_PROVIDER_TIMEOUT'
    }))
    const controller = createAiConversationController({
      feature,
      getElementType: vi.fn()
    })
    const failed = await controller.submit({
      intent: 'Draw this.',
      attachments: [image]
    })
    const retry = await controller.retry(failed.turnId)

    expect(retry.attachments).toEqual([])
    expect(retry.requestAttachments).toEqual([image])
    expect(vi.mocked(feature.execute).mock.calls[1][0].metadata).toMatchObject({
      imageAttachments: [image],
      conversationContext: {
        attachmentIndexes: [],
        turns: [{ attachmentIndexes: [0] }]
      }
    })
  })

  it.each(['local-only', 'unavailable'])(
    'preserves authored advice independently of %s storage',
    async (status) => {
      const feature = createFeature(async () =>
        executed(
          {
            action: 'report_outcome',
            status: status === 'unavailable' ? 'partial' : 'no-change',
            outcome: 'completed',
            message: 'Use a warmer background.',
            persistence: {
              status,
              ...(status === 'unavailable' ? { message: 'Offline' } : {})
            }
          },
          'report_outcome'
        )
      )
      const controller = createAiConversationController({
        feature,
        getElementType: vi.fn()
      })
      const first = await controller.submit('Suggest a color.')

      expect(summarizeAiTurn(first)).toMatchObject({
        message: 'Use a warmer background.',
        storageNotice: expect.any(String)
      })
      await controller.submit('Explain the suggestion.')
      expect(
        vi.mocked(feature.execute).mock.calls[1][0].metadata
      ).toMatchObject({
        conversationContext: {
          turns: [{ message: 'Use a warmer background.' }]
        }
      })
    }
  )

  it('does not display a late successful reply after explicit Stop', async () => {
    const pending = createDeferred<unknown>()
    const controller = createAiConversationController({
      feature: createFeature(() => pending.promise),
      getElementType: vi.fn()
    })
    const work = controller.submit('Draw a card.')

    controller.cancel('user-cancelled')
    pending.resolve({
      ...executed(
        {
          action: 'report_outcome',
          status: 'no-change',
          outcome: 'completed',
          message: 'All done.'
        },
        'report_outcome'
      ),
      transaction: { status: 'committed' }
    })
    const stopped = await work

    expect(stopped.outcome).toBe('cancelled')
    expect(summarizeAiTurn(stopped).message).toBe(
      'The request was stopped. Changes already applied have been kept.'
    )
    expect(canRetryAiTurn(stopped)).toBe(false)
  })
})

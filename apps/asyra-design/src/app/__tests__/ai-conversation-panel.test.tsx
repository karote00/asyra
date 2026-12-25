import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDeferred } from '../../ai/__tests__/deferred'
import { createAiConfirmationBroker } from '../../ai/confirmation'
import {
  type AiConversationFeatureRequest,
  createAiConversationController
} from '../../ai/conversation'
import { createConversationDrafts } from '../../ai/conversation-drafts'
import { documentInteractionLock } from '../../ai/document-interaction-lock'
import {
  AI_DOCUMENT_INTERACTION_TARGET_ATTRIBUTE,
  AiDocumentInteractionTargets,
  SystemPropertyKeys
} from '../../constants'
import core from '../../contexts'
import { AiConversationPanel } from '../ai-conversation-panel'
vi.mock('../../providers/element-selection', () => ({
  useElementSelection: () => new Set<string>()
}))

const draftOwners: ReturnType<typeof createConversationDrafts>[] = []

const createDraftOwner = () => {
  const owner = createConversationDrafts(core)

  draftOwners.push(owner)

  return owner
}

afterEach(() => {
  draftOwners.splice(0).forEach((owner) => owner.dispose())
  core.unregisterSystemProperty(SystemPropertyKeys.CONVERSATION_DRAFTS)
})

const openHistory = (element: HTMLElement) => {
  const details = element.closest('details')

  if (!details) {
    throw new Error('Missing work disclosure')
  }

  act(() => {
    Object.defineProperty(details, 'open', { get: () => true })
    fireEvent(details, new Event('toggle'))
  })
}

const createPanelHarness = () => {
  const pending = createDeferred<Record<string, unknown>>()
  const feature = {
    cancel: vi.fn(() => true),
    execute: vi.fn((_request: AiConversationFeatureRequest) => pending.promise)
  }
  const confirmation = createAiConfirmationBroker()
  let conversationIndex = 0
  const conversation = createAiConversationController({
    confirmation,

    createConversationId: () =>
      ++conversationIndex === 1
        ? 'panel-conversation'
        : `panel-conversation-${conversationIndex}`,

    feature,
    getElementType: vi.fn()
  })

  return {
    drafts: createDraftOwner(),
    confirmation,
    conversation: {
      ...conversation,
      getActivity: vi.fn(conversation.getActivity)
    },
    feature,
    pending
  }
}

describe('AI Agent conversation panel intent boundary', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ state: 'ready' })))
    )
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows each concrete work segment and retires current activity on failure', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      void harness.conversation.submit('Refine the tower')
    })
    const request = harness.feature.execute.mock.calls[0][0]

    openHistory(screen.getByLabelText('Work history'))
    let sequence = 0

    for (const message of [
      '正在加入窗戶光影反射效果',
      '正在刪除被覆蓋物件',
      '正在調整屋頂顏色'
    ]) {
      if (sequence) {
        const completedId = `work-${sequence}`

        await act(async () => {
          request.progressObserver({
            attempt: 1,
            phase: 'provider',
            summary: 'Tool completed',
            toolStatus: 'completed',
            activity: {
              kind: 'system',
              callId: completedId,
              sequence: ++sequence,
              phase: 'provider'
            }
          })
        })
      }

      await act(async () =>
        request.progressObserver({
          phase: 'provider',
          summary: 'Running a tool',
          tool: 'update_design_element',
          toolStatus: 'running',
          attempt: 1,
          activity: {
            kind: 'work',
            callId: `work-${++sequence}`,
            sequence,
            phase: 'applying'
          },
          message
        })
      )
      const current = within(
        screen.getByRole('status', { name: 'Current activity' })
      )

      expect(current.getByText('Refining the design')).toBeTruthy()
      expect(current.getByText(message).textContent).toBe(message)
      expect(
        within(screen.getByLabelText('Operational progress'))
          .getByText(message)
          .getAttribute('aria-current')
      ).toBe('step')
    }

    await act(async () =>
      harness.pending.resolve({
        status: 'failed',
        stage: 'execution',
        transaction: { status: 'committed' }
      })
    )
    expect(
      screen.queryByRole('status', { name: 'Current activity' })
    ).toBeNull()
    expect(
      within(screen.getByLabelText('Operational progress'))
        .getByText('正在調整屋頂顏色')
        .hasAttribute('aria-current')
    ).toBe(false)
  })

  it('retires completed call work without presenting the original objective as current work', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      void harness.conversation.submit('Refine the tower')
    })
    const request = harness.feature.execute.mock.calls[0][0]

    await act(async () => {
      request.progressObserver({
        attempt: 1,
        phase: 'provider',
        summary: 'Tool running',
        message: 'Adjust the roof',
        toolStatus: 'running',
        activity: {
          kind: 'work',
          callId: 'roof',
          sequence: 1,
          phase: 'applying'
        }
      })
      request.progressObserver({
        attempt: 1,
        phase: 'provider',
        summary: 'Tool complete',
        toolStatus: 'completed',
        activity: {
          kind: 'system',
          callId: 'roof',
          sequence: 2,
          phase: 'applying'
        }
      })
    })
    expect(
      screen.getByRole('status', { name: 'Current activity' }).textContent
    ).toBe('Adjust the roofOperation ended - outcome unconfirmed')
    await act(async () => {
      harness.pending.resolve({ status: 'success' })
    })
    expect(
      screen.queryByRole('status', { name: 'Current activity' })
    ).toBeNull()
  })

  it('does not show a redundant canvas or selection context caption', () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    expect(screen.queryByLabelText('Design context')).toBeNull()
    expect(screen.queryByText('Canvas')).toBeNull()
  })

  it('uses icon navigation and a toggleable title list with keyboard dismissal', () => {
    const harness = createPanelHarness()
    const onClose = vi.fn()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={onClose}
      />
    )
    expect(screen.queryByRole('combobox')).toBeNull()
    const toggle = screen.getByRole('button', {
      name: 'Toggle conversation history'
    })
    const create = screen.getByRole('button', { name: 'New conversation' })
    const close = screen.getByRole('button', { name: 'Close Agent panel' })

    for (const button of [toggle, create, close]) {
      expect(button.textContent).toBe('')
      expect(button.querySelector('svg')?.getAttribute('width')).toBe('24')
      expect(button.querySelector('svg')?.getAttribute('height')).toBe('24')
    }

    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const history = screen.getByRole('region', { name: 'Conversation history' })

    expect(history.querySelector('[aria-current="true"]')).toBeTruthy()
    fireEvent.keyDown(history, { key: 'Escape' })
    expect(
      screen.queryByRole('region', { name: 'Conversation history' })
    ).toBeNull()
    expect(document.activeElement).toBe(toggle)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(toggle)
    fireEvent.click(toggle)
    expect(
      screen.queryByRole('region', { name: 'Conversation history' })
    ).toBeNull()
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it.each(['load', 'error'] as const)(
    'keeps delayed image %s with the originating conversation draft',
    async (completion) => {
      const readers: FileReader[] = []
      const spy = vi
        .spyOn(FileReader.prototype, 'readAsDataURL')
        .mockImplementation(function (this: FileReader) {
          readers.push(this)
        })

      try {
        const harness = createPanelHarness()

        harness.pending.resolve({ status: 'executed', actionResults: [] })
        render(
          <AiConversationPanel
            confirmation={harness.confirmation}
            conversation={harness.conversation}
            drafts={harness.drafts}
            onClose={vi.fn()}
          />
        )
        await act(async () => {
          await harness.conversation.submit('First design')
        })
        fireEvent.change(screen.getByLabelText('Choose images'), {
          target: {
            files: [new File(['a'], 'late.png', { type: 'image/png' })]
          }
        })
        fireEvent.click(
          screen.getByRole('button', { name: 'New conversation' })
        )
        fireEvent.change(screen.getByLabelText('Message Agent'), {
          target: { value: 'Second draft' }
        })
        await act(async () => {
          Object.defineProperty(readers[0], 'result', {
            value: 'data:image/png;base64,YQ=='
          })
          readers[0].dispatchEvent(new ProgressEvent(completion))
        })
        expect(screen.queryByAltText('late.png')).toBeNull()
        expect(
          screen.queryByText(
            'Could not read one or more images. Try adding them again.'
          )
        ).toBeNull()
        expect(screen.getByLabelText('Message Agent')).toHaveProperty(
          'value',
          'Second draft'
        )
        fireEvent.click(
          screen.getByRole('button', { name: 'Toggle conversation history' })
        )
        fireEvent.click(screen.getByRole('button', { name: 'First design' }))
        if (completion === 'load') {
          expect(screen.getByAltText('late.png')).toBeTruthy()
        } else {
          expect(
            screen.getByText(
              'Could not read one or more images. Try adding them again.'
            )
          ).toBeTruthy()
        }

        expect(harness.feature.execute).toHaveBeenCalledTimes(1)
      } finally {
        spy.mockRestore()
      }
    }
  )

  it('retires pending image reads when their draft is sent even after fast settlement', async () => {
    const readers: FileReader[] = []
    const spy = vi
      .spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        readers.push(this)
      })

    try {
      const harness = createPanelHarness()

      harness.pending.resolve({ status: 'executed', actionResults: [] })
      render(
        <AiConversationPanel
          confirmation={harness.confirmation}
          conversation={harness.conversation}
          drafts={harness.drafts}
          onClose={vi.fn()}
        />
      )
      fireEvent.change(screen.getByLabelText('Choose images'), {
        target: { files: [new File(['a'], 'late.png', { type: 'image/png' })] }
      })
      fireEvent.change(screen.getByLabelText('Message Agent'), {
        target: { value: 'Draw a card' }
      })
      await act(async () => {
        fireEvent.submit(
          screen.getByRole('form', { name: 'Agent message form' })
        )
      })
      fireEvent.change(screen.getByLabelText('Message Agent'), {
        target: { value: 'Next draft' }
      })
      await act(async () => {
        Object.defineProperty(readers[0], 'result', {
          value: 'data:image/png;base64,YQ=='
        })
        readers[0].dispatchEvent(new ProgressEvent('load'))
      })
      expect(screen.queryByAltText('late.png')).toBeNull()
      expect(screen.getByLabelText('Message Agent')).toHaveProperty(
        'value',
        'Next draft'
      )
      expect(harness.feature.execute).toHaveBeenCalledTimes(1)
    } finally {
      spy.mockRestore()
    }
  })

  it('accumulates independent image reads without replacing newer text and ignores retired panels', async () => {
    const readers: FileReader[] = []
    const spy = vi
      .spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        readers.push(this)
      })

    try {
      const harness = createPanelHarness()
      const view = render(
        <AiConversationPanel
          confirmation={harness.confirmation}
          conversation={harness.conversation}
          drafts={harness.drafts}
          onClose={vi.fn()}
        />
      )

      for (const name of ['first.png', 'second.png', 'retired.png']) {
        fireEvent.change(screen.getByLabelText('Choose images'), {
          target: { files: [new File(['a'], name, { type: 'image/png' })] }
        })
      }

      fireEvent.change(screen.getByLabelText('Message Agent'), {
        target: { value: 'Newest text' }
      })

      const complete = async (index: number) =>
        act(async () => {
          Object.defineProperty(readers[index], 'result', {
            value: 'data:image/png;base64,YQ=='
          })
          readers[index].dispatchEvent(new ProgressEvent('load'))
        })

      await complete(1)
      await complete(0)
      expect(screen.getByAltText('first.png')).toBeTruthy()
      expect(screen.getByAltText('second.png')).toBeTruthy()
      expect(screen.getByLabelText('Message Agent')).toHaveProperty(
        'value',
        'Newest text'
      )
      view.unmount()
      render(
        <AiConversationPanel
          confirmation={harness.confirmation}
          conversation={harness.conversation}
          drafts={harness.drafts}
          onClose={vi.fn()}
        />
      )
      await complete(2)
      expect(screen.queryByAltText('retired.png')).toBeNull()
      expect(screen.getByAltText('first.png')).toBeTruthy()
      expect(screen.getByAltText('second.png')).toBeTruthy()
      expect(screen.getByLabelText('Message Agent')).toHaveProperty(
        'value',
        'Newest text'
      )
      expect(spy).toHaveBeenCalledTimes(3)
      expect(harness.feature.execute).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it('navigates history without sending and preserves each unsent draft', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      void harness.conversation.submit('First design')
    })
    expect(
      screen.getByRole('button', { name: 'New conversation' })
    ).toHaveProperty('disabled', true)
    expect(
      screen.getByRole('button', { name: 'Toggle conversation history' })
    ).toHaveProperty('disabled', true)
    await act(async () => {
      harness.pending.resolve({ status: 'executed', actionResults: [] })
    })
    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: { value: 'First draft' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'New conversation' }))
    expect(screen.getByLabelText('Message Agent')).toHaveProperty('value', '')
    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: { value: 'Second draft' }
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Toggle conversation history' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'First design' }))
    expect(
      screen.queryByRole('region', { name: 'Conversation history' })
    ).toBeNull()
    expect(screen.getByLabelText('Message Agent')).toHaveProperty(
      'value',
      'First draft'
    )
    expect(screen.getByText('First design', { selector: 'p' })).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Toggle conversation history' })
    )
    fireEvent.click(
      within(
        screen.getByRole('region', { name: 'Conversation history' })
      ).getByRole('button', { name: 'New conversation' })
    )
    expect(screen.getByLabelText('Message Agent')).toHaveProperty(
      'value',
      'Second draft'
    )
    expect(harness.feature.execute).toHaveBeenCalledTimes(1)
  })

  it('renders status labels and messages as equally spaced sibling rows', () => {
    const harness = createPanelHarness()
    const entries = [
      { label: 'Reviewing the results' },
      {
        label: 'Converting artwork to vectors',
        message: 'Separating drawing layers'
      }
    ]

    harness.conversation.getActivity.mockReturnValue({
      entries,
      mode: 'operation',
      current: entries[1]
    })
    act(() => {
      void harness.conversation.submit('Draw')
    })
    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    expect(
      screen.getByRole('status', { name: 'Current activity' }).textContent
    ).toBe('Separating drawing layersConverting artwork to vectors')
    const disclosure = screen.getByLabelText('Work history')

    expect(disclosure.textContent).toMatch(/^Working for /)
    expect(disclosure.textContent).not.toContain('Separating drawing layers')
    expect(screen.queryByText('Activity', { exact: true })).toBeNull()
    const liveStatus = screen.getByRole('status', { name: 'Current activity' })

    expect(liveStatus.closest('details')).toBeNull()
    expect(
      disclosure.compareDocumentPosition(liveStatus) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    const list = screen.getByLabelText('Operational progress')

    expect(list.children).toHaveLength(0)
    openHistory(list)
    expect([...list.children].map((row) => row.textContent)).toEqual([
      'Reviewing the results',
      'Converting artwork to vectors',
      'Separating drawing layers'
    ])
    expect(new Set([...list.children].map((row) => row.className)).size).toBe(1)
  })

  it('opens an existing overflowing conversation at the latest message', async () => {
    const harness = createPanelHarness()

    harness.pending.resolve({ status: 'executed', actionResults: [] })
    await harness.conversation.submit('Existing drawing')
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1200)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500)
    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    const body = screen.getByRole('region', { name: 'Conversation messages' })

    expect(body.scrollTop).toBe(1200)
    expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull()
  })

  it('measures expanded history only after its rows are mounted', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    act(() => {
      void harness.conversation.submit('Draw')
    })
    const body = screen.getByRole('region', { name: 'Conversation messages' })
    const list = screen.getByLabelText('Operational progress')
    const details = screen.getByLabelText('Work history').closest('details')

    if (!details) {
      throw new Error('Missing history')
    }

    Object.defineProperties(body, {
      scrollHeight: { get: () => (list.children.length ? 1200 : 200) },
      clientHeight: { get: () => 500 }
    })
    body.scrollTop = 0
    fireEvent.scroll(body)
    expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull()
    Object.defineProperty(details, 'open', { get: () => true })
    fireEvent(details, new Event('toggle'))
    await waitFor(() => expect(list.children.length).toBeGreaterThan(0))
    expect(screen.getByRole('button', { name: 'Jump to latest' })).toBeTruthy()
    await act(async () => {
      harness.pending.resolve({ status: 'executed', actionResults: [] })
    })
  })

  it('rechecks whether latest is visible after Activity changes the scroll extent', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    act(() => {
      void harness.conversation.submit('Draw')
    })
    const body = screen.getByRole('region', { name: 'Conversation messages' })
    const details = screen.getByLabelText('Work history').closest('details')

    if (!details) {
      throw new Error('Missing Activity disclosure')
    }

    let height = 1200

    Object.defineProperties(body, {
      scrollHeight: { get: () => height },
      clientHeight: { get: () => 500 }
    })
    body.scrollTop = 0
    fireEvent.scroll(body)
    expect(screen.getByRole('button', { name: 'Jump to latest' })).toBeTruthy()
    // A collapse can leave other messages below the viewport.
    height = 700
    fireEvent(details, new Event('toggle'))
    expect(screen.getByRole('button', { name: 'Jump to latest' })).toBeTruthy()
    // No scroll event is guaranteed when already at scrollTop zero.
    height = 400
    fireEvent(details, new Event('toggle'))
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Jump to latest' })
      ).toBeNull()
    )
    height = 900
    fireEvent(details, new Event('toggle'))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Jump to latest' })
      ).toBeTruthy()
    )
    await act(async () => {
      harness.pending.resolve({ status: 'executed', actionResults: [] })
    })
  })

  it.each([
    ['success', 'Completed'],
    ['partial', 'Partially completed'],
    ['failed', 'Failed'],
    ['cancelled', 'Stopped'],
    ['no-change', 'No changes']
  ] as const)(
    'shows the recorded local completion time for a %s outcome',
    async (outcome, _label) => {
      const harness = createPanelHarness()
      const request = harness.conversation.submit('Draw')

      harness.pending.resolve({ status: 'executed', actionResults: [] })
      await request
      const snapshot = harness.conversation.getSnapshot()

      render(
        <AiConversationPanel
          drafts={harness.drafts}
          confirmation={harness.confirmation}
          conversation={{
            ...harness.conversation,

            subscribe: () => () => undefined,

            getSnapshot: () => ({
              ...snapshot,
              settledTurns: snapshot.settledTurns.map((turn) => ({
                ...turn,
                outcome
              }))
            })
          }}
          onClose={vi.fn()}
        />
      )
      expect(screen.queryByText('Result', { exact: true })).toBeNull()
      expect(
        screen.getByLabelText('Agent response').textContent?.trim()
      ).not.toBe('')
      const time = screen.getByLabelText('Completed at')

      expect(time.tagName).toBe('TIME')
      expect(time.getAttribute('datetime')).toBe(
        new Date(snapshot.settledTurns[0].completedAtMs ?? NaN).toISOString()
      )
      expect(time.textContent).toMatch(/\d{1,2}:\d{2}/)
      expect(screen.queryByTitle('Request finished')).toBeNull()
      expect(screen.getByLabelText('Work history').textContent).toMatch(
        /^Worked for /
      )
      expect(time.parentElement?.className).toContain('justify-start')
      expect(
        screen.queryByRole('status', { name: 'Current activity' })
      ).toBeNull()
    }
  )

  it('discloses the configured account usage for subscription and API sources', () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    const notice = screen.getByRole('note', { name: 'Your AI account' })

    expect(notice.textContent).toContain(
      'AI uses your configured account. Subscription limits or API charges apply.'
    )
    expect(notice.textContent).toContain(
      'Asyra Design does not provide AI access.'
    )
    expect(harness.feature.execute).not.toHaveBeenCalled()
    expect(screen.queryByTestId('ai-agent-message')).toBeNull()
  })

  it('does not reproject conversation history while editing the next draft', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await screen.findByText('Local AI connected')
    act(() => {
      void harness.conversation.submit('Draw')
    })
    const project = harness.conversation.getActivity.mockClear()

    for (const value of ['N', 'Ne', 'Next']) {
      fireEvent.change(screen.getByLabelText('Message Agent'), {
        target: { value }
      })
    }

    expect(project).not.toHaveBeenCalled()
    await act(async () => {
      harness.pending.resolve({ status: 'executed', actionResults: [] })
    })
    expect(project).toHaveBeenCalled()
  })

  it('accepts one trimmed draft, stays non-modal, and exposes active cancellation', () => {
    const harness = createPanelHarness()
    const onClose = vi.fn()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={onClose}
      />
    )

    expect(screen.getByTestId('ai-agent-panel')).toBeTruthy()
    expect(screen.queryByTestId('ai-agent-message')).toBeNull()
    expect(screen.getByRole('button', { name: 'Add image' })).toBeTruthy()
    expect(screen.getByRole('complementary').getAttribute('aria-modal')).toBe(
      'false'
    )
    const input = screen.getByLabelText('Message Agent')

    expect(document.activeElement).toBe(input)
    const send = screen.getByRole('button', { name: 'Send' })

    expect((send as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(input, {
      target: {
        value: '  draw a cat face  '
      }
    })
    fireEvent.click(send)

    expect(harness.feature.execute).toHaveBeenCalledOnce()
    expect(harness.feature.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        intent: 'draw a cat face'
      })
    )
    expect((input as HTMLTextAreaElement).value).toBe('')
    expect((send as HTMLButtonElement).disabled).toBe(true)
    const cancelRequest = screen.getByRole('button', {
      name: 'Cancel request'
    })

    expect(
      cancelRequest.getAttribute(AI_DOCUMENT_INTERACTION_TARGET_ATTRIBUTE)
    ).toBe(AiDocumentInteractionTargets.AGENT_CANCEL)

    fireEvent.click(screen.getByRole('button', { name: 'Close Agent panel' }))
    expect(harness.feature.cancel).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('keeps the same user message node on the right from submission through settlement', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: { value: 'Draw a 240px logo' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    const userMessage = screen.getByLabelText('Your message')

    expect(userMessage.textContent).toBe('Draw a 240px logo')
    expect(userMessage.className).toContain('self-end')
    expect(screen.getByLabelText('Agent response').textContent).not.toContain(
      'Draw a 240px logo'
    )
    await act(async () => {
      harness.pending.resolve({ status: 'executed', actionResults: [] })
      await harness.pending.promise
    })
    expect(screen.getByLabelText('Your message')).toBe(userMessage)
  })

  it('offers a safe retry without restoring the request into the composer', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: { value: 'Replace the previous drawing using this image' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await act(async () => {
      harness.pending.resolve({
        status: 'failed',
        stage: 'provider',
        code: 'AI_PROVIDER_TIMEOUT'
      })
      await harness.pending.promise
    })
    expect(
      screen.getByLabelText('Completed at').getAttribute('datetime')
    ).toBeTruthy()
    expect(screen.getByText(/timed out/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit request' })).toBeNull()
    expect(
      (screen.getByLabelText('Message Agent') as HTMLTextAreaElement).value
    ).toBe('')
  })

  it('does not submit whitespace or queue a second active turn', () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    const input = screen.getByLabelText('Message Agent')
    const send = screen.getByRole('button', { name: 'Send' })

    fireEvent.change(input, { target: { value: '   ' } })
    expect((send as HTMLButtonElement).disabled).toBe(true)
    fireEvent.submit(screen.getByRole('form'))
    expect(harness.feature.execute).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'first' } })
    fireEvent.click(send)
    fireEvent.change(input, { target: { value: 'second' } })
    expect((send as HTMLButtonElement).disabled).toBe(true)
    expect(harness.feature.execute).toHaveBeenCalledOnce()
  })

  it('keeps clarification activity as a separate retained segment after answering', async () => {
    const harness = createPanelHarness()

    harness.feature.execute = vi
      .fn()
      .mockImplementationOnce(async (request: AiConversationFeatureRequest) => {
        request.progressObserver({
          attempt: 1,
          phase: 'context',
          summary: 'Reviewing the drawing'
        })

        return {
          status: 'executed',
          actionResults: [
            {
              actionName: 'request_clarification',
              result: {
                action: 'request_clarification',
                status: 'no-change',
                clarification: { kind: 'question', question: 'Which scale?' }
              }
            }
          ]
        }
      })
      .mockImplementationOnce((request: AiConversationFeatureRequest) => {
        request.progressObserver({
          attempt: 1,
          phase: 'provider',
          summary: 'Planning the drawing'
        })

        return harness.pending.promise
      })
    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      await harness.conversation.submit('Draw a tower')
    })
    const first = screen.getByTestId('ai-agent-message')
    const originalActivity = within(first).getByRole('list', {
      name: 'Operational progress',
      hidden: true
    })

    openHistory(originalActivity)
    expect(originalActivity.textContent).toContain('Reviewing the drawing')
    expect(originalActivity.textContent).not.toContain('Finished')
    const question = within(first).getByText('Which scale?')

    expect(
      originalActivity.compareDocumentPosition(question) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(screen.queryByLabelText('Completed at')).toBeNull()

    const originalRows = [...originalActivity.children]

    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: { value: 'One cm per pixel' }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })
    expect(
      screen.getAllByRole('list', {
        name: 'Operational progress',
        hidden: true
      })
    ).toHaveLength(2)
    expect(
      within(first).getByRole('list', {
        name: 'Operational progress',
        hidden: true
      })
    ).toBe(originalActivity)
    expect([...originalActivity.children]).toEqual(originalRows)
    expect(originalActivity.closest('details')?.open).toBe(true)
    await act(async () => {
      harness.pending.resolve({ status: 'executed', actionResults: [] })
    })
    expect(
      screen.getAllByRole('list', {
        name: 'Operational progress',
        hidden: true
      })
    ).toHaveLength(2)
  })

  it('keeps failed continuation context in history without duplicating composer attachments', async () => {
    const harness = createPanelHarness()
    const attachment = {
      dataUrl: 'data:image/png;base64,YQ==',
      mediaType: 'image/png' as const,
      name: 'reference.png',
      size: 1
    }

    harness.feature.execute = vi
      .fn()
      .mockResolvedValueOnce({
        status: 'executed',
        actionResults: [
          {
            actionName: 'request_clarification',
            result: {
              action: 'request_clarification',
              status: 'no-change',
              clarification: { kind: 'question', question: 'Keep the size?' }
            }
          }
        ]
      })
      .mockResolvedValue({
        status: 'failed',
        stage: 'provider',
        code: 'AI_PROVIDER_TIMEOUT'
      })
    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      await harness.conversation.submit({
        intent: 'Draw the reference at 240 by 240',
        attachments: [attachment]
      })
      await harness.conversation.submit('Yes')
    })
    expect(screen.queryByRole('button', { name: 'Edit request' })).toBeNull()
    expect(screen.getAllByRole('img')).toHaveLength(1)
    expect(
      (screen.getByLabelText('Message Agent') as HTMLTextAreaElement).value
    ).toBe('')
  })

  it('keeps mouse, touch, and keyboard cancellation inside the Agent control while the document is locked', () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: { value: 'draw progressively' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    const cancelRequest = screen.getByRole('button', {
      name: 'Cancel request'
    })
    const escapedDocumentInteraction = vi.fn()
    const eventTypes = [
      'click',
      'keydown',
      'keyup',
      'mousedown',
      'mouseup',
      'pointerdown',
      'pointerup',
      'touchend',
      'touchstart'
    ] as const

    for (const eventType of eventTypes) {
      window.addEventListener(eventType, escapedDocumentInteraction)
    }

    const release = documentInteractionLock.acquire()

    try {
      fireEvent.keyDown(cancelRequest, { code: 'Enter', key: 'Enter' })
      fireEvent.keyUp(cancelRequest, { code: 'Enter', key: 'Enter' })
      fireEvent.mouseDown(cancelRequest)
      fireEvent.mouseUp(cancelRequest)
      fireEvent.pointerDown(cancelRequest)
      fireEvent.pointerUp(cancelRequest)
      fireEvent.touchStart(cancelRequest)
      fireEvent.touchEnd(cancelRequest)
      fireEvent.click(cancelRequest)
    } finally {
      release()
      for (const eventType of eventTypes) {
        window.removeEventListener(eventType, escapedDocumentInteraction)
      }
    }

    expect(escapedDocumentInteraction).not.toHaveBeenCalled()
    expect(harness.feature.cancel).toHaveBeenCalledOnce()
    expect(harness.feature.cancel).toHaveBeenCalledWith('user-cancelled')
  })

  it('keeps typing, editing shortcuts and IME keys inside the composer without preventing native editing', () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    const input = screen.getByLabelText('Message Agent')
    const shortcut = vi.fn()

    window.addEventListener('keydown', shortcut)
    window.addEventListener('keyup', shortcut)
    try {
      for (const key of [
        'r',
        'o',
        'v',
        'p',
        'Backspace',
        'Delete',
        ' ',
        'Escape',
        'Enter',
        'z'
      ]) {
        for (const type of ['keydown', 'keyup']) {
          const event = new KeyboardEvent(type, {
            key,
            bubbles: true,
            cancelable: true,
            metaKey: key === 'z',
            isComposing: key === 'Enter'
          })

          fireEvent(input, event)
          expect(event.defaultPrevented).toBe(false)
        }
      }

      expect(shortcut).not.toHaveBeenCalled()
      fireEvent.keyDown(document.body, { key: 'r' })
      expect(shortcut).toHaveBeenCalledOnce()
    } finally {
      window.removeEventListener('keydown', shortcut)
      window.removeEventListener('keyup', shortcut)
    }
  })

  it('adds the same removable image draft through file selection and drag-and-drop, then preserves it in the submitted turn', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    const selectedImage = new File(['png-image'], 'selected-tabby.png', {
      type: 'image/png'
    })

    fireEvent.change(screen.getByLabelText('Choose images'), {
      target: {
        files: [selectedImage]
      }
    })

    expect(
      await screen.findByRole('img', { name: 'selected-tabby.png' })
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove selected-tabby.png' })
    )
    expect(screen.queryByRole('img', { name: 'selected-tabby.png' })).toBeNull()

    const droppedImage = new File(['jpeg-image'], 'dropped-tabby.jpg', {
      type: 'image/jpeg'
    })

    fireEvent.drop(screen.getByTestId('agent-image-drop-target'), {
      dataTransfer: {
        files: [droppedImage]
      }
    })
    expect(
      await screen.findByRole('img', { name: 'dropped-tabby.jpg' })
    ).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: {
        value: 'draw from this image'
      }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(harness.feature.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          intent: 'draw from this image',
          metadata: expect.objectContaining({
            imageAttachments: [
              expect.objectContaining({
                dataUrl: expect.stringMatching(
                  /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/
                ),
                mediaType: 'image/jpeg',
                name: 'dropped-tabby.jpg',
                size: droppedImage.size
              })
            ]
          })
        })
      )
    })
    expect(screen.getByRole('img', { name: 'dropped-tabby.jpg' })).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Add image' }) as HTMLButtonElement)
        .disabled
    ).toBe(true)

    await act(async () => {
      harness.pending.resolve({
        actionResults: [],
        status: 'executed'
      })
      await harness.pending.promise
    })
    expect(screen.getByRole('img', { name: 'dropped-tabby.jpg' })).toBeTruthy()
  })

  it('rejects unsupported image drafts with a concise error and no Feature request', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    fireEvent.change(screen.getByLabelText('Choose images'), {
      target: {
        files: [
          new File(['not-an-image'], 'notes.txt', {
            type: 'text/plain'
          })
        ]
      }
    })

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Choose PNG, JPEG, or WebP images.'
    )
    expect(harness.feature.execute).not.toHaveBeenCalled()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('contains browser image read failure in the editable draft', async () => {
    const originalReadAsDataUrl = FileReader.prototype.readAsDataURL

    FileReader.prototype.readAsDataURL = vi.fn(function (
      this: FileReader
    ): void {
      this.dispatchEvent(new Event('error'))
    })
    try {
      const harness = createPanelHarness()

      render(
        <AiConversationPanel
          confirmation={harness.confirmation}
          conversation={harness.conversation}
          drafts={harness.drafts}
          onClose={vi.fn()}
        />
      )
      fireEvent.change(screen.getByLabelText('Choose images'), {
        target: {
          files: [
            new File(['broken-image'], 'broken.webp', {
              type: 'image/webp'
            })
          ]
        }
      })

      expect((await screen.findByRole('alert')).textContent).toBe(
        'Could not read one or more images. Try adding them again.'
      )
      expect(harness.feature.execute).not.toHaveBeenCalled()
      expect(screen.queryByRole('img')).toBeNull()
    } finally {
      FileReader.prototype.readAsDataURL = originalReadAsDataUrl
    }
  })

  it.each([
    ['Approve', true],
    ['Decline', false]
  ] as const)(
    'renders a concise confirmation and routes %s to the broker',
    async (decision, expected) => {
      const harness = createPanelHarness()

      render(
        <AiConversationPanel
          confirmation={harness.confirmation}
          conversation={harness.conversation}
          drafts={harness.drafts}
          onClose={vi.fn()}
        />
      )
      harness.confirmation.beginTurn('panel-conversation:turn:1')
      let settlement: Promise<boolean> | undefined

      await act(async () => {
        settlement = harness.confirmation.requestConfirmation(
          {
            actions: [
              {
                summary: {
                  affectedCount: 1
                },
                id: 'remove-1',
                name: 'remove_ai_composition',
                permission: 'confirm'
              }
            ],
            batchId: 'remove-batch'
          },
          {
            signal: new AbortController().signal
          }
        )
      })

      expect(screen.getByText('Delete 1 existing composition.')).toBeTruthy()
      expect(screen.getByText('Destructive')).toBeTruthy()
      expect(screen.getByText('Undoable')).toBeTruthy()
      expect(screen.queryByText(/secret-group-id/)).toBeNull()
      expect(JSON.stringify(harness.confirmation.getSnapshot())).not.toMatch(
        /arguments|compositionId/
      )
      fireEvent.click(screen.getByRole('button', { name: decision }))

      await expect(settlement).resolves.toBe(expected)
    }
  )

  it('projects ordered settled progress and a safe result without raw action evidence', async () => {
    let now = 2_000
    const confirmation = createAiConfirmationBroker()
    const conversation = createAiConversationController({
      confirmation,

      createConversationId: () => 'panel-progress',

      feature: {
        cancel: vi.fn(() => false),
        execute: vi.fn(async (request) => {
          request.progressObserver({
            attempt: 1,
            phase: 'context',
            summary: 'Understanding the request'
          })
          request.progressObserver({
            actionCount: 1,
            attempt: 1,
            phase: 'execution',
            activity: { kind: 'work', callId: 'tail', sequence: 1 },
            summary: 'Reshaping the tail'
          })
          now = 3_250

          return {
            actionResults: [
              {
                actionId: 'secret-action-id',
                actionName: 'insert_vector_composition',
                result: {
                  appliedElementIds: ['secret-canonical-id'],
                  skipped: [],
                  status: 'complete'
                }
              }
            ],
            status: 'executed'
          }
        })
      },
      getElementType: vi.fn(),

      now: () => now
    })

    render(
      <AiConversationPanel
        drafts={createDraftOwner()}
        confirmation={confirmation}
        conversation={conversation}
        onClose={vi.fn()}
      />
    )

    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: {
        value: 'draw a cat face'
      }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText('Updated 1 editable element.')).toBeTruthy()
    const settledMessage = screen.getByTestId('ai-agent-message')

    expect(settledMessage.tagName).toBe('ARTICLE')
    expect(settledMessage.getAttribute('data-outcome')).toBe('success')
    expect(screen.getByText('draw a cat face', { selector: 'p' })).toBeTruthy()
    openHistory(screen.getByLabelText('Work history'))
    expect(screen.getByText('Reviewing the drawing')).toBeTruthy()
    expect(screen.getByText('Reshaping the tail')).toBeTruthy()
    expect(screen.queryByText('Applying changes')).toBeNull()
    expect(screen.queryByText('1.3s')).toBeNull()
    expect(screen.queryByText('You')).toBeNull()
    expect(screen.queryByText(/secret-action-id/)).toBeNull()
    expect(screen.queryByText(/secret-canonical-id/)).toBeNull()
  })

  it('projects App-owned balanced and maximum detail cards for the exact no-change clarification', async () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: {
        value: 'draw from this image'
      }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await act(async () => {
      harness.pending.resolve({
        actionResults: [
          {
            actionId: 'provider-choice-action-id',
            actionName: 'request_drawing_detail_choice',
            result: {
              action: 'request_drawing_detail_choice',
              clarification: {
                kind: 'drawing-detail',
                optionIds: ['balanced', 'maximum']
              },
              status: 'no-change'
            }
          }
        ],
        providerBody: 'provider-choice-copy',
        status: 'executed'
      })
      await harness.pending.promise
    })

    expect(
      await screen.findByText('Choose a drawing detail level.')
    ).toBeTruthy()
    expect(screen.queryByRole('status', { name: 'Request status' })).toBeNull()
    expect(screen.getByText('Balanced detail')).toBeTruthy()
    expect(screen.queryByText('7,111 editable elements')).toBeNull()
    expect(screen.queryByText('At least 115,000 points')).toBeNull()
    expect(screen.getByText('Maximum detail')).toBeTruthy()
    expect(screen.queryByText('27,471 editable elements')).toBeNull()
    expect(screen.queryByText('295,794 points')).toBeNull()
    expect(
      screen.getByText(
        'May temporarily use much more memory and reduce app responsiveness.'
      )
    ).toBeTruthy()
    expect(screen.queryByText(/provider-choice/)).toBeNull()
    expect(screen.queryByText('You')).toBeNull()
  })

  it.each(
    [
      ['Balanced detail', 'draw this image with balanced detail'],
      ['Maximum detail', 'draw this image with maximum detail']
    ].flatMap(
      ([label, expectedIntent]) =>
        [
          [label, expectedIntent, true],
          [label, expectedIntent, false]
        ] as const
    )
  )(
    'submits the %s choice with original context (attachment: %s) - case %#',
    async (label, expectedIntent, withAttachment) => {
      const referenceAttachment = Object.freeze({
        dataUrl: 'data:image/png;base64,cmV0YWluZWQtcmVmZXJlbmNl',
        mediaType: 'image/png' as const,
        name: 'retained-reference.png',
        size: 18
      })
      const feature = {
        cancel: vi.fn(() => false),
        execute: vi
          .fn()
          .mockResolvedValueOnce({
            actionResults: [
              {
                actionId: 'choice-action',
                actionName: 'request_drawing_detail_choice',
                result: {
                  action: 'request_drawing_detail_choice',
                  clarification: {
                    kind: 'drawing-detail',
                    optionIds: ['balanced', 'maximum']
                  },
                  status: 'no-change'
                }
              }
            ],
            status: 'executed'
          })
          .mockResolvedValueOnce({
            actionResults: [],
            status: 'executed'
          })
      }
      const confirmation = createAiConfirmationBroker()
      const conversation = createAiConversationController({
        confirmation,

        createConversationId: () => `panel-${label}`,

        feature,
        getElementType: vi.fn()
      })

      render(
        <AiConversationPanel
          drafts={createDraftOwner()}
          confirmation={confirmation}
          conversation={conversation}
          onClose={vi.fn()}
        />
      )

      await act(async () => {
        await conversation.submit({
          attachments: withAttachment ? [referenceAttachment] : [],
          intent: 'draw from this image'
        })
      })

      const choice = screen.getByRole('button', {
        name: `Choose ${label}`
      })

      fireEvent.click(choice)

      await waitFor(() => {
        expect(feature.execute).toHaveBeenCalledTimes(2)
      })
      expect(feature.execute.mock.calls[1][0]).toMatchObject({
        intent: expectedIntent,
        metadata: {
          replyTo: {
            intent: 'draw from this image',
            turnId: expect.any(String)
          },
          ...(withAttachment ? { imageAttachments: [referenceAttachment] } : {})
        }
      })
      expect(
        screen.queryByRole('button', { name: `Choose ${label}` })
      ).toBeNull()
      expect(feature.execute).toHaveBeenCalledTimes(2)
      expect(screen.queryAllByRole('img')).toHaveLength(withAttachment ? 1 : 0)
    }
  )
})

it('keeps the final failure explanation after expanded activity, where the reader finishes', async () => {
  const harness = createPanelHarness()
  const request = harness.conversation.submit('Revise drawing')

  ;(
    harness.feature.execute.mock.calls as unknown as [
      [AiConversationFeatureRequest]
    ]
  )[0][0].progressObserver({
    attempt: 1,
    phase: 'execution',
    tool: 'replace_vector_composition',
    summary: 'Replacing the drawing'
  })
  harness.pending.resolve({
    status: 'failed',
    stage: 'execution',
    transaction: { status: 'committed' },
    failedAction: 'replace_vector_composition'
  })
  await request
  render(
    <AiConversationPanel
      confirmation={harness.confirmation}
      conversation={harness.conversation}
      drafts={harness.drafts}
      onClose={vi.fn()}
    />
  )
  const activity = screen.getByRole('list', {
    name: 'Operational progress',
    hidden: true
  })
  const result = screen.getByText(
    /Replacing the drawing could not be completed/
  )

  expect(
    activity.compareDocumentPosition(result) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  cleanup()
})

it('exposes only the admitted settled report with request and turn identity for capture', async () => {
  const fixture =
    await import('../../../server/__tests__/fixtures/recorded-101/report-capture-20261023.json')
  const harness = createPanelHarness()

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ state: 'ready' })))
  )
  try {
    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      void harness.conversation.submit('Draw a composition')
    })
    expect(
      screen
        .getByTestId('ai-agent-message')
        .getAttribute('data-evaluation-report')
    ).toBeNull()
    const action = fixture.batch.actions[0]

    await act(async () => {
      harness.pending.resolve({
        status: 'executed',
        batchId: fixture.batch.batchId,
        recordingId: fixture.provenance.sourceRequestId,
        transaction: { status: 'committed' },
        preview: {
          batchId: fixture.batch.batchId,
          explanation: 'Evaluation self-report - not artwork acceptance',
          actions: [{ id: action.id, name: action.name }]
        },
        actionResults: [
          {
            actionId: 'earlier-write',
            actionName: 'apply_prepared_design',
            result: { status: 'complete' }
          },
          {
            actionId: action.id,
            actionName: action.name,
            result: {
              action: action.name,
              status: 'no-change',
              ...action.arguments
            }
          }
        ]
      })
    })
    const message = screen.getByTestId('ai-agent-message')

    expect(message.getAttribute('data-outcome')).toBe('partial')
    expect(
      JSON.parse(message.getAttribute('data-evaluation-report') ?? 'null')
    ).toEqual({
      attribution: 'model-self-report',
      sourceRequestId: fixture.provenance.sourceRequestId,
      text: action.arguments.message,
      turnId: 'panel-conversation:turn:1'
    })
    expect(message.textContent).toContain(action.arguments.message)
    expect(harness.feature.execute).toHaveBeenCalledTimes(1)
  } finally {
    cleanup()
    await harness.conversation.dispose()
    vi.unstubAllGlobals()
  }
})

it('keeps full common-prefix conversation titles in history tooltips across navigation', async () => {
  const { AiConversationNavigation } =
    await import('../ai-conversation-navigation')
  let index = 0
  const conversation = createAiConversationController({
    createConversationId: () => `title-${++index}`,

    feature: {
      cancel: () => false,

      execute: async () => ({
        status: 'executed',
        actionResults: [],
        context: {}
      })
    },

    getElementType: () => undefined
  })
  const prefix =
    'A detailed architectural request with multiple selected components. '.repeat(
      3
    )
  const firstTitle = prefix + 'First facade'
  const secondTitle = prefix + 'Second facade'

  await conversation.submit(firstTitle)
  const firstId = conversation.getSnapshot().conversationId

  conversation.newConversation()
  await conversation.submit(secondTitle)
  const secondId = conversation.getSnapshot().conversationId

  render(
    <AiConversationNavigation
      conversation={conversation}
      onNavigate={(id) => {
        if (id) {
          conversation.selectConversation(id)
        } else {
          conversation.newConversation()
        }
      }}
    />
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Toggle conversation history' })
  )
  expect(screen.getByTitle(firstTitle).textContent).toBe(firstTitle)
  expect(screen.getByTitle(secondTitle).textContent).toBe(secondTitle)
  fireEvent.click(screen.getByTitle(firstTitle))
  expect(conversation.getNavigationSnapshot()).toMatchObject({
    conversationId: firstId,
    title: firstTitle
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Toggle conversation history' })
  )
  expect(screen.getByTitle(secondTitle).getAttribute('class')).toContain(
    'truncate'
  )
  fireEvent.click(screen.getByTitle(secondTitle))
  expect(conversation.getNavigationSnapshot()).toMatchObject({
    conversationId: secondId,
    title: secondTitle
  })
  await conversation.dispose()
})

describe('document-owned composer and bounded message projections', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ state: 'ready' })))
    )
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('retains an unsent draft and read image when the panel remounts', async () => {
    const harness = createPanelHarness()

    const panel = () => (
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )

    const first = render(panel())

    fireEvent.change(screen.getByLabelText('Message Agent'), {
      target: { value: 'Keep this unsent idea.' }
    })
    fireEvent.change(screen.getByLabelText('Choose images'), {
      target: { files: [new File(['a'], 'draft.png', { type: 'image/png' })] }
    })
    await screen.findByAltText('draft.png')
    first.unmount()
    render(panel())
    expect(screen.getByLabelText('Message Agent')).toHaveProperty(
      'value',
      'Keep this unsent idea.'
    )
    expect(screen.getByAltText('draft.png')).toBeTruthy()
    expect(harness.feature.execute).not.toHaveBeenCalled()
    await harness.conversation.dispose()
  })

  it('closes history with Escape while focus remains on its toggle', () => {
    const harness = createPanelHarness()

    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    const toggle = screen.getByRole('button', {
      name: 'Toggle conversation history'
    })

    fireEvent.click(toggle)
    fireEvent.keyDown(toggle, { key: 'Escape' })
    expect(
      screen.queryByRole('region', { name: 'Conversation history' })
    ).toBeNull()
    expect(document.activeElement).toBe(toggle)
    expect(harness.feature.execute).not.toHaveBeenCalled()
  })

  it('does not revisit settled activity when the active turn receives progress', async () => {
    const harness = createPanelHarness()

    harness.feature.execute.mockResolvedValue({
      status: 'executed',
      actionResults: []
    })
    for (let index = 0; index < 30; index++) {
      await harness.conversation.submit(`Advice ${index}`)
    }

    harness.feature.execute.mockImplementation(() => harness.pending.promise)
    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      void harness.conversation.submit('Current request')
    })
    const activeId = harness.conversation.getSnapshot().activeTurn?.turnId
    const request = harness.feature.execute.mock.calls.at(-1)?.[0]

    harness.conversation.getActivity.mockClear()
    await act(async () => {
      request?.progressObserver({
        phase: 'provider',
        attempt: 1,
        summary: 'Requesting actions'
      })
    })
    expect(
      harness.conversation.getActivity.mock.calls.map(([id]) => id)
    ).toEqual([activeId])
    expect(screen.getAllByTestId('ai-agent-message')).toHaveLength(31)
    await act(async () => {
      harness.pending.resolve({ status: 'executed', actionResults: [] })
    })
    expect(screen.queryByLabelText('Current activity')).toBeNull()
    await harness.conversation.dispose()
  })
})

it('renders authored advice and a separate storage notice without reporting the advice as saving text', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ state: 'ready' })))
  )
  const harness = createPanelHarness()

  try {
    render(
      <AiConversationPanel
        confirmation={harness.confirmation}
        conversation={harness.conversation}
        drafts={harness.drafts}
        onClose={vi.fn()}
      />
    )
    await act(async () => {
      void harness.conversation.submit('Suggest a palette.')
    })
    await act(async () => {
      harness.pending.resolve({
        status: 'executed',
        actionResults: [
          {
            actionName: 'report_outcome',
            result: {
              action: 'report_outcome',
              status: 'partial',
              outcome: 'completed',
              message: 'Use warm accents.',
              persistence: { status: 'unavailable', message: 'Offline' }
            }
          }
        ]
      })
    })
    expect(screen.getByTestId('ai-agent-result').textContent).toBe(
      'Use warm accents.'
    )
    expect(
      screen.getByRole('note', { name: 'Document storage' }).textContent
    ).toContain('Saving could not be confirmed.')
    expect(screen.queryByText('Try again')).toBeNull()
  } finally {
    cleanup()
    await harness.conversation.dispose()
    vi.unstubAllGlobals()
  }
})

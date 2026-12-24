import { expect, it, vi } from 'vitest'
import { InputSystemEvents } from '@asyra/preset'
import { MouseButton, SessionCancelPolicies } from '@asyra/utils'
import { canvasGesture } from '../canvas-gesture.js'

function fixture() {
  const defineFeature = vi.fn()
  const operation = {
    beginGesture: vi.fn(() => ({})),
    updateGesture: vi.fn(),
    commitGesture: vi.fn(),
    cancelGesture: vi.fn()
  }
  const ports = {
    tool: vi.fn(() => 'select'),
    moveTarget: vi.fn(() => ({ id: 'member', selected: ['member'] })),
    hover: vi.fn(),
    select: vi.fn(),
    pick: vi.fn(),
    marquee: vi.fn(() => ['hit']),

    rect: () => ({ left: 0, top: 0 }),

    commitArea: vi.fn(),
    endNavigation: vi.fn()
  }

  canvasGesture({ defineFeature }, operation as never, ports as never)
  const definitions = defineFeature.mock.calls

  const at = (x: number, button = MouseButton.LEFT) => ({
    detail: {
      canvas: {
        point: { x, y: 9 },
        button,
        modifiers: { ctrl: false, meta: false, shift: false }
      }
    }
  })

  function begin() {
    for (const [, , feature] of [...definitions].sort(
      (a, b) => b[2].priority - a[2].priority
    )) {
      const state = feature.session.onStart(at(0))

      if (state) {
        return { session: feature.session, state }
      }
    }

    throw new Error('Missing move feature')
  }

  return { definitions, at, begin, operation, ports }
}

it('registers five distinct exclusive owners on the same input session with commit-current interruption', () => {
  const { definitions } = fixture()

  expect(new Set(definitions.map(([name]) => name)).size).toBe(5)
  for (const [, event, feature] of definitions) {
    expect(event).toBe(InputSystemEvents.INPUT_DRAG)
    expect(feature.exclusive).toBe(true)
    expect(feature.cancelPolicy ?? SessionCancelPolicies.COMMIT_CURRENT).toBe(
      SessionCancelPolicies.COMMIT_CURRENT
    )
  }
})
it('commits a final unsampled point directly and never replays the held preview', () => {
  const { at, begin, operation } = fixture()
  const { session, state } = begin()

  session.onUpdate(at(8), state)
  session.onEnd(at(10), state)
  expect(operation.updateGesture).toHaveBeenCalledTimes(1)
  expect(operation.commitGesture).toHaveBeenCalledWith(expect.anything(), {
    x: 10,
    y: 9
  })
})
it('interruption before admission cannot synthesize a click and a failed end restores the presentation', () => {
  const { at, begin, operation, ports } = fixture()
  const first = begin()

  first.session.onEnd({ detail: { cancelled: true } }, first.state)
  expect(ports.select).not.toHaveBeenCalled()
  const { session, state } = begin()

  session.onUpdate(at(10), state)
  operation.commitGesture.mockImplementationOnce(() => {
    throw new Error('invalid target')
  })
  expect(() => session.onEnd(at(10), state)).toThrow('invalid target')
  expect(operation.cancelGesture).toHaveBeenCalledTimes(1)
})

it('settles a release-only canvas drag from the original hit without a second pick', () => {
  const { at, begin, operation, ports } = fixture()
  const { session, state } = begin()

  session.onEnd(at(18), state)
  expect(operation.beginGesture).toHaveBeenCalledOnce()
  expect(operation.commitGesture).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    { x: 18, y: 9 }
  )
  expect(ports.pick).not.toHaveBeenCalled()
  expect(ports.select).not.toHaveBeenCalled()
})

it('commits only the most recent live marquee result without a release query', () => {
  const { at, begin, ports } = fixture()

  ports.moveTarget.mockReturnValue(null as never)
  const { session, state } = begin()

  session.onUpdate(at(8), state)
  expect(ports.marquee).toHaveBeenCalledWith(
    { start: { x: 0, y: 9 }, end: { x: 8, y: 9 } },
    false
  )
  expect(ports.commitArea).not.toHaveBeenCalled()
  session.onEnd(at(12), state)
  expect(ports.commitArea).toHaveBeenCalledExactlyOnceWith(['hit'], false)
  expect(ports.marquee).toHaveBeenCalledTimes(2)
  expect(ports.marquee).toHaveBeenLastCalledWith(null)
  expect(ports.pick).not.toHaveBeenCalled()
  const again = begin()

  again.session.onUpdate(at(15), again.state)
  again.session.onCancel(at(16), again.state)
  expect(ports.commitArea).toHaveBeenCalledOnce()
})

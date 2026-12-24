// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  EventTypes,
  renderPointerHover,
  subscribeToEndTransaction,
  subscribeToEventBatches
} from '@asyra/reactive-events'
import {
  InputType,
  MouseButton,
  type RawInputEvent,
  type SystemContextSnapshotWithDetail as Snapshot
} from '@asyra/utils'
import {
  beginFeatureSystemRuntime,
  defineFeature,
  disposeFeatureSystem,
  getFeatureRegistry,
  getSessionManager,
  interactionQueue,
  setCorePackages
} from '../src'

const listeners = new Map<
  string,
  (raw: RawInputEvent) => void | Promise<void>
>()
let live: Snapshot
const full = vi.fn(
  (exclude?: ReadonlySet<string>) =>
    Object.fromEntries(
      Object.entries(live).filter(([key]) => !exclude?.has(key))
    ) as Snapshot
)
const property = vi.fn((key: string) => live[key])
const seen: Snapshot[] = []

function sample(x: number, down = true, dragging = false, shift = false) {
  live.mousePosition = { x, y: 9 }
  live.mouseDown = down
  live.mouseDragging = dragging
  live.mouseDelta = { x: x - 10, y: 0 }
  live.keyShift = shift
}

function raw(): RawInputEvent {
  return {
    type: InputType.POINTER,
    keys: ['leftMouseDown'],
    modifiers: { shift: live.keyShift, meta: false, alt: false, ctrl: false },
    pointer: {
      button: MouseButton.LEFT,
      clientX: live.mousePosition.x + 40,
      clientY: 29,
      deltaX: 0,
      deltaY: 0,
      deltaZ: 0,
      clickCount: 1
    }
  }
}

function emit(name: string, event = raw()) {
  const handler = listeners.get(name)

  if (!handler) {
    throw Error('Missing input ' + name)
  }

  return handler(event)
}

function record(s: Snapshot) {
  seen.push(s)

  return {}
}

beforeEach(() => {
  vi.clearAllMocks()
  seen.length = 0
  live = {
    primaryTool: 'rect',
    selectedElementIds: ['before'],
    mouseDragStart: { x: 10, y: 9 },
    mouseButton: MouseButton.LEFT,
    keyAlt: false,
    keyMeta: false,
    keyCtrl: false
  } as Snapshot
  sample(10)
  const systemContext = {
    getSystemContextSnapshot: full,

    getManagedProperty: <T>(key: string) => property(key) as T | undefined
  }

  setCorePackages({
    inputSystem: {
      on: (name, fn) => listeners.set(name, fn),

      off: (name) => listeners.delete(name)
    },
    systemContext
  })
})
afterEach(async () => {
  await disposeFeatureSystem(full)
  beginFeatureSystemRuntime()
  expect(listeners.size).toBe(0)
})

it('preserves each mapped drag sample with one execution snapshot shared by all participants', async () => {
  defineFeature('command', 'drag.start', {
    priority: 10,
    exclusive: false,
    execution: record
  })
  defineFeature('move', 'drag', {
    session: {
      onStart: record,

      onUpdate: (s) => {
        record(s)
      },

      onEnd: (s) => {
        record(s)
      }
    }
  })
  sample(10, true, false, true)
  const start = emit('drag.start')

  sample(45, true, true, true)
  const update = emit('drag.update')

  sample(75, false)
  const end = emit('drag.end')

  live.mousePosition.x = 900
  live.mouseDragStart = { x: 900, y: 4 }
  live.primaryTool = 'select'
  live.selectedElementIds = ['after']
  expect(full).not.toHaveBeenCalled()
  await Promise.all([start, update, end])
  expect(
    seen.map((s) => [
      s.mouseDragStart?.x,
      s.mousePosition.x,
      s.mouseDelta.x,
      s.mouseDown,
      s.mouseDragging,
      s.keyShift
    ])
  ).toEqual([
    [10, 10, 0, true, false, true],
    [10, 10, 0, true, false, true],
    [10, 45, 35, true, true, true],
    [10, 75, 65, false, false, false]
  ])
  expect(seen[0]).toBe(seen[1])
  expect(
    seen.every(
      (s) => s.primaryTool === 'select' && s.selectedElementIds[0] === 'after'
    )
  ).toBe(true)
  expect(full).toHaveBeenCalledTimes(3)
  for (const [excluded] of full.mock.calls) {
    expect(excluded).toEqual(new Set(property.mock.calls.map(([key]) => key)))
  }

  expect(property.mock.calls.length).toBeLessThanOrEqual(30)
  expect(
    property.mock.calls.some(
      ([key]) => key === 'selectedElementIds' || key === 'primaryTool'
    )
  ).toBe(false)
})

it('preserves wheel deltas and event-local pinch modifiers while reading current viewport state', async () => {
  live.zoom = 1

  const wheel = (x: number, y: number, ctrl: boolean) => {
    sample(x, false)
    live.mouseDelta = { x: 0, y }
    live.keyCtrl = ctrl
    const event = raw()

    event.type = InputType.WHEEL
    event.pointer.deltaY = y
    event.modifiers.ctrl = ctrl

    return emit('wheel', event)
  }

  defineFeature('wheel', 'wheel', {
    execution: (s) => {
      live.zoom = 2

      return record(s)
    }
  })
  await Promise.all([wheel(12, 17, false), wheel(59, -5, true)])
  expect(
    seen.map((s) => [s.mousePosition.x, s.mouseDelta.y, s.keyCtrl, s.zoom])
  ).toEqual([
    [12, 17, false, 1],
    [59, -5, true, 2]
  ])
  expect(full).toHaveBeenCalledTimes(2)
})

it('keeps event data separate from live properties and detaches nested command intent', async () => {
  defineFeature('keyboard', 'key', { execution: record })
  const event = raw()
  const target = new EventTarget()

  event.type = InputType.KEYBOARD
  event.keyboard = {
    changedKey: 'z',
    phase: 'down',
    target,
    repeat: false,
    isComposing: false
  }
  const intent = { direction: 'undo', choices: [{ index: 2 }] }

  event.detail = { intent, primaryTool: 'pen', systemPermissions: ['ignored'] }
  event.keys = ['z']
  const pending = emit('key', event)

  event.keyboard.phase = 'up'
  event.modifiers.shift = true
  event.pointer.clickCount = 2
  event.keys.push('x')
  intent.direction = 'redo'
  intent.choices[0].index = 9
  live.systemPermissions = { current: true } as Snapshot['systemPermissions']
  await pending
  expect(seen[0].detail?.intent).toEqual({
    direction: 'undo',
    choices: [{ index: 2 }]
  })
  expect(seen[0]).toMatchObject({
    primaryTool: 'rect',
    systemPermissions: { current: true },
    inputEvent: {
      keys: ['z'],
      modifiers: { shift: false },
      pointer: { clickCount: 1 },
      keyboard: { phase: 'down', changedKey: 'z', repeat: false }
    }
  })
  expect(seen[0].inputEvent?.keyboard?.target).toBe(target)
})

it.each(['queued', 'immediate', 'start'] as const)(
  'finishes with the last processed sample and reads fresh state for %s',
  async (mode) => {
    const pending = Promise.withResolvers<undefined>()
    const entered = Promise.withResolvers<undefined>()

    defineFeature('drag', 'drag', {
      session: {
        onStart: () => ({}),

        onUpdate: () => undefined,

        onEnd: async (s) => {
          record(s)
          entered.resolve(undefined)
          await pending.promise
          live.primaryTool = 'select'
          live.selectedElementIds = ['settled']
        }
      }
    })
    if (mode === 'start') {
      defineFeature('next', 'other', { session: { onStart: record } })
    } else {
      defineFeature('next', 'other', { executionMode: mode, execution: record })
    }

    await emit('drag.start')
    sample(45, true, true, true)
    await emit('drag.update', { ...raw(), detail: { sample: 'previous' } })
    sample(300, false)
    const name = mode === 'start' ? 'other.start' : 'other'
    const next = emit(name, { ...raw(), detail: { direction: 'undo' } })

    await entered.promise
    const before = full.mock.calls.length

    sample(500, false)
    pending.resolve(undefined)
    await next
    expect(seen[0]).toMatchObject({
      mousePosition: { x: 45 },
      keyShift: true,
      detail: { sample: 'previous', cancelled: true, cancelledBy: name }
    })
    expect(seen[0].detail).not.toHaveProperty('direction')
    expect(seen[1]).toMatchObject({
      mousePosition: { x: 300 },
      keyShift: false,
      primaryTool: 'select',
      selectedElementIds: ['settled'],
      detail: { direction: 'undo' }
    })
    expect(before).toBe(2)
    expect(full).toHaveBeenCalledTimes(3)
  }
)

it('uses the last completed input for rollback when the next update fails', async () => {
  defineFeature('drag', 'drag', {
    session: {
      onStart: () => ({}),

      onUpdate: (s) => {
        if (s.mousePosition.x === 77) {
          throw Error('failed update')
        }
      },

      onCancel: (s) => {
        record(s)

        return undefined
      }
    }
  })
  await emit('drag.start')
  sample(45, true, true)
  await emit('drag.update')
  sample(77, true, true)
  await expect(emit('drag.update')).rejects.toThrow('failed update')
  expect(seen[0]).toMatchObject({
    mousePosition: { x: 45 },
    detail: { cancelledBy: 'drag.onUpdate', cancelled: true }
  })
})

it.each(['update', 'end'])(
  'rolls back a failed %s snapshot using the last completed sample',
  async (phase) => {
    const closed = vi.fn()
    const subscription = subscribeToEndTransaction(closed)

    try {
      for (const reader of [property, full]) {
        // The event bus replays its last delivery on subscription.
        closed.mockClear()
        const failed = new Error('input unavailable')
        const session = defineFeature('sample', 'drag', {
          session: {
            onStart: () => ({}),

            onCancel: (s) => {
              record(s)

              return undefined
            }
          }
        })

        await emit('drag.start')
        sample(45, true, true)
        await emit('drag.update')
        sample(80, true, true)
        reader.mockImplementationOnce(() => {
          throw failed
        })
        await expect(emit('drag.' + phase)).rejects.toBe(failed)
        expect(seen.splice(0)).toMatchObject([
          { mousePosition: { x: 45 }, detail: { cancelled: true } }
        ])
        expect(closed).toHaveBeenCalledOnce()
        expect(closed.mock.calls[0][0].payload).toMatchObject({
          outcome: 'rollback',
          failure: { kind: 'handler-error', cause: failed }
        })
        expect(getSessionManager().getActiveSession('drag')).toBeUndefined()
        expect(session.dispose()).toBe(true)
      }
    } finally {
      subscription.unsubscribe()
    }
  }
)

it('ignores phases of a failed press without disturbing an unrelated session', async () => {
  const failed = new Error('press unavailable')
  const release = vi.fn()
  const manager = getSessionManager()

  defineFeature('other', 'other', { session: { onStart: () => ({}) } })
  defineFeature('move', 'drag', { session: { onStart: record } })
  defineFeature('release', 'drag.end', { execution: release })
  await emit('other.start')
  property.mockImplementationOnce(() => {
    throw failed
  })
  await expect(emit('drag.start')).rejects.toBe(failed)
  await emit('drag.end')
  expect(release).not.toHaveBeenCalled()
  expect(manager.getActiveSession('other')).toBeDefined()
  expect(seen).toHaveLength(0)
  await emit('other.end')
  await emit('drag.start')
  await emit('drag.end')
  expect(seen).toHaveLength(1)
  expect(release).not.toHaveBeenCalled()
})

it('settles a failed release sample behind the pending start that owns it', async () => {
  const started = Promise.withResolvers<undefined>()
  const accept = Promise.withResolvers<Record<string, unknown>>()
  const failed = new Error('release unavailable')
  const release = vi.fn(() => ({}))

  defineFeature('release', 'drag.end', { execution: release })
  defineFeature('pending', 'drag', {
    session: {
      onStart: () => {
        started.resolve(undefined)

        return accept.promise
      },

      onEnd: (s) => {
        record(s)
      }
    }
  })
  const start = emit('drag.start')

  await started.promise
  property.mockImplementationOnce(() => {
    throw failed
  })
  const end = emit('drag.end')

  accept.resolve({})
  await Promise.all([start, expect(end).rejects.toBe(failed)])
  expect(seen).toMatchObject([
    {
      mousePosition: { x: 10 },
      detail: { cancelled: true, cancelledBy: 'drag.end' }
    }
  ])
  expect(getSessionManager().getActiveSession('drag')).toBeUndefined()
  await emit('drag.end')
  expect(release).not.toHaveBeenCalled()
})

it('keeps explicit cancellation metadata without substituting the caller pointer', async () => {
  const manager = getSessionManager()

  defineFeature('drag', 'drag', {
    session: {
      onStart: () => ({}),

      onEnd: (s) => {
        record(s)
      }
    }
  })
  await manager.handleStart('drag', { ...live })
  sample(60, true, true)
  await manager.handleUpdate('drag', { ...live })
  sample(999, false)
  await manager.cancelActiveSessions({
    ...live,
    detail: { cancelledBy: 'escape', reason: 'explicit' }
  })
  expect(seen[0]).toMatchObject({
    mousePosition: { x: 60 },
    detail: { cancelledBy: 'escape', reason: 'explicit' }
  })
})

it('keeps a render hit with its input but reads the live tool only when delivered', async () => {
  const type = EventTypes.POINTER_HOVER
  const gate = Promise.withResolvers<undefined>()
  const receipt = Promise.withResolvers<undefined>()

  defineFeature('hover', type, { execution: record })
  const held = interactionQueue.run(() => gate.promise)
  const sub = subscribeToEventBatches((events) => {
    if (events.some((e) => e.type === type)) {
      receipt.resolve(undefined)
    }
  })

  try {
    renderPointerHover('hit')
    await receipt.promise
    sample(72, false)
    live.primaryTool = 'select'
    expect(full).not.toHaveBeenCalled()
  } finally {
    sub.unsubscribe()
    gate.resolve(undefined)
    await held
    await interactionQueue.run(() => undefined)
  }

  expect(seen[0]).toMatchObject({
    mousePosition: { x: 10 },
    primaryTool: 'select',
    payload: { elementId: 'hit' }
  })
  expect(seen[0].detail).toBe(seen[0].payload)
  expect(full).toHaveBeenCalledOnce()
  expect(full.mock.calls[0][0]).toEqual(
    new Set(property.mock.calls.map(([key]) => key))
  )
})

it('skips full state reads for disabled, invalidated and retired input', async () => {
  defineFeature('command', 'key', { execution: record })
  const registry = getFeatureRegistry()
  const pending = emit('key')

  registry.setInteractionEnabled('command', false)
  await pending
  property.mockClear()
  await emit('key')
  defineFeature('drag', 'drag', { session: { onStart: () => ({}) } })
  registry.setInteractionEnabled('drag', false)
  await emit('drag.start')
  expect(full).not.toHaveBeenCalled()
  expect(property).not.toHaveBeenCalled()
  registry.setInteractionEnabled('drag', true)
  await emit('drag.start')
  await emit('drag.end')
  property.mockClear()
  await emit('drag.update')
  expect(property).not.toHaveBeenCalled()
  expect(full).toHaveBeenCalledTimes(2)
})

it('keeps an absent drag origin absent when a later press changes the context', async () => {
  defineFeature('hover', 'hover', { execution: record })
  live.mouseDragStart = undefined
  const hover = emit('hover')

  live.mouseDragStart = { x: 99, y: 72 }
  await hover
  expect(seen[0].mouseDragStart).toBeUndefined()
})

it.each(['queued', 'immediate'] as const)(
  'does not materialize a %s command disabled during cleanup',
  async (executionMode) => {
    defineFeature('drag', 'drag', {
      session: {
        onStart: () => ({}),

        onEnd: () => {
          getFeatureRegistry().setInteractionEnabled('next', false)
        }
      }
    })
    defineFeature('next', 'other', { executionMode, execution: record })
    await emit('drag.start')
    await emit('other')
    expect(seen).toEqual([])
    expect(full).toHaveBeenCalledOnce()
  }
)

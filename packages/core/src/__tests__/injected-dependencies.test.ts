import {
  publishLocalComputedDataEvents,
  subscribeToSwitchInputSystemWatchedElement,
  renderPointerHover,
  renderPointerCaptureStart,
  EventTypes
} from '@asyra/reactive-events'
import { Factory } from '@asyra/factory'
import defaultInput, { InputSystem } from '@asyra/input-system'
import { PropsManager } from '@asyra/props-manager'
import { createRenderInteractionPointTarget, Render } from '@asyra/render'
import { SceneTree } from '@asyra/scene-tree'
import { SelectionManager } from '@asyra/selection'
import defaultContext, { SystemContext } from '@asyra/system-context'
import { InputType, PointerKey } from '@asyra/utils'
import { expect, it, vi } from 'vitest'
import { Core } from '../core.js'

function compose(systemContext: SystemContext = defaultContext) {
  const props = new PropsManager()
  const inputSystem = new InputSystem()
  const render = new Render()

  render.requestRender = vi.fn()
  const core = new Core({
    factory: new Factory(),
    sceneTree: new SceneTree(props),
    selection: new SelectionManager(),
    props,
    inputSystem,
    render,
    systemContext
  })

  return { core, inputSystem, render, systemContext }
}

it('keeps the same property key independent across injected contexts', () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())
  const key = 'test.injected.value'

  a.core.defineSystemProperty(key, 1)
  expect(b.core.hasSystemProperty(key)).toBe(false)
  expect(defaultContext.hasManagedProperty(key)).toBe(false)
  b.core.registerSystemProperty(key, 2)
  const observe = vi.fn()
  const observable = a.core.getSystemPropertyObservable(key)

  if (!observable) {
    throw new Error('Missing injected observable')
  }

  const subscription = observable.subscribe(observe)

  a.core.setSystemProperty(key, 3)
  expect(observe).toHaveBeenLastCalledWith(3)
  expect(a.systemContext.getManagedProperty(key)).toBe(3)
  expect(a.render.requestRender).toHaveBeenCalledTimes(1)
  expect(b.render.requestRender).not.toHaveBeenCalled()
  subscription.unsubscribe()
  expect(a.core.unregisterSystemProperty(key)).toBe(true)
  expect(b.core.getSystemProperty(key)).toBe(2)
})

it('mounts only the injected input owner and leaves the default untouched', () => {
  const a = compose()
  const b = compose()
  const canvas = document.createElement('canvas')
  const observed = vi.fn()
  const subscription = subscribeToSwitchInputSystemWatchedElement(observed)

  observed.mockClear()
  const original = defaultInput.switchWatchedElement

  defaultInput.switchWatchedElement = vi.fn()
  a.inputSystem.switchWatchedElement = vi.fn()
  b.inputSystem.switchWatchedElement = vi.fn()

  try {
    a.core.setupInputSystem(canvas)
    a.core.setupInputSystem()
    expect(observed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        payload: expect.objectContaining({ watchedElement: canvas })
      })
    )
    expect(a.inputSystem.switchWatchedElement).toHaveBeenCalledExactlyOnceWith(
      canvas,
      a.render.interactionOwner,
      undefined
    )
    expect(b.inputSystem.switchWatchedElement).not.toHaveBeenCalled()
    expect(defaultInput.switchWatchedElement).not.toHaveBeenCalled()
  } finally {
    subscription.unsubscribe()
    defaultInput.switchWatchedElement = original
  }
})

it('retargets pointer input without detaching a sibling canvas', () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())
  const first = document.createElement('canvas')
  const second = document.createElement('canvas')
  const replacement = document.createElement('canvas')
  const selectA = vi.fn()
  const selectB = vi.fn()

  const bind = (input: InputSystem, callback: () => void) => {
    input.registry.registerKeyCombinations({
      select: [
        {
          type: InputType.POINTER,
          keys: [PointerKey.LEFT_MOUSE_DOWN],
          callback
        }
      ]
    })
  }

  try {
    bind(a.inputSystem, selectA)
    bind(b.inputSystem, selectB)
    a.core.setupInputSystem(first)
    b.core.setupInputSystem(second)
    a.core.setupInputSystem(replacement)
    first.dispatchEvent(new MouseEvent('mousedown'))
    expect(selectA).not.toHaveBeenCalled()
    replacement.dispatchEvent(new MouseEvent('mousedown'))
    expect(selectA).toHaveBeenCalledTimes(1)
    expect(selectB).not.toHaveBeenCalled()
    a.inputSystem.dispose()
    second.dispatchEvent(new MouseEvent('mousedown'))
    expect(selectB).toHaveBeenCalledTimes(1)
  } finally {
    a.inputSystem.dispose()
    b.inputSystem.dispose()
  }
})

it('allows identical feature names with separate APIs and reset lifetimes', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())

  a.core.defineFeature('shared.name', undefined, { api: { read: () => 1 } })
  const registration = b.core.defineFeature('shared.name', undefined, {
    api: { read: () => 2 }
  })
  const read = b.core.getFeature('shared.name')

  await a.core.resetRuntime()
  expect(b.core.getFeature('shared.name')).toBe(read)
  expect(registration.api.read()).toBe(2)
  await b.core.resetRuntime()
})

it('keeps UI registrations, values and observers private through reset', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())

  a.core.defineUIProperty('same.ui', { defaultValue: 1 })
  b.core.defineUIProperty('same.ui', { defaultValue: 2 })
  const changed = vi.fn()
  const off = b.core.onUIPropertyChange('same.ui', changed)
  const next = await a.core.resetRuntime()

  next.defineUIProperty('same.ui', { defaultValue: 3 })
  b.core.setUIProperty('same.ui', 4)
  expect(changed).toHaveBeenLastCalledWith(4)
  expect(next.getUIProperty('same.ui')).toBe(3)
  off()
  await b.core.resetRuntime()
  await next.resetRuntime()
})

it('retiring a render only clears its own interaction targets', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())
  const target = createRenderInteractionPointTarget({
    id: 'handle',
    type: 'handle',
    center: { x: 1, y: 2 },
    radius: 3,
    zIndex: 1
  })

  a.render.registerInteractionTargets(target)
  b.render.registerInteractionTargets(target)
  await a.core.resetRuntime()
  expect(a.render.unregisterInteractionTarget('handle')).toBe(false)
  expect(b.render.unregisterInteractionTarget('handle')).toBe(true)
  await b.core.resetRuntime()
})

it('keeps simultaneous sessions active and aborts only the retired owner', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())

  const start = async ({
    core,
    inputSystem,
    systemContext,
    render
  }: typeof a) => {
    const cancelled = vi.fn()

    core.defineFeature('drag', 'drag', {
      priority: 10,
      exclusive: true,
      session: {
        onStart: () => ({}),

        onCancel: cancelled,
        onEnd: vi.fn()
      }
    })
    core.initFeatureSystem({ inputSystem, systemContext, render })
    const manager = core.getSessionManager()

    await manager.handleStart('drag', core.getSystemContextSnapshot())

    return { manager, cancelled }
  }

  const first = await start(a)
  const second = await start(b)

  expect(first.manager.getActiveSession('drag')).toBeDefined()
  await a.core.resetRuntime()
  expect(first.cancelled).toHaveBeenCalledOnce()
  expect(second.cancelled).not.toHaveBeenCalled()
  expect(second.manager.getActiveSession('drag')).toBeDefined()
  await b.core.resetRuntime()
  expect(second.cancelled).toHaveBeenCalledOnce()
})

it('isolates render projections and selection through Core handoff', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())
  const first = a.core.getPresetDependencies()
  const second = b.core.getPresetDependencies()

  expect(first.renderSceneTreeStore).not.toBe(second.renderSceneTreeStore)
  first.renderSelectionStore.elementSelection.add('a')
  second.renderSelectionStore.elementSelection.add('b')
  const next = await a.core.resetRuntime()

  expect(
    next.getPresetDependencies().renderSelectionStore.elementSelection.size
  ).toBe(0)
  expect(second.renderSelectionStore.elementSelection).toEqual(new Set(['b']))
  await next.resetRuntime()
  await b.core.resetRuntime()
})

it('routes physical keys and render capture to one plain DOM canvas', () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())

  const mount = ({ core, inputSystem }: typeof a) => {
    const canvas = document.createElement('canvas')

    document.body.append(canvas)
    const key = vi.fn()
    const pointer = vi.fn()

    inputSystem.registry.registerKeyCombinations({
      tool: [{ type: InputType.KEYBOARD, keys: ['R'], callback: key }],
      select: [
        {
          type: InputType.POINTER,
          keys: [PointerKey.LEFT_MOUSE_DOWN],
          callback: pointer
        }
      ]
    })
    core.setupInputSystem(canvas)

    return { canvas, key, pointer }
  }

  const first = mount(a)
  const second = mount(b)

  try {
    first.canvas.focus()
    first.canvas.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyR', bubbles: true })
    )
    expect(first.key).toHaveBeenCalledTimes(1)
    expect(second.key).not.toHaveBeenCalled()
    renderPointerCaptureStart(
      {
        targetId: 'handle',
        targetType: 'point',
        targetKind: 'overlay',
        captureMode: 'pointer-block-input',
        blockInput: true
      },
      a.render.interactionOwner
    )
    first.canvas.dispatchEvent(new MouseEvent('mousedown'))
    second.canvas.dispatchEvent(new MouseEvent('mousedown'))
    expect(first.pointer).not.toHaveBeenCalled()
    expect(second.pointer).toHaveBeenCalledTimes(1)
  } finally {
    a.inputSystem.dispose()
    b.inputSystem.dispose()
    first.canvas.remove()
    second.canvas.remove()
  }
})

it('keeps render features on the publishing render instance', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())

  const listen = ({ core, inputSystem, systemContext, render }: typeof a) => {
    const execution = vi.fn(() => ({}))

    core.defineFeature('hover', EventTypes.POINTER_HOVER, { execution })
    core.initFeatureSystem({ inputSystem, systemContext, render })

    return execution
  }

  const first = listen(a)
  const second = listen(b)

  renderPointerHover('shape', a.render.interactionOwner)
  await vi.waitFor(() => expect(first).toHaveBeenCalledOnce())
  expect(second).not.toHaveBeenCalled()
  await a.core.resetRuntime()
  await b.core.resetRuntime()
})

it('cancels one task without aborting a sibling task with the same name', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())

  const task = (core: Core) => {
    core.defineFeature('transfer', undefined, {
      task: (_, { signal }) =>
        new Promise<string>((resolve) => {
          signal.addEventListener(
            'abort',
            () => resolve(String(signal.reason)),
            { once: true }
          )
        })
    })

    return core.invokeFeatureTask('transfer', null)
  }

  const first = task(a.core)
  const second = task(b.core)

  await Promise.resolve()
  expect(a.core.cancelFeatureTask('transfer', 'a')).toBe(true)
  await expect(first).resolves.toBe('a')
  await a.core.resetRuntime()
  expect(b.core.cancelFeatureTask('transfer', 'b')).toBe(true)
  await expect(second).resolves.toBe('b')
  await b.core.resetRuntime()
})

it('scopes same-named event registrations and deliveries across reset', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())
  const left = a.core.registerEvent('board.change')
  const right = b.core.registerEvent('board.change')
  const receive = vi.fn()

  right.subscribe(receive)
  left.publish(1)
  expect(receive).not.toHaveBeenCalled()
  const next = await a.core.resetRuntime()

  const fresh = vi.fn()

  next.registerEvent('board.change').subscribe(fresh)
  expect(fresh).not.toHaveBeenCalled()
  right.publish(2)
  expect(receive).toHaveBeenCalledTimes(1)
  expect(fresh).not.toHaveBeenCalled()
  await b.core.resetRuntime()
  await next.resetRuntime()
})

it('resolves the same render strategy key separately in each viewport', async () => {
  const a = compose(new SystemContext())
  const b = compose(new SystemContext())
  const first = vi.fn()
  const second = vi.fn()

  a.core.registerRenderStrategy('isolated-shape', first)
  b.core.registerRenderStrategy('isolated-shape', second)
  const data = {
    type: 'isolated-shape',
    id: 'shape',
    x: 0,
    y: 0,
    width: 10,
    height: 10
  } as Parameters<Render['addElement']>[0]

  a.render.addElement(data)
  expect(first).toHaveBeenCalledOnce()
  expect(second).not.toHaveBeenCalled()
  await a.core.resetRuntime()
  b.render.addElement(data)
  expect(second).toHaveBeenCalledOnce()
  await b.core.resetRuntime()
})

it('detaches the keyboard host before a destroyed canvas leaves its shadow root', async () => {
  const { core, inputSystem } = compose(new SystemContext())
  const host = document.createElement('div')
  const canvas = document.createElement('canvas')

  host.attachShadow({ mode: 'open' }).append(canvas)
  document.body.append(host)
  const called = vi.fn()

  inputSystem.shortcuts.api.registerShortcut('KeyR', called)
  core.setupInputSystem(canvas)
  try {
    await core.destroy()
    canvas.remove()
    canvas.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyR', bubbles: true })
    )
    expect(canvas.hasAttribute('tabindex')).toBe(false)
    expect(called).not.toHaveBeenCalled()
  } finally {
    host.remove()
    inputSystem.dispose()
  }
})

it('delivers applied updates for the owning editor only and releases subscriptions', () => {
  const a = compose()
  const b = compose()
  const first = vi.fn()
  const second = vi.fn()
  const stopA = a.core.subscribeToAppliedChanges(first)
  const stopB = b.core.subscribeToAppliedChanges(second)

  const event = (core: Core, after: number) => ({
    type: EventTypes.UPDATE_COMPUTED_DATA,
    projectionOwner: core.getPresetDependencies().sceneTree.projectionOwner,
    payload: {
      id: 'same-id',
      key: 'x',
      owner: 'computed' as const,
      before: 0,
      after
    }
  })

  try {
    const a1 = event(a.core, 1)
    const a2 = event(a.core, 2)
    const b1 = event(b.core, 3)

    publishLocalComputedDataEvents([a1, b1, a2])
    expect(first.mock.calls).toEqual([[[a1, a2]]])
    expect(second.mock.calls).toEqual([[[b1]]])
    stopA()
    publishLocalComputedDataEvents([a1, b1])
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(2)
  } finally {
    stopA()
    stopB()
    a.inputSystem.dispose()
    b.inputSystem.dispose()
  }
})

it('cancels the admitted pointer session without fabricating a release', async () => {
  const { core, inputSystem, systemContext, render } = compose(
    new SystemContext()
  )
  const canvas = document.createElement('canvas')
  const started = vi.fn().mockReturnValue({})
  const ended = vi.fn()

  core.defineFeature('drag', 'drag', {
    priority: 1,
    exclusive: true,
    session: { onStart: started, onEnd: ended }
  })
  core.initFeatureSystem({ inputSystem, systemContext, render })
  core.setupInputSystem(canvas)
  inputSystem.registry.register('drag.start', [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN],

      callback: (raw) => {
        raw.detail = { point: { x: 1, y: 2 } }
      }
    }
  ])
  const manager = core.getSessionManager()

  const send = (type: string) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 15,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
        buttons: 1,
        cancelable: true
      })
    )

  try {
    send('pointerdown')
    await vi.waitFor(() =>
      expect(manager.getActiveSession('drag')).toBeDefined()
    )
    send('pointercancel')
    send('lostpointercapture')
    await vi.waitFor(() =>
      expect(manager.getActiveSession('drag')).toBeUndefined()
    )
    expect(started).toHaveBeenCalledOnce()
    expect(ended).toHaveBeenCalledOnce()
    expect(started.mock.calls[0]?.[0]?.detail.point).toEqual({ x: 1, y: 2 })
    expect(ended.mock.calls[0][0].detail.cancelled).toBe(true)
    expect(ended.mock.calls[0][0].detail).not.toHaveProperty('point')
  } finally {
    await core.resetRuntime()
  }
})

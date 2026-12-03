import { Factory } from '@asyra/factory'
import defaultInput, { InputSystem } from '@asyra/input-system'
import { PropsManager } from '@asyra/props-manager'
import { Render } from '@asyra/render'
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
  const original = defaultInput.switchWatchedElement

  defaultInput.switchWatchedElement = vi.fn()
  a.inputSystem.switchWatchedElement = vi.fn()
  b.inputSystem.switchWatchedElement = vi.fn()

  try {
    a.core.setupInputSystem(canvas)
    a.core.setupInputSystem()
    expect(a.inputSystem.switchWatchedElement).toHaveBeenCalledExactlyOnceWith(
      canvas
    )
    expect(b.inputSystem.switchWatchedElement).not.toHaveBeenCalled()
    expect(defaultInput.switchWatchedElement).not.toHaveBeenCalled()
  } finally {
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

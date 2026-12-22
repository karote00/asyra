import { expect, it, vi } from 'vitest'
import { Core } from '@asyra/core'
import { Factory } from '@asyra/factory'
import { InputSystem } from '@asyra/input-system'
import { PropsManager } from '@asyra/props-manager'
import { Render } from '@asyra/render'
import { SceneTree } from '@asyra/scene-tree'
import { SelectionManager } from '@asyra/selection'
import { SystemContext } from '@asyra/system-context'
import {
  GestureKey,
  InputType,
  PointerKey,
  type RawInputEvent
} from '@asyra/utils'
import { withCanvasGestures } from '../events/canvas-gestures.js'

it.each(['key', 'wheel', 'motion', 'pan'])(
  'settles the drag through Feature System only after an admitted %s command',
  async (source) => {
    const props = new PropsManager()
    const inputSystem = new InputSystem()
    const systemContext = new SystemContext()
    const render = new Render()
    const core = new Core({
      factory: new Factory(),
      props,
      inputSystem,
      systemContext,
      render,
      sceneTree: new SceneTree(props),
      selection: new SelectionManager()
    })
    const host = document.createElement('div')

    document.body.append(host)
    const updates = vi.fn()
    const order: string[] = []
    const end = vi.fn(() => {
      order.push('settled')
    })
    const execution = vi.fn(() => {
      order.push('command')

      return {}
    })
    const reject = vi.fn(() => false)

    const pointer = (...keys: PointerKey[]) => ({
      type: InputType.POINTER,
      keys
    })

    const down = PointerKey.LEFT_MOUSE_DOWN
    const samples: RawInputEvent[] = []
    const commands: RawInputEvent[] = []

    const contact = (type: string, clientX: number, pointerId = 1) =>
      host.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          pointerType: 'touch',
          isPrimary: pointerId === 1,
          clientX,
          button: 0,
          bubbles: true
        })
      )

    const press = (code: string) => {
      for (const type of ['keydown', 'keyup']) {
        host.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }))
      }
    }

    try {
      core.defineFeature('edit', 'edit', {
        session: {
          onStart: () => ({}),

          onUpdate: updates,
          onEnd: end
        }
      })
      core.defineFeature('next', 'next', { execution })
      core.initFeatureSystem({ inputSystem, systemContext, render })
      core.setupInputSystem(host)
      core.registerInputKeyCombinations(
        withCanvasGestures(
          {
            'edit.start': [pointer(down)],
            'edit.update': [pointer(down, PointerKey.LEFT_MOUSE_MOVE)],
            'edit.end': [pointer(PointerKey.LEFT_MOUSE_UP)],
            next: [
              { type: InputType.KEYBOARD, keys: ['A'], callback: reject },
              { type: InputType.KEYBOARD, keys: ['B'] },
              {
                type: InputType.GESTURE,
                keys: [GestureKey.SWIPE_LEFT]
              }
            ]
          },
          'edit'
        )
      )
      inputSystem.configureGestures({ wheelSwipe: 'normal' })
      inputSystem.on('next', (raw) => {
        commands.push(raw)
      })
      inputSystem.on('edit.update', (raw) => {
        samples.push(raw)
      })
      const manager = core.getSessionManager()

      host.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyB', bubbles: true })
      )
      contact('pointerdown', 0)
      contact('pointermove', 12)
      // Keep B held through X in the same turn, inside the chord interval.
      press('KeyX')
      host.dispatchEvent(
        new KeyboardEvent('keyup', { code: 'KeyB', bubbles: true })
      )
      contact('pointermove', 18)
      await vi.waitFor(() => expect(updates).toHaveBeenCalledTimes(2))
      expect(order).toEqual(['command'])
      order.length = 0
      commands.length = 0
      execution.mockClear()
      const session = manager.getActiveSession('edit')

      expect(session).toBeDefined()

      for (const key of 'CDEFGHIJKLMNOPQRSTUVWXYZA') {
        press('Key' + key)
      }

      expect(reject).toHaveBeenCalledOnce()
      inputSystem.registry.register('observer', [
        { type: InputType.KEYBOARD, keys: ['X'] }
      ])
      press('KeyX')
      for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
        host.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 2,
            pointerType: 'touch',
            isPrimary: false,
            button: 0,
            clientX: 110,
            bubbles: true
          })
        )
      }

      contact('pointermove', 25)
      await vi.waitFor(() => expect(updates).toHaveBeenCalledTimes(3))
      expect(manager.getActiveSession('edit')).toBe(session)
      expect(order).toEqual([])

      if (source === 'key') {
        press('KeyB')
      }

      if (source === 'wheel') {
        host.dispatchEvent(
          new WheelEvent('wheel', { deltaX: 60, cancelable: true })
        )
      }

      if (source === 'pan') {
        inputSystem.registry.setGestureBindings('next', [
          {
            type: InputType.GESTURE,
            keys: [GestureKey.PAN, GestureKey.PINCH],
            callback: reject
          }
        ])
        contact('pointerdown', 100, 2)
        contact('pointermove', 120, 2)
        contact('pointerup', 120, 2)
        expect(reject).toHaveBeenCalledTimes(2)
        expect(commands).toHaveLength(0)
        expect(manager.getActiveSession('edit')).toBe(session)
        inputSystem.registry.setGestureBindings('next', [
          { type: InputType.GESTURE, keys: [GestureKey.PAN, GestureKey.PINCH] }
        ])
        contact('pointerdown', 110, 2)
        expect(order).toEqual([])
        contact('pointermove', 130, 2)
        contact('pointerup', 130, 2)
        expect(commands.map((raw) => raw.keys)).toEqual([
          [GestureKey.PAN, GestureKey.PINCH]
        ])
      }

      if (source === 'motion') {
        inputSystem.connectMotionSource((submit) => {
          expect(submit({ deltaX: -60, deltaY: 0, durationMs: 120 })).toBe(true)
        })
      }

      await vi.waitFor(() => expect(execution).toHaveBeenCalledOnce())
      expect(manager.getActiveSession('edit')).toBeUndefined()
      expect(order).toEqual(['settled', 'command'])
      expect(commands).toHaveLength(1)
      if (source === 'pan') {
        expect(commands[0].pointer.signal?.aborted).toBe(false)
      } else {
        expect(commands[0].pointer.signal).toBeUndefined()
      }

      contact('pointermove', 32)
      contact('pointerup', 32)
      expect(samples).toHaveLength(4)
      expect(samples[0].pointer.signal?.aborted).toBe(false)
      expect(samples[3].pointer.signal).toBe(samples[0].pointer.signal)
      // A second admitted command follows the queued move and release.
      press('KeyB')
      await vi.waitFor(() => expect(execution).toHaveBeenCalledTimes(2))
      expect(updates).toHaveBeenCalledTimes(3)
      expect(end).toHaveBeenCalledOnce()
    } finally {
      await core.resetRuntime()
      host.remove()
    }
  }
)

it.each([true, false])(
  'delivers a tap in session order with end registered first = %s',
  (endFirst) => {
    const input = new InputSystem()
    const host = document.createElement('div')
    const order: string[] = []
    const start = {
      'edit.start': [
        { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_DOWN] }
      ]
    }
    const end = {
      'edit.end': [
        { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_UP] }
      ]
    }
    const mappings = withCanvasGestures(
      {
        ...(endFirst ? { ...end, ...start } : { ...start, ...end }),
        'edit.update': [
          {
            type: InputType.POINTER,
            keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE]
          }
        ]
      },
      'edit'
    )

    document.body.append(host)
    try {
      input.switchWatchedElement(host, Symbol())
      input.registry.registerKeyCombinations(mappings)
      for (const event of Object.keys(mappings)) {
        input.on(event, () => {
          order.push(event)
        })
      }

      for (const type of ['pointerdown', 'pointerup']) {
        host.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 1,
            pointerType: 'touch',
            isPrimary: true,
            button: 0,
            bubbles: true
          })
        )
      }

      expect(order).toEqual(['edit.start', 'edit.end'])
    } finally {
      input.resetRuntime()
      host.remove()
    }
  }
)

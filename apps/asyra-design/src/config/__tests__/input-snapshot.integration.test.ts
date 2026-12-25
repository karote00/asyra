// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import core from '@asyra/core'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import type { SystemContextSnapshot } from '@asyra/utils'
import { bindWorkspaceContainer } from '../../workspace/dom'
import { InputSystemEvents } from '../../constants'
import { keyCombinations } from '../key-combinations'
import '../../features/zoom'
import '../../features/pan'

const viewport = vi.hoisted(() => ({
  getPosition: () => ({ x: 1, y: 20 }),

  getScale: () => 1,

  panTo: vi.fn(),
  zoomToCenter: vi.fn()
}))

vi.mock('../../common-apis', () => ({ viewportApis: viewport }))

it('preserves Design container samples, drag intent and wheel routing while a command is pending', async () => {
  const surface = document.createElement('canvas')
  const container = document.createElement('div')

  container.getBoundingClientRect = () => new DOMRect(40, 20, 300, 200)
  container.append(surface)
  document.body.append(container)
  const releaseContainer = bindWorkspaceContainer(container)
  const started = Promise.withResolvers<undefined>()
  const unblock = Promise.withResolvers<undefined>()
  const observed = Promise.withResolvers<undefined>()
  const samples: SystemContextSnapshot[] = []

  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [PresetDefaults.INPUT]
  })
  core.registerInputKeyCombinations(keyCombinations)
  core.defineFeature('hold', InputSystemEvents.INPUT_DOUBLE_CLICK, {
    execution: async () => {
      started.resolve(undefined)
      await unblock.promise

      return {}
    }
  })
  core.defineFeature('observeDrag', InputSystemEvents.INPUT_DRAG, {
    session: {
      onStart: (s) => {
        samples.push(s)

        return {}
      },

      onUpdate: (s) => {
        samples.push(s)
      },

      onEnd: (s) => {
        samples.push(s)
      }
    }
  })
  core.defineFeature('observeCompletion', InputSystemEvents.INPUT_MOUSE_MOVE, {
    execution: () => {
      observed.resolve(undefined)

      return {}
    }
  })
  try {
    await core.start(container, { width: 300, height: 200 })
    core.setupInputSystem(surface)

    const send = (
      type: string,
      x: number,
      buttons: number,
      shiftKey = false
    ) => {
      surface.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          clientX: x,
          clientY: 90,
          button: 0,
          buttons,
          shiftKey
        })
      )
    }

    send('dblclick', 50, 0)
    await started.promise
    send('mousedown', 50, 1, true)
    send('mousemove', 85, 1, true)
    send('mouseup', 115, 0)
    surface.dispatchEvent(
      new WheelEvent('wheel', { clientX: 52, clientY: 90, deltaY: 17 })
    )
    surface.dispatchEvent(
      new WheelEvent('wheel', {
        clientX: 99,
        clientY: 88,
        ctrlKey: true,
        deltaY: -5
      })
    )
    send('mousemove', 260, 0)
    expect(samples).toEqual([])
    unblock.resolve(undefined)
    await observed.promise
    expect(
      samples.map((s) => [
        s.mousePosition.x,
        s.mouseDelta.x,
        s.mouseDown,
        s.mouseDragging,
        s.keyShift
      ])
    ).toEqual([
      [10, 0, true, false, true],
      [45, 35, true, true, true],
      [75, 65, false, false, false]
    ])
    expect(viewport.panTo.mock.calls).toEqual([[1, 3]])
    expect(viewport.zoomToCenter.mock.calls).toEqual([
      [expect.any(Number), 59, 68, 1]
    ])
  } finally {
    unblock.resolve(undefined)
    await core.destroy()
    releaseContainer()
    container.remove()
  }
})

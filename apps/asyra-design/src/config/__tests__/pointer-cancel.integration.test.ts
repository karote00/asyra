// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import core from '@asyra/core'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import type { SystemContextSnapshotWithDetail } from '@asyra/utils'
import { bindWorkspaceContainer } from '../../workspace/dom'
import { InputSystemEvents } from '../../constants'
import { keyCombinations } from '../key-combinations'

it('settles the interrupted drag with its last sample and releases the live Design pointer', async () => {
  const surface = document.createElement('canvas')

  surface.getBoundingClientRect = () => new DOMRect(40, 20, 300, 200)
  document.body.append(surface)
  const release = bindWorkspaceContainer(surface)
  const drag = InputSystemEvents.INPUT_DRAG
  const finish = vi.fn<(sample: SystemContextSnapshotWithDetail) => void>()
  const endCommand = vi.fn(() => ({}))
  const update = vi.fn()

  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [PresetDefaults.INPUT]
  })
  core.registerInputKeyCombinations(keyCombinations)
  core.defineFeature('drag', drag, {
    session: {
      onStart: () => ({}),

      onUpdate: update,
      onEnd: finish
    }
  })
  core.defineFeature('release', InputSystemEvents.INPUT_DRAG_END, {
    execution: endCommand
  })
  try {
    await core.start(surface, { width: 300, height: 200 })
    core.setupInputSystem(surface)
    const sessions = core.getSessionManager()

    const drain = () =>
      sessions.runAfterCancellingActiveSessions(
        () => undefined,
        () => {
          throw new Error('Unexpected command')
        },
        'observe'
      )

    const mouse = (type: string, clientX: number) =>
      surface.dispatchEvent(
        new MouseEvent(type, {
          clientX,
          clientY: 90,
          buttons: type === 'mouseup' ? 0 : 1,
          shiftKey: true
        })
      )

    const pointer = (type: string, pointerId: number) =>
      surface.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          pointerType: 'mouse',
          isPrimary: true,
          clientX: 290
        })
      )

    pointer('pointerdown', 17)
    mouse('mousedown', 50)
    mouse('mousemove', 85)
    await drain()
    expect(sessions.getActiveSession(drag)).toBeDefined()
    expect(core.isTransactionBoundaryIdle()).toBe(false)
    pointer('pointercancel', 17)
    pointer('pointercancel', 17)
    await drain()
    expect(sessions.getActiveSession(drag)).toBeUndefined()
    expect(core.isTransactionBoundaryIdle()).toBe(true)
    expect(finish).toHaveBeenCalledOnce()
    expect(finish.mock.calls[0][0]).toMatchObject({
      mousePosition: { x: 45, y: 70 },
      mouseDelta: { x: 35, y: 0 },
      mouseDown: true,
      mouseDragging: true,
      keyShift: true,
      detail: {
        cancelled: true,
        cancelledBy: 'pointercancel',
        signal: { aborted: true }
      }
    })
    expect(core.getSystemContextSnapshot()).toMatchObject({
      mouseDown: false,
      mouseDragging: false
    })
    expect(endCommand).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledOnce()

    pointer('pointerdown', 18)
    mouse('mousedown', 70)
    pointer('pointercancel', 17)
    mouse('mousemove', 90)
    mouse('mouseup', 100)
    pointer('pointercancel', 18)
    await drain()
    expect(update).toHaveBeenCalledTimes(2)
    expect(finish).toHaveBeenCalledTimes(2)
    expect(finish.mock.calls[1][0].detail?.cancelled).toBeUndefined()
    expect(finish.mock.calls[1][0].mousePosition.x).toBe(60)
    expect(core.isTransactionBoundaryIdle()).toBe(true)
  } finally {
    await core.destroy()
    release()
    surface.remove()
  }
})

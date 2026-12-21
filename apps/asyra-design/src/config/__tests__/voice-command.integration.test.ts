import { expect, it, vi } from 'vitest'
import core, { runTransaction } from '@asyra/core'
import input from '@asyra/input-system'
import {
  applyPreset,
  InputSystemEvents,
  PresetDefaults,
  PresetProfiles
} from '@asyra/preset'
import { canReplayHistory } from '../history-admission'
import { designInput } from '../gestures'
import '../../features/undo-redo'

it('replays a real edit through Design history from recognized commands without keyboard input', async () => {
  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [
      PresetDefaults.BASIC_SHAPES,
      PresetDefaults.CONTAINERS,
      PresetDefaults.INPUT
    ]
  })
  // The adapter owns command vocabulary. Design ships no speech integration.
  const keyCombinations = designInput()
  const history = InputSystemEvents.INPUT_SHORTCUT_UNDOREDO
  const unregister = core.registerInputKeyCombinations({
    ...keyCombinations,
    [history]: [
      ...keyCombinations[history],
      ...(['undo', 'redo'] as const).map((historyDirection) => ({
        type: 'voice.command',
        keys: [historyDirection],
        detail: { historyDirection },

        callback: canReplayHistory
      }))
    ]
  })
  const keyboard = vi.fn()

  const command = (token: string) =>
    input.dispatchInput({ type: 'voice.command', keys: [token] })

  window.addEventListener('keydown', keyboard, true)
  window.addEventListener('keyup', keyboard, true)
  try {
    await core.start(document.createElement('div'), { width: 128, height: 128 })
    core.load({
      version: '1.0.0',
      props: {},
      sceneTree: {
        workspace: 'workspace',
        workspaceList: ['workspace'],
        elements: {
          workspace: {
            id: 'workspace',
            type: 'workspace',
            name: 'Workspace',
            parentId: '',
            children: [],
            visible: true,
            lock: false
          }
        }
      }
    })
    const elementId = core.createElementInParent(
      { type: 'rect', x: 12, y: 20, width: 10, height: 5 },
      'workspace'
    )
    const depth = core.getUndoHistoryDepth()

    const check = (x: number, count: number) => {
      expect(core.getElementComputedData(elementId, ['x'])).toMatchObject({ x })
      expect(core.getUndoHistoryDepth()).toBe(count)
      expect(core.isTransactionBoundaryIdle()).toBe(true)
      expect(core.isInUndoRedo()).toBe(false)
    }

    runTransaction(() =>
      core.updateElementProperties([{ elementId, values: { x: 42 } }], {
        undoable: true
      })
    )

    // Queue a read behind immediate history so Redo cannot race its settlement.
    const settled = () =>
      core.getSessionManager().runAfterCancellingActiveSessions(
        () => core.getSystemContextSnapshot(),
        () => undefined,
        'read-history'
      )

    check(42, depth + 1)
    expect(command('unknown')).toBe(false)
    expect(command('undo')).toBe(true)
    await settled()
    check(12, depth)
    expect(command('redo')).toBe(true)
    await settled()
    check(42, depth + 1)
    expect(keyboard).not.toHaveBeenCalled()
    unregister()
    expect(command('undo')).toBe(false)
  } finally {
    window.removeEventListener('keydown', keyboard, true)
    window.removeEventListener('keyup', keyboard, true)
    unregister()
    await core.destroy()
  }
})

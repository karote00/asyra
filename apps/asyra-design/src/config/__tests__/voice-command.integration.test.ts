import { expect, it, vi } from 'vitest'
import core, { runTransaction } from '@asyra/core'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import { runHistoryCommand } from '../../features/undo-redo'
import { setDisabledFeatures } from '../../workspace-features'

it('replays a real edit through Design history from recognized commands without keyboard input', async () => {
  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [
      PresetDefaults.BASIC_SHAPES,
      PresetDefaults.CONTAINERS,
      PresetDefaults.INPUT
    ]
  })
  const keyboard = vi.fn()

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

    // A recognized command can invoke Design's operation without a keyboard event.
    check(42, depth + 1)
    setDisabledFeatures(['undo'])
    expect(await runHistoryCommand('undo')).toBeNull()
    check(42, depth + 1)
    setDisabledFeatures([])
    await runHistoryCommand('undo')
    check(12, depth)
    await runHistoryCommand('redo')
    check(42, depth + 1)
    expect(keyboard).not.toHaveBeenCalled()
  } finally {
    window.removeEventListener('keydown', keyboard, true)
    window.removeEventListener('keyup', keyboard, true)
    setDisabledFeatures([])
    await core.destroy()
  }
})

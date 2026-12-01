import type { Core } from '@asyra/core'
import type { SystemContextSnapshotWithDetail } from '@asyra/utils'
import type { BoardController } from '../controllers/board'
import {
  SHORTCUT_FEATURE,
  SHORTCUT_INPUT,
  shortcutCombinations,
  type ShortcutCommand
} from '../config/shortcuts'

export function registerBoardShortcuts(
  core: Core,
  controller: BoardController,
  scope: HTMLElement
) {
  core.defineFeature(SHORTCUT_FEATURE, SHORTCUT_INPUT, {
    priority: 100,
    exclusive: true,
    executionMode: 'immediate',

    async execution(snapshot: SystemContextSnapshotWithDetail) {
      const command = snapshot.detail?.command as ShortcutCommand | undefined

      if (!command) {
        return null
      }

      if (command.type === 'tool') {
        controller.tool(command.tool)
      } else if (command.type === 'nudge') {
        controller.nudge(command.dx, command.dy)
      } else {
        await controller[command.action]()
      }

      return command
    }
  })

  // Core retires and drains the Feature with this workspace's session.
  // Stop admitting input before controllers and providers begin teardown.
  return core.registerInputKeyCombinations(shortcutCombinations(scope))
}

import { getSessionManager, type Core } from '@asyra/core'
import { INTERACTION_FEATURE } from './interaction'
import type { SystemContextSnapshotWithDetail } from '@asyra/utils'
import type { BoardController } from '../controllers/board'
import {
  SHORTCUT_FEATURE,
  SHORTCUT_INPUT,
  PAN_INPUT,
  PAN_FEATURE,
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

    execution(snapshot: SystemContextSnapshotWithDetail) {
      const command = snapshot.detail?.command as ShortcutCommand | undefined

      if (!command) {
        return null
      }

      if (command.type === 'pan') {
        return null
      } else if (command.type === 'tool') {
        controller.tool(command.tool)
      } else if (command.type === 'nudge') {
        controller.nudge(command.dx, command.dy)
      } else {
        void controller[command.action]()
      }

      return command
    }
  })

  // Recovery may dispatch cancellation and the next key in the same native event.
  // Held pan lifecycle must not occupy the immediate command execution slot.
  core.defineFeature(PAN_FEATURE, PAN_INPUT, {
    priority: 100,
    exclusive: true,
    executionMode: 'queued',

    execution(snapshot: SystemContextSnapshotWithDetail) {
      const command = snapshot.detail?.command as ShortcutCommand | undefined

      if (command?.type !== 'pan') {
        return null
      }

      controller.setPanning(command.active)

      return command
    }
  })

  // Core retires and drains the Feature with this workspace's session.
  // Stop admitting input before controllers and providers begin teardown.
  return core.registerInputKeyCombinations(
    shortcutCombinations(scope, () =>
      getSessionManager().isFeatureActive(INTERACTION_FEATURE)
    )
  )
}

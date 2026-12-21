import { defineFeature, getSessionManager, type Core } from '@asyra/core'
import {
  SessionCancelPolicies,
  type SystemContextSnapshotWithDetail
} from '@asyra/utils'
import type {
  createInteractionOperations,
  InteractionState
} from '../common-apis/interaction'
import type { ConnectionSide } from '../domain/connections'
import type { ResizeHandle } from '../domain/transform'
import type { Point } from '../domain/model'

export const DRAG_THRESHOLD_PX = 3
export const INTERACTION_FEATURE = 'board-interaction'
export const INTERACTION_INPUT = 'board-pointer'

export interface PointerIntent {
  kind:
    | 'canvas'
    | 'segment'
    | 'label'
    | 'connect'
    | 'resize'
    | 'rotate'
    | 'start'
    | 'end'
  screen: Point
  segment?: number
  shift?: boolean
  bypassGrid?: boolean
  dragAdmitted?: boolean
  pan?: boolean
  clickCount?: number
  side?: ConnectionSide
  handle?: ResizeHandle
}

export function registerBoardInteraction(
  core: Core,
  operations: ReturnType<typeof createInteractionOperations>
) {
  const manager = getSessionManager()

  const input = (snapshot: SystemContextSnapshotWithDetail) =>
    snapshot.detail?.pointerIntent as PointerIntent

  defineFeature<Record<string, never>, InteractionState>(
    INTERACTION_FEATURE,
    INTERACTION_INPUT,
    {
      priority: 10,
      exclusive: true,
      cancelPolicy: SessionCancelPolicies.ROLLBACK,
      session: {
        onStart(snapshot) {
          const intent = input(snapshot)

          if (!intent) {
            return null
          }

          const state: InteractionState = {
            segment: null,
            label: null,
            gesture: null,
            endpoint: null,
            transform: null
          }

          if (intent.kind === 'canvas') {
            operations.begin(
              state,
              intent.screen,
              intent.shift,
              intent.pan,
              intent.clickCount
            )
          } else if (intent.kind === 'segment') {
            operations.beginSegment(
              state,
              intent.segment ?? -1,
              intent.screen,
              intent.clickCount,
              intent.shift
            )
          } else if (intent.kind === 'label') {
            operations.beginLabel(state, intent.screen)
          } else if (intent.kind === 'connect') {
            operations.beginConnection(
              state,
              intent.side ?? 'right',
              intent.screen
            )
          } else if (intent.kind === 'start' || intent.kind === 'end') {
            operations.beginEndpoint(state, intent.kind)
          } else {
            operations.beginTransform(
              state,
              intent.kind,
              intent.screen,
              intent.handle
            )
          }

          return state.segment ||
            state.label ||
            state.gesture ||
            state.endpoint ||
            state.transform
            ? state
            : null
        },

        onUpdate(snapshot, state) {
          const intent = input(snapshot)

          if (intent) {
            operations.move(
              state,
              intent.screen,
              intent.shift,
              intent.bypassGrid,
              intent.dragAdmitted
            )
          }
        },

        onEnd(snapshot, state) {
          const intent = input(snapshot)

          if (intent) {
            operations.end(
              state,
              intent.screen,
              intent.shift,
              intent.bypassGrid
            )
          } else {
            operations.cancel(state)
          }
        },

        onCancel(_snapshot, state) {
          operations.cancel(state)

          return undefined
        }
      }
    }
  )

  const snapshot = (
    intent?: PointerIntent
  ): SystemContextSnapshotWithDetail => ({
    ...core.getSystemContextSnapshot(),
    detail: { pointerIntent: intent }
  })

  return {
    active: () => manager.isFeatureActive(INTERACTION_FEATURE),

    start: (intent: PointerIntent) =>
      manager.handleStart(INTERACTION_INPUT, snapshot(intent)),

    update: (intent: PointerIntent) =>
      manager.handleUpdate(INTERACTION_INPUT, snapshot(intent)),

    end: (intent: PointerIntent) =>
      manager.handleEnd(INTERACTION_INPUT, snapshot(intent)),

    cancel: () =>
      manager.cancelActiveSessions({
        ...snapshot(),
        detail: { cancelled: true, cancelledBy: INTERACTION_FEATURE }
      })
  }
}

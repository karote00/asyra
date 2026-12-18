import core, { getSessionManager } from '@asyra/core'
import {
  InputType,
  PointerKey,
  SessionCancelPolicies,
  type RawInputEvent,
  type SystemContextSnapshotWithDetail
} from '@asyra/utils'
import { point, type Point } from '../domain/exercises'

interface Drag extends Record<string, unknown> {
  start: Point
  move: (p: Point) => void
  end: (p: Point) => void
  cancel: () => void
}
const pointer = 'surface.drag',
  wheel = 'surface.zoom'

export function registerNavigation(
  host: HTMLElement,
  begin: (p: Point) => Drag,
  zoom?: (p: Point, delta: number) => void
) {
  function admit(raw: RawInputEvent, start = false) {
    const { clientX, clientY, deltaY } = raw.pointer

    if (start && !host.contains(document.elementFromPoint(clientX, clientY))) {
      return false
    }

    const bounds = host.getBoundingClientRect()

    raw.detail = {
      position: point(clientX - bounds.left, clientY - bounds.top),
      deltaY
    }
  }

  const position = (snapshot: SystemContextSnapshotWithDetail) =>
    snapshot.detail?.position as Point

  core.defineFeature<Record<string, never>, Drag>('surface.navigate', pointer, {
    priority: 20,
    exclusive: true,
    cancelPolicy: SessionCancelPolicies.ROLLBACK,
    session: {
      onStart(snapshot) {
        return begin(position(snapshot))
      },

      onUpdate(snapshot, drag) {
        drag.move(position(snapshot))
      },

      onEnd(snapshot, drag) {
        drag.end(position(snapshot))
      },

      onCancel(_, drag) {
        drag.cancel()

        return undefined
      }
    }
  })
  const combinations: Parameters<typeof core.registerInputKeyCombinations>[0] =
    {
      [pointer + '.start']: [
        {
          type: InputType.POINTER,
          keys: [PointerKey.LEFT_MOUSE_DOWN],

          callback: (raw) => admit(raw, true)
        }
      ],
      [pointer + '.update']: [
        {
          type: InputType.POINTER,
          keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE],

          callback: (raw) => admit(raw)
        }
      ],
      [pointer + '.end']: [
        {
          type: InputType.POINTER,
          keys: [PointerKey.LEFT_MOUSE_UP],

          callback: (raw) => admit(raw)
        }
      ]
    }

  if (zoom) {
    core.defineFeature('surface.magnify', wheel, {
      priority: 15,
      exclusive: true,
      executionMode: 'immediate',

      execution(snapshot: SystemContextSnapshotWithDetail) {
        zoom(position(snapshot), Number(snapshot.detail?.deltaY))

        return null
      }
    })
    combinations[wheel] = [
      {
        type: InputType.WHEEL,
        keys: [PointerKey.WHEEL],

        callback: (raw) => admit(raw, true)
      }
    ]
  }

  const release = core.registerInputKeyCombinations(combinations)

  const cancel = () => {
    void getSessionManager().cancelActiveSessions({
      ...core.getSystemContextSnapshot(),
      detail: { cancelled: true, cancelledBy: pointer }
    })
  }

  window.addEventListener('blur', cancel)
  host.addEventListener('pointercancel', cancel)

  return () => {
    window.removeEventListener('blur', cancel)
    host.removeEventListener('pointercancel', cancel)
    release()
  }
}

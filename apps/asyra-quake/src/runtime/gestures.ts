import core, { getSessionManager } from '@asyra/core'
import {
  InputType,
  PointerKey,
  SessionCancelPolicies,
  type RawInputEvent,
  type SystemContextSnapshotWithDetail as Snapshot
} from '@asyra/utils'
import type { Gesture } from './types'
import { point, type Point } from '../domain/district'

export function gestures(
  root: HTMLElement,
  begin: (p: Point) => Gesture,
  scale?: (delta: number) => void
) {
  const drag = 'viewport.drag',
    wheel = 'viewport.dolly'

  const admit = (event: RawInputEvent, starts = false) => {
    const { clientX: x, clientY: y, deltaY } = event.pointer

    if (starts && document.elementFromPoint(x, y)?.tagName !== 'CANVAS') {
      return false
    }

    const r = root.getBoundingClientRect()

    event.detail = { p: point(x - r.left, y - r.top), deltaY }
  }

  const read = (s: Snapshot) => s.detail?.p as Point

  core.defineFeature<Record<string, never>, Gesture>(drag, drag, {
    priority: 20,
    exclusive: true,
    cancelPolicy: SessionCancelPolicies.ROLLBACK,
    session: {
      onStart: (s) => begin(read(s)),

      onUpdate(s, g) {
        g.move(read(s))
      },

      onEnd(s, g) {
        g.end(read(s))
      },

      onCancel(s, g) {
        g.cancel()

        return undefined
      }
    }
  })
  const config: Parameters<typeof core.registerInputKeyCombinations>[0] = {
    [drag + '.start']: [
      {
        type: InputType.POINTER,
        keys: [PointerKey.LEFT_MOUSE_DOWN],

        callback: (raw) => admit(raw, true)
      }
    ],
    [drag + '.update']: [
      {
        type: InputType.POINTER,
        keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE],

        callback: (raw) => admit(raw)
      }
    ],
    [drag + '.end']: [
      {
        type: InputType.POINTER,
        keys: [PointerKey.LEFT_MOUSE_UP],

        callback: (raw) => admit(raw)
      }
    ]
  }

  if (scale) {
    core.defineFeature(wheel, wheel, {
      priority: 10,
      exclusive: true,
      executionMode: 'immediate',

      execution(s: Snapshot) {
        scale(Number(s.detail?.deltaY))

        return null
      }
    })
    config[wheel] = [
      {
        type: InputType.WHEEL,
        keys: [PointerKey.WHEEL],

        callback: (raw) => admit(raw, true)
      }
    ]
  }

  const release = core.registerInputKeyCombinations(config)

  const cancel = () => {
    void getSessionManager().cancelActiveSessions({
      ...core.getSystemContextSnapshot(),
      detail: { cancelled: true, cancelledBy: drag }
    })
  }

  root.addEventListener('pointercancel', cancel)
  window.addEventListener('blur', cancel)

  return () => {
    root.removeEventListener('pointercancel', cancel)
    window.removeEventListener('blur', cancel)
    release()
  }
}

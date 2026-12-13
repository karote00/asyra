import type { Core } from '@asyra/core'
import {
  InputType,
  PointerKey,
  SessionCancelPolicies,
  type RawInputEvent,
  type SystemContextSnapshotWithDetail
} from '@asyra/utils'
import type { SceneController } from './controller'

const orbit = 'reference-scene.orbit'

interface Point extends Record<string, unknown> {
  x: number
  y: number
}
type Navigation = Pick<SceneController, 'orbit' | 'zoom'>

const point = (input: SystemContextSnapshotWithDetail) =>
  (input.detail as { point?: Point } | undefined)?.point

/** One Feature owns the last accepted position across mouse, pen and touch. */
export function registerNavigation(owner: Core, api: Navigation) {
  const advance = (input: SystemContextSnapshotWithDetail, last: Point) => {
    const next = point(input)

    if (next && (last.x !== next.x || last.y !== next.y)) {
      api.orbit((last.x - next.x) * 0.005, (last.y - next.y) * 0.005)
      last.x = next.x
      last.y = next.y
    }
  }

  owner.defineFeature<Record<string, never>, Point>(orbit, orbit, {
    priority: 8,
    exclusive: true,
    cancelPolicy: SessionCancelPolicies.COMMIT_CURRENT,
    session: {
      onStart: (input) => point(input) ?? null,

      onUpdate: advance,
      onEnd: advance,

      onCancel: () => SessionCancelPolicies.COMMIT_CURRENT
    }
  })

  return (canvas: HTMLCanvasElement) => {
    const manager = owner.getSessionManager()
    const events = new AbortController()
    const options = { signal: events.signal }
    let capture: number | undefined

    const transport = (raw: RawInputEvent) => {
      raw.detail = { point: { x: raw.pointer.clientX, y: raw.pointer.clientY } }
    }

    const mouse = (...keys: PointerKey[]) => [
      { type: InputType.POINTER, keys, callback: transport }
    ]

    const unregister = owner.registerInputKeyCombinations({
      [orbit + '.start']: mouse(PointerKey.LEFT_MOUSE_DOWN),
      [orbit + '.update']: mouse(
        PointerKey.LEFT_MOUSE_DOWN,
        PointerKey.LEFT_MOUSE_MOVE
      ),
      [orbit + '.end']: mouse(PointerKey.LEFT_MOUSE_UP),
      'reference-scene.zoom': [
        {
          type: InputType.WHEEL,
          keys: [PointerKey.WHEEL],

          callback: ({ pointer }) => {
            if (pointer.deltaY) {
              api.zoom(Math.exp(pointer.deltaY * 0.001))
            }
          }
        }
      ]
    })

    // InputSystem's mouse combinations do not carry pointer capture, touch or pen.
    const forward = (
      phase: 'start' | 'update' | 'end',
      event: PointerEvent
    ) => {
      if (event.pointerType === 'mouse') {
        return
      }

      event.preventDefault()
      const position = { x: event.clientX, y: event.clientY }

      void manager.handleSessionInput(
        orbit,
        phase,
        () => ({
          ...owner.getSystemContextSnapshot(),
          detail: { point: position }
        }),
        orbit + '.' + phase
      )
    }

    const release = () => {
      const id = capture

      capture = undefined
      if (id !== undefined && canvas.hasPointerCapture(id)) {
        canvas.releasePointerCapture(id)
      }
    }

    const cancel = () => {
      if (capture !== undefined) {
        release()
        void manager.cancelActiveSessions(owner.getSystemContextSnapshot())
      }
    }

    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (capture === undefined && event.button === 0 && event.isPrimary) {
          capture = event.pointerId
          canvas.setPointerCapture(capture)
          forward('start', event)
        }
      },
      options
    )
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (capture === event.pointerId) {
          forward('update', event)
        }
      },
      options
    )
    canvas.addEventListener(
      'pointerup',
      (event) => {
        if (capture === event.pointerId) {
          capture = undefined
          forward('end', event)
        }
      },
      options
    )
    for (const name of ['pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(
        name,
        (event) => {
          if (capture === event.pointerId) {
            cancel()
          }
        },
        options
      )
    }

    canvas.ownerDocument.defaultView?.addEventListener('blur', cancel, options)

    return () => {
      events.abort()
      release()
      unregister()
    }
  }
}

import { keyboardCommand } from './commands.js'
import { CreationTools, creationTool, type ModelTool } from '../domain/tools.js'
import { keyMap } from '@asyra/core'
import {
  GestureKey,
  InputType,
  PointerKey,
  type RawInputEvent
} from '@asyra/utils'
import { InputSystemEvents, withCanvasGestures } from '@asyra/preset'
import type { CanvasInput } from '../common-apis/interaction.js'
import { ViewKeys, type ModelRuntime } from '../init/runtime.js'

export type NavigationMode = ModelTool

/** Host gestures route to registered Feature APIs; no document or camera copy. */
export function bindNavigation(
  host: HTMLElement,
  runtime: ModelRuntime,
  commands: {
    invoke: (id: string) => void
  }
) {
  const releases: (() => void)[] = []
  let mode = runtime.apis.getUIProperty<ModelTool>(ViewKeys.tool) ?? 'select',
    space = false
  let pointer: { x: number; y: number } | null = null
  let hoverFrame: number | undefined
  let alternateId: string | null = null
  const canvas = host.querySelector('canvas')

  if (!canvas) {
    throw new Error('Missing renderer input canvas')
  }

  let capture: { id: number } | undefined

  const listen = (
    target: EventTarget,
    name: string,
    fn: EventListener,
    options?: AddEventListenerOptions
  ) => {
    target.addEventListener(name, fn, options)
    releases.push(() => target.removeEventListener(name, fn, options))
  }

  const report = (error: unknown) =>
    runtime.status(`Not applied - ${String(error)}`)

  const cancel = () => {
    const id = capture?.id

    capture = undefined
    const completion = runtime.actions.finishGesture()

    void completion.catch(report)
    if (id !== undefined && canvas.hasPointerCapture(id)) {
      canvas.releasePointerCapture(id)
    }

    refreshHover()

    return completion
  }

  const invokeSettled = (command: string) => {
    void cancel()
      .then(() => commands.invoke(command))
      .catch(report)
  }

  const setMode = (value: NavigationMode) => {
    void runtime.actions.setTool(value).catch(report)
  }

  const hitsAt = (x: number, y: number) => {
    const ray = runtime.apis.getSpatialRayAtClientPoint({ x, y })

    return ray
      ? [
          ...new Set(
            runtime.apis
              .raycastSpatial(ray)
              .flatMap((hit) => (hit.elementId ? [hit.elementId] : []))
          )
        ]
      : []
  }

  const pickId = (x: number, y: number) => {
    if (alternateId && hitsAt(x, y).includes(alternateId)) {
      return alternateId
    }

    const hit = runtime.apis.pickSpatialAtClientPoint({ x, y })

    return hit?.kind === 'spatial' ? (hit.hit.elementId ?? null) : null
  }

  const refreshHover = () => {
    if (!pointer || capture || hoverFrame !== undefined) {
      return
    }

    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = undefined
      if (pointer && !capture) {
        runtime.actions.hover(pickId(pointer.x, pointer.y))
      }
    })
  }

  releases.push(runtime.apis.subscribeToFrameComplete(refreshHover))
  releases.push(() => {
    pointer = null
    if (hoverFrame !== undefined) {
      cancelAnimationFrame(hoverFrame)
    }

    hoverFrame = undefined
  })

  const locate = (raw: RawInputEvent) => {
    // A gesture may represent a centroid rather than the last contact.
    const { clientX: x, clientY: y } =
      raw.type === InputType.POINTER && raw.source?.kind === 'pointer'
        ? raw.source.event
        : raw.pointer
    const point = { x, y }

    if (!pointer || pointer.x !== point.x || pointer.y !== point.y) {
      alternateId = null
    }

    pointer = point

    return point
  }

  const transport = (raw: RawInputEvent) => {
    const point = locate(raw)
    const input: CanvasInput = {
      point,
      button: raw.pointer.button,
      modifiers: raw.modifiers,
      pan: space,
      alternateId
    }

    raw.detail = { canvas: input }
  }

  releases.push(
    runtime.apis.registerInputKeyCombinations(
      withCanvasGestures({
        'model.navigation.hover': [
          {
            type: InputType.POINTER,
            keys: [PointerKey.LEFT_MOUSE_MOVE],

            callback(raw) {
              locate(raw)
              refreshHover()
            }
          }
        ],
        'model.navigation.gesture': [
          {
            type: InputType.GESTURE,
            keys: [GestureKey.PAN],

            callback(raw) {
              runtime.actions.pan(raw.pointer.deltaX, raw.pointer.deltaY)
            }
          },
          {
            type: InputType.GESTURE,
            keys: [GestureKey.PINCH],

            callback(raw) {
              if (raw.gesture) {
                runtime.actions.zoom(1 / raw.gesture.scale, {
                  x: raw.pointer.clientX,
                  y: raw.pointer.clientY
                })
              }
            }
          },
          {
            type: InputType.GESTURE,
            keys: [GestureKey.ROTATE],

            callback(raw) {
              if (raw.gesture) {
                runtime.actions.orbit(-raw.gesture.rotation, 0)
              }
            }
          }
        ],
        'model.navigation.zoom': [
          {
            type: InputType.WHEEL,
            keys: [PointerKey.WHEEL],

            callback(raw) {
              if (capture || raw.modifiers.alt || raw.modifiers.meta) {
                return false
              }

              let delta = raw.pointer.deltaY

              if (raw.source?.kind === 'wheel') {
                const { deltaMode, deltaY } = raw.source.event

                delta = deltaY
                if (deltaMode === WheelEvent.DOM_DELTA_LINE) {
                  delta *= 16
                } else if (deltaMode === WheelEvent.DOM_DELTA_PAGE) {
                  delta *= canvas.clientHeight
                }
              }

              runtime.actions.zoom(
                Math.exp(Math.max(-100, Math.min(100, delta)) * 0.002),
                { x: raw.pointer.clientX, y: raw.pointer.clientY }
              )
            }
          }
        ],
        [InputSystemEvents.INPUT_DRAG_START]: [
          PointerKey.LEFT_MOUSE_DOWN,
          PointerKey.MIDDLE_MOUSE_DOWN,
          PointerKey.RIGHT_MOUSE_DOWN
        ].map((key) => ({
          type: InputType.POINTER,
          keys: [key],
          callback: transport
        })),
        [InputSystemEvents.INPUT_DRAG_UPDATE]: [
          [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE],
          [PointerKey.MIDDLE_MOUSE_DOWN, PointerKey.MIDDLE_MOUSE_MOVE],
          [PointerKey.RIGHT_MOUSE_DOWN, PointerKey.RIGHT_MOUSE_MOVE]
        ].map((keys) => ({
          type: InputType.POINTER,
          keys,
          dragThreshold: 4,
          callback: transport
        })),
        [InputSystemEvents.INPUT_DRAG_END]: [
          PointerKey.LEFT_MOUSE_UP,
          PointerKey.MIDDLE_MOUSE_UP,
          PointerKey.RIGHT_MOUSE_UP
        ].map((key) => ({
          type: InputType.POINTER,
          keys: [key],
          callback: transport
        }))
      })
    )
  )

  listen(canvas, 'pointerdown', (event) => {
    const e = event as PointerEvent

    if (e.defaultPrevented || capture || ![0, 1, 2].includes(e.button)) {
      return
    }

    const heldPan = space

    host.focus({ preventScroll: true })
    space = heldPan
    capture = { id: e.pointerId }
    canvas.setPointerCapture(e.pointerId)
  })
  listen(canvas, 'pointerup', (event) => {
    const e = event as PointerEvent

    if (capture?.id !== e.pointerId) {
      return
    }

    capture = undefined
  })
  listen(canvas, 'pointerleave', () => {
    pointer = null
    runtime.actions.hover(null)
  })
  for (const name of ['pointercancel', 'lostpointercapture']) {
    listen(host, name, (event) => {
      if ((event as PointerEvent).pointerId === capture?.id) {
        pointer = null
        runtime.actions.hover(null)
        cancel()
        if (creationTool(mode)) {
          setMode('select')
        }
      }
    })
  }

  listen(host, 'contextmenu', (e) => e.preventDefault())
  listen(window, 'blur', () => {
    pointer = null
    space = false
    runtime.actions.hover(null)
    cancel()
    if (creationTool(mode)) {
      setMode('select')
    }
  })
  listen(document, 'visibilitychange', () => {
    if (document.hidden) {
      pointer = null
      runtime.actions.hover(null)
      space = false
      cancel()
      if (creationTool(mode)) {
        setMode('select')
      }
    }
  })
  const codes = [
    ...CreationTools.map(({ key }) => key),
    'Tab',
    'Space',
    'KeyV',
    'KeyH',
    'KeyO',
    'KeyF',
    'Home',
    'Digit0',
    'Digit1',
    'Digit3',
    'Digit7',
    'KeyZ',
    'KeyS',
    'KeyY',
    'KeyD',
    'KeyG',
    'KeyA',
    'Delete',
    'Backspace',
    'Escape',
    'Slash'
  ] as const

  const mapped = (code: (typeof codes)[number]) => keyMap.mapKey(code)

  releases.push(
    runtime.apis.registerInputKeyCombinations({
      'model.navigation.keys': [
        {
          type: InputType.KEYBOARD,
          keyboardMode: 'held',
          keys: codes.map(mapped),

          callback: (raw: RawInputEvent) => {
            const k = raw.keyboard

            if (!k) {
              return false
            }

            if (k.phase === 'cancel') {
              space = false
              cancel()

              return false
            }

            const target = k.target

            if (
              k.isComposing ||
              (target instanceof Element &&
                target.closest(
                  'input,textarea,select,[contenteditable="true"],dialog[open],[data-editor-input],[data-color-picker],#view-cube'
                ))
            ) {
              return false
            }

            const code = codes.find((c) => mapped(c) === k.changedKey)

            if (code === 'Tab' && k.phase === 'down' && pointer && !capture) {
              const hits = hitsAt(pointer.x, pointer.y)
              const current =
                alternateId ??
                runtime.apis.getUIProperty<string | null>(ViewKeys.hovered)

              if (hits.length) {
                alternateId =
                  hits[(hits.indexOf(current ?? '') + 1) % hits.length]
                runtime.actions.hover(alternateId)
              }

              return true
            }

            if (code === 'Space') {
              space = k.phase !== 'up'

              return true
            }

            if (k.phase !== 'down' || k.repeat || !code) {
              return false
            }

            const m = raw.modifiers,
              primary = m.ctrl !== m.meta

            if (m.alt || (m.ctrl && m.meta)) {
              return false
            }

            const command = keyboardCommand(code, m)

            if (command) {
              invokeSettled(command)

              return true
            }

            if (primary) {
              return false
            }

            if (m.shift && code !== 'Slash') {
              return false
            }

            const create = CreationTools.find((tool) => tool.key === code)

            if (create) {
              setMode(create.id)
            } else if (code === 'KeyV') {
              setMode('select')
            } else if (code === 'KeyH') {
              setMode('pan')
            } else if (code === 'KeyO') {
              setMode('orbit')
            } else if (code === 'KeyF') {
              invokeSettled('focus')
            } else if (code === 'Home') {
              invokeSettled('fit')
            } else if (code === 'Escape') {
              cancel()
              if (creationTool(mode)) {
                setMode('select')
              }

              invokeSettled('cancel-selection')
            } else if (code === 'Delete' || code === 'Backspace') {
              invokeSettled('delete')
            } else if (code === 'Slash') {
              commands.invoke('help')
            } else if (
              code === 'Digit0' ||
              code === 'Digit1' ||
              code === 'Digit3' ||
              code === 'Digit7'
            ) {
              cancel()
              const views = {
                Digit0: 'perspective',
                Digit1: 'front',
                Digit3: 'right',
                Digit7: 'top'
              } as const

              runtime.actions.view(views[code])
            } else {
              return false
            }

            return true
          }
        }
      ]
    })
  )

  const projectMode = (value: ModelTool) => {
    mode = value
    host.dataset.mode = creationTool(value) ? 'create' : value
  }

  releases.push(
    runtime.apis.onUIPropertyChange<ModelTool>(ViewKeys.tool, projectMode)
  )
  projectMode(mode)

  return {
    setMode,

    dispose: () => {
      cancel()
      releases.reverse().forEach((fn) => fn())
    }
  }
}

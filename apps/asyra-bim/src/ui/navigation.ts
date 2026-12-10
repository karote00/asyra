import { keyboardCommand } from './commands.js'
import { CreationTools, creationTool, type ModelTool } from '../domain/tools.js'
import { keyMap } from '@asyra/core'
import { InputType, type RawInputEvent } from '@asyra/utils'
import { ViewKeys, type ModelRuntime } from '../init/runtime.js'

export type NavigationMode = ModelTool

/** Host gestures route to registered Feature APIs; no document or camera copy. */
export function bindNavigation(
  host: HTMLElement,
  runtime: ModelRuntime,
  commands: {
    invoke: (id: string) => void
    mode: (value: NavigationMode) => void
  }
) {
  const releases: (() => void)[] = []
  let mode = runtime.core.getUIProperty<ModelTool>(ViewKeys.tool) ?? 'select',
    space = false
  let pointer: { x: number; y: number } | null = null
  let hoverFrame: number | undefined
  let alternateId: string | null = null
  let drag:
    | {
        id: number
        x: number
        y: number
        lastX: number
        lastY: number
        moved: boolean
        kind: NavigationMode
        select: boolean
        toggle: boolean
        additive: boolean
        hit: string | null
        modeling: boolean
        accepted?: Promise<boolean>
        plane?: readonly [number, number, number]
      }
    | undefined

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

  const cancel = (preserveCreation = false) => {
    const id = drag?.id

    drag = undefined
    runtime.actions.endNavigation()
    const completion = preserveCreation
      ? Promise.resolve()
      : runtime.actions.finishGesture()

    void completion.catch(report)

    runtime.actions.marquee(null)
    if (id !== undefined && host.hasPointerCapture(id)) {
      host.releasePointerCapture(id)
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

  const area = (x: number, y: number) => {
    const rect = host.getBoundingClientRect()

    return {
      start: { x: (drag?.x ?? x) - rect.left, y: (drag?.y ?? y) - rect.top },
      end: { x: x - rect.left, y: y - rect.top }
    }
  }

  const hitsAt = (x: number, y: number) => {
    const ray = runtime.core.getSpatialRayAtClientPoint({ x, y })

    return ray
      ? [
          ...new Set(
            runtime.core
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

    const hit = runtime.core.pickSpatialAtClientPoint({ x, y })

    return hit?.kind === 'spatial' ? (hit.hit.elementId ?? null) : null
  }

  const refreshHover = () => {
    if (!pointer || drag || hoverFrame !== undefined) {
      return
    }

    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = undefined
      if (pointer && !drag) {
        runtime.actions.hover(pickId(pointer.x, pointer.y))
      }
    })
  }

  releases.push(runtime.core.subscribeToFrameComplete(refreshHover))
  releases.push(() => {
    pointer = null
    if (hoverFrame !== undefined) {
      cancelAnimationFrame(hoverFrame)
    }

    hoverFrame = undefined
  })

  listen(host, 'pointerdown', (event) => {
    const e = event as PointerEvent

    if (drag || ![0, 1, 2].includes(e.button)) {
      return
    }

    if (e.button !== 0 || e.altKey) {
      e.preventDefault()
    }

    // Focus transfer cancels held keyboard state; retain this gesture's intent first.
    const heldPan = space

    host.focus({ preventScroll: true })
    runtime.actions.hover(null)
    let kind = mode

    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      kind = e.shiftKey ? 'pan' : 'orbit'
    } else if (e.button === 2 || heldPan) {
      kind = 'pan'
    } else if (e.ctrlKey || e.metaKey || (e.shiftKey && !creationTool(mode))) {
      kind = 'select'
    }

    const moveTarget =
      kind === 'select' && !(e.metaKey || e.ctrlKey || e.shiftKey)
        ? runtime.actions.resolveMoveTarget({ x: e.clientX, y: e.clientY })
        : null

    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      kind,
      select:
        e.button === 0 &&
        !e.altKey &&
        !heldPan &&
        mode !== 'pan' &&
        !creationTool(mode),
      toggle: e.ctrlKey || e.metaKey || e.shiftKey,
      additive: e.ctrlKey || e.metaKey || e.shiftKey,
      hit:
        moveTarget?.id ??
        (kind === 'select' ? pickId(e.clientX, e.clientY) : null),
      plane: moveTarget?.plane,
      modeling: false
    }
    host.setPointerCapture(e.pointerId)
    if (creationTool(kind)) {
      const current = drag

      current.modeling = true
      current.accepted = runtime.actions.beginGesture(
        { x: e.clientX, y: e.clientY },
        null
      )
      void current.accepted
        .then((accepted) => {
          if (drag === current && !accepted) {
            current.modeling = false
          }
        })
        .catch((error) => {
          if (drag === current) {
            cancel()
          }

          report(error)
        })
    }
  })
  listen(host, 'pointermove', (event) => {
    const e = event as PointerEvent

    if (!pointer || pointer.x !== e.clientX || pointer.y !== e.clientY) {
      alternateId = null
    }

    pointer = { x: e.clientX, y: e.clientY }
    if (!drag) {
      refreshHover()

      return
    }

    if (e.pointerId !== drag.id) {
      return
    }

    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) {
      return
    }

    if (
      !drag.moved &&
      !drag.modeling &&
      (creationTool(drag.kind) ||
        (drag.kind === 'select' && drag.hit && !drag.additive))
    ) {
      const current = drag

      current.modeling = true
      current.accepted = runtime.actions.beginGesture(
        { x: current.x, y: current.y },
        current.hit,
        current.plane
      )
      void current.accepted
        .then((accepted) => {
          if (drag === current && !accepted) {
            current.modeling = false
          }
        })
        .catch((error) => {
          if (drag === current) {
            cancel()
          }

          report(error)
        })
    }

    if (!drag.moved && (drag.kind === 'pan' || drag.kind === 'orbit')) {
      runtime.actions.beginNavigation({ x: drag.x, y: drag.y })
    }

    drag.moved = true
    const dx = e.clientX - drag.lastX,
      dy = e.clientY - drag.lastY

    if (drag.modeling) {
      const current = drag

      void runtime.actions
        .updateGesture({ x: e.clientX, y: e.clientY })
        .catch((error) => {
          if (drag === current) {
            cancel()
          }

          report(error)
        })
    } else if (drag.kind === 'select') {
      runtime.actions.marquee(area(e.clientX, e.clientY))
    } else if (drag.kind === 'pan') {
      runtime.actions.pan(dx, dy)
    } else if (drag.kind === 'orbit') {
      runtime.actions.orbit(-dx * 0.006, -dy * 0.006)
    }

    drag.lastX = e.clientX
    drag.lastY = e.clientY
  })
  listen(host, 'pointerup', (event) => {
    const e = event as PointerEvent

    if (!drag || e.pointerId !== drag.id) {
      return
    }

    if (drag.modeling) {
      const current = drag
      const creating = Boolean(creationTool(current.kind))
      const update = runtime.actions.updateGesture(
        {
          x: current.moved ? e.clientX : current.x,
          y: current.moved ? e.clientY : current.y
        },
        creating && !current.moved
      )
      // Enqueue the final sample and end synchronously; Framework owns their order.
      const end = runtime.actions.finishGesture(true)

      cancel(true)
      void Promise.all([current.accepted ?? true, update, end])
        .then(([accepted]) => {
          if (
            creating &&
            accepted &&
            runtime.core.getUIProperty(ViewKeys.tool) === current.kind
          ) {
            setMode('select')
          }
        })
        .catch(report)

      return
    }

    if (!drag.moved && creationTool(drag.kind)) {
      try {
        void runtime.actions.place({ x: e.clientX, y: e.clientY }).catch(report)
      } catch (error) {
        runtime.status(
          `Not applied - ${error instanceof Error ? error.message : String(error)}`
        )
      }
    }

    if (!drag) {
      return
    }

    if (!drag.moved && drag.select) {
      runtime.actions.select(pickId(e.clientX, e.clientY), {
        toggle: drag.toggle
      })
    }

    if (drag.moved && drag.kind === 'select') {
      runtime.actions.selectArea(area(e.clientX, e.clientY), drag.additive)
    }

    cancel(Boolean(creationTool(mode) && runtime.actions.hasCreationPoint()))
  })
  listen(host, 'pointerleave', () => {
    pointer = null
    runtime.actions.hover(null)
  })
  for (const name of ['pointercancel', 'lostpointercapture']) {
    listen(host, name, (event) => {
      if ((event as PointerEvent).pointerId === drag?.id) {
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
  listen(
    host,
    'wheel',
    (event) => {
      const e = event as WheelEvent

      if (e.altKey || e.metaKey) {
        return
      }

      e.preventDefault()
      if (drag) {
        return
      }

      let unit = 1

      if (e.deltaMode === 1) {
        unit = 16
      }

      if (e.deltaMode === 2) {
        unit = host.clientHeight
      }

      const delta = e.deltaY * unit

      runtime.actions.zoom(
        Math.exp(Math.max(-100, Math.min(100, delta)) * 0.002),
        { x: e.clientX, y: e.clientY }
      )
    },
    { passive: false, capture: true }
  )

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
    runtime.core.registerInputKeyCombinations({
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

            if (code === 'Tab' && k.phase === 'down' && pointer && !drag) {
              const hits = hitsAt(pointer.x, pointer.y)
              const current =
                alternateId ??
                runtime.core.getUIProperty<string | null>(ViewKeys.hovered)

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
    cancel()
    mode = value
    host.dataset.mode = creationTool(value) ? 'create' : value
    commands.mode(value)
  }

  releases.push(
    runtime.core.onUIPropertyChange<ModelTool>(ViewKeys.tool, projectMode)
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

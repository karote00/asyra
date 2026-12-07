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

  const cancel = (preserveCreation = false) => {
    const id = drag?.id

    drag = undefined
    runtime.actions.endNavigation()
    if (!preserveCreation) {
      runtime.actions.finishGesture()
    }

    runtime.actions.marquee(null)
    if (id !== undefined && host.hasPointerCapture(id)) {
      host.releasePointerCapture(id)
    }

    refreshHover()
  }

  const setMode = (value: NavigationMode) => {
    runtime.actions.setTool(value)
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
      hit: kind === 'select' ? pickId(e.clientX, e.clientY) : null,
      modeling: false
    }
    host.setPointerCapture(e.pointerId)
    if (creationTool(kind)) {
      try {
        drag.modeling = runtime.actions.beginGesture(
          { x: e.clientX, y: e.clientY },
          null
        )
      } catch (error) {
        runtime.status(`Not applied - ${String(error)}`)
        cancel()
      }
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
      drag.modeling = runtime.actions.beginGesture(
        { x: drag.x, y: drag.y },
        drag.hit
      )
    }

    if (!drag.moved && (drag.kind === 'pan' || drag.kind === 'orbit')) {
      runtime.actions.beginNavigation({ x: drag.x, y: drag.y })
    }

    drag.moved = true
    const dx = e.clientX - drag.lastX,
      dy = e.clientY - drag.lastY

    if (drag.modeling) {
      try {
        runtime.actions.updateGesture({ x: e.clientX, y: e.clientY })
      } catch (error) {
        runtime.status(`Not applied - ${String(error)}`)
        cancel()

        return
      }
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
      const creating = Boolean(creationTool(drag.kind))

      if (creating) {
        try {
          // A click uses the anchor/default; a drag applies its final endpoint.
          runtime.actions.updateGesture(
            {
              x: drag.moved ? e.clientX : drag.x,
              y: drag.moved ? e.clientY : drag.y
            },
            !drag.moved
          )
        } catch (error) {
          runtime.status(`Not applied - ${String(error)}`)
          cancel()

          return
        }
      }

      const completed = Boolean(runtime.actions.createdId())

      runtime.actions.finishGesture(!creating || completed)
      cancel()
      if (creating && completed) {
        setMode('select')
      }

      return
    }

    if (!drag.moved && creationTool(drag.kind)) {
      try {
        runtime.actions.place({ x: e.clientX, y: e.clientY })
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

            if (primary) {
              if (code === 'KeyB' && !m.shift) {
                cancel()
                commands.invoke('component-beam')
              } else if (code === 'KeyA' && !m.shift) {
                commands.invoke('select-all')
              } else if (code === 'KeyZ') {
                commands.invoke(m.shift ? 'redo' : 'undo')
              } else if (code === 'KeyY' && m.ctrl && !m.shift) {
                commands.invoke('redo')
              } else if (code === 'KeyD' && !m.shift) {
                commands.invoke('duplicate')
              } else if (code === 'Digit1' && !m.shift) {
                cancel()
                commands.invoke('fit')
              } else if (code === 'KeyS' && !m.shift) {
                commands.invoke('retry-save')
              } else {
                return false
              }

              return true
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
              cancel()
              commands.invoke('focus')
            } else if (code === 'Home') {
              cancel()
              commands.invoke('fit')
            } else if (code === 'Escape') {
              cancel()
              if (creationTool(mode)) {
                setMode('select')
              }

              commands.invoke('cancel-selection')
            } else if (code === 'Delete' || code === 'Backspace') {
              commands.invoke('delete')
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

import { ViewKeys } from '../init/view-keys.js'
import { MemberKeys } from '../domain/member.js'
import type { ElementViewMap } from '../derived-state/ui.js'
import type { MoveHierarchyRequest } from '@asyra/utils'
import type { ModelRuntime } from '../init/runtime.js'

/** One panel gesture owns either blank-space selection or hierarchy movement. */
export function bindTreePointer(
  host: HTMLElement,
  runtime: ModelRuntime,
  visibleIds: () => readonly string[],
  rowHeight: number,
  selectedIds: () => readonly string[]
) {
  const { actions, apis } = runtime

  const tree = () => apis.getUIProperty<ElementViewMap>(ViewKeys.tree) ?? {}

  const releases: (() => void)[] = []
  const overlay = document.createElement('div')

  overlay.className =
    'pointer-events-none absolute z-10 border border-accent bg-accent/10'
  overlay.hidden = true
  host.append(overlay)
  let suppressClick = false
  let clickTimer: ReturnType<typeof setTimeout> | undefined
  let frame: number | undefined
  let session: {
    pointer: number
    x: number
    y: number
    startY: number
    currentX: number
    currentY: number
    source: string | null
    ids: readonly string[]
    initial: readonly string[]
    additive: boolean
    active: boolean
  } | null = null
  let drop: MoveHierarchyRequest | null = null

  const listen = (
    target: EventTarget,
    name: string,
    callback: EventListener,
    capture = false
  ) => {
    target.addEventListener(name, callback, capture)
    releases.push(() => target.removeEventListener(name, callback, capture))
  }

  const rowAt = (target: EventTarget | null) => {
    const row =
      target instanceof Element
        ? target.closest<HTMLElement>('[data-id]')
        : null

    return row && host.contains(row) ? row : null
  }

  const finish = (rollback = false) => {
    const previous = session

    session = null
    drop = null
    overlay.hidden = true
    delete overlay.dataset.treeMarquee
    delete overlay.dataset.treeDrop
    host.style.cursor = ''
    if (frame !== undefined) {
      cancelAnimationFrame(frame)
    }

    frame = undefined
    if (previous && host.hasPointerCapture(previous.pointer)) {
      host.releasePointerCapture(previous.pointer)
    }

    if (rollback && previous?.active && !previous.source) {
      actions.selectMany(previous.initial)
    }
  }

  const suppress = () => {
    suppressClick = true
    clearTimeout(clickTimer)
    clickTimer = setTimeout(() => {
      suppressClick = false
    }, 0)
  }

  const update = () => {
    const s = session

    if (!s?.active) {
      return
    }

    const rect = host.getBoundingClientRect()
    const x = Math.max(0, Math.min(rect.width, s.currentX - rect.left))
    const y =
      Math.max(0, Math.min(rect.height, s.currentY - rect.top)) + host.scrollTop

    overlay.hidden = false
    if (!s.source) {
      overlay.dataset.treeMarquee = ''
      const left = Math.min(s.x - rect.left, x)
      const top = Math.min(s.startY, y)
      const bottom = Math.max(s.startY, y)

      Object.assign(overlay.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${Math.abs(x - (s.x - rect.left))}px`,
        height: `${bottom - top}px`
      })
      const ids = visibleIds()
      const hits = new Set(s.additive ? s.initial : [])
      const first = Math.max(0, Math.floor(top / rowHeight))
      const last = Math.min(ids.length - 1, Math.floor(bottom / rowHeight))

      for (let index = first; index <= last; index++) {
        hits.add(ids[index])
      }

      actions.selectMany([...hits])

      return
    }

    overlay.dataset.treeDrop = ''
    delete overlay.dataset.treeMarquee
    drop = null
    if (
      s.currentX < rect.left ||
      s.currentX > rect.right ||
      s.currentY < rect.top ||
      s.currentY > rect.bottom
    ) {
      overlay.hidden = true

      return
    }

    const row = rowAt(document.elementFromPoint(s.currentX, s.currentY))
    const target = row?.dataset.id
    const entry = target ? tree()[target] : undefined
    const bounds = row?.getBoundingClientRect()
    const inside = Boolean(
      entry?.type === MemberKeys.group &&
      bounds &&
      s.currentY > bounds.top + rowHeight / 4 &&
      s.currentY < bounds.bottom - rowHeight / 4
    )
    const parent =
      inside && target
        ? target
        : (entry?.parentId ?? apis.getCurrentWorkspaceId())
    const moved = new Set(s.ids)
    let ancestor: string | undefined = parent

    while (ancestor) {
      if (moved.has(ancestor)) {
        overlay.hidden = true

        return
      }

      ancestor = tree()[ancestor]?.parentId
    }

    if (target && moved.has(target)) {
      overlay.hidden = true

      return
    }

    const siblings = (
      tree()[parent]?.children ??
      (apis.getUIProperty<string[]>(ViewKeys.treeIds) ?? []).filter(
        (id) => tree()[id]?.parentId === parent
      )
    ).filter((id) => !moved.has(id))
    let index = siblings.length
    const after = Boolean(bounds && s.currentY >= bounds.top + rowHeight / 2)

    if (!inside && target) {
      index = siblings.indexOf(target) + (after ? 1 : 0)
    }

    if (index < 0) {
      overlay.hidden = true

      return
    }

    drop = { elementIds: s.ids, targetParentId: parent, targetIndex: index }
    const top = bounds
      ? bounds.top -
        rect.top +
        host.scrollTop +
        (!inside && after ? rowHeight : 0)
      : visibleIds().length * rowHeight

    Object.assign(overlay.style, {
      left: '0px',
      top: `${top}px`,
      width: `${host.clientWidth}px`,
      height: inside ? `${rowHeight}px` : '2px'
    })
  }

  const scroll = () => {
    frame = undefined
    if (!session?.active) {
      return
    }

    const rect = host.getBoundingClientRect()
    let delta = 0

    if (session.currentY < rect.top + 24) {
      delta = -8
    } else if (session.currentY > rect.bottom - 24) {
      delta = 8
    }

    if (delta) {
      host.scrollTop += delta
      update()
    }

    frame = requestAnimationFrame(scroll)
  }

  listen(host, 'pointerdown', (event) => {
    const e = event as PointerEvent

    if (e.button !== 0 || session) {
      return
    }

    const row = rowAt(e.target)
    const source = row?.dataset.id ?? null
    const initial = [...selectedIds()]
    let ids: readonly string[] = source ? [source] : []

    if (source && initial.includes(source)) {
      ids = initial
    }

    const rect = host.getBoundingClientRect()

    session = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startY: e.clientY - rect.top + host.scrollTop,
      currentX: e.clientX,
      currentY: e.clientY,
      source,
      ids,
      initial,
      additive: e.metaKey || e.ctrlKey || e.shiftKey,
      active: false
    }
    if (!source) {
      e.preventDefault()
    }
  })
  listen(window, 'pointermove', (event) => {
    const e = event as PointerEvent
    const s = session

    if (!s || e.pointerId !== s.pointer) {
      return
    }

    s.currentX = e.clientX
    s.currentY = e.clientY
    if (!s.active && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 4) {
      return
    }

    e.preventDefault()
    if (!s.active) {
      s.active = true
      host.setPointerCapture(s.pointer)
      actions.hover(null)
      host.style.cursor = s.source ? 'grabbing' : 'crosshair'
      frame = requestAnimationFrame(scroll)
    }

    update()
  })
  listen(window, 'pointerup', (event) => {
    const e = event as PointerEvent
    const s = session

    if (!s || e.pointerId !== s.pointer) {
      return
    }

    if (s.active) {
      s.currentX = e.clientX
      s.currentY = e.clientY
      update()
      const request = drop

      suppress()
      finish()
      if (s.source && request) {
        try {
          actions.moveHierarchy(request)
        } catch (error) {
          runtime.status(`Not applied - ${String(error)}`)
        }
      }
    } else {
      finish()
      if (!s.source) {
        actions.select(null)
        suppress()
      }
    }
  })
  listen(
    host,
    'click',
    (event) => {
      if (suppressClick) {
        event.preventDefault()
        event.stopImmediatePropagation()
        suppressClick = false
      }
    },
    true
  )
  listen(host, 'selectstart', (event) => event.preventDefault())
  listen(window, 'keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Escape' && session) {
      suppress()
      finish(true)
    }
  })
  for (const name of ['pointercancel', 'lostpointercapture']) {
    listen(host, name, () => finish(true))
  }

  listen(window, 'blur', () => finish(true))
  listen(document, 'visibilitychange', () => {
    if (document.hidden) {
      finish(true)
    }
  })

  return () => {
    finish()
    clearTimeout(clickTimer)
    releases.forEach((release) => release())
    overlay.remove()
  }
}

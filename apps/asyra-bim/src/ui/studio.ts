import { studioShell } from './shell.js'
import { rowClasses, icon } from './controls.js'
import { bindNavigation } from './navigation.js'
import { startModel, ViewKeys, type ModelRuntime } from '../init/runtime.js'
import { defaultMember, admitMember, type Member } from '../domain/member.js'
import { taipei101, danjiangBridge, member, block } from '../demos/landmarks.js'

export async function mountStudio(root: HTMLElement) {
  root.innerHTML = studioShell()

  const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
    const found = root.querySelector<T>(`#${id}`)

    if (!found) {
      throw new Error(`Missing studio control: ${id}`)
    }

    return found
  }

  const runtime = await startModel(element('viewport'))
  const { core, model, actions } = runtime
  const releases: (() => void)[] = []
  let toastTimer: ReturnType<typeof setTimeout> | undefined

  releases.push(() => clearTimeout(toastTimer))

  const listen = (
    target: EventTarget,
    name: string,
    fn: EventListener,
    options?: AddEventListenerOptions
  ) => {
    target.addEventListener(name, fn, options)
    releases.push(() => target.removeEventListener(name, fn, options))
  }

  const selectedIds = () =>
    core.getUIProperty<string[]>(ViewKeys.selectedIds) ?? []

  const selected = () =>
    core.getUIProperty<string | null>(ViewKeys.selected) ?? null

  const perform = async (work: () => unknown, success: string) => {
    try {
      await work()
      runtime.status(success)
    } catch (error) {
      runtime.status(
        `Not applied - ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  const click = (id: string, work: () => unknown, success: string) =>
    listen(element(id), 'click', () => {
      void perform(work, success)
    })

  const rows = new Map<string, HTMLButtonElement>()

  const rowHeight = 34
  const rowOverscan = 5
  const memberList = element('members')
  const rowSurface = document.createElement('div')

  rowSurface.style.position = 'relative'
  memberList.append(rowSurface)
  let visibleIds: string[] = []
  let visibleIndex = new Map<string, number>()

  const updateRow = (id: string) => {
    const row = model.rows.get(id)

    if (!row) {
      return
    }

    let button = rows.get(id)

    if (!button) {
      button = document.createElement('button')
      button.className = rowClasses
      button.dataset.id = id
      button.onpointerdown = (event) => {
        if (event.button === 0 && event.ctrlKey) {
          event.preventDefault()
          actions.select(id, { toggle: true })
        }
      }

      button.oncontextmenu = (event) => {
        if (event.ctrlKey) {
          event.preventDefault()
        }
      }

      button.onclick = (event) => {
        if (event.ctrlKey) {
          return
        }

        actions.select(id, {
          toggle: event.metaKey,
          range: event.shiftKey ? visibleIds : undefined
        })
      }

      button.onpointerenter = () => actions.hover(id)
      button.onpointerleave = () => actions.hover(null)
      button.ondblclick = () => actions.fit(id)
      rows.set(id, button)
      rowSurface.append(button)
    }

    button.replaceChildren()
    const glyph = document.createElement('span')

    glyph.className = 'shrink-0 text-muted [&_svg]:size-3.5'
    glyph.innerHTML = icon('cube')
    const name = document.createElement('span')

    name.className = 'min-w-0 truncate'
    name.textContent = row.member.name
    button.append(glyph, name)
    button.title = `${row.member.role} - ${row.member.geometry.kind}`
    button.style.position = 'absolute'
    button.style.height = `${rowHeight}px`
    button.style.top = `${(visibleIndex.get(id) ?? 0) * rowHeight}px`
    button.setAttribute(
      'aria-posinset',
      String((visibleIndex.get(id) ?? 0) + 1)
    )
    button.setAttribute('aria-setsize', String(visibleIds.length))
    const pressed = selectedIds().includes(id)

    button.classList.toggle('selected', pressed)
    button.setAttribute('aria-pressed', String(pressed))
    button.toggleAttribute(
      'data-hovered',
      core.getUIProperty(ViewKeys.hovered) === id
    )
    if (core.getUIProperty(ViewKeys.hovered) === id) {
      button.dataset.hovered = 'true'
    }
  }

  const renderWindow = (changed: ReadonlySet<string> = new Set()) => {
    const first = Math.max(
      0,
      Math.floor(memberList.scrollTop / rowHeight) - rowOverscan
    )
    const end = Math.min(
      visibleIds.length,
      Math.ceil((memberList.scrollTop + memberList.clientHeight) / rowHeight) +
        rowOverscan
    )
    const wanted = new Set(visibleIds.slice(first, end))
    const focused =
      document.activeElement instanceof HTMLButtonElement
        ? document.activeElement.dataset.id
        : undefined

    if (
      focused &&
      visibleIndex.has(focused) &&
      memberList.contains(document.activeElement)
    ) {
      wanted.add(focused)
    }

    for (const [id, button] of rows) {
      if (!wanted.has(id)) {
        if (core.getUIProperty(ViewKeys.hovered) === id) {
          actions.hover(null)
        }

        button.remove()
        rows.delete(id)
      }
    }

    for (const id of wanted) {
      if (!rows.has(id) || changed.has(id)) {
        updateRow(id)
      }
    }

    // Preserve DOM reading order independently of the order in which rows mount.
    const ordered = [...rows].sort(
      ([a], [b]) => (visibleIndex.get(a) ?? 0) - (visibleIndex.get(b) ?? 0)
    )

    ordered.forEach(([, button], index) => {
      if (rowSurface.children[index] !== button) {
        rowSurface.insertBefore(button, rowSurface.children[index] ?? null)
      }
    })
  }

  const filter = () => {
    const query = element<HTMLInputElement>('search').value.toLowerCase()

    visibleIds = [...model.rows]
      .filter(([, row]) => row.member.name.toLowerCase().includes(query))
      .map(([id]) => id)
    visibleIndex = new Map(visibleIds.map((id, index) => [id, index]))
    rowSurface.style.height = `${visibleIds.length * rowHeight}px`
    memberList.scrollTop = Math.min(
      memberList.scrollTop,
      Math.max(0, visibleIds.length * rowHeight - memberList.clientHeight)
    )
    renderWindow(new Set(rows.keys()))
  }

  const renderMembers = (ids: readonly string[], membership = true) => {
    if (membership || element<HTMLInputElement>('search').value) {
      filter()
    } else {
      renderWindow(new Set(ids))
    }

    element('count').textContent = String(model.rows.size)
    element('scene-empty').hidden = model.rows.size > 0
  }

  listen(memberList, 'scroll', () => renderWindow())
  const treeResize = new ResizeObserver(() => renderWindow())

  treeResize.observe(memberList)
  releases.push(() => treeResize.disconnect())

  const field = (
    label: string,
    name: string,
    value: string | number,
    numeric = false,
    parent: HTMLElement = element('fields')
  ) => {
    const wrapper = document.createElement('label')

    wrapper.className = `flex min-w-0 flex-col gap-1.5 text-[11px] text-muted ${!numeric ? 'col-span-2' : ''}`
    wrapper.textContent = label
    const input = document.createElement('input')

    input.className = 'h-8 w-full text-xs text-ink tabular-nums'
    input.name = name
    input.value = String(value)
    input.required = true
    input.type = numeric ? 'number' : 'text'
    if (numeric) {
      input.step = 'any'
    }

    wrapper.append(input)
    parent.append(wrapper)
  }

  const renderInspector = () => {
    const row = model.rows.get(selected() ?? '')

    const count = selectedIds().length

    element('selection-summary').textContent =
      count > 1 ? `${count} members selected` : ''
    element('selection-summary').hidden = count < 2
    element('selection-actions').hidden = count === 0
    element('properties').hidden = !row
    element('empty').hidden = count > 0
    element('fields').replaceChildren()
    if (!row) {
      return
    }

    const m = row.member

    field('Name', 'name', m.name)

    ;['X', 'Y', 'Z'].forEach((axis, i) =>
      field(`${axis} position (m)`, `position-${i}`, m.position[i], true)
    )
    field('Colour (hex)', 'color', m.color.toString(16).padStart(6, '0'))
    const sub = document.createElement('h3')

    sub.className =
      'col-span-2 mt-1 border-t border-line pt-4 text-xs font-semibold capitalize'
    sub.textContent = 'Dimensions'
    element('fields').append(sub)
    for (const [key, value] of Object.entries(m.geometry)) {
      if (key === 'kind') {
        continue
      }

      field(
        key === 'openings'
          ? 'Openings (JSON, metres)'
          : `${key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())} (m)`,
        `geometry-${key}`,
        typeof value === 'number' ? value : JSON.stringify(value),
        typeof value === 'number'
      )
    }

    const advanced = document.createElement('details')

    advanced.className = 'col-span-2 border-t border-line pt-3'
    const summary = document.createElement('summary')

    summary.className = 'cursor-pointer text-xs text-muted'
    summary.textContent = 'Advanced properties'
    const content = document.createElement('div')

    content.className = 'mt-3 grid grid-cols-2 gap-3'
    advanced.append(summary, content)
    element('fields').append(advanced)
    field('Category', 'role', m.role, false, content)
    field(
      'Rotation quaternion (JSON)',
      'rotation',
      JSON.stringify(m.rotation),
      false,
      content
    )
  }

  const updateSelection = () => {
    const next = selectedIds()

    const selectedSet = new Set(next)

    for (const [id, button] of rows) {
      const pressed = selectedSet.has(id)

      if (button.getAttribute('aria-pressed') === String(pressed)) {
        continue
      }

      button.classList.toggle('selected', pressed)
      button.setAttribute('aria-pressed', String(pressed))
    }

    renderInspector()
  }

  const onChange = (ids: readonly string[], membership: boolean) => {
    renderMembers(ids, membership)
    if (ids.includes(selected() ?? '')) {
      renderInspector()
    }
  }

  model.listeners.add(onChange)
  releases.push(() => model.listeners.delete(onChange))
  releases.push(core.onUIPropertyChange(ViewKeys.selectedIds, updateSelection))
  let previousHover: string | null = null

  releases.push(
    core.onUIPropertyChange<string | null>(ViewKeys.hovered, (id) => {
      if (previousHover) {
        rows.get(previousHover)?.removeAttribute('data-hovered')
      }

      if (id) {
        rows.get(id)?.setAttribute('data-hovered', 'true')
      }

      previousHover = id
    })
  )
  releases.push(
    core.onUIPropertyChange<string>(ViewKeys.direction, (value) => {
      element<HTMLSelectElement>('view-direction').value = value
    })
  )
  releases.push(
    core.onUIPropertyChange<string>(ViewKeys.status, (text) => {
      element('status').textContent = text
      element('status').hidden = false
      if (toastTimer) {
        clearTimeout(toastTimer)
      }

      if (!text.startsWith('Not applied')) {
        toastTimer = setTimeout(() => {
          element('status').hidden = true
        }, 3500)
      }
    })
  )

  const renderSaveStatus = () => {
    const dirty = core.getUIProperty<boolean>(ViewKeys.dirty)

    let label = core.getUIProperty(ViewKeys.saved) ? 'Saved' : 'Not saved'

    if (dirty) {
      label = 'Unsaved changes'
    }

    element('saved').textContent = label
    element('save-indicator').title = label
    element('save-indicator').className =
      `mr-2 size-2 rounded-full ${dirty ? 'bg-amber-500' : 'bg-emerald-500'}`
  }

  releases.push(core.onUIPropertyChange(ViewKeys.dirty, renderSaveStatus))
  releases.push(core.onUIPropertyChange(ViewKeys.saved, renderSaveStatus))
  listen(element('search'), 'input', filter)
  listen(element('members'), 'keydown', (event) => {
    const e = event as KeyboardEvent

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      return
    }

    e.preventDefault()
    const focused = (document.activeElement as HTMLButtonElement)?.dataset.id
    let index = focused ? (visibleIndex.get(focused) ?? -1) : -1

    if (e.key === 'Home') {
      index = 0
    } else if (e.key === 'End') {
      index = visibleIds.length - 1
    } else {
      index += e.key === 'ArrowDown' ? 1 : -1
    }

    index = Math.max(0, Math.min(visibleIds.length - 1, index))
    const id = visibleIds[index]

    if (!id) {
      return
    }

    const top = index * rowHeight

    if (top < memberList.scrollTop) {
      memberList.scrollTop = top
    } else if (
      top + rowHeight >
      memberList.scrollTop + memberList.clientHeight
    ) {
      memberList.scrollTop = top + rowHeight - memberList.clientHeight
    }

    renderWindow()
    rows.get(id)?.focus({ preventScroll: true })
    actions.select(id, {
      range: e.shiftKey ? visibleIds : undefined,
      toggle: e.metaKey || e.ctrlKey
    })
  })

  const demo = (members: readonly Member[]) => {
    actions.add(members, true)
    actions.select(null)
    actions.fit()
    element('workbench').dataset.pane = 'model'
  }

  click(
    'taipei',
    () => demo(taipei101()),
    'Taipei 101 - public-source reconstruction'
  )
  click(
    'bridge',
    () => demo(danjiangBridge()),
    'Danjiang Bridge - public-source reconstruction'
  )
  click('undo', actions.undo, 'Undo complete')
  click('redo', actions.redo, 'Redo complete')
  click('retry-save', actions.save, 'Automatic save retried')
  click(
    'open-file',
    () => element<HTMLInputElement>('import').click(),
    'Choose a model file'
  )
  element<HTMLButtonElement>('apply').type = 'submit'

  const showSaveError = () => {
    const error = core.getUIProperty<string>(ViewKeys.saveError)

    element('save-error').hidden = !error
    element('save-error-text').textContent = error ?? ''
  }

  releases.push(core.onUIPropertyChange(ViewKeys.saveError, showSaveError))
  showSaveError()

  const setPane = (pane: string) => {
    element('workbench').dataset.pane = pane
    for (const name of ['scene', 'model', 'properties']) {
      element(`pane-${name}`).setAttribute(
        'aria-current',
        String(name === pane)
      )
    }
  }

  for (const pane of ['scene', 'model', 'properties']) {
    listen(element(`pane-${pane}`), 'click', () => setPane(pane))
  }

  setPane('model')
  click(
    'help',
    () => element<HTMLDialogElement>('help-dialog').showModal(),
    'Navigation help opened'
  )
  click(
    'close-help',
    () => element<HTMLDialogElement>('help-dialog').close(),
    'Navigation help closed'
  )
  click(
    'theme',
    () => {
      document.documentElement.dataset.theme =
        document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    },
    'Colour theme changed'
  )
  listen(element('view-direction'), 'change', () =>
    actions.view(
      element<HTMLSelectElement>('view-direction').value as
        'front' | 'right' | 'top' | 'perspective'
    )
  )
  click('reopen', actions.reopen, 'Saved model reopened')
  click('fit', () => actions.fit(), 'Model fitted')
  click(
    'focus',
    () => {
      const ids = selectedIds()

      if (ids.length) {
        actions.fit(ids)
      }
    },
    'Selection fitted'
  )
  click(
    'add',
    () => {
      const kind = element<HTMLSelectElement>('kind').value
      const templates: Record<string, Member> = {
        column: defaultMember,
        beam: block('Beam', 6, 0.4, 0.3, [0, 3, 0], 0x9caab0, 'beam'),
        slab: block('Slab', 8, 0.25, 6, [0, 0, 0], 0xb1bbb9, 'slab'),
        wall: member('Wall with opening', 'wall', {
          kind: 'wall',
          width: 8,
          height: 3,
          thickness: 0.25,
          openings: [{ x: 2, y: 0.8, width: 2, height: 1.4 }]
        }),
        round: member('Round pier', 'pier', {
          kind: 'round',
          radius: 0.6,
          topRadius: 0.6,
          height: 5,
          tolerance: 0.001
        })
      }
      const [id] = actions.add([templates[kind]])

      actions.select(id)
      actions.fit(id)
      element('workbench').dataset.pane = 'properties'
    },
    'Member added'
  )
  listen(element('properties'), 'submit', (event) => {
    event.preventDefault()
    void perform(() => {
      const id = selected(),
        row = id && model.rows.get(id)

      if (!id || !row) {
        return
      }

      const values = new FormData(element<HTMLFormElement>('properties'))
      const geometry: Record<string, unknown> = {
        kind: row.member.geometry.kind
      }

      for (const [key, value] of Object.entries(row.member.geometry)) {
        if (key !== 'kind') {
          geometry[key] =
            typeof value === 'number'
              ? Number(values.get(`geometry-${key}`))
              : JSON.parse(String(values.get(`geometry-${key}`)))
        }
      }

      actions.edit(
        id,
        admitMember({
          name: String(values.get('name')),
          role: String(values.get('role')),
          position: [0, 1, 2].map((i) => Number(values.get(`position-${i}`))),
          rotation: JSON.parse(String(values.get('rotation'))),
          color: parseInt(String(values.get('color')), 16),
          geometry
        })
      )
    }, 'Member updated')
  })
  click('cancel', renderInspector, 'Draft cancelled')
  click(
    'delete',
    () => {
      const ids = selectedIds()

      if (ids.length) {
        actions.remove(ids)
      }
    },
    'Member deleted'
  )
  click(
    'duplicate',
    () => {
      const members = selectedIds()
        .map((id) => model.rows.get(id))
        .filter((row) => !!row)

      if (!members.length) {
        return
      }

      const ids = actions.add(
        members.map((row) => ({
          ...row.member,
          name: `${row.member.name} - copy`,
          position: [
            row.member.position[0] + 2,
            row.member.position[1],
            row.member.position[2]
          ]
        }))
      )

      actions.selectMany(ids)
    },
    'Member duplicated'
  )
  listen(element('import'), 'change', () => {
    void perform(async () => {
      const file = element<HTMLInputElement>('import').files?.[0]

      if (file) {
        actions.load(await file.text())
      }

      element<HTMLInputElement>('import').value = ''
    }, 'Model file opened')
  })
  click(
    'export',
    async () => {
      const document = await core.save(),
        url = URL.createObjectURL(
          new Blob([JSON.stringify({ version: '1.0.0', core: document })], {
            type: 'application/json'
          })
        )
      const link = window.document.createElement('a')

      link.href = url
      link.download = 'building-model.json'
      link.click()
      URL.revokeObjectURL(url)
    },
    'Model downloaded'
  )
  const viewport = element('viewport')

  viewport.tabIndex = 0
  const navigation = bindNavigation(viewport, runtime, {
    invoke: (id) => {
      if (id === 'select-all') {
        const inTree =
          element('members').contains(document.activeElement) ||
          document.activeElement === element('search')

        actions.selectMany(inTree ? visibleIds : [...model.rows.keys()])

        return
      }

      if (id === 'cancel-selection') {
        actions.select(null)
      } else {
        root.querySelector<HTMLButtonElement>(`#${id}`)?.click()
      }
    },

    mode: (value) => {
      for (const mode of ['select', 'pan', 'orbit']) {
        element(`mode-${mode}`).setAttribute(
          'aria-pressed',
          String(value === mode)
        )
      }
    }
  })

  releases.push(navigation.dispose)
  for (const mode of ['select', 'pan', 'orbit'] as const) {
    listen(element(`mode-${mode}`), 'click', () => navigation.setMode(mode))
  }

  renderMembers([...model.rows.keys()])
  renderSaveStatus()
  element('status').textContent = 'Ready - dimensions in metres'
  if (import.meta.env.DEV) {
    ;(window as unknown as { modelStudio: ModelRuntime }).modelStudio = runtime
  }

  const studio = {
    runtime,

    async dispose() {
      releases.reverse().forEach((fn) => fn())
      await runtime.dispose()
      root.replaceChildren()
    }
  }

  if (import.meta.env.DEV) {
    Object.assign(window, { modelStudioView: studio })
  }

  return studio
}

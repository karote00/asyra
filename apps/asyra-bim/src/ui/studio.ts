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

  const selected = () =>
    core.getUIProperty<string | null>(ViewKeys.selected) ?? null

  const perform = async (work: () => unknown, success: string) => {
    try {
      await work()
      runtime.flush()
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

  const filter = () => {
    const query = element<HTMLInputElement>('search').value.toLowerCase()

    rows.forEach((button) => {
      button.hidden = !button.textContent?.toLowerCase().includes(query)
    })
  }

  const renderMembers = (ids: readonly string[]) => {
    for (const id of ids) {
      const row = model.rows.get(id)

      if (!row) {
        rows.get(id)?.remove()
        rows.delete(id)
        continue
      }

      let button = rows.get(id)

      if (!button) {
        button = document.createElement('button')
        button.className = rowClasses
        button.dataset.id = id
        button.onclick = () => actions.select(id)
        rows.set(id, button)
        element('members').append(button)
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
      button.hidden = !row.member.name
        .toLowerCase()
        .includes(element<HTMLInputElement>('search').value.toLowerCase())
    }

    element('count').textContent = String(model.rows.size)
    element('scene-empty').hidden = model.rows.size > 0
  }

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

    element('properties').hidden = !row
    element('empty').hidden = !!row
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

  let previousSelection: string | null = null

  const updateSelection = () => {
    const next = selected()

    for (const id of [previousSelection, next]) {
      if (!id) {
        continue
      }

      const button = rows.get(id)

      button?.classList.toggle('selected', id === next)
      button?.setAttribute('aria-pressed', String(id === next))
    }

    previousSelection = next
    renderInspector()
  }

  const onChange = (ids: readonly string[]) => {
    renderMembers(ids)
    if (ids.includes(selected() ?? '')) {
      renderInspector()
    }
  }

  model.listeners.add(onChange)
  releases.push(() => model.listeners.delete(onChange))
  releases.push(core.onUIPropertyChange(ViewKeys.selected, updateSelection))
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
    const visible = [...rows.values()].filter((row) => !row.hidden)
    let index = visible.indexOf(document.activeElement as HTMLButtonElement)

    if (e.key === 'Home') {
      index = 0
    } else if (e.key === 'End') {
      index = visible.length - 1
    } else {
      index += e.key === 'ArrowDown' ? 1 : -1
    }

    const row = visible[Math.max(0, Math.min(visible.length - 1, index))]

    row?.focus()
    row?.click()
  })

  const demo = (members: readonly Member[]) => {
    actions.add(members, true)
    runtime.flush()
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
      const id = selected()

      if (id) {
        actions.fit(id)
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

      runtime.flush()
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
      const id = selected()

      if (id) {
        actions.remove(id)
      }
    },
    'Member deleted'
  )
  click(
    'duplicate',
    () => {
      const row = model.rows.get(selected() ?? '')

      if (!row) {
        return
      }

      const [id] = actions.add([
        {
          ...row.member,
          name: `${row.member.name} - copy`,
          position: [
            row.member.position[0] + 2,
            row.member.position[1],
            row.member.position[2]
          ]
        }
      ])

      runtime.flush()
      actions.select(id)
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

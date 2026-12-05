import { startModel, ViewKeys, type ModelRuntime } from '../init/runtime.js'
import { defaultMember, admitMember, type Member } from '../domain/member.js'
import {
  taipei101,
  danjiangBridge,
  LandmarkSources,
  member,
  block
} from '../demos/landmarks.js'

export async function mountStudio(root: HTMLElement) {
  root.innerHTML = `<header><div class="brand"><span class="brand-mark">A</span><strong>ASYRA <span>BIM</span></strong><span class="edition">MODEL STUDIO</span></div><div class="history"><button id="undo">Undo</button><button id="redo">Redo</button></div><span id="saved">Not saved</span><button id="reopen">Reopen</button><button id="save" class="primary">Save model</button></header>
  <div class="workspace"><aside class="browser"><div class="eyebrow">MODEL LIBRARY</div><h1>Built to explore.</h1><p class="intro">Buildings and bridges.<br>One editable model.</p>
  <div class="demo-grid"><button id="taipei" class="demo"><span>01 / BUILDING</span><strong>Taipei 101</strong><small>508 m - reconstruction</small></button><button id="bridge" class="demo"><span>02 / INFRASTRUCTURE</span><strong>Danjiang Bridge</strong><small>920 m - reconstruction</small></button></div>
  <div class="section-title">MEMBERS <span id="count">0</span></div><input id="search" placeholder="Find a member…" aria-label="Find a member"/><div id="members" role="list" aria-label="Model members"></div>
  <details class="sources"><summary>Reconstruction accuracy</summary><p>Public-source exterior reconstructions. All unverified profiles, facade dimensions and anchors are estimates. Not as-built models.</p><a href="${LandmarkSources.taipei.url}" target="_blank" rel="noopener noreferrer">Taipei 101 - source</a><p>${LandmarkSources.taipei.known} ${LandmarkSources.taipei.estimated}</p><a href="${LandmarkSources.bridge.url}" target="_blank" rel="noopener noreferrer">Danjiang Bridge - architect</a><p>${LandmarkSources.bridge.known} ${LandmarkSources.bridge.estimated}</p><a href="https://www.thb.gov.tw/News_Content_table.aspx?n=12181&s=280160&sms=14672" target="_blank" rel="noopener noreferrer">Highway Bureau - span dimensions</a></details></aside>
  <main><div class="view-bar"><span>Perspective <i> / </i> Metres</span><div><button id="fit">Fit model</button><button id="focus">Focus selection</button></div></div><div id="viewport" aria-label="3D model viewport"></div><div class="canvas-hint">Drag to orbit <span>•</span> Scroll to zoom <span>•</span> Click to select</div><div class="scale-note">Y UP / LOCAL COORDINATES</div></main>
  <aside class="inspector"><div class="eyebrow">AUTHORING</div><h2>Member properties</h2><div class="create"><select id="kind" aria-label="New member type"><option value="column">Column</option><option value="beam">Beam</option><option value="slab">Slab</option><option value="wall">Wall with opening</option><option value="round">Round pier</option></select><button id="add" class="primary">+ Add</button></div><div id="empty">Select a member in the model or browser to edit its dimensions.</div><form id="properties" hidden><div id="fields"></div><div class="form-actions"><button type="submit" class="primary">Apply changes</button><button type="button" id="cancel">Cancel</button></div><div class="form-actions"><button type="button" id="duplicate">Duplicate</button><button type="button" id="delete" class="danger">Delete</button></div></form><div class="file-tools"><label class="file-label">Open model file<input type="file" id="import" accept=".json,application/json"/></label><button id="export">Download model</button></div></aside></div><footer><span class="status-dot"></span><span id="status" role="status">Starting…</span><span id="metrics"></span></footer>`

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
        button.className = 'member'
        button.dataset.id = id
        button.onclick = () => actions.select(id)
        rows.set(id, button)
        element('members').append(button)
      }

      button.textContent = row.member.name
      button.title = `${row.member.role} - ${row.member.geometry.kind}`
      button.hidden = !row.member.name
        .toLowerCase()
        .includes(element<HTMLInputElement>('search').value.toLowerCase())
    }

    element('count').textContent = String(model.rows.size)
    element('metrics').textContent =
      `${model.rows.size.toLocaleString()} members`
  }

  const field = (
    label: string,
    name: string,
    value: string | number,
    numeric = false
  ) => {
    const wrapper = document.createElement('label')

    wrapper.textContent = label
    const input = document.createElement('input')

    input.name = name
    input.value = String(value)
    input.required = true
    input.type = numeric ? 'number' : 'text'
    if (numeric) {
      input.step = 'any'
    }

    wrapper.append(input)
    element('fields').append(wrapper)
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
    field('Role', 'role', m.role)
    ;['X', 'Y', 'Z'].forEach((axis, i) =>
      field(`${axis} position (m)`, `position-${i}`, m.position[i], true)
    )
    field('Colour (hex)', 'color', m.color.toString(16).padStart(6, '0'))
    const sub = document.createElement('h3')

    sub.textContent = `${m.geometry.kind} geometry`
    element('fields').append(sub)
    for (const [key, value] of Object.entries(m.geometry)) {
      if (key === 'kind') {
        continue
      }

      field(
        key === 'openings' ? 'Openings (JSON, metres)' : `${key} (m)`,
        `geometry-${key}`,
        typeof value === 'number' ? value : JSON.stringify(value),
        typeof value === 'number'
      )
    }

    field('Rotation quaternion (JSON)', 'rotation', JSON.stringify(m.rotation))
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
    core.onUIPropertyChange<string>(ViewKeys.status, (text) => {
      element('status').textContent = text
    })
  )

  const renderSaveStatus = () => {
    const dirty = core.getUIProperty<boolean>(ViewKeys.dirty)

    let label = core.getUIProperty(ViewKeys.saved) ? 'Saved' : 'Not saved'

    if (dirty) {
      label = 'Unsaved changes'
    }

    element('saved').textContent = label
    element('saved').classList.toggle('dirty', !!dirty)
  }

  releases.push(core.onUIPropertyChange(ViewKeys.dirty, renderSaveStatus))
  releases.push(core.onUIPropertyChange(ViewKeys.saved, renderSaveStatus))
  listen(element('search'), 'input', filter)

  const demo = (members: readonly Member[]) => {
    actions.add(members, true)
    runtime.flush()
    actions.select(null)
    actions.fit()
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
  click('save', actions.save, 'Model saved on this browser')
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
  let drag: { x: number; y: number; startX: number; startY: number } | undefined

  listen(viewport, 'pointerdown', (event) => {
    const e = event as PointerEvent

    drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY }
    viewport.setPointerCapture(e.pointerId)
  })
  listen(viewport, 'pointermove', (event) => {
    const e = event as PointerEvent

    if (!drag) {
      return
    }

    actions.orbit((drag.x - e.clientX) * 0.006, (drag.y - e.clientY) * 0.006)
    drag.x = e.clientX
    drag.y = e.clientY
  })
  listen(viewport, 'pointerup', (event) => {
    const e = event as PointerEvent

    if (
      drag &&
      Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4
    ) {
      const pick = core.pickSpatialAtClientPoint({ x: e.clientX, y: e.clientY })

      actions.select(
        pick?.kind === 'spatial' ? (pick.hit.elementId ?? null) : null
      )
    }

    drag = undefined
  })
  listen(viewport, 'pointercancel', () => {
    drag = undefined
  })
  listen(
    viewport,
    'wheel',
    (event) => {
      event.preventDefault()
      actions.zoom(
        Math.exp(
          Math.max(-1, Math.min(1, (event as WheelEvent).deltaY * 0.001))
        )
      )
    },
    { passive: false }
  )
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

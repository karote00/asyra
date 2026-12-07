import { applyTheme, restoreTheme } from './theme.js'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Icon } from '@asyra/design-system'
import { bindComponentDialog } from './component-dialog.js'
import { ComponentTools } from '../domain/components.js'
import { bindTreePointer } from './tree-pointer.js'
import { serializeDocument } from '../persistence/document.js'
import { bindProperties } from './properties.js'
import { CreationTools, creationTool } from '../domain/tools.js'
import { bindViewCube } from './view-cube.js'
import { studioShell } from './shell.js'
import { rowClasses, icon } from './controls.js'
import { bindNavigation } from './navigation.js'
import { startModel, ViewKeys, type ModelRuntime } from '../init/runtime.js'
import { landmarkDocument } from '../demos/document.js'
import { type Member } from '../domain/member.js'
import { taipei101, danjiangBridge } from '../demos/landmarks.js'

export async function mountStudio(root: HTMLElement, initialDocument?: string) {
  restoreTheme()
  root.innerHTML = studioShell()

  const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
    const found = root.querySelector<T>(`#${id}`)

    if (!found) {
      throw new Error(`Missing studio control: ${id}`)
    }

    return found
  }

  const runtime = await startModel(
    element('viewport'),
    undefined,
    initialDocument
  )
  const { core, model, actions } = runtime
  const releases: (() => void)[] = []
  let retired = false
  let switching = false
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

  const perform = async (work: () => unknown, success: string) => {
    try {
      await work()
      if (!retired) {
        runtime.status(success)
      }
    } catch (error) {
      if (retired) {
        root.textContent = `Unable to open model: ${String(error)}`

        return
      }

      runtime.status(
        `Not applied - ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  const click = (id: string, work: () => unknown, success: string) =>
    listen(element(id), 'click', () => {
      void perform(work, success)
    })

  const rows = new Map<string, HTMLElement>()

  const rowHeight = 34
  const rowOverscan = 5
  const memberList = element('members')
  const rowSurface = document.createElement('div')

  rowSurface.style.position = 'relative'
  memberList.append(rowSurface)
  const collapsed = new Set<string>()
  const tree = model.hierarchy.rows
  const knownTreeIds = new Set(tree.keys())
  let visibleIds: string[] = []
  let focusedRow: string | undefined
  let selectedSet = new Set(selectedIds())
  const siblingPosition = new Map<string, { index: number; size: number }>()

  let visibleIndex = new Map<string, number>()

  releases.push(
    bindTreePointer(
      memberList,
      runtime,
      () => visibleIds,
      rowHeight,
      selectedIds
    )
  )

  const rename = (id: string) => {
    const row = rows.get(id)
    const name = row?.querySelector<HTMLElement>('[data-tree-name]')

    if (
      !row ||
      !name ||
      name.querySelector('input') ||
      model.hierarchy.isLocked(id)
    ) {
      return
    }

    const input = document.createElement('input')

    input.setAttribute('aria-label', 'Element name')
    input.value = tree.get(id)?.name ?? ''
    input.className = 'w-full min-w-0 text-xs'
    let finished = false

    const finish = (commit: boolean) => {
      if (finished) {
        return
      }

      try {
        if (commit) {
          actions.metadata(id, { name: input.value })
        }

        finished = true
        name.textContent = tree.get(id)?.name ?? ''
        row.focus({ preventScroll: true })
      } catch (error) {
        input.setAttribute('aria-invalid', 'true')
        runtime.status(String(error))
      }
    }

    input.onpointerdown = (event) => event.stopPropagation()
    input.onclick = (event) => event.stopPropagation()
    input.onkeydown = (event) => {
      event.stopPropagation()
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault()
        finish(event.key === 'Enter')
      }
    }

    input.onblur = () => finish(true)
    name.replaceChildren(input)
    input.focus()
    input.select()
  }

  const updateRow = (id: string) => {
    const row = model.rows.get(id)
    const entry = tree.get(id)

    if (!entry) {
      return
    }

    let button = rows.get(id)

    if (!button) {
      button = document.createElement('div')
      button.tabIndex = id === focusedRow ? 0 : -1
      button.onfocus = () => {
        if (focusedRow) {
          rows.get(focusedRow)?.setAttribute('tabindex', '-1')
        }

        focusedRow = id
        button?.setAttribute('tabindex', '0')
      }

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

      button.onkeydown = (event) => {
        if (event.key === 'F2' && event.target === button) {
          event.preventDefault()
          rename(id)

          return
        }

        if (event.target === button && ['Enter', ' '].includes(event.key)) {
          event.preventDefault()
          actions.select(id, {
            toggle: event.metaKey || event.ctrlKey,
            range: event.shiftKey ? visibleIds : undefined
          })
        }
      }

      button.onpointerenter = () => actions.hover(id)
      button.onpointerleave = () => actions.hover(null)
      button.ondblclick = () => actions.fit(tree.get(id)?.members ?? [id])
      rows.set(id, button)
      rowSurface.append(button)
    }

    if (!button.firstChild) {
      const glyph = document.createElement('span')

      glyph.className = 'shrink-0 text-muted [&_svg]:size-3.5'
      glyph.innerHTML = icon(entry.group ? 'folder' : 'cube')
      if (entry.group) {
        const disclosure = document.createElement('button')

        disclosure.type = 'button'
        disclosure.dataset.treeDisclosure = ''
        disclosure.className =
          'inline-flex size-5 shrink-0 items-center justify-center rounded border-0 p-0 text-muted hover:bg-hover'
        disclosure.onpointerdown = (event) => event.stopPropagation()
        disclosure.ondblclick = (event) => event.stopPropagation()
        disclosure.onclick = (event) => {
          event.stopPropagation()
          if (collapsed.has(id)) {
            collapsed.delete(id)
          } else {
            collapsed.add(id)
          }

          filter()
          rows
            .get(id)
            ?.querySelector<HTMLButtonElement>('[data-tree-disclosure]')
            ?.focus({ preventScroll: true })
        }

        button.append(disclosure)
      }

      const name = document.createElement('span')

      name.dataset.treeName = ''
      name.className = 'min-w-0 flex-1 truncate'
      button.append(glyph, name)
      for (const flag of ['lock', 'visible'] as const) {
        const control = document.createElement('button')

        control.type = 'button'
        control.dataset.treeFlag = flag
        control.className =
          'inline-flex size-5 shrink-0 items-center justify-center border-0 p-0 [&_svg]:size-4'
        control.onpointerdown = (event) => event.stopPropagation()
        control.ondblclick = (event) => event.stopPropagation()
        control.onclick = (event) => {
          event.stopPropagation()
          const current = tree.get(id)

          void perform(
            () =>
              actions.metadata(id, {
                [flag]:
                  flag === 'lock' ? !current?.lock : current?.visible === false
              }),
            'Element updated'
          )
        }

        button.append(control)
      }
    }

    const disclosure = button.querySelector<HTMLElement>(
      '[data-tree-disclosure]'
    )

    if (disclosure) {
      const expanded = String(!collapsed.has(id))

      if (disclosure.getAttribute('aria-expanded') !== expanded) {
        disclosure.textContent = collapsed.has(id) ? '▸' : '▾'
        disclosure.setAttribute('aria-expanded', expanded)
        disclosure.setAttribute(
          'aria-label',
          collapsed.has(id) ? 'Expand group' : 'Collapse group'
        )
      }
    }

    button.dataset.group = entry.group ? 'true' : 'false'
    if (!entry.group) {
      delete button.dataset.group
    }

    button.setAttribute('role', 'treeitem')
    button.setAttribute('aria-level', String(entry.depth + 1))
    if (entry.group) {
      button.setAttribute('aria-expanded', String(!collapsed.has(id)))
    } else {
      button.removeAttribute('aria-expanded')
    }

    button.style.paddingLeft = `${12 + entry.depth * 12}px`
    const name = button.querySelector<HTMLElement>('[data-tree-name]')

    if (
      name &&
      !name.querySelector('input') &&
      name.textContent !== entry.name
    ) {
      name.textContent = entry.name
    }

    for (const control of button.querySelectorAll<HTMLButtonElement>(
      '[data-tree-flag]'
    )) {
      const locked = entry.lock === true
      const visible = entry.visible !== false
      const isLock = control.dataset.treeFlag === 'lock'
      let label = visible ? 'Hide element' : 'Show element'

      if (isLock) {
        label = locked ? 'Unlock element' : 'Lock element'
      }

      if (control.getAttribute('aria-label') !== label) {
        control.setAttribute('aria-label', label)
        control.title = label
        let glyph: 'Visible' | 'Invisible' | 'Lock' | 'Unlock' = visible
          ? 'Visible'
          : 'Invisible'

        if (isLock) {
          glyph = locked ? 'Lock' : 'Unlock'
        }

        control.innerHTML = renderToStaticMarkup(
          createElement(Icon, { name: glyph })
        )
      }
    }

    button.title = row
      ? `${row.member.role} - ${row.member.geometry.kind}`
      : entry.name
    button.style.position = 'absolute'
    button.style.height = `${rowHeight}px`
    button.style.top = `${(visibleIndex.get(id) ?? 0) * rowHeight}px`
    button.setAttribute(
      'aria-posinset',
      String(siblingPosition.get(id)?.index ?? 1)
    )
    button.setAttribute(
      'aria-setsize',
      String(siblingPosition.get(id)?.size ?? 1)
    )
    button.tabIndex = id === focusedRow ? 0 : -1
    const pressed = selectedSet.has(id)

    button.classList.toggle('selected', pressed)
    button.setAttribute('aria-pressed', String(pressed))
    button.setAttribute('aria-selected', String(pressed))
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
      document.activeElement instanceof HTMLElement
        ? document.activeElement.closest<HTMLElement>('[data-id]')?.dataset.id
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
    const activeRow =
      document.activeElement?.closest<HTMLElement>('#members [data-id]')
    const previousPosition = focusedRow
      ? (visibleIndex.get(focusedRow) ?? 0)
      : 0
    const query = element<HTMLInputElement>('search').value.toLowerCase()

    visibleIds = []

    const visit = (id: string) => {
      const entry = tree.get(id)

      if (!entry) {
        return
      }

      const matches = !query || entry.name.toLowerCase().includes(query)
      const descendantsMatch =
        entry.group &&
        entry.members.some((id) =>
          tree.get(id)?.name.toLowerCase().includes(query)
        )

      if (!matches && !descendantsMatch) {
        return
      }

      visibleIds.push(id)
      if (entry.group && (query || !collapsed.has(id))) {
        entry.children.forEach(visit)
      }
    }

    model.hierarchy.roots.forEach(visit)

    visibleIndex = new Map(visibleIds.map((id, index) => [id, index]))
    siblingPosition.clear()
    const siblings = new Map<string, string[]>()

    for (const id of visibleIds) {
      const parent = tree.get(id)?.parentId ?? ''
      const list = siblings.get(parent) ?? []

      list.push(id)
      siblings.set(parent, list)
    }

    for (const list of siblings.values()) {
      list.forEach((id, index) =>
        siblingPosition.set(id, { index: index + 1, size: list.length })
      )
    }

    if (!focusedRow || !visibleIndex.has(focusedRow)) {
      focusedRow = visibleIds[Math.min(previousPosition, visibleIds.length - 1)]
    }

    rowSurface.style.height = `${visibleIds.length * rowHeight}px`
    memberList.scrollTop = Math.min(
      memberList.scrollTop,
      Math.max(0, visibleIds.length * rowHeight - memberList.clientHeight)
    )
    renderWindow(new Set(rows.keys()))
    if (activeRow && !activeRow.isConnected && focusedRow) {
      rows.get(focusedRow)?.focus({ preventScroll: true })
    }
  }

  const renderMembers = (ids: readonly string[], membership = true) => {
    if (membership) {
      for (const id of collapsed) {
        if (!tree.has(id)) {
          collapsed.delete(id)
        }
      }
    }

    if (membership || element<HTMLInputElement>('search').value) {
      filter()
    } else {
      renderWindow(new Set(ids))
    }

    if (element('count').textContent !== String(model.rows.size)) {
      element('count').textContent = String(model.rows.size)
    }

    if (element('scene-empty').hidden !== model.rows.size > 0) {
      element('scene-empty').hidden = model.rows.size > 0
    }
  }

  listen(memberList, 'scroll', () => renderWindow())
  const treeResize = new ResizeObserver(() => renderWindow())

  treeResize.observe(memberList)
  releases.push(() => treeResize.disconnect())

  const inspector = bindProperties(
    element<HTMLFormElement>('properties'),
    runtime
  )

  releases.push(inspector.dispose)

  const inspectorIds = () =>
    core.getUIProperty<string[]>(ViewKeys.selectedMembers) ?? []

  const renderInspector = () => {
    const ids = inspectorIds()

    element('selection-summary').textContent =
      ids.length > 1 ? `${ids.length} members selected` : ''
    element('selection-summary').hidden = ids.length < 2
    element('properties').hidden = !ids.length
    element('empty').hidden = ids.length > 0
    inspector.render(ids)
  }

  const updateSelection = () => {
    const next = selectedIds()

    selectedSet = new Set(next)

    for (const [id, button] of rows) {
      const pressed = selectedSet.has(id)

      if (button.getAttribute('aria-pressed') === String(pressed)) {
        continue
      }

      button.classList.toggle('selected', pressed)
      button.setAttribute('aria-pressed', String(pressed))
      button.setAttribute('aria-selected', String(pressed))
    }
  }

  const onChange = (
    ids: readonly string[],
    membership: boolean,
    fields: ReadonlyMap<
      string,
      ReadonlySet<keyof import('../domain/member.js').Member>
    >
  ) => {
    const treeIds = ids.filter((id) => {
      const row = model.rows.get(id)
      const button = rows.get(id)

      return (
        row &&
        button &&
        (fields.get(id)?.has('role') || fields.get(id)?.has('geometry')) &&
        button.title !== `${row.member.role} - ${row.member.geometry.kind}`
      )
    })

    for (const id of treeIds) {
      const row = model.rows.get(id)
      const button = rows.get(id)

      if (row && button) {
        button.title = `${row.member.role} - ${row.member.geometry.kind}`
      }
    }

    if (membership) {
      element('count').textContent = String(model.rows.size)
      element('scene-empty').hidden = model.rows.size > 0
    }

    const selectedMembers = inspectorIds()
    const affected = ids.filter((id) => selectedMembers.includes(id))

    if (affected.length) {
      inspector.render(
        selectedMembers,
        new Set(affected.flatMap((id) => [...(fields.get(id) ?? [])]))
      )
    }
  }

  const hierarchyChanged = (
    ids: readonly string[],
    structure: boolean,
    flags: readonly string[] = []
  ) => {
    for (const id of ids) {
      const entry = tree.get(id)

      if (entry?.group && entry.depth > 0 && !knownTreeIds.has(id)) {
        collapsed.add(id)
      }

      if (entry) {
        knownTreeIds.add(id)
      } else {
        knownTreeIds.delete(id)
      }
    }

    renderMembers(ids, structure)
    if (flags.length) {
      const affected = new Set(flags)
      const selection = inspectorIds()

      if (selection.some((id) => affected.has(id))) {
        inspector.render(selection)
      }
    }
  }

  model.hierarchy.listeners.add(hierarchyChanged)
  releases.push(() => model.hierarchy.listeners.delete(hierarchyChanged))

  model.listeners.add(onChange)
  releases.push(() => model.listeners.delete(onChange))
  releases.push(core.onUIPropertyChange(ViewKeys.selectedIds, updateSelection))
  releases.push(
    core.onUIPropertyChange(ViewKeys.selectedMembers, renderInspector)
  )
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

    const active = (
      document.activeElement as HTMLElement
    )?.closest<HTMLElement>('[data-id]')?.dataset.id

    if (
      active &&
      tree.get(active)?.group &&
      ['ArrowLeft', 'ArrowRight'].includes(e.key)
    ) {
      e.preventDefault()
      if (e.key === 'ArrowLeft') {
        collapsed.add(active)
      } else {
        collapsed.delete(active)
      }

      filter()
      rows.get(active)?.focus()

      return
    }

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      return
    }

    e.preventDefault()
    const focused = (
      document.activeElement as HTMLElement
    )?.closest<HTMLElement>('[data-id]')?.dataset.id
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

  const demo = async (
    members: readonly Member[],
    landmark: 'taipei' | 'bridge'
  ) => {
    if (switching) {
      return
    }

    const document = landmarkDocument(members, landmark)

    switching = true
    await studio.dispose()
    const next = await mountStudio(root, document)

    next.runtime.status(
      landmark === 'taipei'
        ? 'Taipei 101 - public-source reconstruction'
        : 'Danjiang Bridge - public-source reconstruction'
    )
  }

  click(
    'taipei',
    () => demo(taipei101(), 'taipei'),
    'Taipei 101 - public-source reconstruction'
  )
  click(
    'bridge',
    () => demo(danjiangBridge(), 'bridge'),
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
      applyTheme(document.documentElement.dataset.theme !== 'dark')
    },
    'Colour theme changed'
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
  const memberCommands = new Map<string, () => void>()

  const command = (id: string, work: () => unknown, success: string) =>
    memberCommands.set(id, () => {
      void perform(work, success)
    })

  command(
    'delete',
    () => {
      const ids = selectedIds()

      if (ids.length) {
        actions.remove(ids)
      }
    },
    'Member deleted'
  )
  command('duplicate', actions.duplicate, 'Elements duplicated')
  command('group', actions.group, 'Elements grouped')
  command('ungroup', actions.ungroup, 'Groups ungrouped')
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
          new Blob([serializeDocument(document)], {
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
  const componentDialog = bindComponentDialog(
    element<HTMLDialogElement>('component-dialog'),
    runtime
  )

  releases.push(componentDialog.dispose)
  for (const entry of ComponentTools) {
    listen(element(`component-${entry.kind}`), 'click', () =>
      componentDialog.open(entry.kind)
    )
  }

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
      } else if (memberCommands.has(id)) {
        memberCommands.get(id)?.()
      } else {
        root.querySelector<HTMLButtonElement>(`#${id}`)?.click()
      }
    },

    mode: (value) => {
      if (creationTool(value)) {
        setPane('model')
      }

      for (const tool of CreationTools) {
        element(tool.id).setAttribute('aria-pressed', String(tool.id === value))
      }

      for (const mode of ['select', 'pan', 'orbit']) {
        element(`mode-${mode}`).setAttribute(
          'aria-pressed',
          String(value === mode)
        )
      }
    }
  })

  releases.push(navigation.dispose)
  releases.push(bindViewCube(element('view-cube'), runtime))
  for (const tool of CreationTools) {
    listen(element(tool.id), 'click', () => navigation.setMode(tool.id))
  }

  for (const mode of ['select', 'pan', 'orbit'] as const) {
    listen(element(`mode-${mode}`), 'click', () => navigation.setMode(mode))
  }

  for (const [id, entry] of tree) {
    if (entry.group && entry.depth > 0) {
      collapsed.add(id)
    }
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
      retired = true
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

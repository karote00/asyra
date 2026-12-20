import type { DocumentStorage } from '../persistence/browser-storage.js'
import { groupSelectionRelations } from '@asyra/preset'
import { bindToolBar } from './tool-bar.js'
import type { ElementViewMap, InspectorLayout } from '../derived-state/ui.js'
import { applyTheme, restoreTheme } from './theme.js'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Icon } from '@asyra/design-system'
import { bindComponentDialog } from './component-dialog.js'
import { ComponentTools } from '../domain/components.js'
import { bindTreePointer } from './tree-pointer.js'
import { serializeDocument } from '../persistence/document.js'
import { bindProperties } from './properties.js'
import { bindViewCube } from './view-cube.js'
import { studioShell } from './shell.js'
import { rowClasses, icon } from './controls.js'
import { bindNavigation } from './navigation.js'
import { startModel, ViewKeys, type ModelRuntime } from '../init/runtime.js'
import type { Demo } from '../workspace/types.js'
import { landmarkDocument, multi101Document } from '../demos/document.js'
import { MemberKeys } from '../domain/member.js'
import { taipei101, danjiangBridge } from '../demos/landmarks.js'

interface EmbeddedStudio {
  storage: DocumentStorage | null
  toggleTheme(): void
  replace: (value: string, status: string) => Promise<void>
}

export async function mountStudio(
  root: HTMLElement,
  initialDocument?: string,
  embedded?: EmbeddedStudio
) {
  const scope = root.getRootNode() as Document | ShadowRoot

  if (!embedded) {
    restoreTheme()
  }

  root.innerHTML = studioShell()

  const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
    const found = root.querySelector<T>(`#${id}`)

    if (!found) {
      throw new Error(`Missing studio control: ${id}`)
    }

    return found
  }

  const endpoint = import.meta.env.VITE_COLLABORATION_WS_URL?.trim()
  const fileId = new URL(location.href).searchParams.get('fileId')?.trim()
  const socket =
    !embedded && initialDocument === undefined && endpoint && fileId
      ? { fileId: 'bim-' + fileId, actorId: crypto.randomUUID(), endpoint }
      : undefined
  const runtime = await startModel(
    element('viewport'),
    socket ? null : embedded?.storage,
    initialDocument,
    async (value) => {
      await replaceDocument(value, 'Model file opened')
    },
    socket
  )
  const { apis, actions } = runtime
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
    apis.getUIProperty<string[]>(ViewKeys.selectedIds) ?? []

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

  const tree = () => apis.getUIProperty<ElementViewMap>(ViewKeys.tree) ?? {}

  const treeIds = () => apis.getUIProperty<string[]>(ViewKeys.treeIds) ?? []

  const depth = (id: string) => {
    let parent = tree()[id]?.parentId
    let value = 0

    while (parent && tree()[parent]) {
      value++
      parent = tree()[parent]?.parentId
    }

    return value
  }

  const isLocked = (id: string): boolean => {
    const row = tree()[id]

    return (
      !!row && (row.lock === true || (!!row.parentId && isLocked(row.parentId)))
    )
  }

  const knownTreeIds = new Set(treeIds())
  let visibleIds: string[] = []
  let focusedRow: string | undefined
  let selectedSet = new Set(selectedIds())

  const relations = () => {
    const map = tree()

    return groupSelectionRelations(selectedSet, (id) => map[id])
  }

  let relationFor = relations()

  const projectSelection = (id: string, button: HTMLElement) => {
    const pressed = selectedSet.has(id)
    const relation = relationFor(id)

    if (button.dataset.selectionRelation !== relation) {
      if (relation) {
        button.dataset.selectionRelation = relation
      } else {
        delete button.dataset.selectionRelation
      }
    }

    if (button.getAttribute('aria-selected') === String(pressed)) {
      return
    }

    button.classList.toggle('selected', pressed)
    button.setAttribute('aria-pressed', String(pressed))
    button.setAttribute('aria-selected', String(pressed))
  }

  const siblingPosition = new Map<string, { index: number; size: number }>()

  let visibleIndex = new Map<string, number>()

  const treePointer = bindTreePointer(
    memberList,
    runtime,
    () => visibleIds,
    rowHeight,
    selectedIds
  )

  releases.push(treePointer.dispose)

  const rename = (id: string) => {
    const row = rows.get(id)
    const name = row?.querySelector<HTMLElement>('[data-tree-name]')

    if (!row || !name || name.querySelector('input') || isLocked(id)) {
      return
    }

    const input = document.createElement('input')

    input.setAttribute('aria-label', 'Element name')
    input.value = tree()[id]?.name ?? ''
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
        name.textContent = tree()[id]?.name ?? ''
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
    const entry = tree()[id]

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
      button.ondblclick = () => actions.fit([id])
      rows.set(id, button)
      rowSurface.append(button)
    }

    if (!button.firstChild) {
      const glyph = document.createElement('span')

      glyph.className = 'shrink-0 text-muted [&_svg]:size-3.5'
      glyph.innerHTML = icon(
        entry.type === MemberKeys.group ? 'folder' : 'cube'
      )
      if (entry.type === MemberKeys.group) {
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
          const current = tree()[id]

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

    button.dataset.group = entry.type === MemberKeys.group ? 'true' : 'false'
    if (entry.type !== MemberKeys.group) {
      delete button.dataset.group
    }

    button.setAttribute('role', 'treeitem')
    button.setAttribute('aria-level', String(depth(id) + 1))
    if (entry.type === MemberKeys.group) {
      button.setAttribute('aria-expanded', String(!collapsed.has(id)))
    } else {
      button.removeAttribute('aria-expanded')
    }

    button.style.paddingLeft = `${12 + depth(id) * 12}px`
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

    button.title = entry.name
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
    projectSelection(id, button)
    button.toggleAttribute(
      'data-hovered',
      apis.getUIProperty(ViewKeys.hovered) === id
    )
    if (apis.getUIProperty(ViewKeys.hovered) === id) {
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
      scope.activeElement instanceof HTMLElement
        ? scope.activeElement.closest<HTMLElement>('[data-id]')?.dataset.id
        : undefined

    if (
      focused &&
      visibleIndex.has(focused) &&
      memberList.contains(scope.activeElement)
    ) {
      wanted.add(focused)
    }

    for (const [id, button] of rows) {
      if (!wanted.has(id)) {
        if (apis.getUIProperty(ViewKeys.hovered) === id) {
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
      scope.activeElement?.closest<HTMLElement>('#members [data-id]')
    const previousPosition = focusedRow
      ? (visibleIndex.get(focusedRow) ?? 0)
      : 0
    const query = element<HTMLInputElement>('search').value.toLowerCase()

    visibleIds = []

    const matches = new Set<string>()

    if (query) {
      for (const id of treeIds()) {
        if (!tree()[id]?.name.toLowerCase().includes(query)) {
          continue
        }

        let ancestor: string | undefined = id

        while (ancestor && tree()[ancestor]) {
          matches.add(ancestor)
          ancestor = tree()[ancestor]?.parentId
        }
      }
    }

    for (const id of treeIds()) {
      if (query && !matches.has(id)) {
        continue
      }

      let parent = tree()[id]?.parentId
      let hidden = false

      while (parent && tree()[parent]) {
        if (!query && collapsed.has(parent)) {
          hidden = true
          break
        }

        parent = tree()[parent]?.parentId
      }

      if (!hidden) {
        visibleIds.push(id)
      }
    }

    visibleIndex = new Map(visibleIds.map((id, index) => [id, index]))
    siblingPosition.clear()
    const siblings = new Map<string, string[]>()

    for (const id of visibleIds) {
      const parent = tree()[id]?.parentId ?? ''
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
        if (!tree()[id]) {
          collapsed.delete(id)
        }
      }
    }

    if (membership || element<HTMLInputElement>('search').value) {
      filter()
    } else {
      renderWindow(new Set(ids))
    }

    const count = treeIds().filter(
      (id) => tree()[id]?.type === MemberKeys.component
    ).length

    element('count').textContent = String(count)
    element('scene-empty').hidden = count > 0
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
    apis.getUIProperty<InspectorLayout>(ViewKeys.inspectorLayout)?.ids ?? []

  const renderInspector = () => {
    const ids = inspectorIds()

    element('properties').hidden = !ids.length
    element('empty').hidden = ids.length > 0
    inspector.render()
  }

  const updateSelection = () => {
    const next = selectedIds()

    selectedSet = new Set(next)

    relationFor = relations()
    for (const [id, button] of rows) {
      projectSelection(id, button)
    }
  }

  let previousTree = tree()

  releases.push(
    apis.onUIPropertyChange<ElementViewMap>(ViewKeys.tree, (next) => {
      const changed = [...rows.keys()].filter(
        (id) => previousTree[id] !== next[id]
      )

      const moved = changed.some(
        (id) => previousTree[id]?.parentId !== next[id]?.parentId
      )

      previousTree = next
      if (moved) {
        updateSelection()
      }

      // Reparenting can leave the flattened order identical. Sibling
      // positions and collapsed branches also depend on the parent map.
      renderMembers(changed, moved)
    })
  )
  releases.push(
    apis.onUIPropertyChange<string[]>(ViewKeys.treeIds, (ids) => {
      for (const id of ids) {
        if (
          !knownTreeIds.has(id) &&
          tree()[id]?.type === MemberKeys.group &&
          depth(id) > 0
        ) {
          collapsed.add(id)
        }
      }

      knownTreeIds.clear()
      ids.forEach((id) => knownTreeIds.add(id))
      renderMembers(ids)
    })
  )
  releases.push(apis.onUIPropertyChange(ViewKeys.selectedIds, updateSelection))
  releases.push(
    apis.onUIPropertyChange(ViewKeys.inspectorLayout, renderInspector)
  )
  let previousHover: string | null = null

  releases.push(
    apis.onUIPropertyChange<string | null>(ViewKeys.hovered, (id) => {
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
    apis.onUIPropertyChange<string>(ViewKeys.status, (text) => {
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
    const dirty = apis.getUIProperty<boolean>(ViewKeys.dirty)

    let label = apis.getUIProperty(ViewKeys.saved) ? 'Saved' : 'Not saved'

    if (dirty) {
      label = 'Unsaved changes'
    }

    element('saved').textContent = label
    element('save-indicator').title = label
    element('save-indicator').className =
      `mr-2 size-2 rounded-full ${dirty ? 'bg-amber-500' : 'bg-emerald-500'}`
  }

  releases.push(apis.onUIPropertyChange(ViewKeys.dirty, renderSaveStatus))
  releases.push(apis.onUIPropertyChange(ViewKeys.saved, renderSaveStatus))
  listen(element('search'), 'input', filter)
  listen(element('members'), 'keydown', (event) => {
    const e = event as KeyboardEvent

    const active = (scope.activeElement as HTMLElement)?.closest<HTMLElement>(
      '[data-id]'
    )?.dataset.id

    if (
      active &&
      tree()[active]?.type === MemberKeys.group &&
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
    const focused = (scope.activeElement as HTMLElement)?.closest<HTMLElement>(
      '[data-id]'
    )?.dataset.id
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

  async function replaceDocument(
    document: string,
    status: string
  ): Promise<void> {
    if (embedded) {
      return embedded.replace(document, status)
    }

    if (switching) {
      return
    }

    switching = true
    await studio.dispose()
    if (socket) {
      const url = new URL(location.href)

      url.searchParams.delete('fileId')
      history.replaceState(null, '', url)
    }

    const next = await mountStudio(root, document)

    next.runtime.status(status)
  }

  const loadDemo = (id: Demo) => {
    if (id === 'multi-101') {
      return replaceDocument(
        multi101Document(),
        'multi-101 - five Taipei 101 towers'
      )
    }

    if (id === 'taipei') {
      return replaceDocument(
        landmarkDocument(taipei101(), id),
        'Taipei 101 - public-source reconstruction'
      )
    }

    if (id === 'bridge') {
      return replaceDocument(
        landmarkDocument(danjiangBridge(), id),
        'Danjiang Bridge - public-source reconstruction'
      )
    }

    throw new Error('Unknown model demo')
  }

  click(
    'taipei',
    () => loadDemo('taipei'),
    'Taipei 101 - public-source reconstruction'
  )
  click(
    'multi-101',
    () => loadDemo('multi-101'),
    'multi-101 - five Taipei 101 towers'
  )
  click(
    'bridge',
    () => loadDemo('bridge'),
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
    const error = apis.getUIProperty<string>(ViewKeys.saveError)

    element('save-error').hidden = !error
    element('save-error-text').textContent = error ?? ''
  }

  releases.push(apis.onUIPropertyChange(ViewKeys.saveError, showSaveError))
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
      if (embedded) {
        embedded.toggleTheme()
      } else {
        applyTheme(document.documentElement.dataset.theme !== 'dark')
      }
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
        await actions.load(await file.text())
      }

      element<HTMLInputElement>('import').value = ''
    }, 'Model file opened')
  })
  click(
    'export',
    async () => {
      const document = await apis.save(),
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
          element('members').contains(scope.activeElement) ||
          scope.activeElement === element('search')

        actions.selectMany(
          inTree
            ? visibleIds
            : treeIds().filter(
                (id) => tree()[id]?.type === MemberKeys.component
              )
        )

        return
      }

      if (id === 'cancel-selection') {
        if (!treePointer.interrupt()) {
          actions.select(null)
        }
      } else if (memberCommands.has(id)) {
        memberCommands.get(id)?.()
      } else {
        root.querySelector<HTMLButtonElement>(`#${id}`)?.click()
      }
    }
  })

  releases.push(navigation.dispose)
  releases.push(bindViewCube(element('view-cube'), runtime))
  releases.push(bindToolBar(root, runtime, () => setPane('model')))

  for (const id of treeIds()) {
    const entry = tree()[id]

    if (entry.type === MemberKeys.group && depth(id) > 0) {
      collapsed.add(id)
    }
  }

  renderMembers(treeIds())
  renderSaveStatus()
  element('status').textContent = 'Ready - dimensions in metres'
  if (import.meta.env.DEV) {
    ;(window as unknown as { modelStudio: ModelRuntime }).modelStudio = runtime
  }

  const studio = {
    runtime,
    loadDemo,

    setPane,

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

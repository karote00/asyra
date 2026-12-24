import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountWorkspace } from '../../workspace'
import { act } from 'react'

const observers: {
  observe: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}[] = []

beforeEach(() => {
  observers.length = 0
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()

      disconnect = vi.fn()

      constructor() {
        observers.push(this)
      }
    }
  )
})
afterEach(() => vi.unstubAllGlobals())
const hosts: HTMLElement[] = []

const host = () => {
  const value = document.createElement('div')

  document.body.append(value)
  hosts.push(value)

  return value
}

const opened = () => ({
  options: {},

  activate: () => undefined,

  cancel: vi.fn(async () => undefined)
})

it('save feedback consumes acknowledgements without recapturing documents or refreshing title and geometry', async () => {
  let acknowledge: () => void = () => undefined

  const journal = {
    read: async () => ({ checkpoint: null, records: [] }),

    initialize: vi.fn(async () => undefined),
    append: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          acknowledge = resolve
        })
    ),
    close: vi.fn()
  }
  const container = host()
  const workspace = await mountWorkspace(container, {
    open: async () => ({ ...opened(), options: { journal } })
  })
  const { session } = workspace

  try {
    await act(async () => {
      session.commands.create('note', { text: 'Saved note' })
    })
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-save-state="saving"]')
      ).not.toBeNull()
    )
    const save = vi.spyOn(session.core, 'save')
    const read = vi.spyOn(session.core, 'getElementData')
    const title = vi.fn()
    const releaseTitle = session.title.subscribe(title)
    const reads = session.projection.reads

    await act(async () => {
      acknowledge()
      await session.retrySaving()
    })
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-save-state="saved"]')
      ).not.toBeNull()
    )
    expect(journal.append).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(title).not.toHaveBeenCalled()
    expect(session.projection.reads).toBe(reads)
    releaseTitle()
  } finally {
    await workspace.destroy()
  }
})

afterEach(() => hosts.splice(0).forEach((value) => value.remove()))

it('owns normalized shortcut registration once per workspace and releases retired controllers', async () => {
  const container = host()
  const first = await mountWorkspace(container, { open: async () => opened() })
  const tool = vi.spyOn(first.controller, 'tool')

  const key = async (target: HTMLElement, code: string, value: string) =>
    act(async () => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { code, key: value, bubbles: true })
      )
      target.dispatchEvent(
        new KeyboardEvent('keyup', { code, key: value, bubbles: true })
      )
    })

  try {
    await vi.waitFor(() =>
      expect(container.querySelector('[role="application"]')).not.toBeNull()
    )
    const canvas = container.querySelector<HTMLElement>('[role="application"]')

    if (!canvas) {
      throw new Error('Workspace canvas was not mounted')
    }

    await key(canvas, 'KeyR', 'ㄐ')
    await vi.waitFor(() =>
      expect(first.controller.get('tool')).toBe('rectangle')
    )
    expect(tool).toHaveBeenCalledTimes(1)
    await act(async () => {
      first.updatePresentation({ toolbar: false, documentActions: false })
    })
    expect(container.querySelector('[aria-label="Export JSON"]')).toBeNull()
    expect(container.querySelector('[aria-label="Undo"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Redo"]')).not.toBeNull()
    await act(async () => {
      first.updatePresentation({ hideUI: true })
    })
    expect(container.querySelector('[aria-label="Undo"]')).toBeNull()
    expect(container.querySelector('[aria-label="Redo"]')).toBeNull()
    await key(canvas, 'KeyV', 'ㄒ')
    await vi.waitFor(() => expect(first.controller.get('tool')).toBe('select'))
    expect(tool).toHaveBeenCalledTimes(2)
  } finally {
    await first.destroy()
  }

  const calls = tool.mock.calls.length

  await key(container, 'KeyR', 'ㄐ')
  expect(tool).toHaveBeenCalledTimes(calls)
  const next = await mountWorkspace(container, { open: async () => opened() })

  try {
    await vi.waitFor(() =>
      expect(container.querySelector('[role="application"]')).not.toBeNull()
    )
    const canvas = container.querySelector<HTMLElement>('[role="application"]')

    if (!canvas) {
      throw new Error('Replacement canvas was not mounted')
    }

    await key(canvas, 'KeyH', 'ㄘ')
    await vi.waitFor(() => expect(next.controller.get('tool')).toBe('hand'))
    expect(tool).toHaveBeenCalledTimes(calls)
  } finally {
    await next.destroy()
  }
})

it('mounts one canonical workspace, preserves host siblings and awaits disposal', async () => {
  const container = host()
  const sibling = document.createElement('span')

  container.append(sibling)
  const workspace = await mountWorkspace(container, {
    open: async () => opened()
  })
  const id = workspace.session.commands.create('note', { text: 'Owned' })

  expect(workspace.session.projection.get(id)?.text).toBe('Owned')
  await expect(
    mountWorkspace(container, { open: async () => opened() })
  ).rejects.toThrow('already owns')
  const first = workspace.destroy()

  expect(workspace.destroy()).toBe(first)
  await first
  expect([...container.children]).toEqual([sibling])
  const resize = observers.find((value) =>
    value.observe.mock.calls.some(([target]) => target === container)
  )

  expect(resize).toBeDefined()
  expect(resize?.disconnect).toHaveBeenCalledTimes(1)
  expect(() => workspace.updatePresentation({ hideUI: true })).toThrow(
    'disposed'
  )
  const next = await mountWorkspace(container, { open: async () => opened() })

  expect(next.session.projection.getIds()).toEqual([])
  await next.destroy()
})

it('cancels a pending open before startup and releases its actual resources', async () => {
  const container = host()
  const lifetime = new AbortController()
  const document = opened()

  let complete: (value: ReturnType<typeof opened>) => void = () => undefined

  const opening = mountWorkspace(container, {
    signal: lifetime.signal,

    open: () =>
      new Promise((resolve) => {
        complete = resolve
      })
  })

  await vi.waitFor(() => expect(container.children.length).toBe(1))
  await Promise.resolve()
  lifetime.abort()
  complete(document)
  await expect(opening).rejects.toThrow()
  expect(document.cancel).toHaveBeenCalledTimes(1)
  expect(container.children.length).toBe(0)
})

it('rejects detached hosts and retires failed opens without consuming the host', async () => {
  const open = vi.fn(async () => {
    throw new Error('Storage unavailable')
  })

  await expect(
    mountWorkspace(document.createElement('div'), { open })
  ).rejects.toThrow('Attach')
  expect(open).not.toHaveBeenCalled()
  const container = host()

  await expect(mountWorkspace(container, { open })).rejects.toThrow(
    'Storage unavailable'
  )
  expect(container.children.length).toBe(0)
  const next = await mountWorkspace(container, { open: async () => opened() })

  await next.destroy()
})

it('registers selection contours and drawing previews with the Core render lifecycle', async () => {
  const { getCore } = await import('../../init/core-context')
  const register = vi.spyOn(getCore(), 'registerRenderLayer')
  const unregister = vi.spyOn(getCore(), 'unregisterRenderLayer')
  const container = host()
  const workspace = await mountWorkspace(container, {
    open: async () => opened()
  })

  try {
    expect(
      register.mock.calls.some(
        ([layer]) => layer.name === 'board-preview-layer'
      )
    ).toBe(true)
    expect(unregister).toHaveBeenCalledWith('selection-overlay-layer')
    expect(
      register.mock.calls.some(
        ([layer]) => layer.name === 'selection-overlay-layer'
      )
    ).toBe(true)
    await workspace.controller.tool('rectangle')
    await workspace.controller.begin({ x: 100, y: 100 })
    await workspace.controller.move({ x: 180, y: 160 })
    expect(container.querySelector('svg[data-drawing-preview]')).toBeNull()
  } finally {
    await workspace.destroy()
  }
})

it('rejects overlapping runtime mounts before opening another provider', async () => {
  let finish: (value: ReturnType<typeof opened>) => void = () => undefined

  const first = mountWorkspace(host(), {
    open: () =>
      new Promise((resolve) => {
        finish = resolve
      })
  })

  await vi.waitFor(() => expect(hosts[0]?.children.length).toBe(1))
  await Promise.resolve()
  const open = vi.fn(async () => opened())
  let second: Awaited<ReturnType<typeof mountWorkspace>> | undefined

  try {
    await expect(
      mountWorkspace(host(), { open }).then((value) => {
        second = value
      })
    ).rejects.toThrow(/runtime|board/i)
    expect(open).not.toHaveBeenCalled()
  } finally {
    await second?.destroy()
    finish(opened())
    await (await first).destroy()
  }
})

it('routes native mouse input through Core and Feature sessions without React pointer decisions', async () => {
  const { getCore } = await import('../../init/core-context')
  const container = host()
  const workspace = await mountWorkspace(container, {
    open: async () => opened()
  })

  try {
    await vi.waitFor(() =>
      expect(
        container.querySelector('[data-board-pointer="canvas"]')
      ).not.toBeNull()
    )
    const canvas = container.querySelector<HTMLElement>(
      '[data-board-pointer="canvas"]'
    )

    if (!canvas) {
      throw new Error('Canvas was not mounted')
    }

    const point = vi.fn(() => canvas)
    const original = document.elementFromPoint

    document.elementFromPoint = point
    try {
      const id = workspace.session.commands.create('rectangle', {
        x: 100,
        y: 100
      })

      expect({
        point: workspace.controller.world({ x: 120, y: 120 }),
        candidates: workspace.session.core.getElementIdsInBounds({
          x: 114,
          y: 114,
          width: 12,
          height: 12
        })
      }).toEqual({ point: { x: 120, y: 120 }, candidates: [id] })
      await act(async () => {
        canvas.dispatchEvent(
          new MouseEvent('mousemove', {
            bubbles: true,
            buttons: 0,
            clientX: 120,
            clientY: 120
          })
        )
      })
      const queries = vi.spyOn(workspace.session.core, 'getElementIdsInBounds')

      await act(async () => {
        canvas.dispatchEvent(
          new MouseEvent('mousedown', {
            bubbles: true,
            button: 0,
            buttons: 1,
            clientX: 120,
            clientY: 120
          })
        )
      })
      await vi.waitFor(() =>
        expect(getCore().getSessionManager().getAllActiveSessions().size).toBe(
          1
        )
      )
      expect(point).not.toHaveBeenCalled()
      expect(queries).not.toHaveBeenCalled()
      expect(
        [
          ...getCore().getSessionManager().getAllActiveSessions().values()
        ][0]?.states
          .values()
          .next().value
      ).toMatchObject({ gesture: { ids: [id], screen: { x: 120, y: 120 } } })
      await act(async () => {
        canvas.dispatchEvent(
          new MouseEvent('mousemove', {
            bubbles: true,
            buttons: 1,
            clientX: 220,
            clientY: 120
          })
        )
      })
      await vi.waitFor(() =>
        expect(workspace.session.projection.get(id)?.x).toBe(200)
      )
      await act(async () => {
        canvas.dispatchEvent(
          new MouseEvent('mouseup', {
            bubbles: true,
            button: 0,
            buttons: 0,
            clientX: 220,
            clientY: 120
          })
        )
      })
      await vi.waitFor(() =>
        expect(getCore().getSessionManager().getAllActiveSessions().size).toBe(
          0
        )
      )
      expect(workspace.session.core.getUndoHistoryDepth()).toBe(2)
      await workspace.session.undo()
      expect(workspace.session.projection.get(id)?.x).toBe(100)
    } finally {
      document.elementFromPoint = original
    }
  } finally {
    await workspace.destroy()
  }
})

it('awaits the supplied canvas owner once and retires incomplete starts before reuse', async () => {
  const container = host()

  const open = async () => opened()

  await expect(
    mountWorkspace(container, {
      open,

      mountSurface: async () => {
        throw new Error('Canvas unavailable')
      }
    })
  ).rejects.toThrow('Canvas unavailable')
  expect(container.childElementCount).toBe(0)

  let release: () => void = () => {
    throw new Error('Unexpected early release')
  }

  const gate = new Promise<void>((resolve) => {
    release = () => {
      resolve()
    }
  })
  const disposeSurface = vi.fn()
  const workspace = await mountWorkspace(container, {
    open,

    async mountSurface(parent, start, dispose) {
      const canvas = document.createElement('canvas')

      parent.append(canvas)
      await start(canvas)

      return async () => {
        disposeSurface()
        await gate
        await dispose()
      }
    }
  })
  const closed = workspace.destroy()

  expect(workspace.destroy()).toBe(closed)
  await Promise.resolve()
  expect(disposeSurface).toHaveBeenCalledTimes(1)
  expect(container.querySelector('canvas')).not.toBeNull()
  release()
  await closed
  expect(container.childElementCount).toBe(0)
})

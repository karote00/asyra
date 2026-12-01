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
    first.updatePresentation({ toolbar: false })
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

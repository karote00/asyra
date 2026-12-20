import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../../controllers/board'
import { ObjectCount } from '../object-count'

it('exposes one screen-reader status without navigation controls', async () => {
  const session = createSession()
  const container = document.createElement('div')
  const root = createRoot(container)

  try {
    await act(async () => root.render(<ObjectCount session={session} />))
    expect(container.querySelectorAll('button, nav, dialog')).toHaveLength(0)
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1)
    const status = container.querySelector('[role="status"]')

    expect(status?.getAttribute('aria-label')).toBe('Board objects')
    expect(status?.getAttribute('aria-live')).toBe('polite')
    expect(status?.classList.contains('sr-only')).toBe(true)
  } finally {
    await act(async () => root.unmount())
    await session.dispose()
  }
})

it('announces object count without navigation controls or selected-object reads', async () => {
  const session = createSession()
  const controller = createBoardController(session)
  const container = document.createElement('div')
  const root = createRoot(container)

  document.body.append(container)
  try {
    await session.start(document.createElement('div'))
    const a = session.commands.create('rectangle')
    const b = session.commands.create('note')
    const getNode = vi.fn(session.projection.get.bind(session.projection))

    session.projection.get = getNode
    controller.select([a])
    controller.select([b])
    getNode.mockClear()
    controller.select([a])
    controller.select([b])
    const selectionReads = getNode.mock.calls.length

    getNode.mockClear()
    await act(async () => root.render(<ObjectCount session={session} />))
    expect(getNode).not.toHaveBeenCalled()
    getNode.mockClear()
    await act(async () => controller.select([a]))
    await act(async () => controller.select([b]))
    expect(getNode).toHaveBeenCalledTimes(selectionReads)
    const status = container.querySelector('[role="status"]')

    expect(status?.textContent).toBe('2 objects')
    await act(async () => {
      session.commands.remove([a, b])
    })
    expect(status?.textContent).toBe('0 objects')
    await act(async () => {
      session.commands.create('rectangle')
    })
    expect(status?.textContent).toBe('1 objects')
  } finally {
    await act(async () => root.unmount())
    await controller.dispose()
    await session.dispose()
    container.remove()
  }
})

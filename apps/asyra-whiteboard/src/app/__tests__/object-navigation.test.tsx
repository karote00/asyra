import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../../controllers/board'
import { ObjectNavigation } from '../object-navigation'

it('keeps closed navigation compact without reading the selected object on selection changes', async () => {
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
    await act(async () =>
      root.render(
        <ObjectNavigation session={session} controller={controller} />
      )
    )
    expect(container.querySelectorAll('button')).toHaveLength(1)
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Browse objects'
    )
    expect(getNode).not.toHaveBeenCalled()
    getNode.mockClear()
    await act(async () => controller.select([a]))
    await act(async () => controller.select([b]))
    expect(getNode).toHaveBeenCalledTimes(selectionReads)
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      '2 objects'
    )
  } finally {
    await act(async () => root.unmount())
    await controller.dispose()
    await session.dispose()
    container.remove()
  }
})

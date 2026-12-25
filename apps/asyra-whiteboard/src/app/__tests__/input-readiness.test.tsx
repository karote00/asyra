import { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../../controllers/board'
import { registerBoardPointer } from '../../features/pointer'
import { WorkspaceView } from '../workspace-view'

it('selects a connection from native input at the first committed canvas layout', async () => {
  const container = document.createElement('div')

  document.body.append(container)
  const session = createSession()
  const controller = createBoardController(session)
  const releasePointer = registerBoardPointer(
    session.core,
    controller,
    container
  )
  const root = createRoot(container)
  const original = document.elementFromPoint

  await session.start(document.createElement('div'))
  const arrow = session.commands.create('arrow', {
    x: 480,
    y: 300,
    width: 170,
    height: 1,
    points: [
      { x: 0, y: 0 },
      { x: 170, y: 0 }
    ],
    fill: 'none'
  })

  function FirstLayout() {
    useLayoutEffect(() => {
      const canvas = container.querySelector<HTMLElement>(
        '[data-board-pointer="canvas"]'
      )

      if (!canvas) {
        throw new Error('The committed workspace must expose its canvas')
      }

      document.elementFromPoint = () => canvas
      for (const type of ['mousemove', 'mousedown', 'mouseup']) {
        canvas.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            button: 0,
            buttons: type === 'mousedown' ? 1 : 0,
            clientX: 565,
            clientY: 300
          })
        )
      }
    }, [])

    return (
      <WorkspaceView
        runtime={{ session, controller }}
        options={{ hideUI: true }}
      />
    )
  }

  try {
    await act(async () => root.render(<FirstLayout />))
    expect(session.core.getSelectedElementIds()).toEqual([arrow])
    expect(controller.get('selected')).toEqual([arrow])
    expect(
      container.querySelector('[aria-label="Move arrow end"]')
    ).not.toBeNull()
  } finally {
    releasePointer()
    await act(async () => root.unmount())
    await controller.dispose()
    await session.dispose()
    document.elementFromPoint = original
    container.remove()
  }
})

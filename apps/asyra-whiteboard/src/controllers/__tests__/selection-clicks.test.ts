import { vi, expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

async function fixture(
  run: (
    s: ReturnType<typeof createSession>,
    c: ReturnType<typeof createBoardController>,
    ids: [string, string]
  ) => Promise<void>
) {
  const session = createSession()

  await session.start(document.createElement('div'))

  const create = (x: number) =>
    session.commands.create('rectangle', { x, y: 200, width: 180, height: 120 })

  const ids: [string, string] = [create(100), create(400)]
  const controller = createBoardController(session)

  try {
    await run(session, controller, ids)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
}

const point = { x: 140, y: 240 }

it.each([false, true])(
  'narrows a member click at release without document history, readOnly=%s',
  async (readOnly) => {
    await fixture(async (session, controller, ids) => {
      controller.select(ids)
      session.setReadOnly(readOnly)
      const depth = session.core.getUndoHistoryDepth()

      controller.hover(point)
      await controller.begin(point)
      expect(controller.get('selected')).toEqual(ids)
      await controller.end(point)
      expect(controller.get('selected')).toEqual([ids[0]])
      expect(session.core.getUndoHistoryDepth()).toBe(depth)
    })
  }
)

it('preserves all selected members during a drag and commits one move', async () => {
  await fixture(async (session, controller, ids) => {
    controller.select(ids)
    const depth = session.core.getUndoHistoryDepth()

    controller.hover(point)
    await controller.begin(point)
    await controller.move({ x: 180, y: 270 })
    await controller.end({ x: 180, y: 270 })
    expect(controller.get('selected')).toEqual(ids)
    expect(session.projection.get(ids[0])?.x).toBe(140)
    expect(session.projection.get(ids[1])?.x).toBe(440)
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
  })
})

it('does not collapse Shift clicks and preserves selection after cancellation', async () => {
  await fixture(async (_session, controller, ids) => {
    controller.select(ids)
    controller.hover(point)
    await controller.begin(point, true)
    await controller.end(point, true)
    expect(controller.get('selected')).toEqual(ids)
    controller.hover(point)
    await controller.begin(point)
    await controller.cancel()
    expect(controller.get('selected')).toEqual(ids)
  })
})

it('reserves a double-click sequence begun on multiple members for narrowing', async () => {
  await fixture(async (session, controller, ids) => {
    controller.select(ids)
    controller.hover(point)
    const pointHits = vi.spyOn(session.core, 'getElementIdAtClientPos')
    const regionHits = vi.spyOn(session.core, 'getElementIdsInBounds')

    for (const clickCount of [1, 2]) {
      await controller.begin(point, false, false, clickCount)
      await controller.end(point)
    }

    controller.edit(point)
    expect(pointHits).not.toHaveBeenCalled()
    expect(regionHits).not.toHaveBeenCalled()
    expect(controller.get('selected')).toEqual([ids[0]])
    expect(controller.get('draft')).toBeNull()
    controller.hover(point)
    for (const clickCount of [1, 2]) {
      await controller.begin(point, false, false, clickCount)
      await controller.end(point)
    }

    const queries = vi.spyOn(session.core, 'getElementIdsInBounds')

    controller.edit(point)
    expect(queries).not.toHaveBeenCalled()
    expect(controller.get('draft')?.id).toBe(ids[0])
  })
})

it('keeps explicit text editing available without a pointer sequence', async () => {
  await fixture(async (_session, controller, ids) => {
    controller.select([ids[0]])
    controller.edit()
    expect(controller.get('draft')?.id).toBe(ids[0])
  })
})

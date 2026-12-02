import { expect, it } from 'vitest'
import { createSession } from '../../init/session'

it('preserves local route tangents through group scaling, copy and history', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const waypoint = { x: 80, y: 40, tangent: Math.PI / 2 }
    const arrow = session.commands.create('arrow', {
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      waypoints: [waypoint]
    })
    const shape = session.commands.create('rectangle', { x: 400, y: 300 })
    const group = session.commands.group([arrow, shape])
    const width = session.projection.get(group)?.width

    if (!width) {
      throw new Error('Missing group extent')
    }

    session.commands.update([group], { width: width * 2 })
    const expected = [{ x: 160, y: 80, tangent: Math.PI / 2 }]

    expect(session.projection.get(arrow)?.waypoints).toEqual(expected)
    expect(
      session.commands.copy([group]).find((n) => n.sourceId === arrow)?.values
        .waypoints
    ).toEqual(expected)
    await session.undo()
    expect(session.projection.get(arrow)?.waypoints).toEqual([waypoint])
    await session.redo()
    expect(session.projection.get(arrow)?.waypoints).toEqual(expected)
  } finally {
    await session.dispose()
  }
})

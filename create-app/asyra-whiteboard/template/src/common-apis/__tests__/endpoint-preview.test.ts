import { it, expect } from 'vitest'
import { createSession } from '../../init/session'

it('rejects invalid binding previews before changing the projected arrow', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const target = session.commands.create('draw')
    const arrow = session.commands.create('arrow')
    const before = session.projection.get(arrow)

    expect(() =>
      session.commands.preview([
        {
          id: arrow,
          values: {
            points: [
              { x: 10, y: 10 },
              { x: 300, y: 200 }
            ],
            end: { targetId: target, u: 0.5, v: 0.5 }
          }
        }
      ])
    ).toThrow('Invalid arrow binding target')
    expect(session.projection.get(arrow)).toEqual(before)
  } finally {
    await session.dispose()
  }
})

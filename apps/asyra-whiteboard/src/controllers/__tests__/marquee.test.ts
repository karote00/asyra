import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

async function board() {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  return {
    session,
    controller,

    async drag(
      x: number,
      y: number,
      right: number,
      bottom: number,
      shift = false
    ) {
      controller.hover({ x, y })
      await controller.begin({ x, y }, shift)
      await controller.move({ x: right, y: bottom }, shift)
      const live = controller.get('selected')

      await controller.end({ x: right, y: bottom }, shift)
      expect(controller.get('selected')).toEqual(live)

      return live
    },

    async close() {
      await controller.dispose()
      await session.dispose()
    }
  }
}

it('rejects shared empty corners and toggles only the crossed contour', async () => {
  const { session, drag, close } = await board()

  try {
    const box = { x: 100, y: 100, width: 200, height: 200 }
    const circle = session.commands.create('ellipse', box)
    const rounded = session.commands.create('rectangle', { ...box, radius: 40 })
    const builds = session.projection.outlineBuilds

    expect(await drag(50, 50, 108, 108)).toEqual([])
    expect(await drag(50, 50, 120, 120)).toEqual([rounded])
    expect(await drag(50, 50, 150, 150, true)).toEqual([circle])
    expect(await drag(170, 50, 230, 101)).toHaveLength(2)
    expect(session.projection.outlineBuilds).toBe(builds)
    session.commands.update([circle], { x: 500 })
    expect(await drag(490, 95, 510, 110)).toEqual([])
    expect(await drag(580, 50, 620, 105)).toEqual([circle])
  } finally {
    await close()
  }
})

it('tests rotated edges, stroke thickness and actual freehand segments', async () => {
  const { session, drag, close } = await board()

  try {
    const rotated = session.commands.create('rectangle', {
      x: 200,
      y: 100,
      width: 160,
      height: 40,
      rotation: Math.PI / 4,
      radius: 0
    })
    const ink = session.commands.create('draw', {
      x: 400,
      y: 100,
      width: 200,
      height: 200,
      points: [
        { x: 0, y: 0 },
        { x: 200, y: 200 }
      ],
      borderWidth: 10
    })
    const thick = session.commands.create('rectangle', {
      x: 700,
      y: 100,
      width: 100,
      height: 100,
      borderWidth: 20
    })

    expect(await drag(140, 60, 185, 110)).toEqual([])
    expect(await drag(230, 120, 240, 160)).toEqual([rotated])
    expect(await drag(390, 240, 470, 310)).toEqual([])
    expect(await drag(500, 140, 510, 192)).toEqual([])
    expect(await drag(500, 140, 510, 194)).toEqual([ink])
    expect(await drag(650, 140, 690, 160)).toEqual([thick])
  } finally {
    await close()
  }
})

it('selects a group only through a member and skips a hollow interior', async () => {
  const { session, drag, close } = await board()

  try {
    const a = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 100
    })
    const b = session.commands.create('rectangle', {
      x: 400,
      y: 100,
      width: 100,
      height: 100
    })
    const group = session.commands.group([a, b])
    const hollow = session.commands.create('ellipse', {
      x: 600,
      y: 100,
      width: 200,
      height: 200,
      fillVisible: false
    })

    expect(await drag(260, 50, 300, 160)).toEqual([])
    expect(await drag(260, 150, 300, 180)).toEqual([])
    expect(await drag(50, 50, 150, 150)).toEqual([group])
    expect(await drag(680, 180, 720, 220)).toEqual([])
    expect(await drag(580, 180, 620, 220)).toEqual([hollow])
  } finally {
    await close()
  }
})

it('matches the arrowhead and label away from the shaft without rebuilding the route', async () => {
  const { session, drag, close } = await board()

  try {
    const id = session.commands.create('arrow', {
      x: 100,
      y: 200,
      width: 400,
      height: 1,
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 0 }
      ],
      text: 'route label',
      fontSize: 24
    })
    const route = session.projection.routes.get(id)
    const presentations = session.projection.arrowPresentationBuilds

    expect(await drag(470, 170, 480, 196)).toEqual([])
    expect(await drag(480, 170, 491, 195)).toEqual([id])
    expect(await drag(295, 150, 305, 190)).toEqual([id])
    expect(session.projection.routes.get(id)).toBe(route)
    expect(session.projection.arrowPresentationBuilds).toBe(presentations)
  } finally {
    await close()
  }
})

it('keeps a click inside a hollow shape distinct from a marquee drag', async () => {
  const { session, controller, drag, close } = await board()

  try {
    const id = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 200,
      height: 200,
      fillVisible: false
    })

    controller.select([])
    controller.hover({ x: 150, y: 150 })
    await controller.begin({ x: 150, y: 150 })
    await controller.end({ x: 150, y: 150 })
    expect(controller.get('selected')).toEqual([id])
    expect(await drag(150, 150, 180, 180)).toEqual([])
    expect(session.projection.get(id)?.x).toBe(100)
  } finally {
    await close()
  }
})

it('retires a cancelled area gesture before the next toggle or replacement', async () => {
  const { session, controller, drag, close } = await board()

  try {
    const first = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 50,
      height: 50
    })
    const second = session.commands.create('rectangle', {
      x: 300,
      y: 100,
      width: 50,
      height: 50
    })

    controller.select([second])
    controller.hover({ x: 50, y: 50 })
    await controller.begin({ x: 50, y: 50 }, true)
    await controller.move({ x: 170, y: 170 }, true)
    expect(controller.get('selected')).toEqual([second, first])
    await controller.cancel()
    controller.select([first])
    expect(await drag(250, 50, 370, 170, true)).toEqual([first, second])
    expect(await drag(250, 50, 370, 170)).toEqual([second])
  } finally {
    await close()
  }
})

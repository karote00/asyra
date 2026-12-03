import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'

it('reads Core child pages once per container without cloning raw documents for copy', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const { commands, core } = session
    const a = commands.create('rectangle')
    const b = commands.create('ellipse')
    const group = commands.group([a, b])
    const raw = vi.spyOn(core, 'getElementData')
    const children = vi.spyOn(core, 'getElementChildren')
    const copied = commands.copy([group, a])

    expect(copied.map((item) => item.sourceId)).toEqual([group, a, b])
    expect(copied.slice(1).map((item) => item.parentSourceId)).toEqual([
      group,
      group
    ])
    expect(children.mock.calls.filter(([id]) => id === group)).toHaveLength(1)
    expect(raw).not.toHaveBeenCalled()
  } finally {
    await session.dispose()
  }
})

it('preserves sibling order and positions through a group reorder and Undo', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const { commands, core, projection } = session
    const a = commands.create('rectangle', { x: 100 })
    const b = commands.create('ellipse', { x: 300 })
    const c = commands.create('note', { x: 500 })
    const group = commands.group([a, b, c])

    const positions = () =>
      [a, b, c].map((id) => projection.worldNodes.get(id)?.x)

    const before = positions()
    const depth = core.getUndoHistoryDepth()

    commands.order([b, a], 'front')
    expect(core.getElementChildren(group).elementIds).toEqual([c, a, b])
    expect(positions()).toEqual(before)
    expect(core.getUndoHistoryDepth()).toBe(depth + 1)
    await session.undo()
    expect(core.getElementChildren(group).elementIds).toEqual([a, b, c])
    expect(positions()).toEqual(before)
  } finally {
    await session.dispose()
  }
})

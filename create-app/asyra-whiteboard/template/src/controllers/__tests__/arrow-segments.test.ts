import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'
import { segmentDistance } from '../../domain/geometry'

it('previews one segment, reuses repeated input, cancels and commits one bound edit', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const view = createBoardController(session)

  try {
    const source = session.commands.create('rectangle', {
      x: 100,
      y: 200,
      width: 100,
      height: 100
    })
    const target = session.commands.create('rectangle', {
      x: 700,
      y: 200,
      width: 100,
      height: 100
    })
    const id = session.commands.create('arrow', {
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 }
    })

    view.select([id])
    const depth = session.core.getUndoHistoryDepth()
    const initial = required(session.projection.routes.get(id)).points

    await view.beginSegment(0, { x: 450, y: 250 })
    const builds = session.projection.geometryBuilds,
      labels = session.projection.labelBuilds

    await view.move({ x: 480, y: 400 })
    expect(required(session.projection.get(id)).waypoints).toHaveLength(3)
    expect(
      Math.max(
        ...required(session.projection.routes.get(id)).points.map((p) => p.y)
      )
    ).toBe(400)
    expect(session.projection.geometryBuilds - builds).toBe(1)
    const reads = session.projection.reads

    for (let i = 0; i < 10; i++) {
      await view.move({ x: 480, y: 400 })
    }

    expect(session.projection.geometryBuilds - builds).toBe(1)
    expect(session.projection.reads).toBe(reads)
    expect(session.projection.labelBuilds).toBe(labels)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    await view.escape()
    expect(required(session.projection.get(id)).waypoints).toEqual([])
    expect(required(session.projection.routes.get(id)).points).toEqual(initial)
    await view.beginSegment(0, { x: 450, y: 250 })
    await view.end({ x: 450, y: 250 })
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    await view.beginSegment(0, { x: 450, y: 250 })
    await view.move({ x: 450, y: 400 })
    await view.end({ x: 450, y: 400 })
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    const edited = required(session.projection.routes.get(id)).points

    expect(edited[0]).toEqual(initial[0])
    expect(edited.at(-1)).toEqual(initial.at(-1))
    await view.undo()
    expect(required(session.projection.routes.get(id)).points).toEqual(initial)
    await view.redo()
    expect(required(session.projection.routes.get(id)).points).toEqual(edited)
    const saved = required(session.projection.get(id)).waypoints
    const centerSegment = edited.findIndex(
      (a, i) => edited[i + 1]?.y === 400 && a.y === 400
    )

    await view.beginSegment(centerSegment, { x: 450, y: 400 })
    await view.move({ x: 450, y: 460 })
    await view.move({ x: 450, y: 400 })
    await view.end({ x: 450, y: 400 })
    expect(required(session.projection.get(id)).waypoints).toEqual(saved)
    expect(required(session.projection.routes.get(id)).points).toEqual(edited)
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    const count = session.projection.geometryBuilds

    view.zoom(2)
    view.pan(25, 10)
    session.commands.update([id], { text: 'Relation', border: '#ff0000' })
    expect(session.projection.geometryBuilds).toBe(count)
    await session.setReadOnly(true)
    await view.beginSegment(1, { x: 400, y: 400 })
    await view.move({ x: 900, y: 900 })
    await view.end({ x: 900, y: 900 })
    expect(required(session.projection.routes.get(id)).points).toEqual(edited)
  } finally {
    await view.dispose()
    await session.dispose()
  }
})

it('rejects a new segment intent at capacity without a preview or history write', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const view = createBoardController(session)

  try {
    const source = session.commands.create('rectangle', {
      x: 100,
      y: 200,
      width: 100,
      height: 100
    })
    const target = session.commands.create('rectangle', {
      x: 700,
      y: 200,
      width: 100,
      height: 100
    })
    const waypoints = Array.from({ length: 256 }, () => ({
      x: 450,
      y: 400,
      tangent: 0
    }))
    const id = session.commands.create('arrow', {
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 },
      waypoints
    })

    view.select([id])
    const original = required(session.projection.routes.get(id)).points
    const depth = session.core.getUndoHistoryDepth()
    const work = { ...session.projection.routingWork }

    await view.beginSegment(0, { x: 250, y: 250 })
    await view.move({ x: 250, y: 200 })
    await view.end({ x: 250, y: 200 })
    expect(required(session.projection.get(id)).waypoints).toEqual(waypoints)
    expect(required(session.projection.routes.get(id)).points).toEqual(original)
    expect(session.projection.routingWork).toEqual(work)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
  } finally {
    await view.dispose()
    await session.dispose()
  }
})

function required<T>(value: T | undefined | null): T {
  if (value == null) {
    throw new Error('Missing test fixture')
  }

  return value
}

it('retains one authored segment intent across repeated edits without saving automatic bends', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const view = createBoardController(session)

  try {
    const source = session.commands.create('rectangle', {
      x: 100,
      y: 200,
      width: 100,
      height: 100
    })
    const target = session.commands.create('rectangle', {
      x: 700,
      y: 400,
      width: 100,
      height: 100
    })
    const id = session.commands.create('arrow', {
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 }
    })

    view.select([id])
    let x = 450
    const initial = required(session.projection.routes.get(id)).points
    const depth = session.core.getUndoHistoryDepth()

    for (const next of [480, 520, 430, 550, 450, 490]) {
      const points = required(session.projection.routes.get(id)).points
      const index = points.findIndex((a, i) => {
        const b = points[i + 1]

        return (
          b &&
          Math.abs(a.x - x) < 1e-6 &&
          Math.abs(b.x - x) < 1e-6 &&
          Math.abs(b.y - a.y) > 10
        )
      })
      const a = required(points[index]),
        b = required(points[index + 1])
      const origin = { x, y: (a.y + b.y) / 2 }

      await view.beginSegment(index, origin)
      await view.move({ x: next, y: origin.y })
      const preview = required(session.projection.routes.get(id)).points
      const work = { ...session.projection.routingWork }

      await view.move({ x: next, y: origin.y })
      expect(session.projection.routingWork).toEqual(work)
      await view.end({ x: next, y: origin.y })
      expect(required(session.projection.routes.get(id)).points).toEqual(
        preview
      )
      const authored = required(session.projection.get(id)).waypoints

      expect(authored).toHaveLength(1)
      expect(Math.abs(required(authored[0]).tangent ?? 0)).toBeCloseTo(
        Math.PI / 2
      )
      expect(
        preview
          .slice(1)
          .some(
            (b, i) =>
              segmentDistance(
                { x: next, y: origin.y },
                required(preview[i]),
                b
              ) < 1e-6
          )
      ).toBe(true)
      x = next
    }

    expect(session.core.getUndoHistoryDepth()).toBe(depth + 6)
    for (let i = 0; i < 6; i++) {
      await view.undo()
    }

    expect(required(session.projection.routes.get(id)).points).toEqual(initial)
    expect(required(session.projection.get(id)).waypoints).toEqual([])
  } finally {
    await view.dispose()
    await session.dispose()
  }
})

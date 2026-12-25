import { assert, expect, it, vi } from 'vitest'
import { zoomFit } from '../../common-apis/viewport'
import { createSession } from '../../init/session'
import { BoundsIndex } from '../../domain/bounds-index'

async function board() {
  const session = createSession()

  await session.start(document.createElement('div'))

  const box = (x: number, y = 100) =>
    session.commands.create('rectangle', { x, y, width: 100, height: 100 })

  const a = box(100),
    b = box(500)
  const start = { targetId: a, u: 1, v: 0.5 },
    end = { targetId: b, u: 0, v: 0.5 }

  const connect = () =>
    session.commands.create('arrow', { x: 200, y: 150, start, end, text: 'AB' })

  return {
    session,
    box,
    a,
    b,
    start,
    end,
    connect,
    commands: session.commands,
    core: session.core,
    projection: session.projection
  }
}

it('projects applied fields immediately and never repeats an equal commit or a cancelled field', async () => {
  const { session, core, projection, a, commands } = await board()
  const notify = vi.fn()
  const off = projection.subscribe(a, notify)

  try {
    const read = vi.spyOn(core, 'getElementComputedData')

    core.updateLocalComputedData([{ elementId: a, values: { x: 135, y: 170 } }])
    expect(read).not.toHaveBeenCalled()
    expect(projection.get(a)).toMatchObject({ x: 135, y: 170 })
    expect(read).toHaveBeenCalledTimes(1)
    commands.move([{ id: a, x: 135, y: 170 }])
    expect(notify).toHaveBeenCalledTimes(1)
    core.patchLocalComputedData([
      { elementId: a, patch: { values: { width: 190 } } }
    ])
    expect(projection.get(a)?.width).toBe(190)
    const reset = vi.spyOn(core, 'projectLocalComputedDataForElements')

    commands.restorePreview([a])
    expect(reset).toHaveBeenCalledWith([a])
    expect(projection.get(a)?.width).toBe(100)
    expect(notify).toHaveBeenCalledTimes(3)
    await session.undo()
    expect(projection.get(a)).toMatchObject({ x: 100, y: 100 })
    await session.redo()
    expect(projection.get(a)).toMatchObject({ x: 135, y: 170 })
  } finally {
    off()
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('does no obstacle writes without bindings and admits a first preview at the latest positions', async () => {
  const { session, box, commands, projection, start, end, connect } =
    await board()
  const wall = box(300, 500)
  const writes = vi.spyOn(BoundsIndex.prototype, 'set')

  try {
    commands.move([{ id: wall, x: 300, y: 100 }])
    expect(writes).not.toHaveBeenCalled()
    const first = projection.previewConnection(
      { x: 200, y: 150 },
      { x: 500, y: 150 },
      start,
      end
    )

    expect(first.points.length).toBeGreaterThan(2)
    const line = connect()

    expect(projection.routes.get(line)?.points).toEqual(first.points)
    commands.remove([line])
    writes.mockClear()
    commands.move([{ id: wall, x: 300, y: 500 }])
    expect(writes).not.toHaveBeenCalled()
    expect(
      projection.previewConnection(
        { x: 200, y: 150 },
        { x: 500, y: 150 },
        start,
        end
      ).points
    ).toHaveLength(2)
  } finally {
    writes.mockRestore()
    await session.dispose()
  }
})

it('reads a rigid path once on demand and keeps earlier world snapshots stable', async () => {
  const { session, a, b, commands, projection, connect, box } = await board()
  const line = connect()
  const wall = box(1500)
  const origin = projection.routes.get(line)

  assert.isDefined(origin)
  const initial = origin.points
  const read = vi.fn(() => initial)

  Object.defineProperty(origin, 'points', { get: read, configurable: true })

  const move = (x: number, y: number) =>
    commands.move([
      { id: a, x: 100 + x, y: 100 + y },
      { id: b, x: 500 + x, y: 100 + y },
      { id: line, x: 200 + x, y: 150 + y }
    ])

  try {
    const builds = projection.geometryBuilds

    move(12, 42)
    move(18, 31)
    expect(projection.geometryBuilds).toBe(builds)
    expect(read).not.toHaveBeenCalled()
    const points = [
      { x: 218, y: 181 },
      { x: 518, y: 181 }
    ]
    const current = new Map(projection.routes).get(line)

    assert.isDefined(current)
    expect(current.points).toEqual(points)
    expect(current.midpoint).toEqual({ x: 368, y: 181 })
    expect(projection.geometry.get(line)).toEqual(points)
    expect(projection.routes.get(line)).toBe(current)
    expect(read).toHaveBeenCalledTimes(1)
    expect(initial).toEqual([
      { x: 200, y: 150 },
      { x: 500, y: 150 }
    ])
    expect(projection.get(wall)?.x).toBe(1500)

    // New members use the current origin. Now a sparse move of the
    // original members must leave the other world geometry unchanged.
    const other = commands.create('arrow', { x: 800, y: 500 })
    const snapshot = projection.routes.get(other)

    box(1800)
    move(-30, -50)
    expect(projection.routes.get(other)).toBe(snapshot)
    expect(projection.geometry.get(line)?.[0]).toEqual({ x: 170, y: 100 })
    expect(current.points).toEqual(points)
    await session.undo()
    expect(projection.routes.get(line)?.points).toEqual(points)
    await session.redo()
    expect(projection.routes.get(line)?.points[1]).toEqual({ x: 470, y: 100 })
  } finally {
    await session.dispose()
  }
})

it.each([1, 8])(
  'reuses translated geometry with %i stationary peers and invalidates an obstacle entering or leaving the route',
  async (n) => {
    const { session, a, b, box, commands, projection, connect, core } =
      await board()
    const line = connect()

    for (let i = 0; i < n; i++) {
      box(2000 + i * 150)
    }

    const wall = box(300, 400)

    const shift = (dy: number) =>
      commands.move([
        { id: a, x: 100, y: 100 + dy },
        { id: b, x: 500, y: 100 + dy },
        { id: line, x: 200, y: 150 + dy }
      ])

    try {
      const builds = projection.geometryBuilds
      const label = projection.arrowPresentations.get(line)

      shift(50)
      expect(projection.geometryBuilds).toBe(builds)
      expect(projection.arrowPresentations.get(line)).toBe(label)
      expect(projection.routes.get(line)?.points).toEqual([
        { x: 200, y: 200 },
        { x: 500, y: 200 }
      ])
      expect(projection.get(wall)?.y).toBe(400)
      shift(300)
      expect(projection.routes.get(line)?.points.length).toBeGreaterThan(2)
      expect(projection.geometryBuilds).toBe(builds + 1)
      shift(0)
      expect(projection.routes.get(line)?.points).toEqual([
        { x: 200, y: 150 },
        { x: 500, y: 150 }
      ])
      expect(core.getElementComputedData(line)?.resolvedPoints).toEqual([
        { x: 0, y: 0 },
        { x: 300, y: 0 }
      ])
      await session.undo()
      expect(projection.routes.get(line)?.points.length).toBeGreaterThan(2)
      await session.redo()
      expect(projection.routes.get(line)?.points).toHaveLength(2)
    } finally {
      await session.dispose()
    }
  }
)

it('hydrates from SceneTree identities and publishes derived shape fields in one batch', async () => {
  const { session, a, b } = await board()
  const saved = await session.core.save()

  await session.dispose()
  const reopened = createSession({ document: saved })
  const snapshot = vi.spyOn(reopened.core, 'getAllElementData')
  const element = vi.spyOn(reopened.core, 'getElementData')
  const computed = vi.spyOn(reopened.core, 'updateLocalComputedData')

  try {
    await reopened.start(document.createElement('div'))
    expect(new Set(reopened.projection.nodes.keys())).toEqual(new Set([a, b]))
    expect(snapshot).not.toHaveBeenCalled()
    reopened.commands.rename('New title')
    expect(reopened.title.get()).toBe('New title')
    expect(element).not.toHaveBeenCalledWith(
      reopened.core.getCurrentWorkspaceId()
    )
    const shapes = computed.mock.calls.filter(
      ([rows]) =>
        !('fields' in rows) &&
        rows.some(({ values }) => 'shapeOutline' in values)
    )

    expect(shapes).toHaveLength(1)
    expect(shapes[0][0]).toHaveLength(2)
  } finally {
    vi.restoreAllMocks()
    await reopened.dispose()
  }
})

it('uses canonical sibling order only when competing frames need a tie break', async () => {
  const { session, projection, a, b, box, core } = await board()
  const children = vi.spyOn(core, 'getElementChildren')

  try {
    expect(projection.nodes.topCandidate([a])).toBe(a)
    expect(children).not.toHaveBeenCalled()
    expect(projection.nodes.topCandidate([a, b])).toBe(b)
    expect(children).toHaveBeenCalledTimes(1)
    const c = box(100)

    expect(projection.nodes.topCandidate([c, b, a])).toBe(c)
    session.commands.order([a], 'front')
    expect(projection.nodes.topCandidate([c, b, a])).toBe(a)
  } finally {
    children.mockRestore()
    await session.dispose()
  }
})

it('reuses label geometry for paint changes and reads only local arrow points for fit', async () => {
  const { session, projection, core, a, commands, connect } = await board()

  try {
    commands.update([a], { text: 'A' })
    const line = connect()
    const track = vi.spyOn(projection.labelViewport, 'track')

    commands.update([a, line], { textColor: '#abcdef' })
    expect(track).not.toHaveBeenCalled()
    expect(projection.get(a)?.textColor).toBe('#abcdef')
    commands.update([line], { labelPosition: 0.2 })
    commands.update([a], { fontSize: 32 })
    expect(track.mock.calls.map(([id]) => id)).toEqual([line, a])
    const read = vi.spyOn(core, 'getElementComputedData')
    const derived = vi.spyOn(projection.nodes, 'derived')

    zoomFit(session, { x: 0, y: 0, width: 800, height: 600 })
    expect(read).not.toHaveBeenCalled()
    expect(derived.mock.calls.filter(([id]) => id === line)).toEqual([
      [line, 'resolvedPoints']
    ])
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('takes isolated snapshots from the same root and only composes descendants', async () => {
  const { session, commands, projection, a, b } = await board()

  try {
    const before = projection.get(a)

    commands.update([a], { textColor: '#eeeeee' })
    expect(projection.worldNodes.get(a)).toEqual(projection.get(a))
    expect(projection.worldBuilds).toBe(0)
    const read = vi.spyOn(projection.nodes, 'get')
    const snapshot = vi.spyOn(projection.worldNodes, 'get')

    expect(
      commands.preview([
        { id: a, values: { x: 120 } },
        { id: b, values: { x: 510 } }
      ])
    ).toBeUndefined()
    expect(read).not.toHaveBeenCalled()
    expect(snapshot).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    expect(before).toMatchObject({ x: 100 })
    expect(projection.worldNodes.get(a)).toEqual(projection.get(a))
    expect(projection.worldBuilds).toBe(0)
    const group = commands.group([a, b])

    expect(projection.worldNodes.get(a)).toMatchObject({ x: 120, y: 100 })
    expect(projection.worldBuilds).toBeGreaterThan(0)
    commands.update([a], { text: 'Child' })
    expect(projection.worldNodes.get(a)).toMatchObject({
      x: 120,
      text: 'Child'
    })
    commands.ungroup(group)
    expect(projection.get(a)).toEqual(projection.worldNodes.get(a))
    expect([...projection.worldNodes.values()]).toEqual([
      ...projection.nodes.values()
    ])
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('consumes heterogeneous applied positions, dimensions and patch values without fetching the same fields', async () => {
  const { session, core, projection, a, b } = await board()

  try {
    const original = projection.get(a)
    const metadata = vi.spyOn(core, 'getElementMetadata')
    const read = vi.spyOn(core, 'getElementComputedData')

    core.updateLocalComputedData([
      { elementId: a, values: { x: 135, width: 200 } },
      { elementId: b, values: { x: 520 } }
    ])
    core.patchLocalComputedData([
      { elementId: a, patch: { values: { rotation: 0.5, text: 'Shifted' } } }
    ])
    expect(projection.get(a)).toMatchObject({
      x: 135,
      width: 200,
      rotation: 0.5,
      text: 'Shifted'
    })
    expect(original).toMatchObject({
      x: 100,
      width: 100,
      rotation: 0,
      text: ''
    })
    expect(projection.get(b)).toMatchObject({ x: 520, width: 100 })
    expect(read.mock.calls.map(([id]) => id)).toEqual([a, b])
    expect(read.mock.calls.every(([, keys]) => !!keys?.length)).toBe(true)
    expect(metadata).toHaveBeenCalledWith(a)
    expect(metadata).toHaveBeenCalledWith(b)
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

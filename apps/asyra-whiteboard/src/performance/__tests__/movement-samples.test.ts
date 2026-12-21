import { assert, expect, it, vi } from 'vitest'
import { movementTargets } from '../../common-apis/movement'
import { createBoardController } from '../../controllers/board'
import { createSession } from '../../init/session'

it('uses the ordered Core origins and only detaches overridden presentation fields', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { core, projection, commands } = session

  try {
    const a = commands.create('rectangle', { x: 20, y: 20 })
    const b = commands.create('rectangle', { x: 120, y: 30 })

    core.patchLocalComputedData([
      { elementId: a, patch: { values: { y: 44 } } }
    ])
    const sample = vi.spyOn(core, 'readElementPropertyValues')
    const targets = movementTargets(core, projection, [b, a])
    const original = sample.mock.results[0].value

    expect(sample).toHaveBeenCalledTimes(1)
    expect(targets.authored).toBe(original)
    expect(targets.presented[0]).toBe(original[0])
    expect(targets.presented[1]).not.toBe(original[1])
    expect([...targets.presented[1]]).toEqual([30, 44])
    expect(targets.parents[0]).toBe(targets.parents[1])
    const { movementPreview } = await import('../../common-apis/movement')
    const origin = { x: 0, y: 0 }
    const offset = { x: 31, y: 17 }
    const first = movementPreview(
      projection,
      targets,
      origin,
      origin,
      offset,
      false
    )
    const back = movementPreview(
      projection,
      targets,
      origin,
      offset,
      origin,
      false
    )

    assert('fields' in first && 'fields' in back)
    expect(back.elementIds).toBe(targets.elementIds)
    expect([...back.fields[1].values]).toEqual([30, 44])
    expect([...original[1]]).toEqual([30, 20])
    expect(sample).toHaveBeenCalledTimes(1)
    expect(targets.movement?.edits).toEqual([])
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('samples movement and admits root commits without building geometry views', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { core, projection, commands } = session

  try {
    const a = commands.create('rectangle', { x: 20, y: 20 })
    const b = commands.create('rectangle', { x: 120, y: 30 })
    const read = vi.spyOn(projection.nodes, 'read')
    const targets = movementTargets(core, projection, [b, a])

    expect([...targets.authored[0]]).toEqual([120, 20])
    expect(read).not.toHaveBeenCalled()
    const submit = vi.spyOn(core, 'updateElementProperties')

    commands.move([
      { id: a, x: 35 },
      { id: b, y: 45 }
    ])
    expect(core.getElementComputedData(a, ['x', 'y'])).toEqual({ x: 35, y: 20 })
    expect(core.getElementComputedData(b, ['x', 'y'])).toEqual({
      x: 120,
      y: 45
    })
    // Independent displacements may require fresh geometry after submission.
    expect(submit).toHaveBeenCalledOnce()
    expect(
      read.mock.invocationCallOrder.every(
        (n) => n > submit.mock.invocationCallOrder[0]
      )
    ).toBe(true)
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('reuses drag targets, skips identical samples and sends only changed local axes', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { core, commands, projection } = session

  try {
    const a = commands.create('rectangle', { x: 100, y: 100 })
    const b = commands.create('rectangle', { x: 400, y: 100 })

    controller.select([a, b])
    await controller.begin({ x: 140, y: 140 })
    const read = vi.spyOn(projection, 'get')
    const parent = vi.spyOn(projection.worldNodes, 'get')
    const apply = vi.spyOn(core, 'updateLocalComputedData')

    await controller.move({ x: 150, y: 140 })
    expect(apply.mock.calls[0]?.[0]).toEqual({
      elementIds: [a, b],
      fields: [{ key: 'x', values: Float64Array.of(110, 410) }]
    })
    expect(parent).not.toHaveBeenCalledWith(core.getCurrentWorkspaceId())
    read.mockClear()
    await controller.move({ x: 150, y: 140 })
    expect(read).not.toHaveBeenCalled()
    expect(apply).toHaveBeenCalledTimes(1)
    await controller.move({ x: 150, y: 160 })
    expect(apply.mock.calls[1]?.[0]).toEqual({
      elementIds: [a, b],
      fields: [{ key: 'y', values: Float64Array.of(120, 120) }]
    })
    await controller.end({ x: 150, y: 160 })
    expect(projection.get(a)).toMatchObject({ x: 110, y: 120 })
    expect(projection.get(b)).toMatchObject({ x: 410, y: 120 })
    await session.undo()
    expect(projection.get(a)).toMatchObject({ x: 100, y: 100 })
    await session.redo()
    expect(projection.get(b)).toMatchObject({ x: 410, y: 120 })
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})

it('rechecks a stationary pointer after independent computed changes and cancels to canonical data', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle', { x: 100, y: 100 })

    controller.select([id])
    await controller.begin({ x: 130, y: 130 })
    await controller.move({ x: 155, y: 130 })
    session.core.updateLocalComputedData([
      { elementId: id, values: { x: 800 } }
    ])
    expect(session.projection.get(id)?.x).toBe(800)
    const snapshot = vi.spyOn(session.projection, 'get')

    await controller.move({ x: 155, y: 130 })
    expect(snapshot).not.toHaveBeenCalled()
    snapshot.mockRestore()
    expect(session.projection.get(id)?.x).toBe(125)
    await controller.cancel()
    expect(session.projection.get(id)).toMatchObject({ x: 100, y: 100 })
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('projects a horizontal pointer displacement onto both axes of a rotated frame and refreshes the basis', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const frame = session.commands.create('frame', {
      x: 300,
      y: 100,
      width: 500,
      height: 400
    })
    const child = session.commands.create('rectangle', {
      x: 400,
      y: 200,
      width: 100,
      height: 100
    })

    session.commands.update([frame], { rotation: Math.PI / 4 })
    controller.select([child])
    const origin = session.projection.get(child)

    if (!origin) {
      throw new Error('Missing child')
    }

    expect(origin.parentId).toBe(frame)
    await controller.begin({ x: 300, y: 312 })
    await controller.move({ x: 320, y: 312 })
    expect(session.projection.get(child)?.x).toBeCloseTo(
      origin.x + Math.SQRT2 * 10
    )
    expect(session.projection.get(child)?.y).toBeCloseTo(
      origin.y - Math.SQRT2 * 10
    )
    session.core.updateLocalComputedData([
      { elementId: frame, values: { rotation: Math.PI / 2 } }
    ])
    await controller.move({ x: 320, y: 312 })
    expect(session.projection.get(child)?.x).toBeCloseTo(origin.x)
    expect(session.projection.get(child)?.y).toBeCloseTo(origin.y - 20)
    await controller.cancel()
    expect(session.projection.get(child)).toMatchObject({
      x: origin.x,
      y: origin.y
    })
    session.commands.restorePreview([frame])
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('uses the authored position for movement and restores the presented pose on cancel without reading targets again', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { commands, core, projection } = session

  try {
    const id = commands.create('rectangle', { x: 100, y: 100 })

    core.updateLocalComputedData([
      { elementId: id, values: { x: 160, y: 177 } }
    ])
    const targets = vi.spyOn(core, 'readElementPropertyTargets')

    const scene = core.getPresetDependencies().sceneTree
    const roots = vi.spyOn(scene, 'resolveElementPropertyBindings')
    const origins = vi.spyOn(scene, 'readElementPropertyValues')

    controller.select([id])
    await controller.begin({ x: 188, y: 202 })
    await controller.end({ x: 188, y: 202 })
    expect(targets).not.toHaveBeenCalled()
    expect(origins).not.toHaveBeenCalled()
    await controller.begin({ x: 188, y: 202 })
    expect(origins).not.toHaveBeenCalled()
    const read = vi.spyOn(projection, 'get')

    await controller.move({ x: 198, y: 202 })
    expect(read).not.toHaveBeenCalled()
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 110,
      y: 177
    })
    await controller.move({ x: 208, y: 222 })
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 120,
      y: 120
    })
    await controller.move({ x: 188, y: 222 })
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 160,
      y: 120
    })
    await controller.cancel()
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 160,
      y: 177
    })
    expect(origins).toHaveBeenCalledTimes(1)
    await controller.begin({ x: 188, y: 202 })
    await controller.move({ x: 208, y: 222 })
    await controller.end({ x: 208, y: 202 })
    expect(projection.get(id)).toMatchObject({ x: 120, y: 177 })
    expect(origins).toHaveBeenCalledTimes(2)
    expect(targets).not.toHaveBeenCalled()
    expect(roots).not.toHaveBeenCalled()
    const [target] = core.readElementPropertyTargets([
      { elementId: id, propertyName: 'position', path: [] }
    ])

    expect(target.effective).toMatchObject({ x: 120, y: 100 })
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})

it('finalizes only the changed axis or width without restoring the last sample', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const { core, commands, projection } = session
    const id = commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 100
    })

    controller.select([id])
    const apply = vi.spyOn(core, 'updateElementProperties')
    const restore = vi.spyOn(core, 'projectLocalComputedDataForElements')

    await controller.begin({ x: 130, y: 130 })
    await controller.move({ x: 150, y: 130 })
    expect(apply).not.toHaveBeenCalled()
    await controller.end({ x: 150, y: 130 })
    expect(apply.mock.calls[0]?.[0]).toEqual([
      { elementId: id, values: { x: 120 } }
    ])
    await controller.beginTransform('resize', { x: 220, y: 200 })
    await controller.move({ x: 250, y: 200 })
    await controller.end({ x: 250, y: 200 })
    expect(apply.mock.calls[1]?.[0]).toEqual([
      { elementId: id, values: { width: 130 } }
    ])
    expect(restore).not.toHaveBeenCalled()
    await session.undo()
    expect(projection.get(id)).toMatchObject({ x: 120, width: 100 })
    await session.redo()
    expect(projection.get(id)).toMatchObject({ x: 120, width: 130 })
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})

it('reuses the exact stationary complement until a different member stays behind', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { commands, projection, core } = session

  try {
    const ids = [100, 300, 500].map((x) =>
      commands.create('rectangle', { x, y: 100, text: 'Label' })
    )
    const keys = vi.spyOn(projection.nodes, 'keys')

    const move = (elementIds: string[], n: number) => {
      const rows = elementIds.map((id) => {
        const node = projection.get(id)

        if (!node) {
          throw new Error('Missing test node')
        }

        return node
      })

      core.updateLocalComputedData({
        elementIds,
        fields: [
          { key: 'x', values: Float64Array.from(rows, (row) => row.x + n) },
          { key: 'y', values: Float64Array.from(rows, (row) => row.y + n) }
        ]
      })
    }

    move(ids.slice(0, 2), 10)
    expect(keys).toHaveBeenCalledTimes(1)
    move(ids.slice(0, 2), 15)
    expect(keys).toHaveBeenCalledTimes(1)
    expect(projection.get(ids[2])).toMatchObject({ x: 500, y: 100 })
    move(ids.slice(1), 12)
    expect(keys).toHaveBeenCalledTimes(2)
    expect(projection.get(ids[0])).toMatchObject({ x: 125, y: 125 })
    expect(projection.get(ids[1])).toMatchObject({ x: 337, y: 137 })
    expect(projection.get(ids[2])).toMatchObject({ x: 512, y: 112 })
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('commits the last absolute fields once and recomputes only when release differs', async () => {
  const { movementPreview } = await import('../../common-apis/movement')
  const origin = { x: 0, y: 0 }
  const point = { x: 21, y: 39 }
  const board = { revision: 1, frameIds: new Set() } as unknown as Parameters<
    typeof movementPreview
  >[0]
  const rotation = vi.fn(() => 1)
  const values = [new Float64Array([2]), new Float64Array([3])]
  const targets: ReturnType<typeof movementTargets> = {
    elementIds: ['a'],
    workspace: 'root',
    authored: values,
    presented: values,
    parents: [
      {
        parentId: 'root',
        sine: 0,

        get cosine() {
          return rotation()
        }
      }
    ]
  }
  const preview = movementPreview(board, targets, origin, origin, point, false)

  expect(preview).toHaveProperty('fields')
  rotation.mockClear()
  expect(targets.movement?.edits).toEqual([
    { elementId: 'a', values: { x: 23, y: 42 } }
  ])
  expect(rotation).not.toHaveBeenCalled()
  movementPreview(board, targets, origin, point, { x: 33, y: 40 }, false)
  expect(targets.movement?.edits).toEqual([
    { elementId: 'a', values: { x: 35, y: 43 } }
  ])
  expect(rotation).toHaveBeenCalledTimes(1)
})

it('skips target reads inside the click tolerance and commits a release without a move sample', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle', { x: 100, y: 100 })

    controller.select([id])
    const reads = vi.spyOn(
      session.core.getPresetDependencies().sceneTree,
      'readElementPropertyValues'
    )
    const preview = vi.spyOn(session.core, 'updateLocalComputedData')

    await controller.begin({ x: 130, y: 130 })
    await controller.move({ x: 131, y: 131 })
    await controller.end({ x: 131, y: 131 })
    expect(reads).not.toHaveBeenCalled()
    expect(preview).not.toHaveBeenCalled()
    await controller.begin({ x: 130, y: 130 })
    await controller.end({ x: 150, y: 140 })
    expect(reads).toHaveBeenCalledTimes(1)
    expect(session.projection.get(id)).toMatchObject({ x: 120, y: 110 })
    await session.undo()
    expect(session.projection.get(id)).toMatchObject({ x: 100, y: 100 })
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})

it('checks an ordered selection once and retires it after an equal-size replacement', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { core, commands, projection } = session

  try {
    const [a, b, c] = [100, 300, 500].map((x) =>
      commands.create('rectangle', { x, y: 100 })
    )

    controller.select([a, b])
    const selected = core
      .getUIPropertySubject<Set<string>>('elementSelection')
      ?.getValue()

    if (!selected) {
      throw new Error('Selection not registered')
    }

    const reads = vi.spyOn(selected, 'values')

    const move = (n: number) =>
      core.updateLocalComputedData({
        elementIds: [a, b],
        fields: [
          { key: 'x', values: new Float64Array([100 + n, 300 + n]) },
          { key: 'y', values: new Float64Array([100 + n, 100 + n]) }
        ]
      })

    move(1)
    expect(reads).toHaveBeenCalled()
    reads.mockClear()
    move(2)
    expect(reads).not.toHaveBeenCalled()
    controller.select([a, c])
    const translated = vi.spyOn(projection, 'translate')

    move(3)
    expect([...translated.mock.calls[0][0]]).toEqual([a, b])
    expect(projection.get(c)?.x).toBe(500)
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})

it('rejects the entire translated extent before testing individual drops and admits a later crossing', async () => {
  const { movementPreview } = await import('../../common-apis/movement')
  const session = createSession()

  await session.start(document.createElement('div'))
  const { core, commands, projection } = session

  try {
    const id = commands.create('frame', {
      x: 750,
      y: 90,
      width: 500,
      height: 400
    })
    const ids = [100, 330].map((x) =>
      commands.create('rectangle', { x, y: 140, width: 80, height: 60 })
    )

    commands.select(ids)
    const targets = movementTargets(core, projection, ids)
    const origin = { x: 0, y: 0 }

    movementPreview(
      projection,
      targets,
      origin,
      origin,
      { x: 32, y: 18 },
      false
    )
    if (!targets.drop || !targets.movement) {
      throw new Error('Missing frame plan')
    }

    const check = vi.spyOn(targets.drop, 'consider')

    movementPreview(
      projection,
      targets,
      origin,
      { x: 32, y: 18 },
      { x: 71, y: 44 },
      false
    )
    expect(check).not.toHaveBeenCalled()
    movementPreview(
      projection,
      targets,
      origin,
      { x: 71, y: 44 },
      { x: 700, y: 44 },
      false
    )
    expect([...targets.movement.destinations.values()]).toEqual([id, id])
    movementPreview(
      projection,
      targets,
      origin,
      { x: 700, y: 44 },
      { x: 30, y: 44 },
      false
    )
    expect(targets.movement.destinations.size).toBe(0)
    expect(targets.movement.edits[0].values).toEqual({ x: 130, y: 184 })
  } finally {
    await session.dispose()
  }
})

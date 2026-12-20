import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'

it('reads individual fields from the active SceneTree without applying motion to another node store', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { projection, commands, core } = session

  try {
    const id = commands.create('rectangle', { x: 100, y: 200 })
    const scene = core.getPresetDependencies().sceneTree
    const element = scene.getElementById(id)

    if (!element) {
      throw new Error('Missing shape')
    }

    const snapshot = projection.get(id)
    const scalar = vi.spyOn(element.computed, 'get')
    const full = vi.spyOn(element, 'getAllComputedData')
    const enumerate = vi.spyOn(scene, 'getAllElements')
    const lookup = vi.spyOn(scene, 'getElementById')
    const node = projection.nodes.read(id)

    lookup.mockClear()

    scalar.mockClear()
    expect(node?.x).toBe(100)
    expect(scalar.mock.calls).toEqual([['x']])
    expect(node?.y).toBe(200)
    expect(lookup).not.toHaveBeenCalled()
    commands.preview([{ id, values: { x: 160 } }])
    expect(node?.x).toBe(160)
    expect(snapshot?.x).toBe(100)
    expect(full).not.toHaveBeenCalled()
    expect(enumerate).not.toHaveBeenCalled()
    commands.restorePreview([id])
    expect(node?.x).toBe(100)
    const members = scene.getAllElements()

    members.delete(id)
    try {
      expect(node?.x).toBeUndefined()
    } finally {
      members.set(id, element)
    }
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('uses Preset membership on demand and does not rebuild member lists for structural notifications', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { projection, commands, core } = session
  const changed = vi.fn()
  const release = projection.subscribeIds(changed)

  try {
    const scene = core.getPresetDependencies().sceneTree
    const enumerate = vi.spyOn(scene, 'getAllElements')
    const id = commands.create('rectangle')

    expect(changed).toHaveBeenCalledTimes(1)
    expect(enumerate).not.toHaveBeenCalled()
    expect(projection.getIds()).toEqual([id])
    expect(enumerate).not.toHaveBeenCalled()
    commands.preview([{ id, values: { y: 130 } }])
    expect(changed).toHaveBeenCalledTimes(1)
    commands.remove([id])
    expect(projection.getIds()).toEqual([])
    await session.undo()
    expect(projection.getIds()).toEqual([id])
    expect(changed).toHaveBeenCalledTimes(3)
  } finally {
    release()
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('selects canonical roots without reading board values and prepares each style target once', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { core, commands } = session

  try {
    const a = commands.create('note')
    const b = commands.create('ellipse')
    const scene = core.getPresetDependencies().sceneTree
    const element = scene.getElementById(a)

    if (!element) {
      throw new Error('Missing shape')
    }

    const read = vi.spyOn(element, 'getAllComputedData')

    commands.select([a, b])
    expect(read).not.toHaveBeenCalled()
    commands.update([a, b], { fill: '#abcdef' })
    expect(read).toHaveBeenCalledTimes(1)
    const group = commands.group([a, b])

    commands.select([a, group, b])
    expect(core.getSelectedElementIds()).toEqual([group])
    expect(session.projection.get(a)?.fill).toBe('#abcdef')
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

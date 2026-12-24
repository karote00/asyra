import { MIXED_STRING } from '@asyra/utils'
import { expect, it, vi } from 'vitest'
import { PresetSystemPropertyKeys } from '@asyra/preset'
import { createSession } from '../../init/session'
import { MAX_BORDER_WIDTH } from '../../domain/model'
import { createBoardController } from '../board'

it('observes Core selection and camera writes without a second editable snapshot', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle', { x: 100, y: 100 })
    const selection = vi.fn()
    const zoom = vi.fn()
    const camera = vi.fn()

    controller.subscribe('selected', selection)
    controller.subscribe('zoom', zoom)
    controller.subscribe('camera', camera)
    let reads = session.projection.reads

    session.commands.select([id])
    expect(controller.get('selected')).toEqual([id])
    expect(selection).toHaveBeenCalledTimes(1)
    const selectionReads = vi.spyOn(session.core, 'getSelectedElementIds')

    session.commands.update([id], { fill: '#ff0000' })
    expect(selectionReads).not.toHaveBeenCalled()
    reads = session.projection.reads
    session.core.setSystemProperty(PresetSystemPropertyKeys.ZOOM, 2)
    session.core.setSystemProperty(PresetSystemPropertyKeys.VIEWPORT_POSITION, {
      x: 20,
      y: 30
    })
    expect(controller.get('zoom')).toBe(2)
    expect(controller.get('camera')).toEqual({ x: 20, y: 30 })
    expect(controller.world({ x: 120, y: 130 })).toEqual({ x: 50, y: 50 })
    expect(zoom).toHaveBeenCalledTimes(1)
    expect(camera).toHaveBeenCalledTimes(1)
    expect(session.projection.reads).toBe(reads)
    session.commands.remove([id])
    expect(controller.get('selected')).toEqual([])
    expect(selection).toHaveBeenCalledTimes(2)
    await session.undo()
    expect(controller.get('selected')).toEqual(
      session.core.getSelectedElementIds()
    )
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('owns a drag in Feature session arbitration and cancels before history', async () => {
  const { getSessionManager } = await import('@asyra/core')
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle', { x: 100, y: 100 })

    controller.hover({ x: 120, y: 120 })
    await controller.begin({ x: 120, y: 120 })
    expect(getSessionManager().getAllActiveSessions().size).toBe(1)
    await controller.move({ x: 220, y: 120 })
    expect(session.projection.get(id)?.x).toBe(200)
    expect(() => session.commands.create('note')).toThrow(/gesture|busy/i)
    await session.undo()
    expect(getSessionManager().getAllActiveSessions().size).toBe(0)
    expect(session.projection.get(id)).toBeUndefined()
    await controller.end({ x: 220, y: 120 })
    expect(session.projection.get(id)).toBeUndefined()
    await session.redo()
    expect(session.projection.get(id)?.x).toBe(100)
  } finally {
    await controller.cancel()
    await controller.dispose()
    await session.dispose()
  }
})

it('uses indexed live marquee hits without moving the initial selection', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const first = session.commands.create('rectangle', {
      x: 500,
      y: 100,
      width: 40,
      height: 40
    })
    const second = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 40,
      height: 40
    })

    controller.select([first])
    const index = vi.spyOn(session.core, 'getElementIdsInBounds')
    const scan = vi.spyOn(session.projection.worldNodes, 'values')

    controller.hover({ x: 50, y: 50 })
    await controller.begin({ x: 50, y: 50 }, true)
    await controller.move({ x: 100, y: 120 }, true)
    expect(controller.get('selected')).toEqual([first, second])
    await controller.move({ x: 520, y: 120 }, true)
    expect(controller.get('selected')).toEqual([second])
    await controller.move({ x: 530, y: 130 }, true)
    expect(controller.get('selected')).toEqual([second])
    await controller.move({ x: 90, y: 120 }, true)
    expect(controller.get('selected')).toEqual([first])
    await controller.move({ x: 200, y: 200 }, true)
    expect(controller.get('selected')).toEqual([first, second])
    expect(session.projection.get(first)?.x).toBe(500)
    await controller.end({ x: 200, y: 200 }, true)
    expect(scan).not.toHaveBeenCalled()
    expect(index).toHaveBeenCalledWith({
      x: 50 - MAX_BORDER_WIDTH / 2,
      y: 50 - MAX_BORDER_WIDTH / 2,
      width: 150 + MAX_BORDER_WIDTH,
      height: 150 + MAX_BORDER_WIDTH
    })
    expect(session.core.getUndoHistoryDepth()).toBe(2)
    controller.hover({ x: 50, y: 50 })
    await controller.begin({ x: 50, y: 50 }, true)
    await controller.move({ x: 120, y: 120 }, true)
    expect(controller.get('selected')).toEqual([first])
    index.mockClear()
    await controller.end({ x: 120, y: 120 }, true)
    expect(index).not.toHaveBeenCalled()
    expect(controller.get('selected')).toEqual([first])
    session.setReadOnly(true)
    controller.hover({ x: 200, y: 200 })
    await controller.begin({ x: 200, y: 200 })
    await controller.move({ x: 120, y: 120 })
    await controller.end({ x: 120, y: 120 })
    expect(controller.get('selected')).toEqual([second])
  } finally {
    await controller.cancel()
    await controller.dispose()
    await session.dispose()
  }
})

it('restores computed previews when a Feature handler fails', async () => {
  const { getSessionManager } = await import('@asyra/core')
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle', { x: 100, y: 100 })
    const preview = session.interactionCommands.preview

    session.interactionCommands.preview = (updates) => {
      preview(updates)
      throw new Error('Preview producer failed')
    }

    controller.hover({ x: 120, y: 120 })
    await controller.begin({ x: 120, y: 120 })
    await expect(controller.move({ x: 220, y: 120 })).rejects.toThrow(
      'Preview producer failed'
    )
    expect(session.projection.get(id)?.x).toBe(100)
    expect(session.core.getUndoHistoryDepth()).toBe(1)
    expect(getSessionManager().getAllActiveSessions().size).toBe(0)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('allows a higher priority Feature to own the same pointer session exclusively', async () => {
  const { defineFeature, getSessionManager } = await import('@asyra/core')
  const { INTERACTION_INPUT } = await import('../../features/interaction')
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const update = vi.fn()

  defineFeature('board-test-exclusive-tool', INTERACTION_INPUT, {
    priority: 100,
    exclusive: true,
    session: {
      onStart: () => ({}),

      onUpdate: update
    }
  })
  try {
    await controller.tool('rectangle')
    controller.hover({ x: 100, y: 100 })
    await controller.begin({ x: 100, y: 100 })
    expect(
      getSessionManager().isFeatureActive('board-test-exclusive-tool')
    ).toBe(true)
    await controller.move({ x: 200, y: 200 })
    await controller.end({ x: 200, y: 200 })
    expect(update).toHaveBeenCalledTimes(1)
    expect(session.projection.getIds()).toEqual([])
    expect(controller.get('preview')).toBeNull()
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('records edit-result selection in the same history entry and restores the prior selection', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const original = session.commands.create('rectangle')

    controller.select([original])
    controller.duplicate()
    const duplicate = controller.get('selected')[0]

    expect(duplicate).not.toBe(original)
    expect(session.core.getUndoHistoryDepth()).toBe(2)
    await controller.undo()
    expect(controller.get('selected')).toEqual([original])
    await controller.redo()
    expect(controller.get('selected')).toEqual([duplicate])
    expect(session.core.getUndoHistoryDepth()).toBe(2)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('observes remote membership removal without an echoed local publication', async () => {
  const { documentPublication } = await import('../../persistence/publication')
  const publications: import('@asyra/core').SharedPublication[] = []
  const session = createSession({
    onPublication: (value) => {
      const publication = documentPublication(value)

      if (publication) {
        publications.push(publication)
      }
    }
  })

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle')

    controller.select([id])
    session.commands.remove([id])
    const removal = publications.at(-1)

    if (!removal) {
      throw new Error('Missing removal publication')
    }

    await session.undo()
    expect(controller.get('selected')).toEqual([id])
    const count = publications.length

    await session.applyPublication(removal)
    expect(session.projection.get(id)).toBeUndefined()
    expect(controller.get('selected')).toEqual([])
    expect(publications).toHaveLength(count)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('publishes transient preview changes through Core without document history or publication', async () => {
  const publication = vi.fn()
  const session = createSession({ onPublication: publication })

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    controller.hover({ x: 100, y: 100 })
    await controller.begin({ x: 100, y: 100 })
    await controller.move({ x: 200, y: 200 })
    expect(session.core.getSystemProperty('drawingPreview')).toEqual(
      controller.get('preview')
    )
    await controller.move({ x: 300, y: 300 })
    expect(session.core.getSystemProperty('drawingPreview')).toMatchObject({
      end: { x: 300, y: 300 }
    })
    await controller.end({ x: 300, y: 300 })
    expect(session.core.getSystemProperty('drawingPreview')).toBeNull()
    expect(controller.get('preview')).toBeNull()
    expect(session.core.getUndoHistoryDepth()).toBe(0)
    expect(publication).not.toHaveBeenCalled()
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('excludes locked and hidden objects from a canvas marquee', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const [locked, hidden, visible] = [100, 200, 300].map((x) =>
      session.commands.create('rectangle', { x, y: 100, width: 40, height: 40 })
    )

    session.core.updateElementData(locked, { lock: true })
    session.core.updateElementData(hidden, { visible: false })
    controller.hover({ x: 50, y: 50 })
    await controller.begin({ x: 50, y: 50 })
    await controller.move({ x: 400, y: 200 })
    expect(controller.get('selected')).toEqual([visible])
    await controller.end({ x: 400, y: 200 })
    expect(controller.get('selected')).toEqual([visible])
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('keeps toolbar, automatic tool return and external Core changes on one primary tool', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const key = PresetSystemPropertyKeys.PRIMARY_TOOL

  try {
    const change = vi.fn()

    controller.subscribe('tool', change)
    controller.tool('rectangle')
    expect(session.core.getSystemProperty(key)).toBe('rectangle')
    expect(session.core.getUIProperty(key)).toBe('rectangle')
    expect(change).toHaveBeenCalledTimes(1)
    controller.hover({ x: 100, y: 100 })
    await controller.begin({ x: 100, y: 100 })
    await controller.end({ x: 200, y: 200 })
    expect(session.core.getSystemProperty(key)).toBe('select')
    expect(session.core.getUIProperty('elementSelection')).toEqual(
      new Set(controller.get('selected'))
    )
    session.core.setSystemProperty(key, 'ellipse')
    expect(controller.get('tool')).toBe('ellipse')
    expect(change).toHaveBeenCalledTimes(3)
    await controller.dispose()
    session.core.setSystemProperty(key, 'hand')
    expect(change).toHaveBeenCalledTimes(3)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('exposes transient pan, text and status to Core consumers without document edits', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle')

    controller.select([id])
    const depth = session.core.getUndoHistoryDepth()

    controller.setPanning(true)
    expect(session.core.getSystemProperty('boardPanning')).toBe(true)
    controller.setPanning(false)
    controller.edit()
    controller.draft('draft')
    expect(session.core.getUIProperty('boardTextDraft')).toEqual(
      controller.get('draft')
    )
    await controller.cancel()
    expect(session.core.getUIProperty('boardTextDraft')).toBeNull()
    expect(session.core.getUIProperty('boardStatus')).toBe('Ready')
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('projects live geometry through UI Context during a Feature and restores on cancel', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const a = session.commands.create('rectangle', { x: 100, y: 100 })
    const b = session.commands.create('rectangle', { x: 400, y: 100 })

    controller.select([a, b])
    const width = vi.fn()
    const stop = session.core.onUIPropertyChange('width', width)

    width.mockClear()
    controller.hover({ x: 120, y: 120 })
    await controller.begin({ x: 120, y: 120 })
    await controller.move({ x: 220, y: 170 })
    expect(session.core.getUIProperty('y')).toBe(150)
    expect(session.core.getUIProperty('x')).toBe(MIXED_STRING)
    expect(width).not.toHaveBeenCalled()
    await controller.cancel()
    expect(session.core.getUIProperty('y')).toBe(100)
    expect(session.core.getUIProperty('x')).toBe(MIXED_STRING)
    stop()
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

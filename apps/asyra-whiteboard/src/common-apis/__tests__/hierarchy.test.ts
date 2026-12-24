import { vi, describe, it, expect } from 'vitest'
import { createSession } from '../../init/session'

describe('canonical board hierarchy', () => {
  it('groups in one transaction and moves connected targets in world coordinates', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', {
        x: 100,
        y: 100,
        width: 100,
        height: 100
      })
      const b = session.commands.create('note', {
        x: 300,
        y: 100,
        width: 100,
        height: 100
      })
      const arrow = session.commands.create('arrow', {
        start: { targetId: a, u: 1, v: 0.5 },
        points: [
          { x: 200, y: 150 },
          { x: 500, y: 150 }
        ]
      })
      const depth = session.core.getUndoHistoryDepth()
      const group = session.commands.group([a, b])

      expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
      expect(session.core.getElementData(a)?.parentId).toBe(group)
      expect(session.projection.worldNodes.get(a)?.x).toBe(100)
      expect(session.projection.geometry.get(arrow)?.[0]).toEqual({
        x: 200,
        y: 150
      })
      session.commands.move([{ id: group, x: 200, y: 200 }])
      expect(session.projection.worldNodes.get(a)?.x).toBe(200)
      expect(session.projection.geometry.get(arrow)?.[0]).toEqual({
        x: 300,
        y: 250
      })
      await session.undo()
      expect(session.projection.geometry.get(arrow)?.[0]).toEqual({
        x: 200,
        y: 150
      })
      session.commands.ungroup(group)
      expect(session.core.getElementData(a)?.parentId).toBe(
        session.core.getCurrentWorkspaceId()
      )
      expect(session.projection.worldNodes.get(a)?.x).toBe(100)
    } finally {
      await session.dispose()
    }
  })
  it('captures contained objects in a frame and retains them through movement and Undo', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const note = session.commands.create('note', {
        x: 120,
        y: 120,
        width: 100,
        height: 100
      })
      const walk = vi.spyOn(session.projection.worldNodes, 'values')
      const frame = session.commands.create('frame', {
        x: 100,
        y: 100,
        width: 400,
        height: 300
      })

      expect(walk).not.toHaveBeenCalled()

      expect(session.core.getElementData(note)?.parentId).toBe(frame)
      session.commands.move([{ id: frame, x: 200, y: 300 }])
      expect(session.projection.worldNodes.get(note)).toMatchObject({
        x: 220,
        y: 320
      })
      await session.undo()
      await session.undo()
      expect(session.core.getElementData(frame)).toBeUndefined()
      expect(session.projection.worldNodes.get(note)).toMatchObject({
        x: 120,
        y: 120
      })
    } finally {
      await session.dispose()
    }
  })
})

describe('hierarchy geometry invalidation', () => {
  it('composes only requested descendants of a moved subtree', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', { x: 100, y: 100 })
      const b = session.commands.create('note', { x: 350, y: 100 })
      const unrelated = session.commands.create('note', { x: 800, y: 100 })
      const group = session.commands.group([a, b])
      const before = session.projection.worldBuilds

      session.commands.update([unrelated], { fill: '#ff0000' })
      expect(session.projection.worldBuilds).toBe(before)
      session.commands.move([{ id: group, x: 200, y: 200 }])
      expect(session.projection.worldBuilds).toBe(before)
      expect(session.projection.worldNodes.get(a)).toMatchObject({
        x: 200,
        y: 200
      })
      expect(session.projection.worldNodes.get(b)).toMatchObject({
        x: 450,
        y: 200
      })
      expect(session.projection.worldNodes.get(unrelated)).toMatchObject({
        x: 800,
        y: 100
      })
      expect(session.projection.worldBuilds - before).toBe(2)
      session.commands.update([group], { rotation: Math.PI / 2 })
      expect(session.projection.worldNodes.get(b)?.x).toBeCloseTo(200)
      expect(session.projection.worldNodes.get(b)?.y).toBeCloseTo(450)
    } finally {
      await session.dispose()
    }
  })
})

describe('container gesture and clipboard retention', () => {
  it('restores a group preview from its canonical position properties', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', { x: 100, y: 100 })
      const b = session.commands.create('note', { x: 350, y: 100 })
      const group = session.commands.group([a, b])

      session.commands.preview([{ id: group, values: { x: 500 } }])
      session.commands.restorePreview([group])
      expect(session.projection.get(group)?.x).toBe(100)
      expect(session.projection.worldNodes.get(a)?.x).toBe(100)
    } finally {
      await session.dispose()
    }
  })
  it('duplicates a container subtree and remaps internal arrow bindings', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', { x: 100, y: 100 })
      const arrow = session.commands.create('arrow', {
        x: 300,
        y: 100,
        start: { targetId: a, u: 1, v: 0.5 },
        points: [
          { x: 0, y: 90 },
          { x: 100, y: 90 }
        ]
      })
      const group = session.commands.group([a, arrow])
      const depth = session.core.getUndoHistoryDepth()
      const [copy] = session.commands.paste(session.commands.copy([group]))

      expect(copy).toBeDefined()
      const children = [...session.projection.nodes.values()].filter(
        (node) => node.parentId === copy
      )

      expect(children).toHaveLength(2)
      const note = children.find((node) => node.kind === 'note')

      expect(
        children.find((node) => node.kind === 'arrow')?.start?.targetId
      ).toBe(note?.id)
      expect(session.projection.worldNodes.get(note?.id ?? '')?.x).toBe(124)
      expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
      await session.undo()
      expect(session.core.getCanonicalElementCount()).toBe(3)
    } finally {
      await session.dispose()
    }
  })
})

describe('container removal and rotated ungroup', () => {
  it('detaches arrows pointing to descendants before deleting a group', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', { x: 100, y: 100 })
      const b = session.commands.create('note', { x: 350, y: 100 })
      const group = session.commands.group([a, b])
      const arrow = session.commands.create('arrow', {
        start: { targetId: a, u: 1, v: 0.5 },
        points: [
          { x: 0, y: 0 },
          { x: 900, y: 190 }
        ]
      })

      session.commands.remove([group])
      expect(session.projection.get(a)).toBeUndefined()
      expect(session.projection.worldNodes.get(a)).toBeUndefined()
      expect(session.projection.get(arrow)?.start).toBeNull()
      expect(session.projection.geometry.get(arrow)?.[0]).toEqual({
        x: 300,
        y: 190
      })
      await session.undo()
      expect(session.projection.get(arrow)?.start?.targetId).toBe(a)
    } finally {
      await session.dispose()
    }
  })
  it('preserves child rotation when dissolving a rotated group', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', {
        x: 100,
        y: 100,
        rotation: 0.2
      })
      const b = session.commands.create('note', { x: 350, y: 100 })
      const group = session.commands.group([a, b])

      session.commands.update([group], { rotation: Math.PI / 2 })
      const before = session.projection.worldNodes.get(a)

      session.commands.ungroup(group)
      const after = session.projection.worldNodes.get(a)

      expect(after?.rotation).toBeCloseTo(before?.rotation ?? 0)
      expect(after?.x).toBeCloseTo(before?.x ?? 0)
      expect(after?.y).toBeCloseTo(before?.y ?? 0)
    } finally {
      await session.dispose()
    }
  })
})

describe('uniform group resize', () => {
  it('previews and commits child dimensions with one Undo and preserves rotation', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', {
        x: 100,
        y: 100,
        width: 100,
        height: 100
      })
      const b = session.commands.create('note', {
        x: 300,
        y: 100,
        width: 100,
        height: 100
      })
      const group = session.commands.group([a, b])

      session.commands.preview([{ id: group, values: { width: 600 } }])
      expect(session.projection.get(b)?.x).toBe(400)
      expect(session.projection.get(b)?.width).toBe(200)
      session.commands.restorePreview([group])
      expect(session.projection.get(b)?.width).toBe(100)
      const depth = session.core.getUndoHistoryDepth()

      session.commands.update([group], { width: 600 })
      expect(session.projection.get(group)?.height).toBe(200)
      expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
      await session.undo()
      expect(session.projection.get(b)?.width).toBe(100)
    } finally {
      await session.dispose()
    }
  })
})

describe('frame adoption and arrangement', () => {
  it('creates within a frame and reparents out without changing world position', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const frame = session.commands.create('frame', {
        x: 100,
        y: 100,
        width: 500,
        height: 400
      })
      const id = session.commands.create('note', {
        x: 150,
        y: 150,
        width: 100,
        height: 100
      })

      expect(session.projection.get(id)?.parentId).toBe(frame)
      expect(session.projection.get(id)?.x).toBe(50)
      session.commands.move([{ id, x: 700, y: 50 }])
      expect(session.projection.get(id)?.parentId).toBe(
        session.core.getCurrentWorkspaceId()
      )
      expect(session.projection.worldNodes.get(id)?.x).toBe(800)
      await session.undo()
      expect(session.projection.get(id)?.parentId).toBe(frame)
      expect(session.projection.worldNodes.get(id)?.x).toBe(150)
    } finally {
      await session.dispose()
    }
  })
  it('aligns rotated bounds and reorders through one intended command', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', {
        x: 100,
        y: 100,
        width: 100,
        height: 100
      })
      const b = session.commands.create('note', {
        x: 300,
        y: 200,
        width: 100,
        height: 100,
        rotation: Math.PI / 2
      })
      const depth = session.core.getUndoHistoryDepth()

      const snapshots = vi.spyOn(session.core, 'getElementComputedData')
      const clipboard = session.commands.copy([a, b])

      expect(clipboard.map(({ values }) => values.x)).toEqual([100, 300])
      expect(snapshots.mock.calls.length).toBeLessThanOrEqual(2)
      snapshots.mockClear()
      session.commands.align([a, b], 'left')
      expect(snapshots).not.toHaveBeenCalled()
      expect(session.projection.get(b)?.x).toBeCloseTo(200)
      expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
      session.commands.order([a], 'front')
      expect(session.projection.nodes.topCandidate([a, b])).toBe(a)
      await session.undo()
      expect(session.projection.nodes.topCandidate([a, b])).toBe(b)
    } finally {
      await session.dispose()
    }
  })
})

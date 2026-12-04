import { describe, it, expect } from 'vitest'
import { createSession } from '../session'
describe('canonical board sessions', () => {
  it('creates and updates through one intended history entry, with replay and publication', async () => {
    let publicationCount = 0
    const session = createSession({ onPublication: () => publicationCount++ })

    try {
      await session.start(document.createElement('div'))
      const id = session.commands.create('rectangle', { x: 20, text: 'First' })

      expect(session.core.getElementComputedData(id)?.text).toBe('First')
      expect(session.core.getUndoHistoryDepth()).toBe(1)
      session.commands.update([id], { fill: '#ff0000', borderStyle: 'dashed' })
      expect(session.core.getUndoHistoryDepth()).toBe(2)
      expect(session.core.getElementComputedData(id)?.fill).toBe('#ff0000')
      await session.undo()
      expect(session.core.getElementComputedData(id)?.fill).toBe('#ffffff')
      await session.redo()
      expect(session.core.getElementComputedData(id)?.borderStyle).toBe(
        'dashed'
      )
      expect(publicationCount).toBeGreaterThanOrEqual(4)
    } finally {
      await session.dispose()
    }
  })
  it('rejects invalid multi-object edits before any canonical write', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note'),
        b = session.commands.create('note')

      expect(() =>
        session.commands.move([
          { id: a, x: 5, y: 5 },
          { id: b, x: NaN, y: 2 }
        ])
      ).toThrow()
      expect(session.core.getElementComputedData(a)?.x).toBe(0)
      expect(session.core.getUndoHistoryDepth()).toBe(2)
    } finally {
      await session.dispose()
    }
  })
  it('rejects commands in a read-only or retired lifetime', async () => {
    const session = createSession({ readOnly: true })

    try {
      await session.start(document.createElement('div'))
      expect(() => session.commands.create('note')).toThrow('read-only')
      await expect(session.undo()).rejects.toThrow('read-only')
    } finally {
      await session.dispose()
    }

    expect(() => session.commands.create('note')).toThrow('disposed')
  })
})

describe('bound arrow owner handoffs', () => {
  it('updates dependent geometry on target motion without rebuilding unrelated arrows', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const a = session.commands.create('note', { x: 100, y: 100 })
      const b = session.commands.create('note', { x: 500, y: 100 })
      const arrow = session.commands.create('arrow', {
        start: { targetId: a, u: 1, v: 0.5 },
        end: { targetId: b, u: 0, v: 0.5 },
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 }
        ]
      })

      expect(
        session.core.getElementComputedData(arrow)?.resolvedPoints
      ).toEqual([
        { x: 300, y: 190 },
        { x: 500, y: 190 }
      ])
      session.commands.move([{ id: a, x: 200, y: 100 }])
      expect(
        session.core.getElementComputedData(arrow)?.resolvedPoints
      ).toEqual([
        { x: 400, y: 190 },
        { x: 500, y: 190 }
      ])
      const builds = session.projection.geometryBuilds

      session.commands.update([a], { fill: '#ff0000' })
      expect(session.projection.geometryBuilds).toBe(builds)
      await session.undo()
      await session.undo()
      expect(
        session.core.getElementComputedData(arrow)?.resolvedPoints
      ).toEqual([
        { x: 300, y: 190 },
        { x: 500, y: 190 }
      ])
    } finally {
      await session.dispose()
    }
  })
  it('detaches a deleted target at its resolved endpoint and restores the binding with one Undo', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const target = session.commands.create('note', { x: 100, y: 100 })
      const arrow = session.commands.create('arrow', {
        start: { targetId: target, u: 1, v: 0.5 },
        points: [
          { x: 0, y: 0 },
          { x: 600, y: 190 }
        ]
      })
      const depth = session.core.getUndoHistoryDepth()

      session.commands.remove([target])
      expect(session.core.getElementComputedData(arrow)?.start).toBeNull()
      expect(session.core.getElementComputedData(arrow)?.points).toEqual([
        { x: 300, y: 190 },
        { x: 600, y: 190 }
      ])
      expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
      await session.undo()
      expect(session.core.getElementComputedData(arrow)?.start).toEqual({
        targetId: target,
        u: 1,
        v: 0.5
      })
    } finally {
      await session.dispose()
    }
  })
})

it('rejects kind mutation and missing bindings without partial writes', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle')
    const history = session.core.getUndoHistoryDepth()

    expect(() => session.commands.update([id], { kind: 'frame' })).toThrow()
    expect(() =>
      session.commands.create('arrow', {
        start: { targetId: 'missing', u: 0, v: 0 }
      })
    ).toThrow()
    expect(session.core.getUndoHistoryDepth()).toBe(history)
    expect(session.projection.get(id)?.kind).toBe('rectangle')
  } finally {
    await session.dispose()
  }
})

it('awaits an owned pending save, shares disposal and rejects retired callbacks before the successor starts', async () => {
  let acknowledge: (() => void) | undefined
  let closed = false
  let publications = 0
  const session = createSession({
    journal: {
      read: async () => ({ checkpoint: null, records: [] }),

      initialize: async () => undefined,

      append: () =>
        new Promise<void>((resolve) => {
          acknowledge = resolve
        }),

      close: () => {
        closed = true
      }
    },

    onPublication: () => publications++
  })

  await session.start(document.createElement('div'))
  session.commands.create('note')
  const disposal = session.dispose()

  expect(session.dispose()).toBe(disposal)
  expect(closed).toBe(false)
  expect(() => session.commands.create('rectangle')).toThrow('disposed')
  if (!acknowledge) {
    throw new Error('Missing pending save')
  }

  acknowledge()
  await disposal
  expect(closed).toBe(true)
  const previous = publications
  const successor = createSession()

  try {
    await successor.start(document.createElement('div'))
    expect(successor.core.getCanonicalElementCount()).toBe(0)
    expect(successor.core.getUndoHistoryDepth()).toBe(0)
    successor.commands.create('rectangle')
    expect(publications).toBe(previous)
    expect(() => session.commands.select([])).toThrow('disposed')
  } finally {
    await successor.dispose()
  }
})

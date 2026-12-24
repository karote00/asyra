import { expect, it, vi } from 'vitest'
import type { CoreRawData } from '@asyra/utils'
import { createSession } from '../../init/session'
import { readPortableDocument } from '../../persistence/document'
import { BOARD_PROPERTY, DOCUMENT_VERSION } from '../../domain/model'

it('toggles mixed fills in one history entry without replacing colors or opacity', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const a = session.commands.create('rectangle', {
      fill: '#f59e0b',
      fillOpacity: 0.35
    })
    const b = session.commands.create('note', {
      fill: '#2563eb',
      fillOpacity: 0.8
    })
    const depth = session.core.getUndoHistoryDepth()
    const geometryBuilds = session.projection.geometryBuilds
    const labelBuilds = session.projection.labelBuilds

    const write = vi.spyOn(session.core, 'updateElementProperties')

    session.commands.setFillVisibility([a, b], false)
    expect(write).toHaveBeenCalledOnce()
    expect(write.mock.calls[0][0]).toHaveLength(2)
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    expect(session.projection.get(a)).toMatchObject({
      fill: '#f59e0b',
      fillOpacity: 0.35,
      fillVisible: false
    })
    expect(session.projection.get(b)).toMatchObject({
      fill: '#2563eb',
      fillOpacity: 0.8,
      fillVisible: false
    })
    session.commands.setFillVisibility([a], true)
    session.commands.setFillVisibility([a, b], true)
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 3)
    await session.undo()
    expect(session.projection.get(a)?.fillVisible).toBe(true)
    expect(session.projection.get(b)?.fillVisible).toBe(false)
    await session.redo()
    expect(session.projection.get(b)).toMatchObject({
      fill: '#2563eb',
      fillOpacity: 0.8,
      fillVisible: true
    })
    expect(session.projection.geometryBuilds).toBe(geometryBuilds)
    expect(session.projection.labelBuilds).toBe(labelBuilds)
  } finally {
    await session.dispose()
  }
})

it('retains hidden fill settings through portable save, load and explicit show', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const id = session.commands.create('rectangle', {
    fill: '#16a34a',
    fillOpacity: 0.45
  })
  let saved: CoreRawData

  try {
    session.commands.setFillVisibility([id], false)
    saved = readPortableDocument(
      JSON.stringify({
        version: DOCUMENT_VERSION,
        core: await session.core.save()
      })
    ).core
  } finally {
    await session.dispose()
  }

  const restored = createSession({ document: saved })

  try {
    await restored.start(document.createElement('div'))
    expect(restored.projection.get(id)).toMatchObject({
      fill: '#16a34a',
      fillOpacity: 0.45,
      fillVisible: false
    })
    restored.commands.setFillVisibility([id], true)
    expect(restored.core.getElementComputedData(id)?.fillVisible).toBe(true)
    expect(restored.projection.get(id)).toMatchObject({
      fill: '#16a34a',
      fillOpacity: 0.45,
      fillVisible: true
    })
  } finally {
    await restored.dispose()
  }
})

it('initializes an explicit none fill only when shown and rejects invalid targets atomically', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('note', {
      fill: 'none',
      fillOpacity: 0.6
    })

    session.commands.setFillVisibility([id], false)
    expect(session.projection.get(id)?.fill).toBe('none')
    expect(() =>
      session.commands.setFillVisibility([id, 'missing'], true)
    ).toThrow()
    expect(session.projection.get(id)?.fillVisible).toBe(false)
    session.commands.setFillVisibility([id], true)
    expect(session.projection.get(id)).toMatchObject({
      fill: '#fef08a',
      fillOpacity: 0.6,
      fillVisible: true
    })
  } finally {
    await session.dispose()
  }
})

it('uses schema defaults for saved boards without visibility and rejects invalid visibility values', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const id = session.commands.create('rectangle', { fill: '#16a34a' })
  let saved: CoreRawData

  try {
    expect(() =>
      session.commands.update([id], { fillVisible: 'hidden' as never })
    ).toThrow('fillVisible')
    saved = await session.core.save()
    for (const property of Object.values(saved.props)) {
      if (property.type === BOARD_PROPERTY) {
        Reflect.deleteProperty(property, 'fillVisible')
      }
    }

    expect(() =>
      readPortableDocument(
        JSON.stringify({ version: DOCUMENT_VERSION, core: saved })
      )
    ).not.toThrow()
  } finally {
    await session.dispose()
  }

  const restored = createSession({ document: saved })

  try {
    await restored.start(document.createElement('div'))
    expect(restored.projection.get(id)).toMatchObject({
      fill: '#16a34a',
      fillVisible: true
    })
  } finally {
    await restored.dispose()
  }
})

it('rejects fill toggles in read-only and retired sessions', async () => {
  const session = createSession({ readOnly: true })

  try {
    await session.start(document.createElement('div'))
    expect(() => session.commands.setFillVisibility([], false)).toThrow(
      'read-only'
    )
  } finally {
    await session.dispose()
  }

  expect(() => session.commands.setFillVisibility([], true)).toThrow('disposed')
})

import { it, expect, vi } from 'vitest'
import { createSession } from '../session'
it('prepares wrapped labels once and reuses them across movement and color edits', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const measure = vi.fn(() => ({
      type: 'text-measurement' as const,
      width: 100,
      height: 52,
      lines: ['Wrapped', 'label']
    }))

    session.core.measureText = measure
    const id = session.commands.create('note', {
      text: 'Wrapped label',
      width: 120,
      height: 100
    })

    expect(session.core.getElementComputedData(id)?.labelLayout).toMatchObject({
      text: 'Wrapped\nlabel',
      y: 24
    })
    expect(measure).toHaveBeenCalledTimes(1)
    session.commands.move([{ id, x: 100, y: 100 }])
    session.commands.update([id], { fill: '#ff0000' })
    expect(measure).toHaveBeenCalledTimes(1)
    session.commands.update([id], { width: 240 })
    expect(measure).toHaveBeenCalledTimes(2)
  } finally {
    await session.dispose()
  }
})

it('invalidates an arrow subscriber when its target moves without rebuilding unrelated labels', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const target = session.commands.create('rectangle')
    const arrow = session.commands.create('arrow', {
      start: { targetId: target, u: 1, v: 0.5 }
    })
    const before = session.projection.get(arrow)
    const listener = vi.fn()
    const release = session.projection.subscribe(arrow, listener)
    const labels = session.projection.labelBuilds

    session.commands.move([{ id: target, x: 200, y: 100 }])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(session.projection.get(arrow)).not.toBe(before)
    expect(session.projection.labelBuilds).toBe(labels)
    release()
  } finally {
    await session.dispose()
  }
})

it('measures wrapped arrow text once per layout change and reuses it while routing', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const measure = vi.fn((layout: { width?: number }) => ({
      type: 'text-measurement' as const,
      width: layout.width ?? 60,
      height: 26,
      lines: ['Related']
    }))

    session.core.measureText = measure
    const id = session.commands.create('arrow', { text: 'Related' })

    expect(session.core.getElementComputedData(id)?.labelLayout).toMatchObject({
      width: 60
    })
    expect(measure).toHaveBeenCalledTimes(2)
    session.commands.preview([{ id, values: { x: 100 } }])
    session.commands.restorePreview([id])
    session.commands.update([id], { border: '#ff0000' })
    expect(measure).toHaveBeenCalledTimes(2)
    session.commands.update([id], { text: 'Changed' })
    expect(measure).toHaveBeenCalledTimes(4)
  } finally {
    await session.dispose()
  }
})

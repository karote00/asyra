import { expect, it, vi } from 'vitest'
import { MIXED_STRING } from '@asyra/utils'
import { createSession } from '../../init/session'

it('aggregates board styles and geometry through Core and restores mixed values on Undo', async () => {
  const session = createSession()
  const { core, commands } = session

  try {
    await session.start(document.createElement('div'))
    const a = commands.create('rectangle', {
      x: 10,
      width: 100,
      fill: '#ff0000',
      borderStyle: 'solid'
    })
    const b = commands.create('ellipse', {
      x: 40,
      width: 100,
      fill: '#00ff00',
      borderStyle: 'dashed'
    })
    const other = commands.create('note')

    commands.select([a, b])
    expect(core.getUIProperty('width')).toBe(100)
    expect(core.getUIProperty('x')).toBe(MIXED_STRING)
    expect(core.getUIProperty('fill')).toBe(MIXED_STRING)
    expect(core.getUIProperty('borderStyle')).toBe(MIXED_STRING)
    const fill = vi.fn(),
      width = vi.fn()
    const stop = core.onUIPropertyChange('fill', fill)
    const release = core.onUIPropertyChange('width', width)

    fill.mockClear()
    width.mockClear()
    commands.update([other], { fill: '#000000' })
    commands.update([a, b], { opacity: 0.25 })
    expect(fill).not.toHaveBeenCalled()
    expect(width).not.toHaveBeenCalled()
    expect(core.getUIProperty('opacity')).toBe(0.25)
    commands.update([a, b], { fill: '#123456' })
    expect(fill).toHaveBeenCalledExactlyOnceWith('#123456')
    await session.undo()
    expect(core.getUIProperty('fill')).toBe(MIXED_STRING)
    await session.redo()
    expect(core.getUIProperty('fill')).toBe('#123456')
    stop()
    release()
    commands.select([a])
    expect(core.getUIProperty('x')).toBe(10)
    session.interactionCommands.preview([{ id: a, values: { x: 90 } }])
    expect(core.getUIProperty('x')).toBe(90)
    session.interactionCommands.restorePreview([a])
    expect(core.getUIProperty('x')).toBe(10)
    commands.select([])
    expect(core.getUIProperty('fill')).toBeUndefined()
  } finally {
    await session.dispose()
  }
})

it('aggregates effective fill visibility including none and hidden colors', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const { core, commands } = session
    const a = commands.create('rectangle', { fill: 'none' })
    const b = commands.create('ellipse', { fillVisible: false })

    commands.select([a, b])
    expect(core.getUIProperty('fillVisible')).toBe(false)
    commands.update([a], { fill: '#ff0000' })
    expect(core.getUIProperty('fillVisible')).toBe(MIXED_STRING)
    commands.setFillVisibility([a, b], true)
    expect(core.getUIProperty('fillVisible')).toBe(true)
    expect(core.getUIProperty('fill')).toBe(MIXED_STRING)
  } finally {
    await session.dispose()
  }
})

it('limits a selection containing a group to transforms in either order', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const { commands, core } = session
    const a = commands.create('rectangle')
    const b = commands.create('ellipse', { x: 300 })
    const other = commands.create('note')
    const group = commands.group([a, b])

    commands.select([other, group])
    expect(core.getUIProperty('inspectorSelection')).toBe('group')
    commands.select([group, other])
    expect(core.getUIProperty('inspectorSelection')).toBe('group')
    commands.select([other])
    expect(core.getUIProperty('inspectorSelection')).toBe('object')
  } finally {
    await session.dispose()
  }
})

it('projects selected local fields through Preset without an App-side selection scan', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { commands, core, projection } = session

  try {
    const ids = Array.from({ length: 20 }, (_, i) =>
      commands.create('rectangle', { x: 10, y: i * 100, fill: '#123456' })
    )
    const first = ids[0]

    if (!first) {
      throw new Error('Missing selection')
    }

    commands.select(ids)
    const reads = vi.spyOn(projection, 'get')

    core.updateLocalComputedData([
      { elementId: first, values: { x: 60, y: 50 } }
    ])
    expect(core.getUIProperty('x')).toBe(MIXED_STRING)
    expect(reads).not.toHaveBeenCalled()
    core.updateLocalComputedData([
      { elementId: first, values: { x: 10, y: 0 } }
    ])
    expect(core.getUIProperty('x')).toBe(10)
    reads.mockClear()
    commands.preview([{ id: first, values: { x: 80, y: 45 } }])
    expect(reads.mock.calls.some(([id]) => id !== first)).toBe(false)
    expect(core.getUIProperty('x')).toBe(MIXED_STRING)
    commands.restorePreview([first])
    expect(core.getUIProperty('x')).toBe(10)
  } finally {
    await session.dispose()
  }
})

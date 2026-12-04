import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { readInspectorValue, observeInspectorValue } from '../inspector'

it('scopes host inspector observations to applicable Core fields without reading projection rows', async () => {
  const session = createSession()
  const { commands, core } = session

  try {
    await session.start(document.createElement('div'))
    const a = commands.create('rectangle', { width: 80, fill: '#ffffff' })
    const b = commands.create('arrow')

    const read = () => readInspectorValue(core, 'width')

    const seen: unknown[] = []
    const stop = observeInspectorValue(core, 'width', () => seen.push(read()))

    expect(read()).toEqual({ state: 'unavailable' })
    commands.select([a])
    expect(seen).toEqual([{ state: 'value', value: 80 }])
    const rows = vi.spyOn(session.projection, 'get')

    expect(read()).toEqual({ state: 'value', value: 80 })
    expect(rows).not.toHaveBeenCalled()
    commands.update([a], { opacity: 0.45 })
    expect(seen).toHaveLength(1)
    commands.select([b, a])
    expect(readInspectorValue(core, 'fill')).toEqual({ state: 'unavailable' })
    commands.select([])
    expect(read()).toEqual({ state: 'unavailable' })
    stop()
    const count = seen.length

    commands.select([a])
    expect(seen).toHaveLength(count)
  } finally {
    await session.dispose()
  }
})

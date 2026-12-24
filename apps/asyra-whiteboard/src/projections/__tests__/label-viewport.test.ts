import { afterEach, expect, it, vi } from 'vitest'
import { createValues } from '../../domain/model'
import { LabelViewport } from '../label-viewport'
import { createSession } from '../../init/session'

const originalRatio = globalThis.devicePixelRatio

afterEach(() => {
  vi.stubGlobal('devicePixelRatio', originalRatio)
})

it.each([1, 2])(
  'uses a consistent CSS pixel visibility threshold and restores after failed capture at DPR %i',
  (ratio) => {
    vi.stubGlobal('devicePixelRatio', ratio)
    let zoom = 1,
      x = 0
    const write = vi.fn()
    const viewport = new LabelViewport({
      getCanvasBounds: () => ({ width: 800, height: 600 }) as DOMRect,

      getViewportPosition: () => ({ x, y: 0 }),

      getViewportScale: () => zoom
    })
    const label = {
      x: 0,
      y: 0,
      width: 80,
      height: 26,
      lineHeight: 26,
      text: 'Title'
    }
    const node = {
      ...createValues('note'),
      id: 'near',
      parentId: 'root',
      x: 40,
      y: 40
    }

    viewport.track('near', node, label)
    viewport.track('far', { ...node, id: 'far', x: 4040 }, label)

    viewport.bind('near', (visible) => write('near', visible))
    viewport.bind('far', (visible) => write('far', visible))
    write.mockClear()
    expect(viewport.update()).toBe(true)
    expect(write).toHaveBeenCalledExactlyOnceWith('near', true)
    x = -10
    expect(viewport.update()).toBe(false)
    expect(write).toHaveBeenCalledTimes(1)
    x = -4000
    viewport.update()
    expect(write.mock.calls.slice(-2)).toEqual([
      ['near', false],
      ['far', true]
    ])
    expect(() =>
      viewport.capture(() => {
        expect(write).toHaveBeenLastCalledWith('near', true)
        throw new Error('Snapshot failed')
      })
    ).toThrow('Snapshot failed')
    expect(write).toHaveBeenLastCalledWith('near', false)
    x = 0
    zoom = 0.049
    viewport.update()
    expect(write).toHaveBeenLastCalledWith('far', false)
    zoom = 0.05
    viewport.update()
    expect(write.mock.calls.slice(-2)).toEqual([
      ['near', true],
      ['far', true]
    ])
    viewport.track('near')
    viewport.track('far')
    expect(viewport.update()).toBe(false)
    viewport.dispose()
  }
)

it('refreshes the same native label on preview, rollback, text removal and capture without a document edit', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    session.core.getCanvasBounds = () =>
      ({ width: 800, height: 600 }) as DOMRect
    const id = session.commands.create('note', { x: 100, y: 80, text: 'Note' })
    const { labelViewport } = session.projection

    const visible = () => labelViewport.isVisible(id)

    const writes = vi.spyOn(session.core, 'updateLocalComputedData')
    const depth = session.core.getUndoHistoryDepth()

    labelViewport.update()
    expect(writes).not.toHaveBeenCalled()
    expect(visible()).toBe(true)
    session.commands.preview([{ id, values: { x: 2000, y: 90 } }])
    labelViewport.update()
    expect(visible()).toBe(false)
    labelViewport.capture(() => expect(visible()).toBe(true))
    expect(visible()).toBe(false)
    session.commands.restorePreview([id])
    labelViewport.update()
    expect(visible()).toBe(true)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    session.commands.update([id], { text: '' })
    labelViewport.update()
    expect(visible()).toBe(false)
    await session.undo()
    labelViewport.update()
    expect(visible()).toBe(true)
  } finally {
    await session.dispose()
  }
})

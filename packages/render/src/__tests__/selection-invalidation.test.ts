// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import render from '../render.js'
import { RenderSelection } from '../stores/selection.js'

afterEach(() => vi.restoreAllMocks())

it.each(['element', 'vectorPoint', 'vectorSegment'])(
  'invalidates one frame for changed %s membership, not repeated or missing selection',
  (channel) => {
    const request = vi
      .spyOn(render, 'requestRender')
      .mockImplementation(() => undefined)
    const store = new RenderSelection()
    let ids = new Set(['first'])

    store.selectionManager = {
      get: (type: string) =>
        type === channel ? { getSelectedIds: () => ids } : undefined
    } as never
    store.updateSelection(channel)
    expect(request).toHaveBeenCalledTimes(1)
    store.updateSelection(channel)
    store.updateSelection('missing')
    expect(request).toHaveBeenCalledTimes(1)
    ids = new Set(['first', 'second'])
    store.updateSelection(channel)
    expect(request).toHaveBeenCalledTimes(2)
    ids = new Set(['second', 'first'])
    store.updateSelection(channel)
    expect(request).toHaveBeenCalledTimes(2)
    ids = new Set()
    store.updateSelection(channel)
    expect(request).toHaveBeenCalledTimes(3)
  }
)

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

it.each(['element', 'vectorPoint', 'vectorSegment'] as const)(
  'does not iterate a completed %s preview or expose its mutable owner',
  (channel) => {
    const request = vi
      .spyOn(render, 'requestRender')
      .mockImplementation(() => undefined)
    const store = new RenderSelection()
    const ids = new Set(['b', 'a'])
    const iterate = vi.spyOn(ids, Symbol.iterator)

    store.selectionManager = {
      get: () => ({ getSelectedIds: () => ids })
    } as never
    store.updateSelection(channel, {
      previous: new Set(),
      current: ids,
      added: ['b', 'a'],
      removed: []
    })
    expect(request).toHaveBeenCalledOnce()
    expect(iterate).not.toHaveBeenCalled()
    const exposed = store[`${channel}Selection` as const]

    expect([...exposed]).toEqual(['b', 'a'])
    exposed.add('local')
    store.resetRuntime()
    expect([...ids]).toEqual(['b', 'a'])
    expect(store[`${channel}Selection` as const].size).toBe(0)
  }
)

it('detects an in-place clear after an unread preview and avoids a duplicate commit draw', () => {
  const request = vi
    .spyOn(render, 'requestRender')
    .mockImplementation(() => undefined)
  const store = new RenderSelection()
  const ids = new Set(['a'])

  store.selectionManager = {
    get: () => ({ getSelectedIds: () => ids })
  } as never
  store.updateSelection('element', {
    previous: new Set(),
    current: ids,
    added: ['a'],
    removed: []
  })
  store.updateSelection('element')
  expect(request).toHaveBeenCalledOnce()
  ids.clear()
  store.updateSelection('element')
  expect(request).toHaveBeenCalledTimes(2)
  expect(store.elementSelection.size).toBe(0)
})

it('releases the old public view when a new preview replaces it', () => {
  const store = new RenderSelection()
  const previous = new Set(['a'])
  const current = new Set(['a', 'b'])

  store.elementSelection = previous
  store.selectionManager = {
    get: () => ({ getSelectedIds: () => current })
  } as never
  vi.spyOn(render, 'requestRender').mockImplementation(() => undefined)
  store.updateSelection('element', {
    previous,
    current,
    added: ['b'],
    removed: []
  })
  store.resetRuntime()
  expect([...previous]).toEqual(['a'])
  expect([...current]).toEqual(['a', 'b'])
  expect(store.elementSelection.size).toBe(0)
})

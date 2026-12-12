import { expect, it, vi } from 'vitest'
import { createFeed } from '../operations'
import type { Run, Snapshot } from '../contracts'

function row(thread: string): Run {
  return {
    thread,
    turn: 'attempt-' + thread,
    title: 'Same title',
    project: 'Local',
    status: 'inProgress',
    attempts: [],
    active: true,
    wait: null,
    repeated: false,
    stalled: false,
    revision: 'one',
    updated: 1,
    observedSince: 1,
    checkpoint: null,
    parent: null,
    tokens: null
  }
}

function snapshot(...runs: Run[]): Snapshot {
  return {
    source: 'test',
    connected: true,
    allowed: true,
    checked: 0,
    labId: 'test',
    partial: false,
    storage: true,
    runs,
    history: []
  }
}

it('shares polling, isolates token subscribers and stops when the last consumer leaves', async () => {
  vi.useFakeTimers()
  const first = row('one')
  const second = row('two')
  const read = vi.fn(async () => snapshot({ ...first }, { ...second }))
  const api = createFeed({ read, interrupt: vi.fn(), resetLab: vi.fn() })
  const list = vi.fn()
  const left = vi.fn()
  const right = vi.fn()
  const release = api.subscribe(list)
  const releaseOther = api.subscribe(vi.fn())
  const releaseLeft = api.listen(first.thread, left)
  const releaseRight = api.listen(second.thread, right)

  try {
    await vi.advanceTimersByTimeAsync(4000)
    expect(read).toHaveBeenCalledTimes(2)
    first.tokens = 82
    await vi.advanceTimersByTimeAsync(4000)
    expect(list).toHaveBeenCalledTimes(1)
    expect(left).toHaveBeenCalledTimes(2)
    expect(right).toHaveBeenCalledTimes(1)
    expect(api.run('one')?.tokens).toBe(82)
    release()
    releaseOther()
    await vi.advanceTimersByTimeAsync(8000)
    expect(read).toHaveBeenCalledTimes(3)
  } finally {
    releaseLeft()
    releaseRight()
    release()
    releaseOther()
    vi.useRealTimers()
  }
})
it('rechecks a target after an in-flight poll and never retargets confirmation', async () => {
  const first = row('one')
  const interrupt = vi.fn()
  const api = createFeed({
    read: async () =>
      snapshot({ ...first, revision: 'two', turn: 'replacement' }),

    interrupt,
    resetLab: vi.fn()
  })

  api.refresh()
  await api.interrupt(first)
  expect(interrupt).not.toHaveBeenCalled()
  expect(api.snapshot().message).toContain('changed')
})

it('shares one attention list with the launchers and queue until a work revision changes', async () => {
  vi.useFakeTimers()
  const first = { ...row('one'), repeated: true }
  const read = vi.fn(async () => snapshot({ ...first }, row('two')))
  const feed = createFeed({ read, interrupt: vi.fn(), resetLab: vi.fn() })
  const offHeader = feed.subscribe(vi.fn())
  const offTasks = feed.subscribe(vi.fn())

  try {
    expect(feed.attentionCount()).toBeNull()
    await vi.advanceTimersByTimeAsync(0)
    expect(feed.attentionCount()).toBe(1)
    const list = feed.snapshot().attention

    expect(list).toEqual(['one'])
    const close = feed.subscribe(vi.fn())

    await vi.advanceTimersByTimeAsync(4000)
    expect(feed.snapshot().attention).toBe(list)
    close()
    first.repeated = false
    first.revision = 'changed'
    await vi.advanceTimersByTimeAsync(4000)
    expect(read).toHaveBeenCalledTimes(3)
    expect(feed.snapshot().attention).toEqual([])
    expect(feed.attentionCount()).toBe(0)
    read.mockResolvedValueOnce({ ...snapshot(), connected: false })
    await vi.advanceTimersByTimeAsync(4000)
    expect(feed.attentionCount()).toBeNull()
  } finally {
    offHeader()
    offTasks()
    vi.useRealTimers()
  }
})

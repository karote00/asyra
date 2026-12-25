import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SharedPublication } from '@asyra/factory'
import { observableValue } from '../../projections/value'
import { createSaveQueue } from '../../persistence/journal'
import type { SaveState } from '../../persistence/save-state'
import { SaveIndicator } from '../save-indicator'

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  vi.useFakeTimers()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
})

async function mount(phase: SaveState, location: 'device' | 'host' = 'device') {
  const state = observableValue(phase)
  const session = {
    saveStatus: state,
    storageLocation: location,
    retrySaving: vi.fn(async () => undefined)
  }

  await act(async () => root.render(<SaveIndicator session={session} />))

  return state
}

it('delays visible activity and cancels fast-save timers without requiring confirmation', async () => {
  const state = await mount({ phase: 'saved' })

  const status = () => container.querySelector('[role="status"]') as HTMLElement

  expect(container.querySelector('button')).toBeNull()
  await act(async () => state.set({ phase: 'saving' }))
  expect(status().textContent).toBe('Saving automatically…')
  await act(async () => vi.advanceTimersByTime(499))
  expect(container.querySelector('button')).toBeNull()
  await act(async () => vi.advanceTimersByTime(1))
  expect(status().dataset.saveActivity).toBe('true')
  expect(container.querySelector('button')).not.toBeNull()
  await act(async () => state.set({ phase: 'saved' }))
  expect(container.querySelector('button')).toBeNull()
  await act(async () => state.set({ phase: 'saving' }))
  await act(async () => vi.advanceTimersByTime(100))
  await act(async () => state.set({ phase: 'saved' }))
  expect(vi.getTimerCount()).toBe(0)
  expect(status().textContent).toBe('Saved automatically on this device')
  await act(async () => state.set({ phase: 'saving' }))
  await act(async () => root.unmount())
  expect(vi.getTimerCount()).toBe(0)
  root = createRoot(container)
})

it('keeps a failed queue visible during retry until real acknowledgement without extra writes', async () => {
  const state = await mount({ phase: 'saved' })

  let release: () => void = () => undefined

  const append = vi.fn<() => Promise<void>>()

  append.mockRejectedValueOnce(new Error('Disk full'))
  append.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
  )
  const queue = createSaveQueue({ append }, state.set)

  await act(async () =>
    queue.append({
      publicationId: 'one',
      slices: []
    } as unknown as SharedPublication)
  )
  expect(container.querySelector('[role="alert"]')?.textContent).toBe(
    'Save failed'
  )
  expect(append).toHaveBeenCalledTimes(1)
  let retry: Promise<void> | undefined

  await act(async () => {
    retry = queue.retry()
  })
  await act(async () => vi.advanceTimersByTime(1000))
  expect(container.querySelector('[role="alert"]')?.textContent).toBe(
    'Save failed'
  )
  expect(append).toHaveBeenCalledTimes(2)
  await act(async () => {
    release()
    await retry
  })
  expect(container.querySelector('[role="alert"]')).toBeNull()
  expect(container.querySelector('button')).toBeNull()
  expect(container.textContent).toContain('Saved automatically on this device')
  expect(queue.pendingCount).toBe(0)
  await act(async () => queue.close())
})

it.each([
  [{ phase: 'saved' }, 'host', 'Saved automatically to connected storage'],
  [{ phase: 'temporary' }, 'device', 'Temporary board']
] as const)(
  'never labels host or temporary storage as device durability: %s',
  async (state, location, message) => {
    await mount(state, location)
    expect(container.textContent).toContain(message)
    expect(container.textContent).not.toContain('Saved on this device')
  }
)

it('requires no confirmation control after an automatic save', async () => {
  await mount({ phase: 'saved' })
  expect(container.querySelector('button')).toBeNull()
})

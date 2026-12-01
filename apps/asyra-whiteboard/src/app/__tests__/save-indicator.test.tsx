import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SharedPublication } from '@asyra/core'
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

it('delays activity without claiming pending writes are saved and cancels fast-save timers', async () => {
  const state = await mount({ phase: 'saved' })

  const button = () => {
    const element = container.querySelector('button')

    if (!element) {
      throw new Error('Missing save status')
    }

    return element
  }

  await act(async () => state.set({ phase: 'saving' }))
  expect(button().textContent).toBe('Saving changes…')
  await act(async () => vi.advanceTimersByTime(499))
  expect(button().dataset.saveActivity).toBe('false')
  await act(async () => vi.advanceTimersByTime(1))
  expect(button().dataset.saveActivity).toBe('true')
  await act(async () => state.set({ phase: 'saved' }))
  expect(button().dataset.saveActivity).toBe('false')
  await act(async () => state.set({ phase: 'saving' }))
  await act(async () => vi.advanceTimersByTime(100))
  await act(async () => state.set({ phase: 'saved' }))
  expect(vi.getTimerCount()).toBe(0)
  expect(button().textContent).toBe('Saved on this device')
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
  expect(container.querySelector('button')?.textContent).toBe(
    'Saved on this device'
  )
  expect(queue.pendingCount).toBe(0)
  await act(async () => queue.close())
})

it.each([
  [{ phase: 'saved' }, 'host', 'Saved to connected storage'],
  [{ phase: 'temporary' }, 'device', 'Temporary board']
] as const)(
  'never labels host or temporary storage as device durability: %s',
  async (state, location, message) => {
    await mount(state, location)
    expect(container.textContent).toContain(message)
    expect(container.textContent).not.toContain('Saved on this device')
  }
)

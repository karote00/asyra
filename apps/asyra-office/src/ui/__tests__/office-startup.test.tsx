import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OfficeScene } from '../OfficeScene'

const start = vi.hoisted(() => vi.fn())

vi.mock('../../scene/runtime', () => ({ startReferenceScene: start }))

let root: Root | undefined

function step() {
  act(() => {
    vi.advanceTimersToNextFrame()
  })
}

function mount() {
  const host = document.createElement('div')

  root = createRoot(host)
  act(() =>
    root?.render(<OfficeScene attention={<span>Queue available</span>} />)
  )

  return host
}

function unmount() {
  act(() => root?.unmount())
  root = undefined
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame']
  })
})

afterEach(() => {
  unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  start.mockReset()
})

it('presents the shell before construction and cancels an abandoned launch', () => {
  const host = mount()

  step()
  expect(host.textContent).toContain('Queue available')
  expect(host.textContent).toContain('Preparing demo scene')
  expect(start).not.toHaveBeenCalled()
  unmount()
  step()
  expect(start).not.toHaveBeenCalled()
})

it('starts once and disposes a late scene once when the shell was removed', async () => {
  const dispose = vi.fn()

  start.mockResolvedValue({ dispose })
  mount()
  step()
  step()
  expect(start).toHaveBeenCalledOnce()
  unmount()
  await act(async () => {
    await Promise.resolve()
  })
  expect(dispose).toHaveBeenCalledOnce()
})

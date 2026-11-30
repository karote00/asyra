// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import * as processModel from '../../../analysis/wafer/process'
import { DieSurface } from '../die-surface'
import { useFilmSection } from '../material-views'

it('samples mask distances once per cut and shares the frame heights across inspections', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const distance = vi.spyOn(processModel, 'maskDistance')
  const heights = vi.spyOn(processModel, 'oxideRemaining')
  const root = createRoot(document.createElement('div'))
  const recipe = {
    ...processModel.defaultWafer,
    mask: [{ x: -1, y: -1, w: 2, h: 2 }]
  }
  let section: ReturnType<typeof useFilmSection> = []

  function Probe({ y, travel }: { y: number; travel: number }) {
    section = useFilmSection(recipe, y, travel)

    return null
  }

  const render = async (y: number, travel: number) =>
    act(() => root.render(createElement(Probe, { y, travel })))

  try {
    await render(0, 0)
    const count = section.length

    expect(distance).toHaveBeenCalledTimes(count)
    expect(section.find((p) => p.x === 0)?.height).toBe(500)
    await render(0, 250)
    expect(distance).toHaveBeenCalledTimes(count)
    expect(section.find((p) => p.x === 0)?.height).toBe(250)
    const previous = section

    await render(0, 250)
    expect(section).toBe(previous)
    expect(heights).toHaveBeenCalledTimes(2 * count)
    await render(4, 250)
    expect(distance).toHaveBeenCalledTimes(2 * count)
    expect(section.find((p) => p.x === 0)?.height).toBe(500)
  } finally {
    await act(() => root.unmount())
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('reprojects a paused die without recomputing its mask distances or oxide heights', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const distance = vi.spyOn(processModel, 'maskDistance')
  const heights = vi.spyOn(processModel, 'oxideRemaining')
  const host = document.createElement('div')
  const root = createRoot(host)
  const recipe = processModel.defaultWafer
  const section = [{ x: 0, height: 250, inOpening: true }]

  const render = (cut: number, travel: number) =>
    act(() =>
      root.render(
        createElement(DieSurface, {
          recipe,
          travel,
          stage: 'etch',
          stripped: false,
          site: { x: 0, y: 0 },
          cut,
          section
        })
      )
    )

  try {
    await render(0, 250)
    const initialDistance = distance.mock.calls.length,
      initialHeight = heights.mock.calls.length

    expect(initialDistance).toBeGreaterThan(0)
    expect(initialHeight).toBeGreaterThan(0)
    expect(initialHeight).toBeLessThan(initialDistance / 2)

    const front = () =>
      host.querySelector('[data-testid="oxide-interface"]')?.getAttribute('d')

    const before = front()
    const plot = host.querySelector('svg')

    if (!plot) {
      throw new Error('Expected the die plot')
    }

    await act(() => {
      plot.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
      )
    })
    expect(front()).not.toBe(before)
    expect(distance).toHaveBeenCalledTimes(initialDistance)
    expect(heights).toHaveBeenCalledTimes(initialHeight)
    await render(0, 300)
    expect(distance).toHaveBeenCalledTimes(initialDistance)
    expect(heights).toHaveBeenCalledTimes(initialHeight * 2)
    await render(-2, 300)
    expect(distance.mock.calls.length).toBeGreaterThan(initialDistance)
    const resampled = heights.mock.calls.length

    expect(resampled).toBeGreaterThan(initialHeight * 2)
    await render(-2, 301)
    expect(heights.mock.calls.length - resampled).toBe(
      resampled - 2 * initialHeight
    )
  } finally {
    await act(() => root.unmount())
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

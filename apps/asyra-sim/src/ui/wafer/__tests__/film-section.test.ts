// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import * as processModel from '../../../analysis/wafer/process'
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

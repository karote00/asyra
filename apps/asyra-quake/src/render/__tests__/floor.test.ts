import { it, expect, vi } from 'vitest'
import { Twin, defaults } from '../../domain/model'
import { floorPlan } from '../plans'
import type { Plot, Resources } from '../plot'

it('suspends the indoor path immediately, even when the routing snapshot stays valid', () => {
  const labels = { at: vi.fn() }
  const plan = floorPlan({ labels } as unknown as Resources)
  const twin = new Twin(),
    choice = defaults()
  let previous: unknown
  const refresh = vi.fn()

  const view = (time: number) => {
    const frame = twin.sample(time, choice)
    const current = plan.key(frame)

    if (current !== previous) {
      refresh()
      previous = current
      fixed.polyline.mockClear()
      plan.render(
        fixed as unknown as Parameters<Plot['render']>[0],
        frame,
        405,
        180
      )
    }

    live.polyline.mockClear()
    plan.draw(live as unknown as Parameters<Plot['draw']>[0], frame, 405, 180)

    return fixed.polyline.mock.calls.length + live.polyline.mock.calls.length
  }

  const fixed = { polygon: vi.fn(), line: vi.fn(), polyline: vi.fn() }
  const live = { circle: vi.fn(), polyline: vi.fn() }

  expect(view(-1)).toBe(1)
  expect(view(0)).toBe(0)
  expect(view(1)).toBe(0)
  expect(view(-1)).toBe(1)
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(view(11)).toBe(0)
  expect(view(12)).toBe(1)
  expect(view(52)).toBe(0)
  expect(refresh).toHaveBeenCalledTimes(2)
})

import { expect, it, vi } from 'vitest'
import { AuxiliaryViews } from '../cameras'
import { FrameMeter } from '../metrics'
import { exercises } from '../../domain/exercises'
import { Playback, Simulation } from '../../domain/simulation'
import type { Monitor, MonitorOptions } from '../monitor-contract'

const hosts = { left: {} as HTMLElement, right: {} as HTMLElement }

const options = () => ({}) as MonitorOptions

const camera = () => ({
  show: vi.fn(),
  dispose: vi.fn().mockResolvedValue(undefined)
})

it('fans out the shared poses and stops submissions before monitor retirement', async () => {
  const views = [camera(), camera()]
  const wall = new AuxiliaryViews(
    async (host) => views[host === hosts.left ? 0 : 1]
  )
  const frame = new Simulation(exercises.fire).sample(
    new Playback(0).sample(0),
    1
  )

  await wall.prepare(hosts, options)
  wall.show(frame)
  views.forEach((view) => expect(view.show).not.toHaveBeenCalled())
  expect(wall.toggle()).toBe(true)
  wall.show(frame)
  for (const [i, view] of views.entries()) {
    expect(view.show.mock.calls[0][0].focus).toBe(frame.poses[i * 2])
  }

  expect(wall.toggle()).toBe(false)
  wall.show(frame)
  views.forEach((view) => expect(view.dispose).not.toHaveBeenCalled())
  expect(wall.toggle()).toBe(true)
  wall.show(frame)
  await wall.dispose()
  views.forEach((view) => {
    expect(view.show).toHaveBeenCalledTimes(2)
    expect(view.dispose).toHaveBeenCalledTimes(1)
  })
})

it('cleans up an admitted sibling if another monitor fails to start', async () => {
  const one = camera()
  const wall = new AuxiliaryViews(async (host) => {
    if (host === hosts.right) {
      throw new Error('No context')
    }

    return one
  })

  await expect(wall.prepare(hosts, options)).rejects.toThrow('No context')
  expect(one.dispose).toHaveBeenCalledTimes(1)
  await wall.dispose()
})

it('drains a pending pair exactly once during shutdown', async () => {
  const late = camera()
  const early = camera()
  let accept!: (value: Monitor) => void
  const gate = new Promise<Monitor>((resolve) => {
    accept = resolve
  })
  const wall = new AuxiliaryViews(async (host) =>
    host === hosts.left ? early : gate
  )
  const opening = wall.prepare(hosts, options)

  await expect(wall.prepare(hosts, options)).rejects.toThrow()
  const stopping = wall.dispose()

  accept(late)
  await Promise.all([opening, stopping])
  expect(late.dispose).toHaveBeenCalledTimes(1)
  expect(early.dispose).toHaveBeenCalledTimes(1)
  await expect(wall.prepare(hosts, options)).rejects.toThrow()
})

it('counts real completions, includes stalled monitors and measures gaps across samples', () => {
  const meter = new FrameMeter()

  meter.reset(0, true)
  for (let i = 1; i <= 120; i++) {
    meter.complete('map', (i * 1000) / 60)
  }

  const first = meter.read(2000)

  expect(first).toHaveLength(5)
  expect(first?.[0].fps).toBe(60)
  expect(first?.[1].fps).toBe(0)
  meter.complete('map', 2100)
  expect(meter.read(4000)?.[0].peak).toBe(100)
  meter.reset(4000, false)
  expect(meter.read(6000)).toHaveLength(3)
})

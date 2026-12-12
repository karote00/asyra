import { expect, it, vi } from 'vitest'
import { makeTerrain } from '../terrain'
import { WeatherGrid, stations } from '../weather'
import { prepareLandscape, columns, rows } from '../landscape'

it.each(['flood', 'fire'] as const)(
  'reuses a terrain across sample ticks and reproduces the same %s raster after a seek',
  (id) => {
    const terrain = makeTerrain(id)
    const sample = vi.fn(terrain.sample)
    const model = new WeatherGrid({ ...terrain, sample })

    expect(sample).toHaveBeenCalledTimes(stations)
    const first = model.sample(375)
    const reference = model.pixels.slice()

    expect(model.at(first.location, first.time)).toBe(first.peak)
    const corner = model.at({ x: 1000, y: 750 }, first.time)

    expect(corner).toBeDefined()
    expect(model.at({ x: 999, y: 749 }, first.time)).toBe(corner)
    expect(first.peak).toBeGreaterThan(first.average)
    expect(model.sample(375.09)).toBe(first)
    expect(model.sample(420).average).not.toBe(first.average)
    expect(model.at(first.location, first.time)).toBeUndefined()
    expect(model.pixels.some((v, i) => v !== reference[i])).toBe(true)
    expect(model.sample(375)).toEqual(first)
    expect(model.at(first.location, first.time)).toBe(first.peak)
    expect(model.pixels.every((v, i) => v === reference[i])).toBe(true)
    expect(sample).toHaveBeenCalledTimes(stations)
  }
)

it('samples the same ground under both the first and last terrain vertices', () => {
  const terrain = makeTerrain('flood')
  const landscape = prepareLandscape(terrain, [{ x: 123, y: 432 }])

  expect(landscape.surface.length).toBe((columns + 1) * (rows + 1))
  expect(landscape.surface[0]).toBe(terrain.sample(0, 0))
  expect(landscape.surface.at(-1)).toBe(terrain.sample(1000, 750))
  expect(landscape.buildings[0].z).toBeGreaterThan(terrain.sample(123, 432))
  expect(landscape.trees.length).toBeGreaterThan(1000)
})

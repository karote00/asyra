import { expect, it } from 'vitest'
import { contactStudy, validStudy } from '../pattern/study'
import { translateMask } from '../stack/design'
import { grow, column, deposit } from '../stack/material'
it('transfers a patterned oxide into two selective films without losing the first relief', () => {
  const { stack } = contactStudy()
  const films = deposit(stack.films)

  expect(grow(500, 0.44)).toEqual({ thickness: 500, siliconNm: -220 })
  expect(grow(500, 0.44, 0.5)).toEqual({ thickness: 250, siliconNm: -110 })
  expect(films.thickness(1, 45)).toBe(90)
  expect(films.thickness(0, 45)).toBe(80)
  expect(films.thickness(1, 90)).toBe(0)
  expect(films.thickness(0, 170)).toBe(40)
  expect(films.budget).toBe(250)
  expect(column(500, 500, 0, films, 250)).toBe(0)
  expect(column(500, 500, 0.3, films, 250)).toBe(100)
  expect(column(500, 500, 0.3, films, 320)).toBe(30)
  expect(column(500, 500, Infinity, films, 320)).toBe(430)
  expect(column(500, 500, Infinity, films, 900)).toBe(0)
  expect(deposit([...stack.films].reverse()).thickness(0, 45)).toBe(180)
})
it('rejects invalid stack geometry and restores the substrate after alignment edits', () => {
  const study = contactStudy()

  expect(validStudy(study)).toBe(true)
  const { stack } = study

  for (const patch of [
    { offset: { x: 3, y: 0 } },
    { probes: [study.probe] },
    { films: [] },
    { films: [{ ...stack.films[0], relativeRate: 0 }] },
    { dosePercent: 50 },
    { first: [] },
    { method: 'unknown' }
  ]) {
    expect(validStudy({ ...study, stack: { ...stack, ...patch } })).toBe(false)
  }

  const geometry = structuredClone(study)
  const moved = translateMask(study.apertures, { x: 0.25, y: -0.5 })

  expect(translateMask(moved, { x: -0.25, y: 0.5 })).toEqual(study.apertures)
  expect(study).toEqual(geometry)
})

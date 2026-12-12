import { expect, it } from 'vitest'
import { restore, updatePlan, progress } from '../preparation'
import { Meter } from '../../runtime/metrics'
it('tracks document readiness separately per household and invalidates a prior review', () => {
  const original = restore(null)

  expect(progress(original[0]).complete).toBe(0)
  const changed = updatePlan(original, 0, {
    report: 'Obtained',
    checks: [true, true, true],
    contact: 'Radio',
    gathering: 'west'
  })

  expect(changed[1]).toBe(original[1])
  expect(progress(changed[0]).complete).toBe(6)
  expect(restore(JSON.stringify(changed))).toEqual(changed)
  const lost = updatePlan(changed, 0, { report: 'Unknown' })

  expect(lost[0].checks).toEqual([true, false, true])
  expect(progress(lost[0]).complete).toBe(4)
  expect(progress(changed[0]).complete).toBe(6)
  expect(() => restore('[{}]')).toThrow()
  expect(() =>
    restore(
      JSON.stringify([...lost.slice(0, 3), { ...original[0], report: 'safe' }])
    )
  ).toThrow()
})
it('counts idle panes as zero and never reports a hidden surface as active', () => {
  const meter = new Meter()

  meter.reset(0, false)
  for (let i = 1; i <= 120; i++) {
    meter.complete('city', (i * 1000) / 60)
  }

  const rows = meter.read(2000)

  expect(rows).toHaveLength(7)
  expect(rows?.[0].fps).toBe(60)
  expect(rows?.[1].fps).toBe(0)
  meter.reset(2010, true)
  expect(meter.read(4010)?.map((row) => row.name)).toEqual([
    'city',
    'floor',
    'response',
    'time'
  ])
})

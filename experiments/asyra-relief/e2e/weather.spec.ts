import { test, expect } from '@playwright/test'
import { ready } from './desk'
import { WeatherGrid } from '../src/domain/weather'
import { exercises, stamp } from '../src/domain/exercises'
import { makeTerrain } from '../src/domain/terrain'

test('report readings follow replay and peak inspection pauses all linked views except live', async ({
  page
}, info) => {
  await ready(page, '/?layout=wall&exercise=fire')

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  const station = page.getByRole('group', { name: 'Station at report' })

  await button('Return to live').click()
  await button('Open Missing hikers').click()
  await button('Replay event').click()
  const report = exercises.fire.reports[0]
  const model = new WeatherGrid(makeTerrain('fire'))
  const summary = model.sample(report.time)
  const value = model.at(report, summary.time)

  await expect(station).toContainText(value?.toFixed(1) + ' °C')
  await expect(station).toContainText(stamp(report.time))
  const peak = button('Pause and locate peak')

  await expect(peak).toContainText(summary.peak.toFixed(1) + ' °C')
  await button('All reports').click()
  await button('Return to live').click()
  await button('Reset map').click()
  const base = page.locator('#base canvas').first()

  const transform = () => base.evaluate((el) => el.style.transform)

  const before = await transform()

  await peak.click()
  await expect(button('Play')).toBeVisible()
  await expect.poll(transform).not.toBe(before)
  const live = page.locator('#comparison').locator('..')
  const captured = await peak.textContent()

  await expect(live).not.toHaveText(await live.innerText())
  expect(await peak.textContent()).toBe(captured)
  await page.screenshot({ path: info.outputPath('peak.png') })
  await button('Hide weather').click()
  await expect(peak).toHaveCount(0)
  await button('Return to live').click()
  await button('Reset map').click()
  await button('Open Missing hikers').click()
  await expect(station).toHaveCount(0)
})

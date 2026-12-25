import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { measureAreaCadence } from './area-selection-cadence'
import { openTaipeiArea } from './taipei-area-fixture'

test('measures trusted marquee inputs, completed frames and Chromium presentations', async ({
  page
}, info) => {
  test.skip(
    process.env.DESIGN_AREA_CADENCE !== '1',
    'Explicit Chromium cadence measurement only'
  )
  test.setTimeout(0)
  const { from, to, manifest } = await openTaipeiArea(page, info)
  let reference: string[] | undefined

  for (const hz of [60, 120] as const) {
    await page.keyboard.press('Escape')
    const result = await measureAreaCadence(page, from, to, hz)

    await writeFile(
      info.outputPath('area-' + hz + '.json'),
      JSON.stringify({ fixture: manifest.sha256, hz, ...result }, null, 2)
    )
    const ids = await page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')

      return core.getSelectedElementIds()
    })

    expect(ids.length).toBe(8407)
    expect(new Set(ids).size).toBe(ids.length)
    if (reference) {
      expect(ids).toEqual(reference)
    } else {
      reference = ids
    }

    expect(result.sent.count + (result.driver.skipped ?? 0)).toBe(2 * hz + 1)
    expect(result.driver.slots.at(-1)).toBe(2 * hz)
    expect(result.observed.selected).toBe(ids.length)
    expect(result.samples.length).toBeGreaterThan(1)
    expect(result.samples.reduce((sum, s) => sum + s.inputCount, 0)).toBe(
      result.input.count
    )
    expect(
      result.samples.every(
        (s) =>
          s.inputCount > 0 && s.firstInputToCompleteMs >= s.inputToCompleteMs
      )
    ).toBe(true)
    expect(result.presentation.count).toBeGreaterThan(1)
    expect(result.samples.length).toBeLessThanOrEqual(result.input.count)
    expect(result.presentation.count).toBeLessThanOrEqual(result.samples.length)
  }
})

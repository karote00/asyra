import { createHash } from 'node:crypto'
import { log } from 'node:console'
import { writeFile } from 'node:fs/promises'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { measureAreaComputation } from './area-computation'
import { idleFrames, measureAreaCadence } from './area-selection-cadence'
import { openTaipeiArea } from './taipei-area-fixture'
import type { Rate } from './area-input'

const rates: Rate[] = [60, 120, 240, 500, 1000, 'sustained']

const digest = (ids: string[]) =>
  createHash('sha256').update(JSON.stringify(ids)).digest('hex')

const save = (info: TestInfo, name: string, data: unknown) =>
  writeFile(info.outputPath(name + '.json'), JSON.stringify(data))

// Share only the document. Keep each protocol recording in its own test.
if (process.env.DESIGN_AREA_PROFILE === '1') {
  test.describe.serial('Taipei area profile', () => {
    let page: Page
    const errors: string[] = []
    const start = { x: 415, y: 148 }
    const end = { x: 1286, y: 829 }

    const getIds = () =>
      page.evaluate(async () => {
        const { core } = await import('../src/testing/runtime-access')

        return core.getSelectedElementIds()
      })

    const reset = async () => {
      await page.keyboard.press('Escape')
      await idleFrames(page)
      expect((await getIds()).length).toBe(0)
    }

    test.beforeAll(async ({ browser }, info) => {
      page = await browser.newPage({
        baseURL: info.project.use.baseURL,
        viewport: { width: 1728, height: 915 },
        deviceScaleFactor: 2
      })
      page.on('pageerror', (e) => errors.push(e.message))
    })
    test.afterAll(async () => {
      await page?.close()
    })

    function controls(stage: string) {
      test(stage + ' idle control', async ({ browser }, info) => {
        await page.goto('about:blank')
        await page.setContent('<body style="margin:0"></body>')
        const control = await idleFrames(page, 121)

        await save(info, stage + '-idle', {
          control,
          version: browser.version()
        })
      })
      for (const rate of rates) {
        test(stage + ' control ' + rate, async () => {
          const trace = await measureAreaCadence(
            page,
            start,
            end,
            rate,
            true,
            true
          )

          await save(test.info(), stage + '-control-' + rate, trace)
          expect(trace.presentation.count).toBeGreaterThan(1)
          expect(trace.observed.completed).toBe(trace.input.count)
          log(
            stage,
            rate,
            trace.sent.count,
            trace.input.count,
            trace.presentation.count,
            trace.driver.peak
          )
        })
      }
    }

    controls('before')
    test('load all scene members', async ({ browser }, info) => {
      const { from, to, canvas, manifest } = await openTaipeiArea(
        page,
        info,
        '40k'
      )

      expect(from).toEqual(start)
      expect(to).toEqual(end)
      const idle = await idleFrames(page, 121)

      await save(info, 'editor-idle', {
        manifest,
        canvas,
        from,
        to,
        idle,
        version: browser.version()
      })
    })

    for (const deep of [true, false]) {
      const mode = deep ? 'deep' : 'ordinary'
      let reference: string | undefined
      const count = deep ? 40303 : 3

      test(mode + ' unpaced computation', async () => {
        await reset()
        for (let i = 0; i < 3; i++) {
          const { ids, ...metrics } = await measureAreaComputation(
            page,
            start,
            end,
            deep,
            241
          )
          const hash = digest(ids)

          await save(test.info(), mode + '-compute-' + i, { hash, ...metrics })
          expect(ids.length).toBe(count)
          expect(new Set(ids).size).toBe(count)
          reference ??= hash
          expect(hash).toBe(reference)
          expect(metrics.queries.length).toBe(241)
          await idleFrames(page)
        }
      })
      for (let i = 0; i < 3; i++) {
        const round =
          i === 1
            ? [...rates].reverse()
            : [...rates.slice(i), ...rates.slice(0, i)]

        for (const rate of round) {
          test(mode + ' ' + rate + ' pass ' + i, async () => {
            await reset()
            const trace = await measureAreaCadence(page, start, end, rate, deep)
            const hash = digest(await getIds())

            await save(test.info(), mode + '-' + rate + '-' + i, {
              hash,
              ...trace
            })
            log(
              mode,
              i,
              rate,
              trace.sent.count,
              trace.input.count,
              trace.presentation.count,
              trace.unmatched,
              trace.observed.selected
            )
            expect(hash).toBe(reference)
            expect(trace.observed.selected).toBe(count)
            expect(trace.input.count).toBeLessThanOrEqual(trace.sent.count)
            expect(trace.presentation.count).toBeGreaterThan(1)
            expect(trace.observed.completed).toBe(trace.input.count)
            expect(
              trace.observed.phases['render:manual-app-render']?.length
            ).toBeGreaterThan(0)
            expect(errors).toEqual([])
          })
        }
      }
    }

    controls('after')
  })
}

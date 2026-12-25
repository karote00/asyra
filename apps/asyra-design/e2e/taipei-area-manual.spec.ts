import { log } from 'node:console'
import { writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { idleFrames, watchArea } from './area-selection-cadence'
import { report, startTrace } from './area-presentation'
import {
  createTestDocumentURL,
  resetCanvas,
  waitForAppReady
} from './test-utils'
import { openTaipeiArea } from './taipei-area-fixture'

// Keep the visible Chrome window at the user's real size and pixel density.

test.use({
  viewport: null,

  deviceScaleFactor: async ({ viewport }, use) => {
    expect(viewport).toBeNull()
    await use(undefined)
  }
})

async function nextGesture(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ deep: boolean; interrupted: boolean }>((resolve) => {
        const controller = new AbortController()
        const options = { capture: true, signal: controller.signal }

        const press = (e: PointerEvent) => {
          if (!e.isTrusted || !e.isPrimary || e.button !== 0) {
            return
          }

          const finish = (event: Event) => {
            if (
              event instanceof PointerEvent &&
              event.pointerId !== e.pointerId
            ) {
              return
            }

            controller.abort()
            resolve({
              deep: e.metaKey || e.ctrlKey,
              interrupted: event.type !== 'pointerup'
            })
          }

          window.addEventListener('pointerup', finish, options)
          window.addEventListener('pointercancel', finish, options)
          window.addEventListener('blur', finish, options)
        }

        window.addEventListener('pointerdown', press, options)
      })
  )
}

test('records operator-driven area selections until the visible page closes', async ({
  browser,
  page
}, info) => {
  test.skip(
    process.env.DESIGN_AREA_MANUAL !== '1',
    'Explicit operator session only'
  )
  test.setTimeout(0)
  const { canvas, identity, manifest } = await openTaipeiArea(
    page,
    info,
    'manual'
  )
  const idle = await idleFrames(page, 61)
  const start = await page.evaluate(async () => {
    const { core } = await import('../src/testing/runtime-access')

    return {
      selected: core.getSelectedElementIds().length,
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
      projected: core.getProjectedElementCount(),
      visible: document.visibilityState
    }
  })

  expect(start.selected).toBe(0)
  expect(start.projected).toBe(40320)

  const save = (name: string, value: unknown) =>
    writeFile(info.outputPath(name + '.json'), JSON.stringify(value))

  const session = await page.context().newCDPSession(page)
  let round = 0

  try {
    while (!page.isClosed()) {
      const stop = await startTrace(session, true)
      const observer = await watchArea(page)
      const next = nextGesture(page)

      if (!round) {
        await save('ready', {
          url: page.url(),
          identity,
          canvas,
          manifest,
          idle,
          start,
          version: browser.version()
        })
        log('Ready for manual area selection')
      }

      round++
      const gesture = await next

      await idleFrames(page)
      const observed = await observer.evaluate((read) => read())

      await observer.dispose()
      const events = await stop()

      if (!observed.inArea) {
        continue
      }

      const name = 'gesture-' + round

      try {
        const result = report(events, [])

        await save(name, { gesture, observed, ...result })
        log(
          'Recorded',
          name,
          observed.selected,
          result.presentation.count,
          result.unmatched
        )
      } catch (error) {
        await save(name, { gesture, observed, incomplete: String(error) })
      }
    }
  } catch (error) {
    if (!page.isClosed()) {
      throw error
    }
  } finally {
    if (!page.isClosed()) {
      await session.detach()
      await page.close()
    }
  }
})

test('checks the manual recorder with a separate empty test document', async ({
  page
}) => {
  test.skip(
    process.env.DESIGN_AREA_RECORDER_CHECK !== '1',
    'Separate recorder verification only'
  )
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto(createTestDocumentURL())
  await waitForAppReady(page)
  await resetCanvas(page)
  const session = await page.context().newCDPSession(page)

  try {
    const stop = await startTrace(session, true)
    const observer = await watchArea(page)
    const next = nextGesture(page)

    await page.mouse.move(350, 180)
    await page.mouse.down()
    await page.mouse.move(730, 520, { steps: 12 })
    await idleFrames(page)
    await page.mouse.up()
    expect(await next).toEqual({ deep: false, interrupted: false })
    await idleFrames(page)
    const observed = await observer.evaluate((read) => read())

    await observer.dispose()
    const result = report(await stop(), [])

    expect(observed.inArea).toBe(true)
    expect(observed.selected).toBe(0)
    expect(result.input.count).toBe(observed.inputs)
    expect(result.presentation.count).toBeGreaterThan(0)
  } finally {
    await session.detach()
  }
})

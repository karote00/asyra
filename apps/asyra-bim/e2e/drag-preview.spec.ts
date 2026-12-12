import { writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import {
  compositorEvidence,
  type CompositorEvent
} from './compositor-evidence.js'
import { createDragInput } from './drag-input.js'
import { trackNativeWork } from './native-work.js'
import { openDragScene } from './drag-panels.js'
import { dragRecordedMarquee } from './recorded-area-selection.js'

test.describe.configure({ timeout: 0 })

async function savedPositions(page: Page) {
  await expect(page.locator('#saved')).toHaveText('Saved', { timeout: 0 })

  return page.evaluate(() => {
    const data = localStorage.getItem('building-model.document.v1')

    if (!data) {
      throw new Error('Expected a saved model')
    }

    const { props } = JSON.parse(data).core

    return Object.fromEntries(
      Object.entries(props as Record<string, { position?: number[] }>)
        .filter(([, prop]) => prop.position)
        .map(([id, prop]) => [id, JSON.stringify(prop.position)])
    )
  })
}

// Run against vite preview with MODEL_DRAG_PREVIEW=1. The production bundle
// intentionally omits the development runtime and its per-change counters.
if (process.env.MODEL_DRAG_PREVIEW === '1') {
  test('production Taipei area drag presents 120 movements at 60 Hz and saves all 4512 positions', async ({
    page
  }, info) => {
    await page.setViewportSize({ width: 1728, height: 882 })
    await trackNativeWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready', { timeout: 0 })
    await openDragScene(page)
    expect(await page.evaluate(() => 'modelStudio' in window)).toBe(false)
    const initial = await savedPositions(page)

    expect(Object.keys(initial)).toHaveLength(9125)

    const bounds = await dragRecordedMarquee(page)

    await page.mouse.up()
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + bounds.height / 2
    const driver = await createDragInput(page, { x, y })

    await page.mouse.move(x, y)
    await page.mouse.down()
    await driver.evaluate((d) => d.warmup(d.move))

    const session = await page.context().newCDPSession(page)
    const events: unknown[] = []

    session.on('Tracing.dataCollected', ({ value }) => {
      for (const event of value) {
        events.push(event)
      }
    })
    await session.send('Tracing.start', {
      categories:
        'benchmark,disabled-by-default-devtools.timeline.frame,blink.user_timing'
    })
    // Profile separately so allocation sampling never changes the timing baseline.
    const sample = process.env.MODEL_DRAG_STAGES === 'allocations'

    if (sample) {
      await session.send('HeapProfiler.startSampling', {
        samplingInterval: 32768,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true
      })
    }

    const measured = await driver.evaluate(async (d) => {
      const work = window.nativeRenderWork
      const initial = work.matrices.length
      let latest = initial
      let movements = 0
      let updates = 0
      const span = await d.measure((i) => {
        if (work.matrices.length > latest) {
          updates++
        }

        latest = work.matrices.length
        d.move(i)
        movements++
      })

      if (work.matrices.length > latest) {
        updates++
      }

      return {
        span,
        movements,
        updates,
        ranges: work.matrices.length - initial
      }
    })

    if (sample) {
      const { profile } = await session.send('HeapProfiler.stopSampling')

      await writeFile(
        info.outputPath('allocations.json'),
        JSON.stringify(profile)
      )
    }

    await driver.dispose()
    const complete = new Promise<void>((resolve) =>
      session.once('Tracing.tracingComplete', () => resolve())
    )

    await session.send('Tracing.end')
    await page.mouse.move(x + 31.4, y + 15.7)
    await page.mouse.up()
    await complete
    await session.detach()

    const presentation = compositorEvidence(
      events as CompositorEvent[],
      'multi-drag',
      measured.span
    )
    const moved = await savedPositions(page)
    const changed = Object.keys(initial).filter(
      (id) => moved[id] !== initial[id]
    ).length

    await writeFile(
      info.outputPath('preview.json'),
      JSON.stringify({ changed, presentation, measured })
    )
    expect(Object.keys(moved).sort()).toEqual(Object.keys(initial).sort())
    expect(changed).toBe(4512)
    await page.click('#undo')
    expect(await savedPositions(page)).toEqual(initial)
    await page.click('#redo')
    expect(await savedPositions(page)).toEqual(moved)
    expect(measured.movements).toBe(120)
    expect(measured.updates).toBe(measured.movements)
    expect(measured.span).toBeLessThanOrEqual(2000.2)
    expect(presentation.frames).toBe(120)
  })
}

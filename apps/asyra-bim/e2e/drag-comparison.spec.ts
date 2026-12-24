import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { createDragInput } from './drag-input.js'
import { captureAreaStart, verifyAreaHistory } from './drag-history.js'
import { openDragScene } from './drag-panels.js'
import { selectRecordedArea } from './recorded-area-selection.js'
import {
  compositorEvidence,
  type CompositorEvent
} from './compositor-evidence.js'

test.describe.configure({ timeout: 0 })

test(
  'development Taipei drag matches the Design input cadence and selection size',
  { tag: '@full-model' },
  async ({ page }, info) => {
    await page.setViewportSize({ width: 1728, height: 882 })
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready', { timeout: 0 })
    await openDragScene(page)
    await expect(page.locator('#saved')).toHaveText('Saved', { timeout: 0 })
    const { ids, x, y } = await selectRecordedArea(page)

    expect(new Set(ids).size).toBe(4512)
    const start = await captureAreaStart(page, ids)
    const driver = await createDragInput(page, { x, y }, 2)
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
    await page.mouse.move(x, y)
    await page.mouse.down()
    const result = await driver.evaluate(async (d) => {
      const { core, model } = window.modelStudio
      const preview = core.updateLocalComputedData.bind(core)
      const update = core.updateElementProperties.bind(core)
      const sync = core.syncComputedToProperty
      const previews: number[] = [],
        writes: number[] = []

      core.updateLocalComputedData = (updates) => {
        previews.push(
          'fields' in updates ? updates.elementIds.length : updates.length
        )

        return preview(updates)
      }

      core.syncComputedToProperty = (...args) => {
        writes.push(args[0].length)

        return sync.apply(core, args)
      }

      core.updateElementProperties = (...args) => {
        writes.push(args[0].length)

        return update(...args)
      }

      let completed = 0

      await d.warmup(d.move)
      const off = core.subscribeToFrameComplete(() => completed++)

      try {
        const intervals: number[] = []
        const span = await d.measure(d.move, intervals)

        return {
          span,
          intervals,
          completed,
          previews,
          writes,
          elements: model.rows.size
        }
      } finally {
        core.updateLocalComputedData = preview
        core.updateElementProperties = update
        core.syncComputedToProperty = sync
        off()
      }
    })

    await driver.dispose()
    const done = new Promise<void>((resolve) =>
      session.once('Tracing.tracingComplete', () => resolve())
    )

    await session.send('Tracing.end')
    await page.mouse.move(x + 260, y + 130)
    await page.mouse.up()
    await done
    await session.detach()
    const presentation = compositorEvidence(
      events as CompositorEvent[],
      'multi-drag',
      result.span
    )

    await writeFile(
      info.outputPath('drag.json'),
      JSON.stringify({ ...result, presentation, selected: ids.length })
    )
    expect(result.elements).toBe(9125)
    expect(result.completed).toBeGreaterThanOrEqual(120)
    expect(result.writes).toHaveLength(0)
    expect(result.previews).toHaveLength(128)
    expect(new Set(result.previews)).toEqual(new Set([4512]))
    await verifyAreaHistory(page, info, start, { x: x + 260, y: y + 130 })
  }
)

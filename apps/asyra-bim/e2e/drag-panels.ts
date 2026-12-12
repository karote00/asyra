import { expect, type Page } from '@playwright/test'
import type { CompositorEvent } from './compositor-evidence.js'

// MODEL_DRAG_PANELS=1 with --grep "panel diagnostic" runs controls only.
// These timings cannot qualify the full studio for the 60 Hz acceptance gate.
export const panelDragCases = (['visible', 'hidden', 'canvas'] as const).map(
  (panels) => ({ selectedCount: 'area', recorded: true, panels }) as const
)

type Panels = (typeof panelDragCases)[number]['panels']

export async function openDragScene(page: Page, panels?: Panels) {
  const viewport = page.locator('#viewport')
  const before = panels && (await viewport.boundingBox())

  if (panels === 'canvas') {
    await page.evaluate(async (url) => {
      const { mountDragCanvas } = await import(url)

      await mountDragCanvas()
    }, '/e2e/fixtures/drag-canvas.ts')
  } else {
    await page.click('#taipei')
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction',
      { timeout: 0 }
    )
    if (panels === 'hidden') {
      // Suppress paint while retaining box geometry, listeners and DOM updates.
      await page.addStyleTag({
        content:
          '#workbench aside, #workbench aside * { visibility: hidden !important }'
      })
    }
  }

  if (panels) {
    const sides = page.locator('#workbench aside')

    expect(await viewport.boundingBox()).toEqual(before)
    expect(await sides.count()).toBe(panels === 'canvas' ? 0 : 2)
    expect(await page.locator('#workbench aside:visible').count()).toBe(
      panels === 'visible' ? 2 : 0
    )
    expect(await page.locator('#viewport canvas').count()).toBeGreaterThan(0)
  }
}

type TimelineEvent = CompositorEvent & { tid: number; dur?: number }

/** Union nested intervals on the renderer main thread within the timed drag. */
export function dragMainThreadWork(events: TimelineEvent[]) {
  const start = events.find((event) => event.name === 'multi-drag-start')
  const end = events.find((event) => event.name === 'multi-drag-end')

  if (!start || !end || end.ts <= start.ts) {
    throw new Error('Missing drag timing marks')
  }

  const main = events
    .filter(
      (event) =>
        event.tid === start.tid &&
        event.pid === start.pid &&
        event.ph === 'X' &&
        event.dur &&
        event.ts < end.ts &&
        event.ts + event.dur > start.ts
    )
    .sort((a, b) => a.ts - b.ts)

  const milliseconds = (...names: string[]) => {
    let until = start.ts
    let time = 0

    for (const event of main) {
      if (!names.includes(event.name)) {
        continue
      }

      const finish = Math.min(end.ts, event.ts + (event.dur ?? 0))

      time += Math.max(0, finish - Math.max(until, event.ts))
      until = Math.max(until, finish)
    }

    return time / 1000
  }

  const callbacks = milliseconds('FunctionCall', 'EventDispatch')

  if (!callbacks) {
    throw new Error('Missing browser main-thread timeline')
  }

  return {
    callbacks,
    styleAndLayout: milliseconds('UpdateLayoutTree', 'Layout'),
    prePaint: milliseconds('PrePaint'),
    paint: milliseconds('Paint'),
    styleThroughPaint: milliseconds(
      'UpdateLayoutTree',
      'Layout',
      'PrePaint',
      'Paint'
    )
  }
}

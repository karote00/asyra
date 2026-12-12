import { test, expect, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { ready, button } from './desk'
import { zh } from '../src/i18n/zh-TW'
import { profile } from './profile'
import { panes } from '../src/runtime/types'
interface ScriptEntry extends PerformanceEntry {
  sourceFunctionName: string
  sourceURL: string
}
interface FrameEntry extends PerformanceEntry {
  blockingDuration: number
  scripts: ScriptEntry[]
}
interface Row {
  name: string
  end: number
  elapsed: number
  count: number
  max: number
  p95: number
}

async function interact(page: Page) {
  const site = page.getByLabel(zh['Choose building'])
  const counter = page.locator('tbody tr').first()
  const floor = page.getByLabel(zh.Floor, { exact: true })
  const actions = [
    () => site.selectOption('1'),
    () => button(page, zh.Retrofit).click(),
    () => floor.selectOption('8'),
    () => site.selectOption('2'),
    () => button(page, zh.Original).click(),
    () => page.getByLabel(zh.Destination, { exact: true }).selectOption('west'),
    () => site.selectOption('3'),
    () => button(page, zh.Retrofit).click(),
    () => site.selectOption('0')
  ]

  for (const action of actions) {
    const previous = await counter.getAttribute('data-end')

    await expect(counter).not.toHaveAttribute('data-end', previous ?? '')
    await action()
  }

  await expect(site).toHaveValue('0')
  await expect(floor).toHaveValue('4')
  await expect(button(page, zh.Retrofit)).toHaveAttribute(
    'aria-pressed',
    'true'
  )
}

test('seven simultaneous Core surfaces through aftershock and satellite delivery', async ({
  page,
  browser
}, info) => {
  const live = info.project.name === 'interactive'

  await ready(page)
  await page
    .getByRole('combobox', { name: zh.Event })
    .selectOption(live ? '-15' : '26')
  await page
    .getByRole('combobox', { name: zh.Speed })
    .selectOption(live ? '4' : '2')
  await button(page, zh['FPS by view']).click()
  const rows = page.locator('tbody tr')

  await expect(rows).toHaveCount(7)
  const renderer = await page.locator('#city canvas').evaluate((el) => {
    const ctx = (el as HTMLCanvasElement).getContext('webgl2')
    const ext = ctx?.getExtension('WEBGL_debug_renderer_info')

    return ctx && ext
      ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : 'unknown'
  })
  const stop =
    process.env.QUAKE_PROFILE === '1' ? await profile(page, info) : undefined
  const diagnostics = await page.evaluateHandle(() => {
    const stalls: {
      at: number
      duration: number
      blocking: number
      script: number
      owner: string
    }[] = []
    const lost: string[] = []

    for (const frame of [
      window,
      ...Array.from(
        document.querySelectorAll('iframe'),
        (el) => el.contentWindow
      )
    ]) {
      frame?.document.addEventListener(
        'webglcontextlost',
        () => lost.push(frame.document.title),
        true
      )
    }

    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as FrameEntry[]) {
        const longest = entry.scripts.reduce<ScriptEntry | undefined>(
          (prior, item) =>
            !prior || prior.duration < item.duration ? item : prior,
          undefined
        )

        stalls.push({
          at: entry.startTime,
          duration: entry.duration,
          blocking: entry.blockingDuration,
          script: longest?.duration ?? 0,
          owner:
            longest?.sourceFunctionName ||
            longest?.sourceURL.split('/').pop() ||
            'unattributed'
        })
      }
    })

    observer.observe({ type: 'long-animation-frame' })

    return () => {
      observer.disconnect()

      return {
        lost,
        stalls: stalls.sort((a, b) => b.duration - a.duration).slice(0, 12)
      }
    }
  })
  const collection = page.locator('tbody').evaluate(
    (table) =>
      new Promise<Row[][]>((resolve) => {
        const windows: Row[][] = []
        const observer = new MutationObserver(() => {
          windows.push(
            Array.from(table.querySelectorAll('tr'), (row) => ({
              name: row.dataset.pane ?? '',
              end: Number(row.dataset.end),
              elapsed: Number(row.dataset.elapsed),
              count: Number(row.dataset.count),
              max: Number(row.dataset.max),
              p95: Number(row.dataset.p95)
            }))
          )
          if (windows.length === 11) {
            observer.disconnect()
            resolve(windows.slice(1))
          }
        })

        observer.observe(table, {
          subtree: true,
          attributes: true,
          attributeFilter: ['data-end']
        })
      })
  )
  const [samples] = await Promise.all([
    collection,
    live ? interact(page) : Promise.resolve()
  ])
  const summary = samples[0].map(({ name }, i) => {
    const data = samples.map((window) => window[i])
    const elapsed = data.reduce((sum, r) => sum + r.elapsed, 0)
    const count = data.reduce((sum, r) => sum + r.count, 0)

    return {
      name,
      elapsed,
      count,
      fps: (count * 1000) / elapsed,
      slowest: Math.min(...data.map((r) => (r.count * 1000) / r.elapsed)),
      max: Math.max(...data.map((r) => r.max)),
      p95: Math.max(...data.map((r) => r.p95))
    }
  })
  const details = await diagnostics.evaluate((read) => read())

  await diagnostics.dispose()
  await stop?.(details.stalls[0])
  const record = {
    project: info.project.name,
    viewport: page.viewportSize(),
    chrome: browser.version(),
    renderer,
    summary
  }

  await writeFile(
    info.outputPath('metrics.json'),
    JSON.stringify({ ...record, ...details, samples }, null, 2) + '\n'
  )
  process.stdout.write(JSON.stringify(record) + '\n')
  expect(details.lost).toEqual([])
  expect(summary.map((r) => r.name)).toEqual(panes)
  await expect(page.locator('.orbital .foot')).toContainText('T+01:07')
  for (const row of summary) {
    expect(row.elapsed).toBeGreaterThanOrEqual(20000)
    if (live || info.project.name === 'uncapped') {
      expect(row.slowest).toBeGreaterThanOrEqual(60)
      expect(row.max).toBeLessThan(100)
    } else {
      expect(row.count).toBeGreaterThanOrEqual(
        Math.round((row.elapsed * 60) / 1000)
      )
    }
  }
})

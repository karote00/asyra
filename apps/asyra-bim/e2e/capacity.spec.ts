import { trackRenderWork } from './render-work.js'
import { createColumn } from './member-input.js'
import { test, expect as baseExpect } from './render-test.js'
import { MemberKeys } from '../src/domain/member'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

declare global {
  interface Window {
    modelRenderWork: { draws: number; uploads: number }
  }
}

test('declared model capacity preserves automatic storage and reopening', async ({
  page
}, info) => {
  await trackRenderWork(page)
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const metrics = await page.evaluate(() => {
    const r = window.modelStudio
    const source = [...r.model.rows.values()][0].member
    const before = r.model.preparation.builds
    const start = performance.now()

    r.actions.add(
      Array.from({ length: 9999 }, (_, i) => ({
        ...source,
        name: `Capacity member ${i + 2}`,
        position: [(i % 100) * 2, 0, Math.floor(i / 100) * 2] as const
      }))
    )

    return {
      count: r.model.rows.size,
      createMs: performance.now() - start,
      builds: r.model.preparation.builds - before
    }
  })

  await info.attach('capacity', {
    body: JSON.stringify(metrics),
    contentType: 'application/json'
  })
  expect(metrics.count).toBe(10000)
  expect(metrics.builds).toBe(0)
  expect(metrics.createMs).toBeLessThan(10000)
  await expect(page.locator('#save-error')).toBeHidden()
  await expect(page.locator('#saved')).toHaveText('Saved')
  const characters = await page.evaluate(
    (key) => localStorage.getItem(key)?.length ?? 0,
    MemberKeys.storage
  )

  await info.attach('storage', {
    body: JSON.stringify({ characters }),
    contentType: 'application/json'
  })
  expect(characters).toBeGreaterThan(0)
  const navigation = await page.evaluate(async () => {
    const r = window.modelStudio

    const render = (action: () => void) =>
      new Promise<number>((resolve) => {
        const start = performance.now()
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          resolve(performance.now() - start)
        })

        action()
      })

    r.actions.select(null)
    await render(() => r.actions.fit())
    const before = {
      renderUpdates: window.renderCounters.elementUpdates,
      builds: r.model.preparation.builds,
      revision: r.getRevision()
    }
    const graphics = { ...window.modelRenderWork }
    const frames: number[] = []

    for (let i = 0; i < 12; i++) {
      frames.push(await render(() => r.actions.orbit(0.01, 0)))
    }

    return {
      frames,
      draws: window.modelRenderWork.draws - graphics.draws,
      uploads: window.modelRenderWork.uploads - graphics.uploads,
      renderUpdates:
        window.renderCounters.elementUpdates - before.renderUpdates,
      builds: r.model.preparation.builds - before.builds,
      revisions: r.getRevision() - before.revision,
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      browser: navigator.userAgent,
      renderer: JSON.stringify((await navigator.gpu.requestAdapter())?.info)
    }
  })

  await info.attach('navigation', {
    body: JSON.stringify(navigation),
    contentType: 'application/json'
  })
  expect(navigation.draws).toBeLessThan(1200)
  expect(navigation.uploads).toBe(0)
  expect(navigation.renderUpdates).toBe(0)
  expect(navigation.builds).toBe(0)
  expect(navigation.revisions).toBe(0)
  expect(navigation.frames).toHaveLength(12)
  await page.reload()
  await expect
    .poll(() => page.evaluate(() => window.modelStudio?.model.rows.size), {
      timeout: 20000
    })
    .toBe(10000)
  expect(await page.locator('#members [data-id]').count()).toBeLessThan(50)
})

import { test, expect, type Page } from '@playwright/test'
import { captureReviewImage } from './renderer-environment'

test.describe.configure({ timeout: 0 })

const panel = (page: Page) => page.locator('.run-panel')

async function enter(page: Page, load = 'empty', zone = 'forward') {
  await page.goto('/?workspace=robot')
  await page.locator('.bench-panel:not(:disabled)').waitFor({ timeout: 0 })
  if (load !== 'empty' || zone !== 'forward') {
    await page.locator('.run-settings summary').click()
    await expect(page.getByLabel('初始裝載').locator('option')).toHaveText([
      '空箱',
      '單層 20 顆',
      '單層 21 顆'
    ])
    await page.getByLabel('初始裝載').selectOption(load)
    await page.getByLabel('採收範圍').selectOption(zone)
  }

  await page.getByRole('button', { name: '定點連續採收 3 顆' }).click()
  await panel(page).waitFor({ timeout: 0 })

  return panel(page)
}

const pause = async (page: Page) => {
  await page.getByRole('button', { name: '暫停', exact: true }).click()
  await expect(panel(page)).toHaveAttribute('data-phase', 'paused')
}

const resume = async (page: Page) => {
  await page.getByRole('button', { name: '繼續', exact: true }).click()
}

const stop = async (page: Page) => {
  await page.getByRole('button', { name: '停止', exact: true }).click()
  await expect(panel(page)).toHaveAttribute('data-phase', 'stopped')
}

test('Show live targets, checks, reasons and stable counts on desktop and narrow screens', async ({
  page
}, info) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
    const ui = await enter(page)

    await expect(ui).toHaveAttribute('data-phase', 'checking')
    await expect(ui.getByRole('progressbar')).toBeVisible({ timeout: 0 })
    await ui
      .locator('[data-attempt=retry]')
      .or(page.locator('.run-panel:not([data-phase="checking"])'))
      .first()
      .waitFor({ timeout: 0 })
    await expect(ui).toContainText('直接路徑受阻')
    await expect(ui).toContainText('本次已入箱 0 / 3')
    await expect(ui).toHaveAttribute('data-source', /fruit-/)
    await expect(ui.getByRole('button', { name: '暫停' })).toBeInViewport()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    await captureReviewImage(page, info, 'checking-' + width + '.png')
    await stop(page)
  }
})

test('Request a basket change before an unsafe cut and keep all existing fruit contained', async ({
  page
}, info) => {
  const ui = await enter(page, 'full')

  await waitForPhase(page, 'capacity')
  await expect(ui).toHaveAttribute('data-fruit', 'attached')
  await expect(ui).toHaveAttribute('data-count', '0')
  await expect(ui.locator('ellipse')).toHaveCount(21)
  await expect(ui.getByRole('alert')).toContainText('請更換採收箱')
  await expect(ui.getByRole('alert')).toContainText('找不到安全的單層放置路徑')
  await page.getByRole('button', { name: '查看採收箱' }).click()
  await captureReviewImage(page, info, 'full.png')
})

const sources = [
  'plant-3-11-left-80/fruit-8',
  'plant-3-11-left-81/fruit-6',
  'plant-3-11-left-82/fruit-8'
]

async function waitForPhase(page: Page, phase: string) {
  // A published phase can last one frame. Capture its evidence before
  // the next animation frame advances the robot on a slow renderer.
  const frame = await page.waitForFunction(
    (target) => {
      const ui = document.querySelector<HTMLElement>('.run-panel')

      if (!ui?.checkVisibility()) {
        return false
      }

      const { phase, source, stance, count, retained, fruit } = ui.dataset
      const terminal = [
        'unavailable',
        'unverified',
        'obstructed',
        'capacity',
        'done',
        'insufficient',
        'stopped'
      ]

      if (phase !== target && !terminal.includes(phase ?? '')) {
        return false
      }

      return {
        phase,
        source,
        stance,
        count,
        retained,
        fruit,
        text: ui.innerText
      }
    },
    phase,
    { polling: 'raf', timeout: 0 }
  )
  const observed = await frame.jsonValue()

  await frame.dispose()
  if (!observed) {
    throw new Error('Missing harvest console snapshot for ' + phase)
  }

  expect(observed.phase).toBe(phase)

  return observed
}

async function waitForCut(page: Page, source: string) {
  const cut = await waitForPhase(page, 'withdrawBlade')

  expect(cut.source).toBe(source)
  expect(cut.fruit).toBe('severed')

  return cut
}

test('Complete a single uninterrupted UI run from zero to three visible deposits with matching plant removals and no manual resets', async ({
  page
}, info) => {
  const ui = await enter(page)
  const zoom = page.getByTestId('zoom-percent')
  const original = await zoom.textContent()

  await expect(ui).toHaveAttribute('data-count', '0')
  for (const [index, id] of sources.entries()) {
    const staged = await waitForPhase(page, 'stageBlade')

    expect(staged.source).toBe(id)
    expect(staged.stance).toBe('25.43,0,17.02')
    expect(staged.count).toBe(String(index))
    expect(staged.retained).toBe(sources.slice(0, index).join(','))
    await waitForCut(page, id)
    await captureReviewImage(page, info, 'cut-' + index + '.png')
    await waitForPhase(page, 'deposit')
    await page
      .locator(
        '.run-panel[data-fruit="placed"],.run-panel:not([data-phase="deposit"])'
      )
      .waitFor({ timeout: 0 })
    await expect(ui).toHaveAttribute('data-count', String(index + 1))
    await expect(ui.locator('[data-deposit]')).toHaveCount(index + 1)
    await expect(ui).toHaveAttribute(
      'data-retained',
      sources.slice(0, index + 1).join(',')
    )
    await expect(zoom).toHaveText(original ?? '')
  }

  await waitForPhase(page, 'done')
  await expect(ui.locator('ellipse')).toHaveCount(3)
  await page.getByRole('button', { name: '查看採收箱' }).click()
  await captureReviewImage(page, info, 'three.png')
})

test('Hold the detached fruit during pause and revalidate before continuing', async ({
  page
}, info) => {
  const ui = await enter(page, 'nearFull')

  await expect(ui.locator('ellipse')).toHaveCount(20)
  await waitForCut(page, sources[0])
  await pause(page)
  await expect(ui).toHaveAttribute('data-fruit', 'severed')
  await expect(ui).toHaveAttribute('data-count', '0')
  await captureReviewImage(page, info, 'loaded.png')
  await page.getByRole('button', { name: '查看採收箱' }).click()
  await resume(page)
  await waitForPhase(page, 'capacity')
  await expect(ui).toHaveAttribute('data-count', '1')
  await expect(ui).toHaveAttribute('data-source', sources[1])
  await expect(ui).toHaveAttribute('data-fruit', 'attached')
  await expect(ui).toHaveAttribute('data-retained', sources[0])
  await expect(ui.locator('ellipse')).toHaveCount(21)
  await captureReviewImage(page, info, 'last-gap.png')
})

test('Reject late work after stop or scene changes and retain agreed inventory and camera behavior', async ({
  page
}) => {
  const ui = await enter(page)

  await expect(ui.getByRole('progressbar')).toBeVisible({ timeout: 0 })
  const zoom = page.getByTestId('zoom-percent')
  const initial = await zoom.textContent()

  await page.getByTestId('scene').press('=')
  await expect(zoom).not.toHaveText(initial ?? '')
  const before = await zoom.textContent()

  await stop(page)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )
  await expect(ui).toHaveAttribute('data-count', '0')
  await expect(zoom).toHaveText(before ?? '')
  await expect(ui).toHaveAttribute('data-phase', 'stopped')
  await ui.getByRole('button', { name: '結束模擬並返回' }).click()
  await page.getByRole('button', { name: '定點連續採收 3 顆' }).click()
  await expect(ui).toHaveAttribute('data-phase', 'checking')
  await page.getByRole('link', { name: '返回溫室' }).click()
  const width = page.getByLabel('第 3 項寬度', { exact: true })

  await width.fill('1.7')
  await width.press('Enter')
  await page.getByRole('link', { name: '整機操作台' }).click()
  await expect(ui).toHaveCount(0)
  await expect(page.getByRole('button', { name: '驗證採收路徑' })).toBeVisible()
})

test('Recover or defer a blocked source, pause under load, resume and report a truthful partial result when no route remains', async ({
  page
}, info) => {
  const ui = await enter(page, 'empty', 'far')

  await expect(ui.locator('[data-attempt=retry]')).toHaveAttribute(
    'data-source',
    sources[0],
    { timeout: 0 }
  )
  await page.getByRole('button', { name: '查看碰撞位置' }).click()
  await captureReviewImage(page, info, 'blocked.png')
  await page.getByRole('button', { name: '整機視角', exact: true }).click()
  const cut = await waitForCut(page, sources[0])

  expect(cut.text).toContain('已改道')
  await pause(page)
  await expect(ui).toHaveAttribute('data-fruit', 'severed')
  await expect(ui).toHaveAttribute('data-source', sources[0])
  await page.getByRole('button', { name: '查看採收箱' }).click()
  const zoom = await page.getByTestId('zoom-percent').textContent()

  await resume(page)
  await waitForPhase(page, 'insufficient')
  await expect(ui).toHaveAttribute('data-count', '1')
  await expect(ui).toHaveAttribute('data-retained', sources[0])
  await expect(ui.locator('ellipse')).toHaveCount(1)
  await expect(page.getByTestId('zoom-percent')).toHaveText(zoom ?? '')
  await captureReviewImage(page, info, 'partial.png')
})

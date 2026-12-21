import { expect, test, type Page } from '@playwright/test'

const route = '/engineering/ci'
const scenarios = [
  ['Cold start', 'plan pool verify', 6, 0, 1],
  ['Push again', 'plan proof verify', 0, 6, 0],
  ['Change one file', 'plan proof pool verify', 6, 0, 1],
  ['Tampered evidence', 'plan proof pool verify', 6, 0, 1]
] as const

async function inspectGeometry(page: Page) {
  await page.locator('.ci-map').scrollIntoViewIfNeeded()
  const results = await page.evaluate(() => {
    const boxes = [
      ...document.querySelectorAll(
        '.ci-station-label,.ci-shortcut,.ci-station .ci-art'
      )
    ].map((node) => ({
      label: node.textContent || node.parentElement?.dataset.station,
      box: node.getBoundingClientRect()
    }))
    const bounds = document.querySelector('.ci-map')?.getBoundingClientRect()
    const issues: string[] = []
    const panel = document.querySelector('.ci-console')?.getBoundingClientRect()

    if (!bounds || !panel) {
      throw new Error('Missing CI map or console')
    }

    if (bounds.left < panel.left - 1 || bounds.right > panel.right + 1) {
      issues.push('board clipped by console')
    }

    for (const station of document.querySelectorAll('.ci-station')) {
      const rect = station.getBoundingClientRect()
      const hit = document.elementFromPoint(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2
      )

      if (!hit || hit.closest('.ci-station') !== station) {
        issues.push('inaccessible ' + station.getAttribute('data-station'))
      }
    }

    for (const [i, a] of boxes.entries()) {
      const r = a.box

      if (
        r.left < bounds.left - 1 ||
        r.right > bounds.right + 1 ||
        r.top < bounds.top - 2 ||
        r.bottom > bounds.bottom + 1
      ) {
        issues.push('outside ' + a.label)
      }

      for (const b of boxes.slice(i + 1)) {
        const s = b.box

        if (
          Math.min(s.right, r.right) - Math.max(s.left, r.left) > 3 &&
          Math.min(s.bottom, r.bottom) - Math.max(s.top, r.top) > 4
        ) {
          issues.push(
            a.label +
              ' overlaps ' +
              b.label +
              ' at ' +
              [r.top, r.bottom, s.top, s.bottom].map(Math.round).join(',')
          )
        }
      }
    }

    return {
      issues,
      overflow: document.documentElement.scrollWidth > innerWidth
    }
  })

  expect(
    results,
    JSON.stringify({ viewport: page.viewportSize(), issues: results.issues })
  ).toEqual({ issues: [], overflow: false })
}

test('the four traces select workers, verify proof and isolate rejected evidence', async ({
  page
}, testInfo) => {
  const assets: string[] = []
  const faults: string[] = []

  page.on('request', (r) => {
    if (r.url().includes('ci-stations.svg')) {
      assets.push(r.url())
    }
  })
  page.on('pageerror', (error) => faults.push(error.message))
  await page.goto(route)
  await expect(
    page.getByRole('heading', { name: 'CI Atlas', exact: true })
  ).toBeVisible()
  await expect(page.locator('.ci-intro')).toContainText('SDK or CLI')
  await expect(page.locator('.ci-sources')).toContainText(
    'PR submitted from a fork starts cold'
  )
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
    'href',
    /\/engineering\/ci$/
  )
  await page.locator('summary').filter({ hasText: 'View checks' }).click()
  for (const [label, order, fresh, reused, groups] of scenarios) {
    const choice = page.getByRole('button', { name: label, exact: true })

    await choice.click()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    const rejected = label === 'Tampered evidence'
    const map = page.locator('.ci-map')

    await expect(map).toHaveAttribute('data-blocked', String(rejected))
    await expect(map.locator('.ci-bypass')).toHaveAttribute(
      'data-lit',
      String(groups === 0)
    )
    for (const [line, lit] of [
      ['ci-run', groups === 1],
      ['ci-write', !rejected],
      ['ci-merge', !rejected],
      ['ci-index', !rejected],
      ['ci-read', label !== 'Cold start']
    ] as const) {
      await expect(
        map.locator('.' + line + '[data-lit="' + lit + '"]')
      ).toHaveCount(2)
    }

    await expect(page.locator('.ci-controls')).toContainText(
      rejected ? 'Evidence rejected' : 'Validation passed'
    )
    const details = page.locator('.ci-counts')

    await expect(details).toContainText(fresh + ' fresh checks')
    await expect(details).toContainText(reused + ' reused results')
    await expect(details).toContainText(groups + ' worker group')
    await expect(details.locator('li')).toHaveCount(6)
    if (label === 'Change one file') {
      await expect(
        details.getByText('1 member checked', { exact: true })
      ).toHaveCount(2)
    }

    if (label === 'Push again') {
      await expect(details.getByText('Reused', { exact: true })).toHaveCount(6)
    }

    if (rejected) {
      await expect(details).toContainText('No successful receipt')
    }

    if (label === 'Cold start' || rejected) {
      await page.screenshot({
        path: testInfo.outputPath(rejected ? 'rejection.png' : 'overview.png'),
        fullPage: true,
        animations: 'disabled'
      })
    }

    await inspectGeometry(page)
    await page.getByRole('button', { name: 'Trace this run' }).click()
    const path = order.split(' ')

    for (const [i, station] of path.entries()) {
      await expect(map.locator('[aria-current=step]')).toHaveAttribute(
        'data-station',
        station
      )
      await expect(
        map.locator(
          '.ci-write[data-lit="true"],.ci-merge[data-lit="true"],.ci-index[data-lit="true"]'
        )
      ).toHaveCount(0)
      if (i === 1) {
        await page.getByRole('button', { name: 'Back', exact: true }).click()
        await expect(map.locator('[aria-current=step]')).toHaveAttribute(
          'data-station',
          'plan'
        )
        await page.getByRole('button', { name: 'Next step' }).click()
      }

      await page
        .getByRole('button', {
          name: i === path.length - 1 ? 'Show outcome' : 'Next step'
        })
        .click()
    }

    await expect(map.locator('[aria-current=step]')).toHaveCount(0)
  }

  expect(assets).toHaveLength(1)
  expect(faults).toEqual([])
})

test('entry links, station inspection, keyboard return and the pinned source survive export', async ({
  page
}) => {
  const requests: string[] = []

  page.on('request', (r) => {
    if (r.url().includes('ci-stations.svg')) {
      requests.push(r.url())
    }
  })
  await page.goto('/atlas')
  await expect(
    page.locator('footer').getByRole('link', { name: 'CI Atlas' })
  ).toHaveAttribute('href', route)
  expect(requests).toEqual([])
  await page
    .locator('.atlas-boundary')
    .getByRole('link', { name: 'CI Atlas' })
    .click()
  await expect(page).toHaveURL(/\/engineering\/ci$/)
  const cycle = page.getByRole('button', { name: 'Push again', exact: true })

  await cycle.focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Trace this run' }).click()
  const buttons = page.locator('.ci-station, .ci-lanes button')

  await expect(buttons).toHaveCount(8)
  const titles = [
    'Local delivery',
    'Impact planner',
    'Isolated workers',
    'Independent validation',
    'Evidence and reuse',
    'Main integration',
    'Scheduled regression',
    'Manual dispatch'
  ]

  for (const [index, button] of (await buttons.all()).entries()) {
    await button.focus()
    await page.keyboard.press('Enter')
    const modal = page.getByRole('dialog')

    await expect(modal).toBeVisible()
    await expect(modal).toHaveAccessibleName(titles[index])
    const links = modal.getByRole('link')

    expect(await links.count()).toBeGreaterThan(0)
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      await expect(link).toHaveAttribute(
        'href',
        /^https:\/\/github\.com\/karote00\/asyra\/blob\/[a-f0-9]{40}\/(scripts|\.github)\//
      )
    }

    await page.keyboard.press('Escape')
    await expect(button).toBeFocused()
    await expect(page.locator('.ci-map')).toHaveAttribute('data-active', 'plan')
  }
})

test('closing a station cannot steal a later focus change', async ({
  page
}) => {
  await page.goto(route)
  const stations = page.locator('.ci-station')

  await stations.first().click()
  await page.getByRole('dialog').evaluate(async (node) => {
    if (!(node instanceof HTMLDialogElement)) {
      throw new Error('Expected a station dialog')
    }

    const closed = new Promise<void>((resolve) =>
      node.addEventListener('close', () => resolve(), { once: true })
    )

    node.close()
    document.querySelector<HTMLButtonElement>('[data-station=plan]')?.focus()
    await closed
  })
  await expect(stations.nth(1)).toBeFocused()
})

test('each station stays legible and usable at phone, tablet and desktop widths', async ({
  page
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await page.getByRole('button', { name: 'Push again', exact: true }).click()
  for (const width of [390, 320, 440, 680, 681, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    if (width === 390 || width === 1440) {
      await page.screenshot({
        path: testInfo.outputPath('reused-' + width + '.png'),
        fullPage: true
      })
    }

    await inspectGeometry(page)
    await page.locator('[data-station=proof]').click()
    await expect(page.getByRole('dialog')).toContainText('Same PR')
    await page.getByRole('button', { name: 'Close station' }).click()
  }
})

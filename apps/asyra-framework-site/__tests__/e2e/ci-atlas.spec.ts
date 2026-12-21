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

    const arrows = document.querySelectorAll<SVGGraphicsElement>(
      '.ci-arrows > :not([data-lit=false]) use'
    )
    const directions: Record<string, number> = {
      'ci-local': 0,
      'ci-run': 0,
      'ci-report': 0,
      'ci-bypass': 0,
      'ci-read': -90,
      'ci-merge': 90,
      'ci-write': 180,
      'ci-index': 180
    }
    const geometry = document.createElement('canvas').getContext('2d')

    for (const arrow of arrows) {
      const r = arrow.getBoundingClientRect()
      const name = arrow.closest('[data-lit]')?.getAttribute('class')
      const wire = document.querySelector<SVGPathElement>('.ci-wires .' + name)
      const board = wire?.getScreenCTM()
      const path = wire?.getAttribute('d')
      const tip = arrow.getScreenCTM()

      if (!geometry || !name || !board || !path || !tip) {
        throw new Error('Missing arrow or wire geometry')
      }

      // Test against the full wire, including the gaps between animated dashes.
      const center = new DOMPoint(
        r.left + r.width / 2,
        r.top + r.height / 2
      ).matrixTransform(board.inverse())
      const angle = Math.round((Math.atan2(tip.b, tip.a) * 180) / Math.PI)

      if (!geometry.isPointInStroke(new Path2D(path), center.x, center.y)) {
        issues.push('detached arrow on ' + name)
      }

      if ((angle - directions[name]) % 360 !== 0) {
        issues.push('incorrect direction on ' + name)
      }

      if (r.width < 8 || Math.abs(r.width - r.height) > 0.5) {
        issues.push('distorted arrow on ' + name)
      }

      boxes.push({ label: name + ' arrow', box: r })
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
  const picker = page.locator('.ci-console > :first-child')

  await expect(picker).toHaveRole('group')
  await expect(picker).toHaveAccessibleName('CI scenarios')
  await expect(picker.getByRole('button')).toHaveText(
    scenarios.map(([label]) => label)
  )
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
    for (const [line, lit] of [
      ['ci-bypass', groups === 0],
      ['ci-run', groups === 1],
      ['ci-report', groups === 1],
      ['ci-write', !rejected],
      ['ci-merge', !rejected],
      ['ci-index', !rejected],
      ['ci-read', label !== 'Cold start']
    ] as const) {
      await expect(
        map.locator('.' + line + '[data-lit="' + lit + '"]')
      ).toHaveCount(2)
      const heads = map.locator('.ci-arrows .' + line + ' use')

      await expect(heads).toHaveCount(1)
      for (const head of await heads.all()) {
        await expect(head).toHaveCSS('visibility', lit ? 'visible' : 'hidden')
      }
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
    await map.screenshot({
      path: testInfo.outputPath(
        'route-' +
          order.replaceAll(' ', '-') +
          (rejected ? '-rejected' : '') +
          '.png'
      ),
      animations: 'disabled'
    })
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

test('only the altered report changes color on rejection', async ({ page }) => {
  await page.goto(route)
  await page.getByRole('button', { name: 'Tampered evidence' }).click()
  const advance = page.locator('.ci-step')
  const map = page.locator('.ci-map')
  const run = map.locator('.ci-wires .ci-run')

  for (let i = 0; i < 3; i++) {
    await advance.click()
  }

  const dispatch = await run.evaluate((node) => getComputedStyle(node).stroke)

  await expect(map.locator('[data-station=pool]')).toHaveCSS('color', dispatch)
  for (const result of ['verify', 'overview']) {
    await advance.click()
    await expect(map).toHaveAttribute('data-blocked', 'true')
    const rejected = await map
      .locator('[data-station=verify]')
      .evaluate((node) => getComputedStyle(node).color)

    expect(rejected, result).not.toBe(dispatch)
    await expect(run).toHaveCSS('stroke', dispatch)
    await expect(map.locator('.ci-arrows .ci-run use')).toHaveCSS(
      'fill',
      dispatch
    )
    await expect(map.locator('.ci-wires .ci-report')).toHaveCSS(
      'stroke',
      rejected
    )
    await expect(map.locator('.ci-arrows .ci-report use')).toHaveCSS(
      'fill',
      rejected
    )
  }
})

test('the shield shows a verdict only after validation', async ({
  page
}, testInfo) => {
  await page.goto(route)
  const validator = page.locator('[data-station=verify]')
  const mark = validator.locator('.ci-art svg path')
  const advance = page.locator('.ci-step')

  for (const [label, order] of scenarios) {
    await page.getByRole('button', { name: label, exact: true }).click()
    const rejected = label === 'Tampered evidence'
    const shape = rejected
      ? 'M-17 -105l34 34M17 -105l-34 34'
      : 'M-24 -89 l16 17 34 -40'

    for (const phase of [...order.split(' '), 'overview']) {
      await advance.click()
      if (phase === 'verify' || phase === 'overview') {
        await expect(validator).toContainText(
          rejected ? 'Rejected' : 'Verified'
        )
        await expect(mark).toHaveAttribute('d', shape)
        await expect(mark).toBeVisible()
      } else {
        await expect(validator).toContainText('Pending')
        await expect(mark).toHaveCount(0)
      }

      if (label === 'Cold start' && phase === 'plan') {
        await validator.locator('.ci-art').screenshot({
          path: testInfo.outputPath('shield-pending.png'),
          animations: 'disabled'
        })
      }
    }
  }
})

test('reduced motion switches every arrow and wire in the same frame', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.getByRole('button', { name: 'Push again' }).click()
    await expect(page.locator('.ci-arrows .ci-merge use')).toBeVisible()
    for (const name of ['Tampered evidence', 'Push again']) {
      const mismatches = await page
        .getByRole('button', { name, exact: true })
        .evaluate(async (button) => {
          if (!(button instanceof HTMLButtonElement)) {
            throw new Error('Expected a scenario button')
          }

          button.click()
          await new Promise((resolve) => requestAnimationFrame(resolve))

          return [...document.querySelectorAll('.ci-wires path')].flatMap(
            (wire) => {
              const id = wire.getAttribute('class')
              const tip = document.querySelector('.ci-arrows .' + id + ' use')
              const visible =
                tip && getComputedStyle(tip).visibility === 'visible'
              const lit = Number(getComputedStyle(wire).opacity) > 0.5

              return visible === lit &&
                lit === (wire.getAttribute('data-lit') === 'true')
                ? []
                : [id]
            }
          )
        })

      expect(mismatches).toEqual([])
    }
  }
})

test('phone step controls stay in reach as the explanation wraps', async ({
  page
}, testInfo) => {
  await page.goto(route)
  const advance = page.locator('.ci-step')

  const bounds = () =>
    advance.evaluate((node) => {
      const { top, bottom, left, right } = node.getBoundingClientRect()

      return [top, bottom, left, right]
    })

  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [680, 844]
  ]) {
    await page.setViewportSize({ width, height })
    for (const [label, order] of scenarios) {
      await page.getByRole('button', { name: label, exact: true }).click()
      await advance.evaluate((button) =>
        button.scrollIntoView({ block: 'end', behavior: 'instant' })
      )
      const start = await bounds()

      expect(start[1]).toBeLessThanOrEqual(height + 1)
      for (const phase of [...order.split(' '), 'overview']) {
        await advance.click()
        expect(await bounds(), label + ' ' + phase + ' at ' + width).toEqual(
          start
        )
      }
    }

    if (width === 320 || width === 390) {
      await page.locator('.ci-console').screenshot({
        path: testInfo.outputPath('controls-' + width + '.png'),
        animations: 'disabled'
      })
    }
  }
})

test('check details follow the current step in both directions', async ({
  page
}) => {
  await page.goto(route)
  const details = page.locator('.ci-counts')
  const rows = details.locator('li span')
  const advance = page.locator('.ci-step')

  await details.locator('summary').click()
  for (const [label, order, , reused] of scenarios) {
    await page.getByRole('button', { name: label, exact: true }).click()
    const path = order.split(' ')

    for (const step of path) {
      await advance.click()
      if (step === 'plan' || step === 'proof') {
        const match = reused ? 'Matched' : 'Queued'
        const status = step === 'plan' ? 'Required' : match

        await expect(rows).toHaveText(Array(6).fill(status))
        await expect(details).not.toContainText('fresh checks')
        await expect(details).not.toContainText('reused results')
      } else if (reused) {
        await expect(rows).toHaveText(Array(6).fill('Reused'))
      } else {
        const audits =
          label === 'Cold start'
            ? ['895 members checked', '736 members checked']
            : ['1 member checked', '1 member checked']

        await expect(rows).toHaveText([...Array(4).fill('Executed'), ...audits])
      }

      if (step !== 'verify') {
        await expect(details).not.toContainText('No successful receipt')
        await expect(page.locator('[data-station=verify]')).toContainText(
          'Pending'
        )
      }
    }

    for (let i = 1; i < path.length; i++) {
      await page.getByRole('button', { name: 'Back', exact: true }).click()
      await expect(details).not.toContainText('No successful receipt')
    }

    await expect(rows).toHaveText(Array(6).fill('Required'))
  }
})

test('only the current handoff moves continuously and reduced motion keeps it highlighted', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(route)
  const map = page.locator('.ci-map')
  const advance = page.locator('.ci-step')

  const moving = () =>
    map
      .locator('.ci-wires path')
      .evaluateAll((paths) =>
        paths
          .filter((path) => getComputedStyle(path).animationName !== 'none')
          .map((path) => [
            path.getAttribute('class'),
            getComputedStyle(path).animationIterationCount
          ])
      )

  for (const [label, order, , , groups] of scenarios) {
    await page.getByRole('button', { name: label, exact: true }).click()
    expect(await moving()).toEqual([])
    for (const phase of order.split(' ')) {
      await advance.click()
      const line = {
        plan: 'local',
        proof: 'read',
        pool: 'run',
        verify: groups ? 'report' : 'bypass'
      }[phase]

      expect(await moving()).toEqual([['ci-' + line, 'infinite']])
      const wire = map.locator('.ci-wires .ci-' + line)

      await expect(wire).toHaveAttribute('data-lit', 'true')
      const offsets = await wire.evaluate((node) => {
        const [animation] = node.getAnimations()
        const cycle = Number(animation.effect?.getTiming().duration)

        return [2, 2.125].map((turn) => {
          animation.currentTime = turn * cycle

          return getComputedStyle(node).strokeDashoffset
        })
      })

      expect(offsets[0]).not.toBe(offsets[1])
    }

    await advance.click()
    expect(await moving()).toEqual([])
  }

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Push again' }).click()
  await advance.click()
  for (const line of ['read', 'bypass']) {
    await advance.click()
    expect(await moving()).toEqual([])
    const current = map.locator('.ci-wires .ci-' + line)

    await expect(current).toHaveAttribute('data-current', 'true')
    await expect(current).toHaveCSS('opacity', '1')
    await expect(current).toHaveCSS('stroke-width', '3px')
  }
})

test('every station opens at the start with its own title at initial focus', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 640 })
  await page.goto(route)
  const modal = page.getByRole('dialog')

  const focusedTitles = await page.evaluateHandle(() => {
    const titles: string[] = []
    const dialog = document.querySelector('.ci-detail')

    dialog?.addEventListener('focusin', () => {
      titles.push(dialog.querySelector('h2')?.textContent ?? '')
    })

    return titles
  })

  for (const id of ['desk', 'plan', 'plan', 'proof']) {
    const trigger = page.locator('[data-station=' + id + ']')

    await trigger.click()
    await expect(modal).toBeVisible()
    expect(await modal.evaluate((node) => node.scrollTop)).toBe(0)
    expect(await focusedTitles.evaluate((titles) => titles.shift())).toBe(
      await modal.locator('h2').textContent()
    )
    const offset = await modal.evaluate((node) => {
      node.scrollTop = node.scrollHeight

      return node.scrollTop
    })

    expect(offset).toBeGreaterThan(0)
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  }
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

test('the 16px station close mark has four equal insets in a 24px target', async ({
  page
}, testInfo) => {
  await page.goto(route)
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    const station = page.locator('[data-station=plan]')
    const close = page.getByRole('button', { name: 'Close station' })

    await station.focus()
    await page.keyboard.press('Enter')
    await expect(close).toBeFocused()
    await expect(close).toHaveCSS('outline-style', 'none')
    await close.hover()
    const geometry = await close.evaluate((button) => {
      const box = button.getBoundingClientRect()
      const mark = button.querySelector('path')?.getBoundingClientRect()

      return {
        left: box.left,
        bottom: box.bottom,
        target: [box.width, box.height],
        ink: mark && [mark.width, mark.height],
        insets: mark && [
          mark.left - box.left,
          box.right - mark.right,
          mark.top - box.top,
          box.bottom - mark.bottom
        ]
      }
    })

    await page.locator('.ci-detail header').screenshot({
      path: testInfo.outputPath('station-header-' + width + '.png')
    })
    expect(geometry.target).toEqual([24, 24])
    expect(geometry.ink).toEqual([16, 16])
    expect(geometry.insets).toEqual([4, 4, 4, 4])
    await expect(close).toHaveCSS('outline-style', 'none')
    await page.mouse.click(geometry.left - 2, geometry.bottom - 3)
    await expect(close).toBeVisible()
    await page.mouse.click(geometry.left + 3, geometry.bottom - 3)
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(station).toHaveCSS('outline-style', 'none')
  }
})

test('station backdrop dismisses without treating padding or text selection as outside clicks', async ({
  page
}) => {
  await page.goto(route)
  const trigger = page.locator('[data-station=plan]')
  const dialog = page.getByRole('dialog')

  await trigger.click()
  await dialog.click({ position: { x: 5, y: 120 } })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('heading', { name: 'Admit' }).hover()
  await page.mouse.down()
  await page.mouse.move(2, 2, { steps: 4 })
  await page.mouse.up()
  await expect(dialog).toBeVisible()
  await page.mouse.click(2, 2)
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('station dismissal restores the same focus appearance and keeps keyboard navigation', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await page.locator('.ci-step').click()
  const trigger = page.locator('[data-station=pool]')
  const dialog = page.getByRole('dialog')

  const appearance = () =>
    trigger.evaluate((button) => {
      const label = button.querySelector('.ci-station-label')
      const art = button.querySelector('.ci-art')

      if (!label || !art) {
        throw new Error('Missing station label or artwork')
      }

      return {
        outline: getComputedStyle(button).outlineStyle,
        label: getComputedStyle(label).textDecorationLine,
        art: getComputedStyle(art).opacity
      }
    })

  await trigger.click()
  await dialog.getByRole('button', { name: 'Close station' }).click()
  await page.mouse.move(2, 2)
  await expect(trigger).toBeFocused()
  const closed = await appearance()

  expect(closed.outline).toBe('none')
  for (const action of ['Escape', 'backdrop']) {
    await trigger.click()
    await expect(dialog).toBeVisible()
    await page.mouse.move(2, 2)
    if (action === 'Escape') {
      await page.keyboard.press('Escape')
    } else {
      await page.mouse.click(2, 2)
    }

    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
    expect(await appearance()).toEqual(closed)
    await expect(page.locator('.ci-map')).toHaveAttribute('data-active', 'plan')
  }

  await page.keyboard.press('Tab')
  const next = page.locator('[data-station=verify]')

  await expect(next).toBeFocused()
  await expect(next.locator('.ci-station-label')).toHaveCSS(
    'text-decoration-line',
    'underline'
  )
})

test('each station stays legible and usable at phone, tablet and desktop widths', async ({
  page
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await page.getByRole('button', { name: 'Push again', exact: true }).click()
  for (const width of [390, 320, 440, 680, 681, 768, 875, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    if (width === 390 || width === 1440) {
      await page.locator('.ci-map').screenshot({
        path: testInfo.outputPath('board-' + width + '.png'),
        animations: 'disabled'
      })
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

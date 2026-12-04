import { expect, test } from '@playwright/test'

const installGuideUrl =
  'https://github.com/karote00/asyra/blob/main/plugins/asyra-skill/README.md'

for (const width of [320, 820, 1440]) {
  test(`Skill entry shares the starting point section without repeating the homepage story at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const startingPoint = page.getByRole('region', {
      name: 'Choose your starting point.'
    })
    const section = startingPoint.getByRole('region', { name: 'Asyra Skill' })

    await section.scrollIntoViewIfNeeded()
    await expect(section).toContainText('Asyra Skill')
    await expect(section).toContainText('your existing AI coding agent')
    const products = await page.locator('#built-with-asyra').boundingBox()
    const entry = await section.boundingBox()
    const starters = await startingPoint.boundingBox()

    if (!products || !entry || !starters) {
      throw new Error('Homepage entry sections are missing')
    }

    expect(starters.y).toBeGreaterThanOrEqual(products.y + products.height - 1)
    expect(entry.y).toBeGreaterThan(starters.y)
    expect(entry.y + entry.height).toBeLessThan(starters.y + starters.height)
    await expect(
      page.getByRole('heading', { name: 'Focus on your features.' })
    ).toHaveCount(0)
    await expect(page.locator('#extend')).toContainText(
      'Your proof of concept is already product code.'
    )

    const install = section.getByRole('link', { name: 'Get Asyra Skill' })

    await expect(install).toHaveAttribute('href', installGuideUrl)
    await expect(install).toHaveAttribute('target', '_blank')
    await expect(install).toHaveAttribute('rel', 'noopener noreferrer')
    const contrast = await install.evaluate((element) => {
      const style = getComputedStyle(element)

      const luminance = (color: string) => {
        const channels = color.match(/[\d.]+/g)

        if (!channels || channels.length < 3) {
          throw new Error(`Expected an RGB color: ${color}`)
        }

        const values = channels.slice(0, 3).map(Number)
        const linear = values.map((channel) => {
          const value = channel / 255

          return value <= 0.04045
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4
        })

        return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
      }

      const foreground = luminance(style.color)
      const background = luminance(style.backgroundColor)

      return (
        (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05)
      )
    })

    expect(contrast).toBeGreaterThanOrEqual(4.5)
    await page.keyboard.press('Tab')
    await install.focus()
    const focusStyle = await install.evaluate((element) => ({
      visible: element.matches(':focus-visible'),
      color: getComputedStyle(element).outlineColor,
      width: parseFloat(getComputedStyle(element).outlineWidth)
    }))

    expect(focusStyle.visible).toBe(true)
    expect(focusStyle.width).toBeGreaterThanOrEqual(2)
    expect(focusStyle.color).not.toBe(
      await section.evaluate(
        (element) => getComputedStyle(element).backgroundColor
      )
    )
    for (const link of await section.getByRole('link').all()) {
      const box = await link.boundingBox()

      if (!box) {
        throw new Error('Developer entry link is missing')
      }

      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }

    await section.getByRole('link', { name: 'Build with AI guide' }).click()
    await expect(page).toHaveURL(/\/docs\/start\/install-skill$/)
    await expect(
      page.getByRole('heading', {
        name: 'Install Asyra Skill in your product',
        exact: true
      })
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Asyra Skill installation guide' })
    ).toHaveAttribute('href', installGuideUrl)
    await expect(
      page.getByRole('heading', {
        name: 'Install and update in your product',
        exact: true
      })
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: '0.1.22 release archives and checksums' })
    ).toHaveAttribute(
      'href',
      'https://github.com/karote00/asyra/releases/tag/asyra-skill-v0.1.22'
    )
    for (const command of [
      'npx openskills@1.5.0 update asyra-skill',
      'npx openskills@1.5.0 sync --yes'
    ]) {
      await expect(
        page.locator('pre').filter({ hasText: command }).first()
      ).toBeAttached()
    }
  })
}

test('the Skill quickstart links to separate implementation and assessment guides', async ({
  page
}) => {
  await page.goto('/docs/start/install-skill')
  await page
    .getByRole('link', {
      name: 'Extend your app with an AI coding agent',
      exact: true
    })
    .click()
  await expect(
    page.getByRole('heading', {
      name: 'Describe the product outcome',
      exact: true
    })
  ).toBeVisible()
  await page.goBack()
  await page
    .getByRole('link', { name: 'Assess an existing product', exact: true })
    .click()
  await expect(
    page.getByRole('heading', {
      name: 'Find capabilities from a product problem',
      exact: true
    })
  ).toBeVisible()
})

test('primary Start building CTAs route to Start with Asyra Design', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const startBuildingCtas = page.getByRole('link', {
    name: /Start building/
  })

  await expect(startBuildingCtas).toHaveCount(2)
  for (let index = 0; index < 2; index += 1) {
    const cta = startBuildingCtas.nth(index)

    await expect(cta).toHaveAttribute('href', '/docs#start-with-asyra-design')
    await cta.evaluate((anchor: HTMLAnchorElement) =>
      anchor.scrollIntoView({ behavior: 'instant', block: 'center' })
    )
    await expect(cta).toBeInViewport()
    await cta.click()
    await expect(page).toHaveURL(/\/docs#start-with-asyra-design$/)
    await expect(
      page.getByRole('heading', { name: 'Start with Asyra Design' })
    ).toBeVisible()
    await expect(
      page
        .locator('pre')
        .filter({ hasText: 'npm install @asyra/design' })
        .first()
    ).toBeVisible()
    if (index === 0) {
      await page.goto('/')
    }
  }
})

for (const width of [1440, 390]) {
  test(`Framework resources form a separate full-width navigation below all three entry points at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/#start-building')
    const start = page.getByRole('region', {
      name: 'Choose your starting point.'
    })
    const resources = start.getByRole('navigation', {
      name: 'Framework resources'
    })

    await expect(
      resources.getByRole('heading', { name: 'Framework resources' })
    ).toBeVisible()
    for (const name of [
      'Generic Starter source',
      'Framework composition guide',
      'Runtime Atlas'
    ]) {
      await expect(resources.getByRole('link', { name })).toBeVisible()
    }

    const heading = await start.getByRole('heading', { level: 2 }).boundingBox()
    const band = await resources.boundingBox()
    const links = await Promise.all(
      ['Embed a board', 'Get Asyra Skill', 'Create a design app'].map((name) =>
        start.getByRole('link', { name }).boundingBox()
      )
    )

    if (!heading || !band || links.some((link) => !link)) {
      throw new Error('Missing onboarding layout')
    }

    expect(Math.abs(band.x - heading.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(band.width - heading.width)).toBeLessThanOrEqual(1)
    for (const link of links) {
      if (link) {
        expect(band.y - (link.y + link.height)).toBeGreaterThanOrEqual(24)
      }
    }
  })
}

for (const width of [1440, 390]) {
  test(`entry cards route to maintained guidance at ${width}px`, async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const section = page.locator('#start-building')

    await expect(
      section.getByRole('heading', { name: 'Design SDK' })
    ).toBeVisible()
    await expect(
      section.getByRole('heading', { name: 'Asyra Skill' })
    ).toBeVisible()
    await expect(
      section.getByRole('heading', { name: 'Design App CLI' })
    ).toBeVisible()
    const sdk = section.getByRole('link', { name: 'Embed a board' })

    await expect(sdk).toHaveAttribute('href', '/docs#embed-the-design-sdk')
    await expect(
      section.getByRole('link', { name: 'Create a design app' })
    ).toHaveAttribute('href', '/docs/start/create-design-app')
    await section.screenshot({
      path: testInfo.outputPath(`entry-${width}.png`)
    })
    await section
      .getByRole('link', { name: 'compare CLI, SDK and React options' })
      .click()
    await expect(page).toHaveURL(/\/docs#choose-an-integration$/)
    await expect(page.locator('#choose-an-integration')).toBeVisible()
    const components = page.getByRole('link', {
      name: 'SDK Components',
      exact: true
    })

    await expect(components).toHaveAttribute(
      'href',
      'https://github.com/karote00/asyra/blob/main/sdk/sdk-components/README.md'
    )
    await expect(components).toHaveAttribute('target', '_blank')
    await page.goBack()
    await section.getByRole('link', { name: 'Try the whiteboard' }).click()
    await expect(page).toHaveURL(/\/docs#embed-the-whiteboard-sdk$/)
    await expect(
      page
        .locator('pre')
        .filter({ hasText: 'asyra-whiteboard-0.1.0.tgz' })
        .first()
    ).toBeVisible()
    const routingGuide = page.getByRole('link', {
      name: 'routing fields and reset command'
    })

    await expect(routingGuide).toHaveAttribute(
      'href',
      'https://github.com/karote00/asyra/blob/main/sdk/whiteboard/README.md#connection-routing'
    )
    await expect(routingGuide).toHaveAttribute('target', '_blank')
    await page.goBack()
    await sdk.click()
    await expect(
      page.locator('pre').filter({ hasText: 'storageKey="my-board"' }).first()
    ).toBeVisible()
    await page.goBack()
    await section.getByRole('link', { name: 'Create a design app' }).click()
    await expect(
      page
        .locator('pre')
        .filter({ hasText: 'npx create-asyra-design-app@0.6.0' })
        .first()
    ).toBeVisible()
    await page.goBack()
    await section.getByRole('link', { name: 'Generic Starter source' }).click()
    await expect(page).toHaveURL(/\/docs#generic-starter-source$/)
    await expect(
      page.getByRole('heading', { name: 'Generic Starter source' })
    ).toBeVisible()
    await expect(
      page.getByText('npx create-asyra-app@0.1.0 my-app --package-manager=npm')
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'create-asyra-app package' })
    ).toHaveAttribute('target', '_blank')
    await expect(
      page.getByRole('link', { name: 'create-asyra-app package' })
    ).toHaveAttribute('rel', 'noopener noreferrer')
    await page.screenshot({
      path: testInfo.outputPath('published-starter-docs.png'),
      fullPage: false
    })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    ).toBe(true)
  })
}

test('entry routes and status remain present with reduced motion and no JavaScript', async ({
  browser
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 900 }
  })
  const page = await context.newPage()

  await page.goto('/')
  const developerEntry = page.locator('#build-with-ai')

  await expect(developerEntry).toContainText('Asyra Skill')
  await developerEntry
    .getByRole('link', { name: 'Build with AI guide' })
    .click()
  await expect(page).toHaveURL(/\/docs\/start\/install-skill$/)
  await page.goto('/')
  await expect(page.locator('#start-building')).toContainText('Generic Starter')
  await expect(page.locator('#start-building')).toContainText('Design SDK')
  await page
    .locator('#start-building')
    .getByRole('link', { name: 'Generic Starter source' })
    .click()
  await expect(page).toHaveURL(/\/docs#generic-starter-source$/)
  await expect(
    page.getByRole('heading', { name: 'Generic Starter source' })
  ).toBeVisible()
  await expect(
    page.getByText('npx create-asyra-app@0.1.0 my-app --package-manager=npm')
  ).toBeVisible()
  await context.close()
})

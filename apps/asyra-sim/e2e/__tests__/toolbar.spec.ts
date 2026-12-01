import { expect, test } from '@playwright/test'
import { seekWaferExposure } from '../wafer-playback'

for (const colorScheme of ['light', 'dark'] as const) {
  test(`toolbar actions use labeled 24px icons without a development badge in ${colorScheme} mode`, async ({
    page
  }, info) => {
    await page.emulateMedia({ colorScheme })
    await page.goto('/?example=robot')
    await expect(page.getByRole('status')).toHaveText('Local runtime ready')
    for (const width of [1440, 960, 600]) {
      await page.setViewportSize({ width, height: 960 })
      const modelToggle = page.locator('button[aria-label="Model"]')

      if (width > 1100) {
        await expect(modelToggle).toBeHidden()
      } else {
        await expect(modelToggle).toBeVisible()
      }

      const buttons = page.locator('.topbar button, .commandbar button')

      await expect(buttons).toHaveCount(8)
      for (const button of await buttons.all()) {
        await expect(button).toHaveAttribute('aria-label', /\S/)
        await expect(button).toHaveAttribute('title', /\S/)
        expect((await button.textContent())?.trim()).toBe('')
        await expect(button.locator('svg')).toHaveCount(1)
        await expect(button.locator('svg')).toHaveAttribute(
          'aria-hidden',
          'true'
        )
        if (!(await button.isVisible())) {
          continue
        }

        const bounds = await button.evaluate((node) => {
          const svg = node.querySelector('svg')

          if (!svg) {
            throw new Error('Toolbar action is missing its icon')
          }

          const icon = svg.getBoundingClientRect()
          const target = node.getBoundingClientRect()

          return {
            icon: { width: icon.width, height: icon.height },
            target: { width: target.width, height: target.height },
            fits: target.left >= 0 && target.right <= innerWidth
          }
        })

        expect(bounds).toEqual({
          icon: { width: 24, height: 24 },
          target: { width: 36, height: 36 },
          fits: true
        })
      }

      await expect(page.locator('.topbar')).not.toContainText('DEVELOPMENT')
      await page.screenshot({ path: info.outputPath(`toolbar-${width}.png`) })
      await page.locator('.topbar').screenshot({
        path: info.outputPath(`topbar-${width}.png`)
      })
      await page.locator('.commandbar').screenshot({
        path: info.outputPath(`commandbar-${width}.png`)
      })
    }

    await info.attach('toolbar-review', {
      contentType: 'application/json',
      body: JSON.stringify({
        url: page.url(),
        widths: [1440, 960, 600],
        height: 960,
        dpr: 1,
        colorScheme,
        runtime: 'normal Core/Render/CUSTOM synthetic workcell',
        camera: 'default',
        selection: null,
        overlays: 'default grid; no wireframe; object inspector'
      })
    })
  })
}

test('icon actions preserve accessible focus, inspector selection and local project controls', async ({
  page
}) => {
  await page.goto('/?example=robot')
  await expect(page.getByRole('status')).toHaveText('Local runtime ready')
  const history = await page.getByTestId('history-depth').textContent()
  const projects = page.getByRole('button', { name: 'Projects', exact: true })

  await projects.focus()
  await expect(projects).toBeFocused()
  await expect(projects).toHaveCSS('outline-style', 'solid')
  await projects.click()
  const dialog = page.getByRole('dialog', { name: 'Local projects' })

  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Save project', exact: true })
  ).toHaveCount(0)
  await expect(
    dialog.getByRole('button', { name: 'Copy project', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Close projects' }).click()
  await expect(projects).toHaveAttribute('aria-expanded', 'false')
  await expect(
    page.getByRole('button', { name: 'Save', exact: true })
  ).toHaveCount(0)

  const experiments = page.getByRole('button', {
    name: 'Experiments',
    exact: true
  })

  await experiments.click()
  await expect(experiments).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Object', exact: true }).click()
  await expect(experiments).toHaveAttribute('aria-pressed', 'false')
  await page.setViewportSize({ width: 600, height: 960 })
  const model = page.getByRole('button', { name: 'Model', exact: true })

  await model.click()
  await expect(model).toHaveAttribute('aria-expanded', 'true')
  await model.click()
  await expect(model).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByTestId('history-depth')).toHaveText(history ?? '')
})

test('W08 shares the workcell appearance and theme preference across all examples', async ({
  page
}, info) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/?example=robot')
  const header = page.getByRole('banner')
  const mark = header.locator('.brand-mark')

  const color = (element: typeof mark) =>
    element.evaluate((el) => getComputedStyle(el).backgroundColor)

  const brand = await mark.innerText()
  const dark = await color(header)
  const viewport = await color(
    page.getByRole('region', { name: '3D workcell' })
  )

  await page.getByRole('link', { name: 'Etching case' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(mark).toHaveText(brand)
  expect(await color(header)).toBe(dark)
  const plot = page.getByRole('img', {
    name: 'Three-dimensional material topography'
  })

  await expect(plot).toBeVisible()
  const background = page.getByRole('group', { name: 'Wafer viewport' })

  expect(await color(background)).toBe(viewport)
  await seekWaferExposure(page, 0.5, 160)
  const face = page.getByTestId('oxide-interface')
  const geometry = await face.getAttribute('d')

  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  expect(await color(header)).not.toBe(dark)
  await expect(face).toHaveAttribute('d', geometry ?? '')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Play etch' })).toBeInViewport()
  await expect(
    header.getByRole('button', { name: 'Switch to dark mode' })
  ).toBeInViewport()
  await page.screenshot({ path: info.outputPath('wafer-workbench-phone.png') })
  await page.goto('/?example=etching')
  await expect(mark).toHaveText(brand)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(
    await color(
      page.getByRole('img', { name: 'Material section and stored interfaces' })
    )
  ).toBe(viewport)
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.getByRole('link', { name: 'Robot arm example' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await color(header)).toBe(dark)
})

test('ultrawide section and robot workspaces keep tools at usable widths', async ({
  page
}) => {
  await page.setViewportSize({ width: 2560, height: 1080 })
  await page.goto('/?example=etching')
  await page.getByRole('button', { name: 'Run etching' }).click()
  const slice = page.getByRole('slider', { name: 'Stored slice' })

  await expect(slice).toBeVisible()
  expect(await slice.evaluate((el) => el.clientWidth)).toBeLessThanOrEqual(520)
  await slice.fill('0')
  await expect(page.getByLabel('Process time')).toHaveText('0.000 s')
  await page.getByRole('link', { name: 'Robot arm example' }).click()
  const header = page.getByRole('banner')
  const bounds = await header.evaluate((el) =>
    el.getBoundingClientRect().toJSON()
  )

  expect(bounds.width).toBeLessThanOrEqual(1600)
  expect(Math.abs(bounds.x - (2560 - bounds.right))).toBeLessThan(2)
  await expect(
    page.getByRole('region', { name: '3D workcell' })
  ).toBeInViewport()
})

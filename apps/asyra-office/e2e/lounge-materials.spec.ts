import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1400, height: 1100 }, deviceScaleFactor: 2 })
for (const asset of [
  'pillow',
  'round-coffee-table',
  'two-seat-sofa',
  'lounge-armchair'
]) {
  test(`${asset} material microscope`, async ({ page }, info) => {
    test.skip(
      process.env.OFFICE_HARDWARE_REVIEW !== '1',
      'Requires hardware WebGL.'
    )
    const errors: string[] = []

    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/?review=${asset}`)
    await page
      .getByRole('status')
      .filter({ hasText: '3D preview ready' })
      .waitFor()
    const viewport = page.getByLabel('Asset 3D viewport')

    for (const view of [
      'Three-quarter',
      'Front',
      'Right',
      'Back',
      'Top',
      'Bottom'
    ]) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      )
      await viewport.screenshot({
        path: info.outputPath(`${asset}-${view.toLowerCase()}.png`)
      })
    }

    expect(errors).toEqual([])
    await expect(page.getByRole('alert')).toHaveCount(0)
    await info.attach('review-state', {
      body: JSON.stringify({
        url: page.url(),
        viewport: page.viewportSize(),
        deviceScaleFactor: 2,
        asset,
        views: 'Three-quarter, Front, Right, Back, Top, Bottom',
        source:
          'production asset factory and material atlas; canonical geometry tested separately',
        parity: 'visual-only'
      }),
      contentType: 'application/json'
    })
  })
}

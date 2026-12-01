import { test, expect } from '@playwright/test'

for (const width of [1440, 320]) {
  test(`save feedback stays beside the title at ${width}px`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const status = page.getByRole('button', {
      name: 'Save status',
      exact: true
    })
    const title = page.getByRole('textbox', { name: 'Board name' })

    await expect(status).toHaveAttribute('data-save-state', 'saved')
    const before = await title.boundingBox()
    const statusBox = await status.boundingBox()
    const undo = await page
      .getByRole('button', { name: 'Undo', exact: true })
      .boundingBox()

    if (!before || !statusBox || !undo) {
      throw new Error('Missing header controls')
    }

    expect(before.x + before.width).toBeLessThanOrEqual(statusBox.x)
    expect(statusBox.x + statusBox.width).toBeLessThan(undo.x)
    await status.hover()
    await expect(status.getByRole('tooltip')).toHaveText('Saved on this device')
    await page.screenshot({
      path: info.outputPath(`save-tooltip-${width}.png`)
    })
    await status.click()
    const details = page.getByRole('dialog', { name: 'Save details' })

    await expect(details).toContainText('Saved on this device')
    await expect(
      details.getByRole('button', { name: 'Retry saving' })
    ).toHaveCount(0)
    const box = await details.boundingBox()

    if (!box) {
      throw new Error('Missing save details')
    }

    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    await page.screenshot({
      path: info.outputPath(`save-details-${width}.png`)
    })
    await page.keyboard.press('Escape')
    await expect(details).toHaveCount(0)
    await expect(status).toBeFocused()
    await title.fill('Saved workshop')
    await title.press('Enter')
    await expect(status).toHaveAttribute('data-save-state', 'saved')
    expect(await title.boundingBox()).toEqual(before)
    await page.reload()
    await expect(title).toHaveValue('Saved workshop')
    await page.mouse.move(width - 10, 400)
    await page.screenshot({ path: info.outputPath(`save-idle-${width}.png`) })
  })
}

test('failed saves remain visible, retry truthfully and recover without shifting the header', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.addInitScript(() => {
    const original = IDBDatabase.prototype.transaction

    Object.defineProperty(window, 'failDocumentWrites', {
      value: true,
      writable: true
    })
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = original.apply(this, args)

      if (
        args[1] === 'readwrite' &&
        tx.objectStoreNames.contains('publications') &&
        Reflect.get(window, 'failDocumentWrites')
      ) {
        queueMicrotask(() => tx.abort())
      }

      return tx
    }
  })
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const title = page.getByRole('textbox', { name: 'Board name' })
  const status = page.getByRole('button', { name: 'Save status', exact: true })
  const before = await title.boundingBox()

  await title.fill('Recovered workshop')
  await title.press('Enter')
  await expect(status).toHaveAttribute('data-save-state', 'error')
  await expect(page.getByRole('alert')).toHaveText('Save failed')
  const warning = await page.getByRole('alert').boundingBox()
  const icon = await status.locator('svg').boundingBox()

  await info.attach('save-warning-layout', {
    contentType: 'application/json',
    body: JSON.stringify(
      await page.getByRole('alert').evaluate((node) => ({
        width: node.clientWidth,
        font: getComputedStyle(node).font,
        lineHeight: getComputedStyle(node).lineHeight,
        position: getComputedStyle(node).position,
        left: getComputedStyle(node).left,
        right: getComputedStyle(node).right
      }))
    )
  })
  if (!warning || !icon) {
    throw new Error('Missing save warning')
  }

  expect(warning.height).toBeLessThanOrEqual(12)
  expect(icon.y + icon.height).toBeLessThanOrEqual(warning.y)
  expect(await title.boundingBox()).toEqual(before)
  await page.mouse.move(300, 300)
  await page.screenshot({ path: info.outputPath('save-failed-320.png') })
  await status.click()
  const details = page.getByRole('dialog', { name: 'Save details' })

  await expect(details).toContainText('Storage write aborted')
  await details.getByRole('button', { name: 'Retry saving' }).click()
  await expect(status).toHaveAttribute('data-save-state', 'error')
  await expect(
    details.getByRole('button', { name: 'Retry saving' })
  ).toBeEnabled()
  await page.screenshot({ path: info.outputPath('save-retry-320.png') })
  await page.evaluate(() => Reflect.set(window, 'failDocumentWrites', false))
  await details.getByRole('button', { name: 'Retry saving' }).click()
  await expect(status).toHaveAttribute('data-save-state', 'saved')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(details).toContainText('Saved on this device')
  await page.keyboard.press('Escape')
  expect(await title.boundingBox()).toEqual(before)
  await page.reload()
  await expect(title).toHaveValue('Recovered workshop')
  expect(errors).toEqual([])
})

test('slow acknowledgements show activity and respect reduced motion', async ({
  page
}, info) => {
  await page.addInitScript(() => {
    const original = IDBDatabase.prototype.transaction
    const acknowledgements: (() => void)[] = []

    Reflect.set(window, 'acknowledgements', acknowledgements)
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = original.apply(this, args)

      if (
        args[1] === 'readwrite' &&
        tx.objectStoreNames.contains('publications')
      ) {
        Object.defineProperty(tx, 'oncomplete', {
          set(handler) {
            tx.addEventListener('complete', (event) =>
              acknowledgements.push(() => handler.call(tx, event))
            )
          }
        })
      }

      return tx
    }
  })
  await page.goto('/')
  const title = page.getByRole('textbox', { name: 'Board name' })
  const status = page.getByRole('button', { name: 'Save status', exact: true })

  await title.fill('Pending workshop')
  await title.press('Enter')
  await expect(status).toHaveAttribute('data-save-state', 'saving')
  await expect(status).toHaveAttribute('data-save-activity', 'true')
  await status.hover()
  await expect(status.getByRole('tooltip')).toHaveText('Saving changes…')
  await page.screenshot({ path: info.outputPath('save-pending-1440.png') })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(status.locator('svg')).toHaveCSS('animation-name', 'none')
  await page.evaluate(() =>
    Reflect.get(window, 'acknowledgements')
      .splice(0)
      .forEach((ack: () => void) => ack())
  )
  await expect(status).toHaveAttribute('data-save-state', 'saved')
})

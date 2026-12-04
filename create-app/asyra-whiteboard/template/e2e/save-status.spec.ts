import { test, expect } from '@playwright/test'

for (const width of [1440, 320]) {
  test(`automatic saves need no confirmation at ${width}px`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const status = page.getByRole('status', { name: 'Autosave', exact: true })
    const title = page.getByRole('textbox', { name: 'Board name' })

    await expect(status).toHaveAttribute('data-save-state', 'saved')
    await expect(status).toHaveText('Saved automatically on this device')
    await expect(
      page.getByRole('button', { name: 'Save status', exact: true })
    ).toHaveCount(0)
    await title.fill('Saved workshop')
    await title.press('Enter')
    await expect(status).toHaveAttribute('data-save-state', 'saved')
    await page.reload()
    await expect(title).toHaveValue('Saved workshop')
    await expect(
      page.getByRole('button', { name: 'Save status', exact: true })
    ).toHaveCount(0)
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
  const status = page.getByRole('status', { name: 'Autosave', exact: true })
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
  expect((await title.boundingBox())?.x).toBe(before?.x)
  await page.mouse.move(300, 300)
  await page.screenshot({ path: info.outputPath('save-failed-320.png') })
  await status.getByRole('button', { name: 'Save status', exact: true }).click()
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
  await expect(details).toContainText('Saved automatically on this device')
  await info.attach('recovered-dialog-focus', {
    contentType: 'application/json',
    body: JSON.stringify(
      await page.evaluate(() => ({
        activeTag: document.activeElement?.tagName,
        activeLabel: document.activeElement?.getAttribute('aria-label'),
        modalOpen: document.querySelector('dialog')?.open
      }))
    )
  })
  await expect(
    details.getByRole('button', { name: 'Done', exact: true })
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('application', { name: 'Whiteboard canvas' })
  ).toBeFocused()
  await expect(
    page.getByRole('button', { name: 'Save status', exact: true })
  ).toHaveCount(0)
  expect((await title.boundingBox())?.x).toBe(before?.x)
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
  const status = page.getByRole('status', { name: 'Autosave', exact: true })

  await title.fill('Pending workshop')
  await title.press('Enter')
  await expect(status).toHaveAttribute('data-save-state', 'saving')
  await expect(status).toHaveAttribute('data-save-activity', 'true')
  await status.hover()
  await expect(status.getByRole('tooltip')).toHaveText('Saving automatically…')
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

for (const width of [1440, 320]) {
  test(`compact automatic-save header has no trailing empty space at ${width}px`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const title = page.getByRole('textbox', { name: 'Board name' })

    await expect(title).toHaveValue('Workspace 1')

    const dimensions = () =>
      title.evaluate((input: HTMLInputElement) => {
        const box = input.getBoundingClientRect()
        const card = input.parentElement?.parentElement?.getBoundingClientRect()
        const style = getComputedStyle(input)
        const context = document.createElement('canvas').getContext('2d')

        if (!card || !context) {
          throw new Error('Missing header or text measurement context')
        }

        context.font = style.font
        const textRight =
          box.left +
          parseFloat(style.paddingLeft) +
          context.measureText(input.value).width

        return { width: card.width, rightGap: card.right - textRight }
      })

    const initial = await dimensions()

    expect(initial.rightGap).toBeLessThanOrEqual(18)
    expect(initial.rightGap).toBeGreaterThanOrEqual(8)
    await expect(
      page.getByRole('button', { name: 'Save status', exact: true })
    ).toHaveCount(0)
    await title.fill('A')
    await title.press('Enter')
    expect((await dimensions()).width).toBeLessThan(initial.width - 40)
    await title.click()
    const short = await title.boundingBox()

    if (!short) {
      throw new Error('Missing editable title')
    }

    expect(short.width).toBeGreaterThanOrEqual(120)

    await title.fill(
      'A long name that remains inside the available header while editing'
    )
    expect(await title.boundingBox()).toEqual(short)
    await title.press('Enter')
    const titleBox = await title.boundingBox()
    const undo = await page
      .getByRole('button', { name: 'Undo', exact: true })
      .boundingBox()

    if (!titleBox || !undo) {
      throw new Error('Missing title or Undo control')
    }

    expect(titleBox.y + titleBox.height).toBeLessThan(undo.y)
    if (width < 768) {
      const properties = await page
        .getByRole('button', { name: 'Object properties', exact: true })
        .boundingBox()

      if (!properties) {
        throw new Error('Missing properties toggle')
      }

      expect(titleBox.x + titleBox.width).toBeLessThan(properties.x)
    }

    await title.fill('Workspace 1')
    await title.press('Enter')
    await page.screenshot({
      path: info.outputPath(`compact-title-${width}.png`)
    })
  })
}

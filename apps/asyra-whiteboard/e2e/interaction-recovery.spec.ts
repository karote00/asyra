import { expect, test, type Page } from '@playwright/test'

async function shape(page: Page, tool: string, x: number, y: number) {
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 180, y + 120, { steps: 4 })
  await page.mouse.up()
}

for (const method of ['marquee', 'shift-click', 'select-all']) {
  test(`${method} narrows on click and reserves its double click for selection`, async ({
    page
  }, info) => {
    await page.goto('/')
    await shape(page, 'Rectangle', 250, 250)
    await shape(page, 'Ellipse', 600, 350)
    await page.mouse.click(950, 650)
    if (method === 'marquee') {
      await page.mouse.move(200, 200)
      await page.mouse.down()
      await page.mouse.move(830, 520)
      await page.mouse.up()
    } else if (method === 'shift-click') {
      await page.mouse.click(340, 310)
      await page.keyboard.down('Shift')
      await page.mouse.click(690, 410)
      await page.keyboard.up('Shift')
    } else {
      await page.getByRole('application').focus()
      await page.keyboard.press('ControlOrMeta+a')
    }

    await expect(
      page.getByRole('button', { name: 'Group selection', exact: true })
    ).toBeVisible()
    await page.mouse.dblclick(340, 310)
    await expect(page.getByLabel('X', { exact: true })).toHaveValue('250')
    await expect(
      page.getByRole('textbox', { name: 'Edit text', exact: true })
    ).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('narrowed-selection.png') })
    await page.mouse.dblclick(340, 310)
    await expect(
      page.getByRole('textbox', { name: 'Edit text', exact: true })
    ).toBeVisible()
    await page
      .getByRole('textbox', { name: 'Edit text', exact: true })
      .press('Escape')
    await page.getByRole('application').focus()
    await page.keyboard.press('ControlOrMeta+a')
    await page.mouse.click(690, 410)
    await expect(page.getByLabel('X', { exact: true })).toHaveValue('600')
    await expect(
      page.getByRole('textbox', { name: 'Edit text', exact: true })
    ).toHaveCount(0)
  })
}

test('returns from an intercepted screenshot chord and window switch without latched keys', async ({
  page
}) => {
  await page.goto('/')
  const canvas = page.getByRole('application')

  await canvas.focus()
  for (const recovery of ['next-event', 'blur-focus', 'focus', 'space-blur']) {
    if (recovery === 'space-blur') {
      await canvas.dispatchEvent('keydown', { code: 'Space' })
    }

    await canvas.dispatchEvent('keydown', { code: 'MetaLeft', metaKey: true })
    await canvas.dispatchEvent('keydown', {
      code: 'ShiftLeft',
      metaKey: true,
      shiftKey: true
    })
    await canvas.dispatchEvent('keydown', {
      code: 'Digit4',
      metaKey: true,
      shiftKey: true
    })
    if (recovery !== 'next-event') {
      await page.evaluate((mode) => {
        if (mode === 'blur-focus' || mode === 'space-blur') {
          window.dispatchEvent(new Event('blur'))
        }

        window.dispatchEvent(new Event('focus'))
      }, recovery)
    }

    await page.keyboard.press('r')
    await expect(
      page.getByRole('button', { name: 'Rectangle', exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('v')
    await expect(
      page.getByRole('button', { name: 'Select', exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
  }

  await shape(page, 'Rectangle', 250, 250)
  await shape(page, 'Ellipse', 600, 350)
  await canvas.dispatchEvent('keydown', { code: 'ShiftLeft', shiftKey: true })
  await page.mouse.click(340, 310)
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('250')
  await page.mouse.click(950, 650)
  await expect(
    page.getByText('Nothing selected', { exact: true })
  ).toBeVisible()
})

test('detached arrow endpoints remain routed while crossing obstacle clearance', async ({
  page
}, info) => {
  await page.goto('/')
  await shape(page, 'Rectangle', 200, 260)
  await shape(page, 'Ellipse', 650, 380)
  await page.mouse.click(290, 320)
  await page
    .getByRole('button', { name: 'Connect from right', exact: true })
    .hover()
  await page.mouse.down()
  await page.mouse.move(740, 380, { steps: 6 })
  await page.mouse.up()
  await page
    .getByRole('button', { name: 'Move arrow start', exact: true })
    .hover()
  await page.mouse.down()
  for (const gap of [8, 14, 30, 8]) {
    await page.mouse.move(380 + gap, 320, { steps: 4 })
    await expect(
      page.getByText('Connection blocked', { exact: false })
    ).toHaveCount(0)
  }

  await page.screenshot({
    path: info.outputPath('detached-arrow-preview.png'),
    clip: { x: 170, y: 230, width: 700, height: 310 }
  })
  await page.mouse.up()
  await expect(
    page.getByRole('button', { name: 'Move arrow start', exact: true })
  ).toBeVisible()
  await page.screenshot({
    path: info.outputPath('detached-arrow-settled.png'),
    clip: { x: 170, y: 230, width: 700, height: 310 }
  })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(
    page.getByText('Connection blocked', { exact: false })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(
    page.getByText('Connection blocked', { exact: false })
  ).toHaveCount(0)
})

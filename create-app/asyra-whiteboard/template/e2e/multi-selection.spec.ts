import { expect, test, type Page } from '@playwright/test'
import { selectionPaint } from './selection-paint'

async function expectRange(page: Page, x: number, y: number, scale = 1) {
  await expect
    .poll(async () => {
      const boxes = await selectionPaint(page)
      const box = boxes[0]

      return (
        boxes.length === 1 &&
        box !== undefined &&
        Math.abs(box.x - x) <= 2 &&
        Math.abs(box.y - y) <= 2 &&
        Math.abs(box.width - 420 * scale) <= 2 &&
        Math.abs(box.height - 200 * scale) <= 2
      )
    })
    .toBe(true)
}

for (const ratio of [1, 2]) {
  test.describe(`multi-selection feedback at DPR ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio })
    for (const method of ['marquee', 'shift-click', 'select-all']) {
      test(`${method} remains obvious after release and camera changes`, async ({
        page
      }, info) => {
        await page.goto('/')
        for (const [tool, x, y] of [
          ['Rectangle', 250, 250],
          ['Ellipse', 550, 350]
        ] as const) {
          await page.getByRole('button', { name: tool, exact: true }).click()
          await page.mouse.move(x, y)
          await page.mouse.down()
          await page.mouse.move(x + 120, y + 100)
          await page.mouse.up()
        }

        await page.mouse.click(900, 650)
        const canvas = page.getByRole('application')

        if (method === 'marquee') {
          await page.mouse.move(200, 200)
          await page.mouse.down()
          await page.mouse.move(720, 500, { steps: 3 })
          await page.mouse.up()
        } else if (method === 'shift-click') {
          await page.mouse.click(310, 300)
          await page.keyboard.down('Shift')
          await page.mouse.click(610, 400)
          await page.keyboard.up('Shift')
        } else {
          await canvas.focus()
          await page.keyboard.press('ControlOrMeta+a')
        }

        await expect(
          page.getByRole('button', { name: 'Group selection', exact: true })
        ).toBeVisible()
        await expectRange(page, 250, 250)
        await expect(page.locator('[data-selection-outline]')).toHaveCount(0)
        await page.screenshot({ path: info.outputPath('selected.png') })
        await canvas.dispatchEvent('wheel', {
          bubbles: true,
          cancelable: true,
          ctrlKey: true,
          clientX: 0,
          clientY: 0,
          deltaY: -100 * Math.log(1.5)
        })
        await expectRange(page, 375, 375, 1.5)
        await page.mouse.move(900, 650)
        await page.mouse.down({ button: 'middle' })
        await page.mouse.move(940, 670)
        await page.mouse.up({ button: 'middle' })
        await expectRange(page, 415, 395, 1.5)
        await page.screenshot({ path: info.outputPath('selected-camera.png') })
        await page.mouse.click(100, 600)
        await expect
          .poll(async () => (await selectionPaint(page)).length)
          .toBe(0)
        if (method === 'select-all') {
          await expect(
            page.getByRole('status', { name: 'Autosave' })
          ).toHaveAttribute('data-save-state', 'saved')
          await page.goto(page.url() + '&readonly=1')
          await page.getByRole('application').focus()
          await page.keyboard.press('ControlOrMeta+a')
          await expectRange(page, 250, 250)
        }
      })
    }
  })
}

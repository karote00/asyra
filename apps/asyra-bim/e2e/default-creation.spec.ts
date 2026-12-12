import { test, expect } from '@playwright/test'

for (const document of ['empty', 'taipei', 'front', 'right']) {
  for (const tool of ['box', 'cylinder']) {
    for (const drag of [false, true]) {
      test(`default creation ${document} ${tool} ${drag ? 'drag' : 'click'} needs no setup`, async ({
        page
      }, info) => {
        const errors: string[] = []

        page.on('pageerror', (error) => errors.push(error.message))
        await page.goto('/')
        await expect(page.locator('#status')).toContainText('Ready')
        if (document === 'taipei') {
          await page.click('#taipei')
          await expect(page.locator('#status')).toContainText(
            'public-source reconstruction'
          )
        }

        if (document === 'front' || document === 'right') {
          await page.keyboard.press(document === 'front' ? '1' : '3')
        }

        const before = await page.evaluate(() => ({
          count: window.modelStudio.model.rows.size,
          camera: window.modelStudio.getCamera()
        }))

        await page.click(`#create-${tool}`)
        const box = await page.locator('#viewport').boundingBox()

        if (!box) {
          throw new Error('Missing viewport')
        }

        await page.mouse.move(
          box.x + box.width * 0.15,
          box.y + box.height * 0.25
        )
        await page.mouse.down()
        await expect
          .poll(() => page.evaluate(() => window.modelStudio.model.rows.size))
          .toBe(before.count + 1)
        expect(
          await page.evaluate(() =>
            window.modelStudio.core.getUndoHistoryDepth()
          )
        ).toBe(0)
        if (drag) {
          await page.mouse.move(
            box.x + box.width * 0.38,
            box.y + box.height * 0.45,
            { steps: 8 }
          )
        }

        await page.screenshot({ path: info.outputPath('direct-preview.png') })
        await page.mouse.up()
        await expect(page.locator('#mode-select')).toHaveAttribute(
          'aria-pressed',
          'true'
        )
        expect(
          await page.evaluate(() =>
            window.modelStudio.core.getUndoHistoryDepth()
          )
        ).toBe(1)
        const result = await page.evaluate(() => {
          const r = window.modelStudio
          const id = r.core.getUIProperty<string[]>('model.selected-ids')?.[0]

          return {
            member: id ? r.model.rows.get(id)?.member : null,
            camera: r.getCamera()
          }
        })

        expect(result.camera).toEqual(before.camera)
        expect(result.member?.role).toBe('geometry')
        if (!drag) {
          const defaults: Record<string, Record<string, unknown>> = {
            box: { width: 1, depth: 1, height: 1 },
            cylinder: { radius: 0.5, height: 1 }
          }

          expect(result.member?.geometry).toMatchObject(defaults[tool])
        }

        expect(errors).toEqual([])
        await page.click('#undo')
        await expect
          .poll(() => page.evaluate(() => window.modelStudio.model.rows.size))
          .toBe(before.count)
      })
    }
  }
}

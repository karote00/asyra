import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

test('one page routes tools and Undo to the focused Design or Whiteboard workspace', async () => {
  await withConsumer(
    ['sdk/canvas', 'sdk/design', 'sdk/whiteboard'],
    'mixed-workspaces.js',
    async (page) => {
      await page.evaluate(async () => {
        const [design, board] = await globalThis.ready

        design.drawRectangle({ x: 30, y: 30, width: 80, height: 80 })
        board.create('rectangle')
      })
      assert.equal(page.frames().length, 1)
      const design = page.getByTestId('canvas-host')
      const board = page.getByRole('application', { name: 'Whiteboard canvas' })

      const counts = () =>
        page.evaluate(async () => {
          const [design, board] = await globalThis.ready

          return [design.getLayers().ids.length, board.getIds().length]
        })

      await expect.poll(counts).toEqual([1, 1])
      await design.focus()
      await page.keyboard.press('r')
      await expect(page.getByTestId('tool-rectangle')).toHaveAttribute(
        'aria-pressed',
        'true'
      )
      await expect(
        page
          .getByRole('navigation', { name: 'Drawing tools' })
          .getByRole('button', { name: 'Select', exact: true })
      ).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.down('Shift')
      await board.focus()
      await page.keyboard.up('Shift')
      await page.keyboard.press('Control+z')
      await expect.poll(counts).toEqual([1, 0])
      const input = page.locator('body > input')

      await input.focus()
      await page.keyboard.type('vr')
      await expect(input).toHaveValue('vr')
      await page.keyboard.press('Control+z')
      await expect.poll(counts).toEqual([1, 0])
      await expect(page.getByTestId('tool-rectangle')).toHaveAttribute(
        'aria-pressed',
        'true'
      )
      await page.evaluate(async () => {
        const [, board] = await globalThis.ready

        await board.destroy()
      })
      await design.focus()
      await page.keyboard.press('Control+z')
      await expect
        .poll(() =>
          page.evaluate(
            async () => (await globalThis.ready)[0].getLayers().ids.length
          )
        )
        .toBe(0)
      await page.evaluate(async () => (await globalThis.ready)[0].destroy())
      await expect(page.locator('[data-workspace-host]')).toHaveCount(0)
    }
  )
})

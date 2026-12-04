import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareReactExample } from './readme-example.mjs'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

test('packed Design plays the JavaScript quickstart shipped in its README', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
    '@asyra/design/README.md',
    async (page) => {
      await expect(page.locator('#board canvas')).toHaveCount(1)
      await expect(page.locator('iframe')).toHaveCount(0)
      await expect(page.locator('html')).not.toHaveClass(/dark/)
      assert.equal(
        await page.evaluate(() => globalThis.localStorage.getItem('theme')),
        null
      )
      const frame = page.locator('#board [data-workspace-host]')

      await page.locator('#board').evaluate((host) => {
        host.style.marginTop = '76px'
        host.addEventListener('pointerdown', () => {
          host.dataset.interacted = 'yes'
        })
      })
      await frame.getByTestId('tool-rectangle').click()
      await expect(page.locator('#board')).toHaveAttribute(
        'data-interacted',
        'yes'
      )
      const box = await page
        .locator('#board [data-workspace-host]')
        .boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2

      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 40, y + 30, { steps: 4 })
      await page.mouse.up()
      await expect(
        frame.locator('[data-layer-element-id^="rect-"]')
      ).toHaveCount(1)
    }
  )
})

test('simulation plays the example shipped in its README', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/simulation'],
    '@asyra/simulation/README.md',
    async (page) => {
      await expect
        .poll(() =>
          page
            .locator('canvas')
            .first()
            .evaluate((canvas) => {
              const context = canvas.getContext('2d')

              return [2, 102].map(
                (x) => context.getImageData(x, 12, 1, 1).data[3]
              )
            })
        )
        .toEqual([0, 255])
    }
  )
})

test('packed Design README ticket editor creates, inspects and undoes a ticket using host controls', async () => {
  await withConsumer(
    [
      'sdk/sdk-components',
      'sdk/design',
      'node_modules/react',
      'node_modules/react-dom',
      'node_modules/scheduler',
      'node_modules/@types/react',
      'node_modules/csstype'
    ],
    'first-board.js',
    async (page) => {
      const host = page.locator('asyra-design')
      const add = page.getByRole('button', { name: 'Add ticket' })

      await expect(add).toBeEnabled()
      const logged = page.waitForEvent('console', (message) =>
        message.text().startsWith('Created ticket')
      )

      await add.click()
      const [, identifier, values] = (await logged).args()
      const id = await identifier.jsonValue()

      assert.deepEqual(await values.jsonValue(), { status: 'open' })
      assert.deepEqual(await host.evaluate((el) => el.editor.getSelection()), [
        id
      ])

      const present = () =>
        host.evaluate((el, id) => el.editor.getLayers().ids.includes(id), id)

      assert.ok(await present())
      await page.getByRole('button', { name: 'Undo' }).click()
      await expect.poll(present).toBe(false)
    },
    {
      firstInstall: true,
      prepare: prepareReactExample('Build an editor for your product')
    }
  )
})

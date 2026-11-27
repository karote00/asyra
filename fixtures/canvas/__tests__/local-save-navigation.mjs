import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

test('packed Design submits later edits before navigation while an earlier save is unacknowledged', async () => {
  await withConsumer(
    ['sdk/canvas', 'sdk/design'],
    'workspace.js',
    async (page) => {
      const open = () =>
        page.evaluate(async () => {
          await globalThis.ready
          await globalThis.editor.destroy()
          globalThis.editor = await globalThis.createDesign(globalThis.host, {
            storageKey: 'navigation'
          })
        })

      await open()
      await page.evaluate(() => {
        const prototype = globalThis.IDBObjectStore.prototype
        const put = prototype.put

        globalThis.writes = 0
        prototype.put = function (value, key) {
          const request = put.call(this, value, key)

          if (key === 'navigation' && ++globalThis.writes === 1) {
            const transaction = this.transaction

            globalThis.queueMicrotask(() => {
              // Keep the first acknowledgement pending until this page is retired.
              transaction.oncomplete = () => {
                globalThis.awaitingAcknowledgement = true
              }
            })
          }

          return request
        }

        globalThis.editor.drawRectangle({ x: 10, y: 20, width: 60, height: 30 })
      })
      await page.waitForFunction(() => globalThis.awaitingAcknowledgement)
      const id = await page.evaluate(() =>
        globalThis.editor.drawOval({ x: 90, y: 20, width: 60, height: 30 })
      )

      await expect.poll(() => page.evaluate(() => globalThis.writes)).toBe(2)
      await page.reload()
      await open()
      assert.equal(
        await page.evaluate(
          (id) => globalThis.editor.getLayers().ids.includes(id),
          id
        ),
        true
      )
    }
  )
})

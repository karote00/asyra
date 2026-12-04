import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

test('packed Design submits later edits before navigation while an earlier save is unacknowledged', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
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

test('packed Design isolates save subscriptions when a sidebar replaces or releases a listener', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
    'workspace.js',
    async (page) => {
      const actual = await page.evaluate(async () => {
        await globalThis.ready
        await globalThis.editor.destroy()
        const editor = await globalThis.createDesign(globalThis.host, {
          storageKey: 'save-subscriptions'
        })
        const replacements = []
        const retained = []
        const failed = []
        const featureChanges = []

        const record = (state) => retained.push(state)

        const recordFeatures = (ids) => featureChanges.push(ids)

        const releaseFirst = editor.observe('localSave', record)
        const releaseSecond = editor.observe('localSave', record)
        const stopFeatures = editor.observe('disabledFeatures', recordFeatures)
        const keepFeatures = editor.observe('disabledFeatures', recordFeatures)

        releaseFirst()
        stopFeatures()
        await editor.setDisabledFeatures(['pen'])
        keepFeatures()
        try {
          editor.observe('localSave', (state) => {
            failed.push(state)
            if (failed.length === 1) {
              throw new Error('Sidebar unavailable')
            }
          })
        } catch (error) {
          if (error.message !== 'Sidebar unavailable') {
            throw error
          }
        }

        let stop = editor.observe('localSave', (state) => {
          if (state === 'saving') {
            stop()
            stop = editor.observe('localSave', (next) =>
              replacements.push(next)
            )
          }
        })

        editor.drawRectangle({ x: 0, y: 0, width: 10, height: 20 })
        // Let the committed edit submit its IndexedDB write, then wait for acknowledgement.
        await Promise.resolve()
        await editor.retrySaving()
        stop()
        releaseSecond()
        await editor.destroy()

        return { replacements, retained, failed, featureChanges }
      })

      assert.deepEqual(actual, {
        replacements: ['saving', 'saved'],
        retained: ['saved', 'saved', 'saving', 'saved'],
        failed: ['saved'],
        featureChanges: [[], [], ['pen']]
      })
    }
  )
})

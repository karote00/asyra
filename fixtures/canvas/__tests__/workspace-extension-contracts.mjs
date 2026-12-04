import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

test('packed Design retains readable extension panels and moves registered controls', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
    'workspace.js',
    async (page) => {
      await page.evaluate(async () => {
        await globalThis.ready
        const { document } = globalThis

        await globalThis.editor.destroy()
        const slot = document.createElement('aside')

        slot.id = 'external-tools'
        document.body.prepend(slot)
        globalThis.editor = await globalThis.createDesign(globalThis.host, {
          hideUI: true,
          extensions: [
            {
              id: 'review',
              ui: [
                {
                  id: 'reviewPanel',
                  placement: 'manual',

                  mount({ container }) {
                    const button = document.createElement('button')

                    button.textContent = 'Review'
                    button.onclick = () => (button.textContent = 'Reviewed')
                    container.append(button)
                  }
                }
              ]
            }
          ],
          moveUITo: { reviewPanel: slot.id }
        })
        await globalThis.editor.setDisabledFeatures(['review'])
      })
      const panel = page.locator('aside [data-extension-group="reviewPanel"]')

      await expect(panel).toBeVisible()
      await expect(panel.getByRole('button')).toBeDisabled()
      assert.ok(
        await panel.evaluate((element) =>
          element.dispatchEvent(
            new globalThis.KeyboardEvent('keydown', {
              key: 'Tab',
              bubbles: true,
              cancelable: true
            })
          )
        ),
        'Read-only panels allow keyboard navigation'
      )
      await panel.getByRole('button').dispatchEvent('click')
      await expect(panel).toHaveText('Review')
      await expect(panel).toHaveAttribute('aria-disabled', 'true')
      await page.evaluate(async () => {
        const e = globalThis.editor

        await e.setDisabledFeatures([])
        e.toolGroups.moveUITo({
          reviewPanel: 'external-tools',
          penToolIcon: 'external-tools'
        })
        if (!e.uiKeys.includes(e.getUI('reviewPanel').id)) {
          throw Error('Missing panel')
        }
      })
      await page.evaluate(() => {
        const { document, editor } = globalThis
        const other = document.body.appendChild(
          document.createElement('section')
        )

        other.id = 'secondary'
        globalThis.restorePanel = editor.getUI('reviewPanel').mount(other)
      })
      await expect(panel).toHaveCount(0)
      await page
        .locator('#secondary')
        .getByRole('button', { name: 'Review' })
        .click()
      await page.evaluate(() => globalThis.restorePanel())
      await expect(panel).toHaveText('Reviewed')
      await page.locator('aside [data-toolbar-action="pen"]').click()
      assert.equal(
        await page.evaluate(() => globalThis.editor.getTool()),
        'pen'
      )
    }
  )
})

test('packed Design edits relocated text and boolean fields and recovers local writes', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
    'workspace.js',
    async (page) => {
      await page.evaluate(async () => {
        await globalThis.ready
        const { document } = globalThis

        await globalThis.editor.destroy()
        document.body.prepend(document.createElement('aside'))
        document.querySelector('aside').id = 'review-fields'
        const { approvalNode, createDesign, textField, booleanField } =
          globalThis
        const options = {
          hideUI: true,
          storageKey: 'review-document',
          extensions: [approvalNode],
          moveUITo: { positionRow: 'review-fields' }
        }
        const editor = await createDesign(globalThis.host, options)
        const id = editor.createNode(approvalNode, {
          x: 1,
          y: 2,
          width: 80,
          height: 20
        })

        editor.select([id])
        const row = editor.getUI('positionRow')

        row.setItems([
          textField(approvalNode, 'status', { label: 'Status' }),
          booleanField(approvalNode, 'reviewed', { label: 'Reviewed' })
        ])
        const states = []

        editor.observe('localSave', (state) => states.push(state))
        Object.assign(globalThis, { editor, id, states, options })
      })
      const title = page
        .locator('aside')
        .getByRole('textbox', { name: 'Status' })
      const flag = page
        .locator('aside')
        .getByRole('checkbox', { name: 'Reviewed' })

      await expect(title).toHaveValue('pending')
      await title.fill('accepted')
      await title.press('Enter')
      await flag.check()
      await page.evaluate(() => globalThis.editor.undo())
      await expect(flag).not.toBeChecked()
      await expect(title).toHaveValue('accepted')
      await page.evaluate(() =>
        globalThis.editor.setDisabledFeatures(['approval'])
      )
      await expect(title).toBeDisabled()
      await expect(title).toHaveValue('accepted')
      await expect(flag).toBeDisabled()
      await page.evaluate(() => globalThis.editor.setDisabledFeatures([]))
      await expect
        .poll(() => page.evaluate(() => globalThis.states.at(-1)))
        .toBe('saved')
      await page.evaluate(() => {
        const prototype = globalThis.IDBObjectStore.prototype
        const put = prototype.put

        prototype.put = function (value, key) {
          if (key === 'review-document') {
            prototype.put = put
            throw new globalThis.DOMException(
              'Storage is full',
              'QuotaExceededError'
            )
          }

          return put.call(this, value, key)
        }
      })
      await flag.check()
      await expect
        .poll(() => page.evaluate(() => globalThis.states.at(-1)))
        .toBe('failed')
      const restored = await page.evaluate(async () => {
        const { editor, host, states, id, options } = globalThis

        await editor.retrySaving()
        await editor.destroy()
        globalThis.editor = await globalThis.createDesign(host, options)

        return {
          states: states.slice(-4),
          fields: globalThis.editor.getElementProperties(id, [
            'status',
            'reviewed'
          ])
        }
      })

      assert.deepEqual(restored.states, ['saving', 'failed', 'saving', 'saved'])
      assert.equal(restored.fields.status, 'accepted')
      assert.equal(restored.fields.reviewed, true)
    }
  )
})

test('packed Design retries a failed local reset without losing the live editor', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
    'workspace.js',
    async (page) => {
      const result = await page.evaluate(async () => {
        await globalThis.ready
        await globalThis.editor.destroy()
        const editor = await globalThis.createDesign(globalThis.host, {
          storageKey: 'reset-board'
        })
        const states = []

        editor.observe('localSave', (state) => states.push(state))
        editor.drawRectangle({ x: 0, y: 0, width: 20, height: 20 })
        const prototype = globalThis.IDBObjectStore.prototype
        const remove = prototype.delete
        let deletes = 0

        prototype.delete = function (key) {
          if (key === 'reset-board' && ++deletes === 1) {
            throw new Error('Delete failed')
          }

          return remove.call(this, key)
        }

        try {
          const error = await editor.reset().then(
            () => null,
            (cause) => cause.message
          )
          const state = states.at(-1)

          await editor.retrySaving()

          return {
            error,
            state,
            deletes,
            final: states.at(-1),
            empty: editor.getLayers().ids.length === 0
          }
        } finally {
          prototype.delete = remove
          await editor.destroy()
        }
      })

      assert.deepEqual(result, {
        error: 'Delete failed',
        state: 'failed',
        deletes: 2,
        final: 'saved',
        empty: true
      })
    }
  )
})

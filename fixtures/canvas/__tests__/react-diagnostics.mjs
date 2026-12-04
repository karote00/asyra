import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

const packages = [
  'sdk/sdk-components',
  'sdk/design',
  'node_modules/react',
  'node_modules/react-dom',
  'node_modules/scheduler',
  'node_modules/@types/react',
  'node_modules/csstype'
]

test('packed Design React handles a mount error and retries after correcting the target', async () => {
  await withConsumer(packages, 'react.js', async (page) => {
    await page.evaluate(() => {
      globalThis.failures = []
      globalThis.unhandled = []
      globalThis.reportError = (error) =>
        globalThis.unhandled.push(error.message)
      globalThis.showBoard({
        storageKey: 'bad-target',
        moveUITo: { positionRow: 'missing-ticket-slot' },

        onMountError: (error) => globalThis.failures.push(error.message)
      })
    })
    await expect
      .poll(() => page.evaluate(() => globalThis.failures))
      .toEqual(['Missing HTML target for positionRow: missing-ticket-slot'])
    assert.deepEqual(await page.evaluate(() => globalThis.unhandled), [])
    await page.evaluate(() =>
      globalThis.showBoard({
        storageKey: 'bad-target',

        onMount: () => {
          globalThis.recovered = true
        }
      })
    )
    await expect
      .poll(() => page.evaluate(() => globalThis.recovered))
      .toBe(true)
  })
})

test('packed Design identifies the disabled owner and attempted action', async () => {
  await withConsumer(packages, 'react.js', async (page) => {
    await page.evaluate(() =>
      globalThis.showBoard({
        storageKey: 'diagnostic-board',
        options: {
          extensions: [
            {
              id: 'ticket',
              actions: {
                addTicket: {
                  label: 'Add ticket',

                  run() {
                    throw new Error('Blocked action was invoked')
                  }
                }
              }
            }
          ]
        },
        disabledFeatures: ['ticket']
      })
    )
    const board = page.locator('asyra-design')

    await expect
      .poll(() =>
        board.evaluate((el) => el.editor?.features.includes('ticket'))
      )
      .toBe(true)

    const reason = () =>
      board.evaluate(async (el) => {
        try {
          await el.editor.runAction('addTicket')
        } catch (error) {
          return error.message
        }
      })

    assert.equal(
      await reason(),
      'Disabled Design feature: ticket (action: addTicket)'
    )
    await board.evaluate((el) => el.editor.setDisabledFeatures(['addTicket']))
    assert.equal(
      await reason(),
      'Disabled Design feature: addTicket (action: addTicket)'
    )
  })
})

test('packed Design configured hooks dispatch to the nearest instance of their board', async () => {
  await withConsumer(packages, 'react.js', async (page) => {
    await page.evaluate(() => globalThis.renderTicketPair())
    const left = page.locator('#left')
    const right = page.locator('#right')

    await expect(
      right.getByRole('button', { name: 'Add ticket' })
    ).toBeEnabled()
    await left.getByRole('button', { name: 'Add ticket' }).click()

    const count = (section) =>
      section
        .locator('asyra-design')
        .evaluate((el) => el.editor.getLayers().ids.length)

    assert.equal(await count(left), 1)
    assert.equal(await count(right), 0)
  })
})

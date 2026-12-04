import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

const design = ['sdk/sdk-components', 'sdk/design']
const react = [
  ...design,
  'node_modules/react',
  'node_modules/react-dom',
  'node_modules/scheduler',
  'node_modules/@types/react',
  'node_modules/csstype'
]

test('packed Design hydrates React with its callbacks, presentation and local document', async () => {
  await withConsumer(react, 'hydrated-board.js', async (page) => {
    await expect
      .poll(() => page.evaluate(() => Boolean(globalThis.editor)))
      .toBe(true)
    const id = await page.evaluate(() => {
      const host = globalThis.document.querySelector('asyra-design')

      if (!host.options.hideUI) {
        throw Error('Missing hidden UI setting')
      }

      globalThis.states = []
      globalThis.editor.observe('localSave', (state) =>
        globalThis.states.push(state)
      )

      return globalThis.editor.drawRectangle({
        x: 10,
        y: 15,
        width: 45,
        height: 30
      })
    })

    await expect
      .poll(() => page.evaluate(() => globalThis.states))
      .toContain('saving')
    await expect
      .poll(() => page.evaluate(() => globalThis.states.at(-1)))
      .toBe('saved')
    await page.reload()
    await expect
      .poll(() =>
        page.evaluate(
          (id) => globalThis.editor?.getLayers().ids.includes(id),
          id
        )
      )
      .toBe(true)
    assert.deepEqual(await page.evaluate(() => globalThis.hydrationErrors), [])
  })
})

test('packed Design retries a failed target only after configuration changes', async () => {
  await withConsumer(react, 'react.js', async (page) => {
    await page.evaluate(() => {
      globalThis.count = 0
      globalThis.showInvalid = () =>
        globalThis.showBoard({
          storageKey: 'failure',
          moveUITo: { positionRow: 'missing' },

          onMountError() {
            if (++globalThis.count < 3) {
              globalThis.showInvalid()
            }
          }
        })
      globalThis.showInvalid()
    })
    await expect
      .poll(() => page.evaluate(() => globalThis.count))
      .toBeGreaterThan(0)
    await page.waitForTimeout(600)
    assert.equal(await page.evaluate(() => globalThis.count), 1)
  })
})

test('packed Design explains a changed extension catalog on the live board', async () => {
  await withConsumer(react, 'react.js', async (page) => {
    const warnings = []

    page.on('console', (msg) => {
      if (msg.type() === 'warning') {
        warnings.push(msg.text())
      }
    })
    await page.evaluate(() => globalThis.showBoard({ storageKey: 'catalog' }))
    await page.waitForFunction(
      () =>
        globalThis.document.querySelector('asyra-design')?.options
          ?.storageKey === 'catalog' &&
        globalThis.document.querySelector('asyra-design').editor
    )
    await page.evaluate(() => {
      const host = globalThis.document.querySelector('asyra-design')

      globalThis.original = host.editor
      globalThis.sample = host.editor.drawRectangle({
        x: 8,
        y: 4,
        width: 60,
        height: 40
      })
      globalThis.catalog = {
        storageKey: 'catalog',
        options: {
          extensions: [
            {
              id: 'reviews',
              actions: {
                approve: {
                  label: 'Approve',

                  run() {
                    globalThis.approved = true
                  }
                }
              }
            }
          ]
        }
      }
      globalThis.showBoard(globalThis.catalog)
    })
    await expect
      .poll(() => warnings.join(' '))
      .toMatch(/extensions.*mount.*key/i)
    assert.ok(
      await page.evaluate(
        () =>
          globalThis.original ===
          globalThis.document.querySelector('asyra-design').editor
      )
    )
    await expect
      .poll(() =>
        page.evaluate(() => {
          let state

          globalThis.original.observe('localSave', (value) => {
            state = value
          })()

          return state
        })
      )
      .toBe('saved')
    await page.evaluate(() =>
      globalThis.showBoard({ ...globalThis.catalog, key: 'reviews' })
    )
    await expect
      .poll(() =>
        page.evaluate(() =>
          globalThis.document
            .querySelector('asyra-design')
            ?.editor?.features.includes('reviews')
        )
      )
      .toBe(true)
    assert.ok(
      await page.evaluate(async () => {
        const { editor } = globalThis.document.querySelector('asyra-design')

        await editor.runAction('approve')

        return (
          editor.getLayers().ids.includes(globalThis.sample) &&
          globalThis.approved &&
          editor !== globalThis.original
        )
      })
    )
  })
})

test('packed Design opens a host snapshot with the configured board actions', async () => {
  await withConsumer(react, 'react.js', async (page) => {
    const host = page.locator('asyra-design')

    await expect
      .poll(() => host.evaluate((el) => Boolean(el.editor)))
      .toBe(true)
    const { id, snapshot } = await host.evaluate(async (el) => {
      const id = el.editor.drawRectangle({ x: 1, y: 2, width: 30, height: 40 })

      return { id, snapshot: await el.editor.save() }
    })

    await page.evaluate(
      (snapshot) => globalThis.showTicketDocument(snapshot),
      snapshot
    )
    await expect
      .poll(() => host.evaluate((el) => el.editor?.features.includes('ticket')))
      .toBe(true)
    assert.deepEqual(
      await host.evaluate(async (el) => {
        const existing = el.editor.getLayers().ids

        await el.editor.runAction('addTicket')

        return [existing, el.editor.getLayers().ids.length]
      }),
      [[id], 2]
    )
  })
})

test('packed Design identifies both conflicting action owners and the missing saved node type', async () => {
  await withConsumer(design, 'workspace.js', async (page) => {
    const errors = await page.evaluate(async () => {
      await globalThis.ready

      const make = (options) =>
        globalThis.createDesign(globalThis.host, options)

      await globalThis.editor.destroy()
      const action = {
        label: 'Assign',

        run: () => undefined
      }

      const reason = async (fn) => {
        try {
          await fn()
        } catch (error) {
          return error.message
        }
      }

      const conflict = await reason(() =>
        make({
          extensions: ['one', 'two'].map((id) => ({
            id,
            actions: { assign: action }
          }))
        })
      )
      const task = { id: 'taskCard', node: { name: 'Task' } }
      const editor = await make({ extensions: [task] })
      const id = editor.createNode(task, {
        x: 10,
        y: 10,
        width: 50,
        height: 40
      })
      const snapshot = await editor.save()

      await editor.destroy()
      const missing = await reason(() => make({ document: snapshot }))
      const reopened = await make({ document: snapshot, extensions: [task] })
      const restored = reopened.getLayers().ids.includes(id)

      await reopened.destroy()

      return { conflict, missing, restored }
    })

    assert.match(errors.missing, /unregistered.*taskCard/i)
    for (const name of ['assign', 'one', 'two']) {
      assert.ok(errors.conflict.includes(name), errors.conflict)
    }

    assert.ok(errors.restored)
  })
})

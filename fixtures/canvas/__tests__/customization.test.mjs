import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

const packages = ['sdk/sdk-components', 'sdk/design', 'sdk/whiteboard']

test('workspace commands own tool hints, keys and reversible extension lifetime', async () => {
  await withConsumer(packages, 'mixed-workspaces.js', async (page) => {
    await page.evaluate(async () => {
      const editors = await globalThis.ready

      globalThis.restore = editors.map((editor) =>
        editor.setShortcut('rectangle', 'KeyJ')
      )
    })
    const targets = [
      page.getByTestId('canvas-host'),
      page.getByRole('application', { name: 'Whiteboard canvas' })
    ]
    const buttons = [
      page.getByTestId('tool-rectangle'),
      page
        .getByRole('navigation', { name: 'Drawing tools' })
        .getByRole('button', { name: 'Rectangle', exact: true })
    ]

    for (const [i, target] of targets.entries()) {
      await expect(buttons[i]).toHaveAttribute('aria-keyshortcuts', 'j')
      await target.focus()
      await page.keyboard.press('r')
      await expect(buttons[i]).toHaveAttribute('aria-pressed', 'false')
      await page.keyboard.press('j')
      await expect(buttons[i]).toHaveAttribute('aria-pressed', 'true')
    }

    await page.evaluate(() =>
      globalThis.restore.forEach((release) => release())
    )
    for (const button of buttons) {
      await expect(button).toHaveAttribute('aria-keyshortcuts', 'r')
    }

    assert.deepEqual(
      await page.evaluate(async () => {
        const editors = await globalThis.ready

        return editors.map((editor) => {
          const log = []
          const release = editor.installExtension({
            id: 'demo',
            tools: [
              {
                id: 'ticket',
                label: 'Ticket',
                shortcut: 'KeyJ',

                onActivate() {
                  log.push('start')
                },

                onDeactivate() {
                  log.push('stop')
                }
              }
            ],
            actions: [
              {
                id: 'finish',
                label: 'Finish',

                run() {
                  log.push('run')
                }
              }
            ],
            toolbar: ['ticket', 'finish']
          })

          editor.activateTool('ticket')
          editor.executeAction('finish')
          release()
          release()

          return [log, editor.hasShortcut('KeyJ')]
        })
      }),
      [
        [['start', 'run', 'stop'], false],
        [['start', 'run', 'stop'], false]
      ]
    )
    await expect(page.getByRole('button', { name: 'Finish' })).toHaveCount(0)
  })
})

test('custom cards use native history and visible controls, custom tools own a gesture', async () => {
  await withConsumer(packages, 'custom-workspaces.js', async (page) => {
    await page.evaluate(async () => {
      await globalThis.ready
    })
    const hosts = page.locator('[data-workspace-host]')

    await expect(
      page.getByRole('button', { name: 'Open', exact: true })
    ).toHaveCount(2)
    assert.equal(await page.evaluate(() => globalThis.renders), 2)
    for (const i of [0, 1]) {
      const host = hosts.nth(i)
      const open = host.getByRole('button', { name: 'Open', exact: true })

      await open.click()
      await expect(
        host.getByRole('button', { name: 'Done', exact: true })
      ).toBeVisible()
      await page.evaluate(async (i) => (await globalThis.ready)[i].undo(), i)
      await expect(open).toBeVisible()
      const canvas =
        i === 0
          ? host.getByTestId('canvas-host')
          : host.getByRole('application', { name: 'Whiteboard canvas' })

      await canvas.click({ button: 'right', position: { x: 90, y: 260 } })
      await host.getByRole('button', { name: 'Mark done' }).click()
      await expect(
        host.getByRole('button', { name: 'Undo', exact: true }).last()
      ).toBeVisible()
      await page.keyboard.press('Escape')
      await host.getByRole('button', { name: 'Place', exact: true }).click()
      await page.evaluate(() => {
        globalThis.last = null
      })
      await canvas.click({ position: { x: 90, y: 260 } })
      const expected = await page.evaluate(async (i) => {
        const { position, scale } = (await globalThis.ready)[i].getViewport()

        return { x: (90 - position.x) / scale, y: (260 - position.y) / scale }
      }, i)

      await expect
        .poll(() => page.evaluate(() => globalThis.last))
        .toEqual(expected)
      await page.keyboard.press('Escape')
    }

    await page.evaluate(async () =>
      Promise.all((await globalThis.ready).map((editor) => editor.destroy()))
    )
    await expect(hosts).toHaveCount(0)
  })
})

test('failed installs roll back, layers unwind out of order, views follow replacement', async () => {
  await withConsumer(packages, 'custom-workspaces.js', async (page) => {
    const result = await page.evaluate(async () => {
      const editors = await globalThis.ready

      return Promise.all(
        editors.map(async (editor, i) => {
          const events = []
          const off = editor.observeCommands(() =>
            events.push(editor.getCommands().length)
          )
          const first = editor.setShortcut('rectangle', 'KeyJ')
          const second = editor.setShortcut('rectangle', 'KeyK')

          first()
          const key = editor
            .getCommands()
            .find((x) => x.id === 'rectangle').shortcut

          second()
          const failures = []

          for (const plugin of [
            { id: 'collision', shortcuts: { rectangle: 'KeyV' } },
            {
              id: 'partial',
              actions: [
                {
                  id: 'temporary',
                  label: 'Temp',
                  shortcut: 'KeyJ',

                  run: () => undefined
                }
              ],
              toolbar: ['temporary', 'missing']
            },
            {
              id: 'duplicate',
              views: [
                {
                  type: 'ticket',

                  render: () => undefined
                }
              ]
            }
          ]) {
            try {
              editor.installExtension(plugin)
            } catch {
              failures.push(plugin.id)
            }
          }

          const release = editor.installExtension({
            id: 'partial',
            actions: [
              {
                id: 'temporary',
                label: 'Temp',
                shortcut: 'KeyJ',

                run: () => undefined
              }
            ],
            toolbar: ['temporary']
          })

          if (i === 0) {
            await editor.reset()
          } else {
            await editor.replaceDocument(await editor.getDocument())
          }

          const retained = editor.hasShortcut('KeyJ')

          release()
          off()

          return [
            key,
            failures,
            retained,
            editor.hasShortcut('KeyJ'),
            events.length > 0
          ]
        })
      )
    })

    for (const value of result) {
      assert.deepEqual(value, [
        'KeyK',
        ['collision', 'partial', 'duplicate'],
        true,
        false,
        true
      ])
    }

    await expect(
      page.getByRole('button', { name: 'Open', exact: true })
    ).toHaveCount(1)
    await expect(
      page.getByRole('button', { name: 'Temp', exact: true })
    ).toHaveCount(0)
    await page.evaluate(async () =>
      Promise.all((await globalThis.ready).map((e) => e.destroy()))
    )
  })
})

for (const development of [true, false]) {
  test(
    'React composition preserves providers, scope, history and conditional registrations in ' +
      (development ? 'development' : 'production'),
    async () => {
      await withConsumer(
        [
          ...packages,
          ...['react', 'react-dom', 'scheduler', '@types/react', 'csstype'].map(
            (name) => 'node_modules/' + name
          )
        ],
        'composition-react.js',
        async (page) => {
          const button = (name) =>
            page.getByRole('button', { name, exact: true })

          const toolbar = page.locator(
            'nav[aria-label="Host navigation"] > span:first-child + .my-tools[role="toolbar"]:nth-last-child(2)'
          )

          await expect(toolbar).toHaveAccessibleName('Ticket tools')
          await expect(
            toolbar.getByRole('button', { name: 'Rectangle' })
          ).toBeVisible()
          await expect(
            page.locator('aside[aria-label="Design tools"] > [role="toolbar"]')
          ).toHaveCount(1)
          await expect(
            page.locator('aside[aria-label="Panel"] > [role="group"]')
          ).toHaveCount(1)
          await expect(button('Design Open Blue')).toBeVisible()
          await expect(button('Board Open Blue 0')).toBeVisible()
          await button('Design selected 1').click()
          await expect(button('Design selected 0')).toBeVisible()
          await button('Selected 1').click()
          await expect(button('Selected 0')).toBeVisible()
          const rect = button('Rectangle')

          await expect(rect.first()).toHaveAttribute('aria-keyshortcuts', 'r')
          await expect(rect.last()).toHaveAttribute('aria-keyshortcuts', 'q')
          await button('Theme').click()
          await button('Board Open Red 0').click()
          await expect(button('Board Done Red 1')).toBeVisible()
          await expect(button('Design Open Red')).toBeVisible()
          await button('Undo').last().click()
          await expect(button('Board Open Red 1')).toBeVisible()
          await button('Design Open Red').click()
          await expect(button('Design Done Red')).toBeVisible()
          await button('Undo').first().click()
          await expect(button('Design Open Red')).toBeVisible()
          await button('Details').click()
          await expect(
            page.getByText('Details Red', { exact: true })
          ).toBeVisible()
          await button('Toggle').click()
          await expect(button('Place')).toHaveCount(0)
          await expect(button('Report')).toHaveCount(0)
          await expect(rect.last()).toHaveAttribute('aria-keyshortcuts', 'r')
          await button('Toggle').click()
          await expect(button('Report')).toBeEnabled()
          await expect(button('Place')).toHaveCount(1)
          const canvas = page.getByRole('application', {
            name: 'Whiteboard canvas'
          })

          await rect.last().click()
          await expect(canvas).toBeFocused()
          await page.keyboard.press('j')
          await expect(button('Place')).toHaveAttribute('aria-pressed', 'true')
          await canvas.click({ position: { x: 410, y: 140 } })
          await expect(page.locator('[data-node-view]')).toHaveCount(3)
          await canvas.click({ button: 'right', position: { x: 90, y: 150 } })
          await expect(
            page.getByText('Menu Red', { exact: true })
          ).toBeVisible()
          await page.evaluate(() => globalThis.closeDemo())
          await expect(page.locator('[data-node-view]')).toHaveCount(0)
        },
        { development }
      )
    }
  )
}

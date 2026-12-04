import { appendFile } from 'node:fs/promises'
import { build } from 'vite'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { root, withConsumer } from './packed-consumer.mjs'

test('one page routes tools and Undo to the focused Design or Whiteboard workspace', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design', 'sdk/whiteboard'],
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

test('injected factories own history and shortcut removal is scoped and reversible', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design', 'sdk/whiteboard'],
    'injected-workspaces.js',
    async (page) => {
      const depths = () =>
        page.evaluate(() =>
          globalThis.factories.map((f) => f.getUndoHistoryDepth())
        )

      await page.evaluate(async () => {
        const [design, board, canvas] = await globalThis.ready
        const bounds = { x: 20, y: 20, width: 50, height: 50 }

        design.drawRectangle(bounds)
        board.create('rectangle')
        canvas.drawRectangle(bounds)
      })
      assert.deepEqual(await depths(), [1, 1, 1])
      const targets = [
        page.getByTestId('canvas-host'),
        page.getByRole('application', { name: 'Whiteboard canvas' }),
        page.locator('body > canvas')
      ]

      for (const [index, target] of targets.entries()) {
        await page.evaluate(async (i) => {
          const editor = (await globalThis.ready)[i]

          const release = editor.unregisterShortcut('Mod+z')

          globalThis.restore = editor.unregisterShortcut('Mod+KeyZ')
          release()
          release()
          globalThis.hostHandled = null
          globalThis.addEventListener('keydown', function host(event) {
            if (event.code !== 'KeyZ') {
              return
            }

            globalThis.removeEventListener('keydown', host)
            globalThis.hostHandled = !event.defaultPrevented
            event.preventDefault()
          })
        }, index)
        await target.focus()
        await page.keyboard.press('Control+z')
        assert.equal(
          await page.evaluate(() => globalThis.hostHandled),
          true,
          String(index)
        )
        assert.deepEqual(await depths(), [1, 1, 1])
        await page.evaluate(() => globalThis.restore())
        await page.keyboard.press('Control+z')
        await expect
          .poll(depths)
          .toEqual([0, 1, 2].map((i) => (i === index ? 0 : 1)))
        if (index < 2) {
          await expect
            .poll(() =>
              page.evaluate(async (i) => {
                const [design, board] = await globalThis.ready

                return (i === 0 ? design.getLayers().ids : board.getIds())
                  .length
              }, index)
            )
            .toBe(0)
        }

        await page.evaluate(
          async (i) => (await globalThis.ready)[i].redo(),
          index
        )
        assert.deepEqual(await depths(), [1, 1, 1])
      }

      await page
        .evaluate(async () => {
          const [design, board] = await globalThis.ready
          const snapshot = await board.getDocument()

          const invalid = globalThis.structuredClone(snapshot)

          invalid.version = 'invalid'
          try {
            await board.replaceDocument(invalid)
            throw new Error('Invalid replacement resolved')
          } catch (error) {
            if (error.message === 'Invalid replacement resolved') {
              throw error
            }
          }

          if (globalThis.factories[1].getUndoHistoryDepth() !== 1) {
            throw new Error('Replacement discarded live history')
          }

          await board.replaceDocument(snapshot)
          board.create('ellipse')
          await design.reset()
          design.drawRectangle({ x: 40, y: 40, width: 40, height: 40 })

          return globalThis.factories.map((f) => f.getUndoHistoryDepth())
        })
        .then((values) => assert.deepEqual(values, [1, 1, 1]))
      await page.evaluate(async () => {
        const [design, board, canvas] = await globalThis.ready
        const shared = await globalThis.share()

        shared.create('rectangle')
        if (globalThis.factories[0].getUndoHistoryDepth() !== 2) {
          throw new Error('Shared history was not reused')
        }

        await shared.destroy()
        await design.destroy()
        await board.undo()
        await canvas.undo()
      })
      assert.deepEqual(await depths(), [0, 0, 0])
      await page.evaluate(async () => {
        const [, board, canvas] = await globalThis.ready

        await board.destroy()
        await canvas.destroy()
      })
      assert.deepEqual(
        await page.evaluate(() => globalThis.openIndependent()),
        [1, 1, 1, 0, 1]
      )
    },
    {
      async prepare(cwd) {
        await appendFile(
          path.join(cwd, 'consumer.ts'),
          `
import {createDesign,attachDesignTools} from '@asyra/design'
import {createBoard} from '@asyra/whiteboard'
import {Factory} from '@asyra/factory'
const factory = new Factory()
const host = document.createElement('section')
const editors = [await createDesign(host,{factory}),await createBoard(host,{factory}),
  await createDesign(document.createElement('canvas'), {factory}), await attachDesignTools(surface,{factory})]
for (const editor of editors) {
  editor.unregisterShortcut('Mod+KeyZ')()
  const handler = async (event: KeyboardEvent) => { if (!event.repeat) await editor.undo() }
  editor.registerShortcuts({ 'KeyQ': handler })()
  editor.overrideShortcut('Mod+Z', handler)()
  editor.onShortcut('Shift+1', handler)()
  editor.getShortcutBindings().map(({eventName}) => eventName.toUpperCase())
  editor.clearShortcuts()
}
`
        )

        await build({
          configFile: false,
          logLevel: 'silent',
          build: {
            outDir: cwd,
            emptyOutDir: false,
            lib: {
              entry: path.join(root, 'packages/factory/dist/index.js'),
              formats: ['es'],

              fileName: () => 'host-factory.js'
            }
          }
        })
      }
    }
  )
})

test('focused editor shortcuts replace only the requested chord and survive document changes', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design', 'sdk/whiteboard'],
    'mixed-workspaces.js',
    async (page) => {
      const design = page.getByTestId('canvas-host')
      const board = page.getByRole('application', { name: 'Whiteboard canvas' })

      const events = () => page.evaluate(() => globalThis.calls)

      await page.evaluate(async () => {
        const [design, board] = await globalThis.ready
        const calls = (globalThis.calls = [])

        for (const [name, editor] of [
          ['design', design],
          ['board', board]
        ]) {
          if (!editor.getShortcutBindings().length) {
            throw new Error('Missing framework mappings')
          }

          editor.registerShortcut('Shift+Q', async (event) => {
            calls.push(name + event.code)
          })
          editor.overrideShortcut('KeyR', () => {
            calls.push(name + ' override')
          })
        }

        const listener = () => {
          calls.push('observed')
        }

        design.onShortcut('r', listener)
        globalThis.unlisten = () => design.offShortcut('R', listener)
        globalThis.original = design.getTool()
      })
      await design.focus()
      await page.keyboard.press('r')
      assert.deepEqual(await events(), ['observed', 'design override'])
      assert.equal(
        await page.evaluate(
          async () =>
            (await globalThis.ready)[0].getTool() === globalThis.original
        ),
        true
      )
      assert.equal(await page.evaluate(() => globalThis.unlisten()), true)
      await board.focus()
      await page.keyboard.press('Shift+q')
      await page.keyboard.press('r')
      assert.deepEqual(await events(), [
        'observed',
        'design override',
        'boardKeyQ',
        'board override'
      ])
      await page.evaluate(async () => {
        const [design, board] = await globalThis.ready

        await board.replaceDocument(await board.getDocument())
        await design.reset()
      })
      await board.focus()
      await page.keyboard.press('r')
      await design.focus()
      await page.keyboard.press('Shift+q')
      assert.deepEqual((await events()).slice(-2), [
        'board override',
        'designKeyQ'
      ])
      await page.evaluate(async () => {
        const [design, board] = await globalThis.ready

        design.resetShortcut('r')
        board.clearShortcuts()
      })
      await page.keyboard.press('r')
      await expect(page.getByTestId('tool-rectangle')).toHaveAttribute(
        'aria-pressed',
        'true'
      )
      await board.focus()
      await page.keyboard.press('r')
      await expect
        .poll(() =>
          page.evaluate(async () => (await globalThis.ready)[1].getTool())
        )
        .toBe('rectangle')
      assert.equal((await events()).length, 6)
      await page.evaluate(async () => {
        for (const editor of await globalThis.ready) {
          await editor.destroy()
        }
      })
    }
  )
})

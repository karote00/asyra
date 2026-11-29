import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

async function prepareSidebar(cwd) {
  const readme = await readFile(
    path.join(cwd, 'node_modules/@asyra/design/README.md'),
    'utf8'
  )
  const section = readme
    .split('#### Show Position in a React sidebar\n')[1]
    ?.split('\n#### ')[0]
  const example = section?.match(/^```tsx\n([\s\S]*?)^```$/m)

  assert.ok(
    example,
    'Expected the React sidebar example in the installed README'
  )
  await writeFile(path.join(cwd, 'examples/DrawingBoard.tsx'), example[1])
  await writeFile(
    path.join(cwd, 'examples/DesignBoard.tsx'),
    "export { default as SavedBoard } from './DrawingBoard'\n"
  )
}

test('packed Design README sidebar moves one Position row and preserves the editor and Undo', async (t) => {
  await withConsumer(
    [
      'sdk/canvas',
      'sdk/design',
      'node_modules/react',
      'node_modules/react-dom',
      'node_modules/scheduler',
      'node_modules/@types/react',
      'node_modules/csstype'
    ],
    'first-board.js',
    async (page, cwd) => {
      t.diagnostic('React consumer: ' + cwd)
      const host = page.locator('asyra-design')

      await expect
        .poll(() => host.evaluate((el) => Boolean(el.editor)))
        .toBe(true)
      const initial = await host.evaluateHandle((el) => {
        const editor = el.editor
        const id = editor.drawRectangle({
          x: 12,
          y: 20,
          width: 100,
          height: 50
        })

        editor.select([id])

        return { editor, frame: el.shadowRoot.querySelector('iframe'), id }
      })

      assert.ok(await initial.evaluate(({ frame }) => Boolean(frame)))
      const row = '[data-inspector-row="positionRow"]'
      const frame = host.frameLocator('iframe')
      const inspector = frame.locator(row)
      const external = page.locator(row)
      const sidebar = page.getByRole('complementary', { name: 'Position' })
      const field = '[data-inspector-field="x"]'

      const position = () =>
        initial.evaluate(
          ({ editor, id }) => editor.getElementProperties(id, ['x']).x
        )

      const sameBoard = () =>
        host.evaluate(
          (el, original) =>
            el.editor === original.editor &&
            el.shadowRoot.querySelector('iframe') === original.frame,
          initial
        )

      await expect(inspector.locator(field)).toHaveValue('12')
      for (const x of [25, 40, 65]) {
        await page.getByRole('button', { name: 'Open sidebar' }).click()
        await expect(external).toHaveCount(1)
        await expect(inspector).toHaveCount(0)
        const input = sidebar.locator(row).locator(field)

        await expect(input).toHaveValue('12')
        assert.ok(await sameBoard())
        await input.fill(String(x))
        await input.press('Enter')
        await expect.poll(position).toBe(x)
        await page.getByRole('button', { name: 'Close sidebar' }).click()
        await expect(external).toHaveCount(0)
        await expect(inspector).toHaveCount(1)
        await expect(inspector.locator(field)).toHaveValue(String(x))
        assert.ok(await sameBoard())
        await frame.locator('[data-toolbar-action="undo"]').click()
        await expect(inspector.locator(field)).toHaveValue('12')
        await expect.poll(position).toBe(12)
      }

      await initial.dispose()
    },
    { firstInstall: true, prepare: prepareSidebar }
  )
})

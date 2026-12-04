import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { expect } from '@playwright/test'
import { root, withConsumer } from './packed-consumer.mjs'

const packages = [
  'sdk/sdk-components',
  'sdk/design',
  'node_modules/react',
  'node_modules/react-dom',
  'node_modules/scheduler',
  'node_modules/@types/react',
  'node_modules/csstype'
]

for (const [heading, icon] of [
  ['Call the editor from one button', 'svg'],
  ['Register a command shared by several controls', 'img']
]) {
  test('packed Design React icon button guide: ' + heading, async () => {
    await withConsumer(
      packages,
      'first-board.js',
      async (page) => {
        const host = page.locator('asyra-design')
        const button = page.getByRole('button', { name: 'Add card' })

        await expect(button).toBeEnabled()
        await expect(button.locator(icon)).toBeVisible()
        if (icon === 'img') {
          await expect
            .poll(() =>
              button.locator('img').evaluate((img) => img.naturalWidth)
            )
            .toBeGreaterThan(0)
        }

        const message = page.waitForEvent('console', (msg) =>
          msg.text().startsWith('Card created:')
        )

        await button.click()
        const ids = await host.evaluate((el) => el.editor.getLayers().ids)

        assert.equal(ids.length, 1)
        assert.equal((await message).text(), 'Card created: ' + ids[0])
        await host.evaluate((el) => el.editor.undo())
        await expect
          .poll(() => host.evaluate((el) => el.editor.getLayers().ids))
          .toEqual([])
      },
      {
        firstInstall: true,

        async prepare(cwd) {
          const guide = await readFile(
            path.join(cwd, 'node_modules/@asyra/design/UI.md'),
            'utf8'
          )
          const section = guide
            .split('### ' + heading + '\n')[1]
            ?.split('\n##')[0]
          const example = section?.match(/^```tsx\n([\s\S]*?)^```$/m)

          assert.ok(example, 'Missing React example for ' + heading)
          await writeFile(path.join(cwd, 'examples/IconBoard.tsx'), example[1])
          await writeFile(
            path.join(cwd, 'examples/DesignBoard.tsx'),
            "export { default as SavedBoard } from './IconBoard'\n"
          )
          if (icon === 'img') {
            const icons = path.join(cwd, 'public/icons')

            await mkdir(icons, { recursive: true })
            await copyFile(
              path.join(
                root,
                'apps/asyra-design/e2e/fixtures/reference-logo.png'
              ),
              path.join(icons, 'add-card.png')
            )
          }
        }
      }
    )
  })
}

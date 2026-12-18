import assert from 'node:assert/strict'

export async function landmarks(page) {
  const left = page.locator('#left')

  // Keep the page wide. Only the embedded workspace switches to a compact layout.
  await left.evaluate((host) => {
    host.style.width = '480px'
    host.style.height = '420px'
  })
  const panels = left.getByRole('navigation', { name: 'Workspace panels' })

  await panels.waitFor()

  const model = () =>
    page.evaluate(() => {
      const { a } = globalThis
      const root = a.read('treeIds')[0]

      return [
        a.getIds().length,
        a.getElement(root)?.name,
        a.getSelection().length
      ]
    })

  await page.evaluate(() => globalThis.a.loadDemo('taipei'))
  assert.deepEqual(await model(), [9125, 'Taipei 101', 0])

  // A toolbar replacement must notify observers on the same editor instance.
  await page.evaluate(() => {
    const { a } = globalThis

    globalThis.demoReady = new Promise((resolve) => {
      const stop = a.observe('treeIds', () => {
        if (a.getIds().length === 6921) {
          stop()
          resolve()
        }
      })
    })
  })
  await left.getByRole('button', { name: 'Danjiang Bridge' }).click()
  await page.evaluate(() => globalThis.demoReady)
  assert.deepEqual(await model(), [6921, 'Danjiang Bridge', 0])
  await panels.getByRole('button', { name: 'Scene panel' }).click()
  await left
    .getByRole('treeitem', { name: /Danjiang Bridge/ })
    .first()
    .waitFor()
}

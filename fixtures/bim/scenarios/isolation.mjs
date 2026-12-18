import assert from 'node:assert/strict'

export async function isolation(page) {
  assert.equal(
    await page.evaluate(async () => {
      try {
        await globalThis.mount()
      } catch (e) {
        return /already/.test(String(e))
      }

      return false
    }),
    true
  )
  await page.evaluate(() => globalThis.mountReact())
  const right = page.locator('#right')

  await right.getByRole('button', { name: 'select', exact: true }).waitFor()
  // A transient status is still observable but cannot cover the host controls.
  const notice = right.locator('#status')

  assert.equal(
    await notice.evaluate((node) => globalThis.getComputedStyle(node).display),
    'none'
  )
  assert.ok(
    await page.evaluate(() =>
      globalThis.document.querySelector(globalThis.bimTag).editor.read('status')
    )
  )
  await right.getByRole('button', { name: 'select', exact: true }).click()
  await right.getByRole('button', { name: 'orbit', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => globalThis.a.getTool()), 'select')
  assert.equal(await right.getByRole('navigation').count(), 0)
  assert.deepEqual(
    await page.evaluate(async () => {
      const second = globalThis.document.querySelector(globalThis.bimTag).editor

      await second.createComponent('beam')
      const count = second.getIds().length

      await second.undo()

      return [count, second.getIds().length, globalThis.a.getIds().length]
    }),
    [1, 0, 1]
  )
  // Change host props between disposal of the old canvas and the new session.
  await right.locator('#workbench').evaluate(async (shell) => {
    const editor = globalThis.document.querySelector(globalThis.bimTag).editor
    const saved = await editor.save()
    const remount = new Promise((resolve) => {
      const watcher = new globalThis.MutationObserver(() => {
        if (shell.isConnected) {
          return
        }

        watcher.disconnect()
        globalThis.showControls()
        resolve()
      })

      watcher.observe(shell.getRootNode(), { childList: true, subtree: true })
    })

    await Promise.all([remount, editor.load(saved)])
  })
  await right.getByRole('button', { name: 'select', exact: true }).waitFor()
  assert.equal(await right.locator('#top-tools').isVisible(), true)
  assert.equal(
    await notice.evaluate((node) => globalThis.getComputedStyle(node).position),
    'absolute'
  )
  assert.equal(
    await right
      .locator('#workbench')
      .evaluate((node) => node.getRootNode().host.dataset.theme),
    'dark'
  )
  await page.evaluate(() => globalThis.reactRoot.unmount())
  await right.locator('canvas').waitFor({ state: 'detached' })
}

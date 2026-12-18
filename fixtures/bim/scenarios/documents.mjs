import assert from 'node:assert/strict'

export async function documents(page) {
  const summary = await page.evaluate(async () => {
    const { a, id } = globalThis
    const document = await a.save()
    const events = []
    const stop = a.observe('selection', (ids) => events.push(ids))
    const b = await a.createComponent('pier')

    a.select([id, b])
    const group = a.group()
    const grouped = a.getSelection()[0] === group

    a.ungroup()
    let failed = false

    try {
      await a.load('not JSON')
    } catch {
      failed = true
    }

    const retained = a.getIds().length

    await a.load(document)
    await a.undo()
    a.select([id])
    const last = events.at(-1)
    const before = events.length

    stop()
    a.select([])
    a.setPresentation({ hideUI: true })

    return [
      grouped,
      failed,
      retained,
      a.getIds().length,
      last[0] === id,
      before === events.length
    ]
  })

  assert.deepEqual(summary, [true, true, 2, 1, true, true])
  assert.equal(await page.locator('#left').getByRole('navigation').count(), 0)
  await page.evaluate(() => globalThis.a.setPresentation({}))
  await page
    .locator('#left')
    .getByRole('button', { name: 'Create box' })
    .click()
  assert.equal(await page.evaluate(() => globalThis.a.getTool()), 'create-box')
  await page.locator('#left canvas').first().click()
  await page.waitForFunction(() => globalThis.a.getIds().length === 2)
  assert.equal(await page.evaluate(() => globalThis.a.getTool()), 'select')
}

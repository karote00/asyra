import assert from 'node:assert/strict'

export async function editing(page) {
  await page.evaluate(async () => {
    globalThis.a = await globalThis.mount('first')
  })
  const left = page.locator('#left')
  const canvas = left.locator('canvas').first()

  assert.ok(await canvas.isVisible())
  const box = await canvas.boundingBox()
  const surface = await left.locator('#viewport').boundingBox()

  assert.ok(
    box.width > 500 && box.height > 240 && box.height <= 640,
    JSON.stringify({ box, surface })
  )
  assert.equal(
    await left
      .getByRole('button', { name: 'Select', exact: true })
      .getAttribute('aria-pressed'),
    'true'
  )
  assert.equal(
    await page.evaluate(async () => {
      const { a } = globalThis

      globalThis.changes = []
      globalThis.stopChanges = a.observe('x', (x) => globalThis.changes.push(x))
      globalThis.id = await a.createComponent('column', { x: 2, top: 5 })

      return a.getMember(globalThis.id).geometry.height
    }),
    5
  )
  await page.evaluate(async () => {
    const { a, id } = globalThis

    a.updateMember(id, { x: 7 })
    await a.undo()
  })
  assert.equal(
    await page.evaluate(
      () => globalThis.a.getMember(globalThis.id).position[0]
    ),
    2
  )
  await page.evaluate(async () => {
    await globalThis.a.redo()
    await globalThis.a.retrySaving()
  })
  assert.equal(await page.evaluate(() => globalThis.changes.at(-1)), 7)
  assert.equal(
    await page.evaluate(() => globalThis.a.getSelection()[0] === globalThis.id),
    true
  )
  await left.getByRole('button', { name: 'Toggle colour theme' }).click()
  assert.equal(
    await page.evaluate(() =>
      globalThis.document.documentElement.hasAttribute('data-theme')
    ),
    false
  )
  await page.evaluate(async () => {
    await globalThis.a.destroy()
    globalThis.a = await globalThis.mount('first')
  })
  assert.equal(
    await page.evaluate(
      () => globalThis.a.getMember(globalThis.id).position[0]
    ),
    7
  )
}

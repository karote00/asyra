import assert from 'node:assert/strict'

/** The preceding canvas click created and selected a box under this point. */
export async function drag(page) {
  const canvas = page.locator('#left canvas').first()
  const box = await canvas.boundingBox()
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2

  const read = () =>
    page.evaluate(() => {
      const { a } = globalThis
      const id = a.getSelection()[0]

      return {
        id,
        x: a.read('x'),
        authored: a.getMember(id)?.position[0],
        revision: a.read('revision')
      }
    })

  const before = await read()

  assert.equal(typeof before.x, 'number')
  await page.mouse.move(x, y)
  await page.mouse.down()
  try {
    await page.mouse.move(x + 64, y, { steps: 5 })
    const preview = await read()

    assert.equal(preview.id, before.id)
    assert.notEqual(preview.x, before.x)
    assert.equal(preview.authored, before.authored)
    assert.equal(preview.revision, before.revision)
  } finally {
    await page.mouse.up()
  }

  const after = await read()

  assert.equal(after.revision, before.revision + 1)
  assert.equal(after.x, after.authored)
  assert.notEqual(after.x, before.x)
  await page.evaluate(() => globalThis.a.undo())
  assert.equal((await read()).authored, before.authored)
}

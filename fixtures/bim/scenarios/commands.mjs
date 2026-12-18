import assert from 'node:assert/strict'

export async function commands(page) {
  const result = await page.evaluate(async () => {
    const { a, id } = globalThis
    const y = [],
      revisions = []

    a.select([id])
    const offY = a.observe('y', (v) => y.push(v))
    const offRevision = a.observe('revision', (v) => revisions.push(v))

    a.updateMember(id, { x: 8 })
    a.updateMember(id, { x: 7 })
    offY()
    offRevision()

    const other = await a.createComponent('slab')

    a.select([id, other])
    const mixed = a.read('x')
    const group = a.group()
    const center = a.read('x')

    a.editSelection({ property: 'position', axis: 0 }, String(center + 1))
    const moved = a.getMember(id).position[0]

    await a.undo()
    const restored = a.getMember(id).position[0]

    a.select([group])
    a.ungroup()
    a.remove([other])
    a.select([])

    return {
      y: y.length,
      commits: revisions.length - 1,
      mixed,
      moved,
      restored
    }
  })

  assert.deepEqual(result, {
    y: 1,
    commits: 2,
    mixed: 'mixed',
    moved: 8,
    restored: 7
  })
  const viewport = page.locator('#left #viewport')

  await page.evaluate(() => {
    globalThis.keys = 0
    globalThis.off = globalThis.a.registerShortcut('KeyQ', () => {
      globalThis.keys++
    })
  })
  await page.keyboard.press('q')
  assert.equal(await page.evaluate(() => globalThis.keys), 0)
  await viewport.focus()
  await page.keyboard.press('q')
  assert.equal(await page.evaluate(() => globalThis.keys), 1)
  await page.evaluate(() => globalThis.off())
  await page.keyboard.press('q')
  assert.equal(await page.evaluate(() => globalThis.keys), 1)
}

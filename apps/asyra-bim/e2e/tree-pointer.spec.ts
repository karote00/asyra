import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (let i = 0; i < 4; i++) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 250, y: 250 } })
    await expect(page.locator('#mode-select')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  }
})

test('tree blank click clears a Shift range without document history', async ({
  page
}) => {
  const rows = page.locator('#members [data-id]')

  await rows.nth(0).click()
  await rows.nth(2).click({ modifiers: ['Shift'] })
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(3)
  const history = await page.evaluate(() =>
    window.modelStudio.core.getUndoHistoryDepth()
  )

  await page.locator('#members').click({ position: { x: 60, y: 210 } })
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(0)
  expect(
    await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
  ).toBe(history)
})

test('tree blank-origin marquee selects intersected rows and suppresses text selection', async ({
  page
}) => {
  const box = await page.locator('#members').boundingBox()

  if (!box) {
    throw new Error('Missing tree')
  }

  await page.mouse.move(box.x + 150, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 30, box.y + 40, { steps: 15 })
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(3)
  await page.mouse.up()
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(3)
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('')
})

for (const interruption of ['pointercancel', 'lostpointercapture', 'blur']) {
  test(`tree marquee keeps applied selection on ${interruption}`, async ({
    page
  }) => {
    const host = page.locator('#members')
    const rows = host.locator('[data-id][aria-pressed="true"]')
    const box = await host.boundingBox()

    if (!box) {
      throw new Error('Missing tree')
    }

    const history = await page.evaluate(() =>
      window.modelStudio.core.getUndoHistoryDepth()
    )

    await page.mouse.move(box.x + 150, box.y + 200)
    await page.mouse.down()
    await page.mouse.move(box.x + 30, box.y + 40, { steps: 10 })
    await expect(rows).toHaveCount(3)

    const selection = () =>
      rows.evaluateAll((items) =>
        items.map((item) => item.getAttribute('data-id'))
      )

    const before = await selection()

    if (interruption === 'blur') {
      await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    } else {
      await host.dispatchEvent(interruption, { pointerId: 1 })
    }

    await expect(page.locator('[data-tree-marquee]')).toHaveCount(0)
    await page.mouse.up()
    expect(await selection()).toEqual(before)
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(history)
  })
}

test('tree row drag reorders without marquee or changing poses and supports Undo', async ({
  page
}) => {
  const rows = page.locator('#members [data-id]')
  const before = await rows.evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.id)
  )
  const state = await page.evaluate(() => ({
    history: window.modelStudio.core.getUndoHistoryDepth(),
    members: Object.fromEntries(
      [...window.modelStudio.model.rows].map(([id, row]) => [id, row.member])
    )
  }))
  const first = await rows.nth(0).boundingBox()
  const last = await rows.nth(3).boundingBox()

  if (!first || !last) {
    throw new Error('Missing rows')
  }

  await page.mouse.move(first.x + 70, first.y + 16)
  await page.mouse.down()
  await page.mouse.move(last.x + 70, last.y + 32, { steps: 15 })
  await expect(page.locator('[data-tree-marquee]')).toBeHidden()
  await page.mouse.up()
  await expect
    .poll(() =>
      rows.evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.id)
      )
    )
    .toEqual([...before.slice(1), before[0]])
  expect(
    await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
  ).toBe(state.history + 1)
  expect(
    await page.evaluate(() =>
      Object.fromEntries(
        [...window.modelStudio.model.rows].map(([id, row]) => [id, row.member])
      )
    )
  ).toEqual(state.members)
  await page.click('#undo')
  await expect
    .poll(() =>
      rows.evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.id)
      )
    )
    .toEqual(before)
  await page.click('#redo')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect
    .poll(() =>
      rows.evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.id)
      )
    )
    .toEqual([...before.slice(1), before[0]])
})

test('Escape retains the new tree marquee selection and selected rows move together', async ({
  page
}, info) => {
  const rows = page.locator('#members [data-id]')

  await rows.nth(0).click()
  await rows.nth(1).click({ modifiers: ['Meta'] })
  const ids = await rows.evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.id)
  )
  const box = await page.locator('#members').boundingBox()

  if (!box) {
    throw new Error('Missing tree')
  }

  await page.mouse.move(box.x + 180, box.y + 210)
  await page.mouse.down()
  await page.mouse.move(box.x + 40, box.y + 75, { steps: 10 })

  const selected = () =>
    page
      .locator('#members [data-id][aria-pressed="true"]')
      .evaluateAll((items) =>
        items.map((item) => (item as HTMLElement).dataset.id)
      )

  expect(await selected()).toEqual(ids.slice(2))
  await page.screenshot({ path: info.outputPath('marquee.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-tree-marquee]')).toHaveCount(0)
  await page.mouse.up()
  expect(await selected()).toEqual(ids.slice(2))
  await page.keyboard.press('Escape')
  await expect.poll(selected).toEqual([])
  await rows.nth(0).click()
  await rows.nth(1).click({ modifiers: ['Meta'] })
  await page.mouse.move(box.x + 70, box.y + 16)
  await page.mouse.down()
  await page.mouse.move(box.x + 70, box.y + 134, { steps: 10 })
  await page.screenshot({ path: info.outputPath('reorder.png') })
  await page.mouse.up()
  await expect
    .poll(() =>
      rows.evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.id)
      )
    )
    .toEqual([...ids.slice(2), ...ids.slice(0, 2)])
})

test('tree row can enter a group without changing geometry or pose', async ({
  page
}, info) => {
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 250, y: 250 } })
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  const id = await page.evaluate(
    () =>
      window.modelStudio.core.getUIProperty<string[]>('model.selected-ids')?.[0]
  )
  const target = page.locator('#members [data-id][data-group="true"]').first()
  const parent = await target.getAttribute('data-id')
  const workspaceId = await page.evaluate(() =>
    window.modelStudio.core.getCurrentWorkspaceId()
  )

  expect(workspaceId).toBeTruthy()
  const source = page.locator(`#members [data-id][data-id="${id}"]`)
  const a = await source.boundingBox()
  const b = await target.boundingBox()

  if (!a || !b || !id || !parent) {
    throw new Error('Missing group target')
  }

  const before = await page.evaluate(
    (id) => ({
      member: window.modelStudio.model.rows.get(id)?.member,
      builds: window.modelStudio.model.preparation.builds
    }),
    id
  )

  await page.mouse.move(a.x + 80, a.y + 16)
  await page.mouse.down()
  await page.mouse.move(b.x + 80, b.y + 17, { steps: 10 })
  await page.screenshot({ path: info.outputPath('group-drop.png') })
  await page.mouse.up()
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.modelStudio?.core.getElementMetadata(id)?.parentId,
        id
      )
    )
    .toBe(parent)
  expect(
    await page.evaluate(
      (id) => ({
        member: window.modelStudio.model.rows.get(id)?.member,
        builds: window.modelStudio.model.preparation.builds
      }),
      id
    )
  ).toEqual(before)
  await page.click('#undo')
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.modelStudio?.core.getElementMetadata(id)?.parentId,
        id
      )
    )
    .toBe(workspaceId)
})

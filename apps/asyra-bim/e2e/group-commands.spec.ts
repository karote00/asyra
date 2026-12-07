import { test, expect } from '@playwright/test'

test('group commands preserve roots, duplicate hierarchy and undo deletion', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (let i = 0; i < 2; i++) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  }

  await page.locator('#viewport').focus()
  await page.keyboard.press('Meta+a')
  await page.keyboard.press('Meta+g')
  await expect(page.locator('#members [data-group]')).toHaveCount(1)
  const group = await page.evaluate(
    () =>
      window.modelStudio.core.getUIProperty<string[]>('model.selected-ids')?.[0]
  )
  const original = await page.evaluate(
    (id) => window.modelStudio.model.hierarchy.rows.get(id ?? '')?.children,
    group
  )

  expect(original).toHaveLength(2)
  await page.keyboard.press('Meta+d')
  const copy = await page.evaluate(
    () =>
      window.modelStudio.core.getUIProperty<string[]>('model.selected-ids')?.[0]
  )

  expect(copy).not.toBe(group)
  await expect(page.locator('#count')).toHaveText('4')
  expect(
    await page.evaluate(
      (id) =>
        window.modelStudio.model.hierarchy.rows.get(id ?? '')?.children.length,
      copy
    )
  ).toBe(2)
  await page.keyboard.press('Backspace')
  await expect(page.locator('#count')).toHaveText('2')
  expect(
    await page.evaluate(
      (id) => window.modelStudio.model.hierarchy.rows.has(id ?? ''),
      copy
    )
  ).toBe(false)
  await page.keyboard.press('Meta+z')
  await expect(page.locator('#count')).toHaveText('4')
  await page
    .locator(`#members [data-id="${group}"]`)
    .click({ position: { x: 110, y: 17 } })
  await page.keyboard.press('Meta+Shift+g')
  expect(
    await page.evaluate(
      (id) => window.modelStudio.model.hierarchy.rows.has(id ?? ''),
      group
    )
  ).toBe(false)
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.selected-ids')
    )
  ).toEqual(original)
  await page.click('#undo')
  expect(
    await page.evaluate(
      (id) => window.modelStudio.model.hierarchy.rows.get(id ?? '')?.children,
      group
    )
  ).toEqual(original)
})

test('duplicate preserves nested metadata and child order without flattening', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (let i = 0; i < 2; i++) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  }

  const result = await page.evaluate(() => {
    const r = window.modelStudio
    const ids = [...r.model.rows.keys()]

    r.actions.selectMany(ids)
    const inner = r.actions.group()

    r.actions.selectMany([inner])
    const outer = r.actions.group()

    r.actions.metadata(ids[0], { lock: true, visible: false })
    r.actions.selectMany([outer])
    const [copy] = r.actions.duplicate()
    const child = r.model.hierarchy.rows.get(copy)?.children[0]
    const leaves = r.model.hierarchy.rows.get(child ?? '')?.children ?? []

    return {
      tree: [...r.model.hierarchy.rows],
      copy,
      child,
      leaves,
      count: leaves.length,
      metadata: r.core.getElementMetadata(leaves[0]),
      original: r.core.getElementMetadata(ids[0])
    }
  })

  expect(result.count, JSON.stringify(result)).toBe(2)
  expect(result.metadata).toMatchObject({ lock: true, visible: false })
  expect(result.original).toMatchObject({ lock: true, visible: false })
})

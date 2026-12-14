import { test, expect } from '@playwright/test'

test(
  'group selection preserves identity and Shift spans visible group rows',
  { tag: '@full-model' },
  async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#bridge')
    await expect(page.locator('#count')).toHaveText('6921')
    const rows = page.locator('#members [data-group][aria-level="2"]')
    const ids = await rows.evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.id)
    )

    expect(ids.length).toBeGreaterThan(2)
    await rows.nth(0).click({ position: { x: 110, y: 17 } })
    expect(
      await page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.selected-ids')
      )
    ).toEqual([ids[0]])
    await rows
      .nth(2)
      .click({ position: { x: 110, y: 17 }, modifiers: ['Shift'] })
    expect(
      await page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.selected-ids')
      )
    ).toEqual(ids.slice(0, 3))
    await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true')
    await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'false')
    await page.click('#focus')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
  }
)

test('one group has a live center and only selected roots own the inspector and tree selection', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (const x of [230, 440]) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x, y: 280 } })
  }

  const [a, b, group] = await page.evaluate(() => {
    const r = window.modelStudio
    const ids = [...r.model.rows.keys()]

    r.actions.selectMany(ids)

    return [...ids, r.actions.group()]
  })

  const row = (id: string) => page.locator('#members [data-id="' + id + '"]')

  const selected = () =>
    page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.selected-ids')
    )

  const x = page.locator('[name=position-0]')

  const positions = () =>
    page.evaluate(() =>
      [...window.modelStudio.model.rows.values()].map((row) => [
        ...row.member.position
      ])
    )

  const center = () =>
    page.evaluate((id) => {
      const bounds = window.modelStudio.model.readBounds(id)

      if (!bounds) {
        throw new Error('Expected the selected group to have bounds')
      }

      return bounds.min.map((v, i) => (v + bounds.max[i]) / 2)
    }, group)

  await expect.poll(selected).toEqual([group])
  const original = await positions()
  const origin = await center()

  for (let i = 0; i < 3; i++) {
    const input = page.locator('[name=position-' + i + ']')

    await expect(input).not.toHaveValue('')
    expect(Number(await input.inputValue())).toBeCloseTo(origin[i], 4)
  }

  await expect(page.locator('[name=fill-color]')).toHaveCount(0)
  const canvas = await page.locator('#viewport').boundingBox()

  if (!canvas) {
    throw new Error('Expected the modeling viewport')
  }

  await page.mouse.move(canvas.x + 230, canvas.y + 280)
  await page.mouse.down()
  await page.mouse.move(canvas.x + 299, canvas.y + 312, { steps: 6 })
  await expect
    .poll(async () => (await center())[0])
    .not.toBeCloseTo(origin[0], 4)
  await expect
    .poll(async () => Number(await x.inputValue()))
    .toBeCloseTo((await center())[0], 4)
  await expect.poll(selected).toEqual([group])
  const held = await positions()

  expect(held).not.toEqual(original)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(positions).toEqual(held)
  await expect.poll(selected).toEqual([])
  await page.evaluate(() => window.modelStudio.actions.undo())
  await expect.poll(positions).toEqual(original)
  await row(group).click({ position: { x: 110, y: 16 } })
  await expect
    .poll(async () => Number(await x.inputValue()))
    .toBeCloseTo(origin[0], 4)
  await x.fill(String(origin[0] + 5))
  await x.press('Enter')
  await expect
    .poll(async () => (await positions())[0][0])
    .toBeCloseTo(original[0][0] + 5, 5)
  const moved = await positions()

  moved.forEach((pos, i) => {
    expect(pos[0]).toBeCloseTo(original[i][0] + 5, 5)
    expect(pos.slice(1)).toEqual(original[i].slice(1))
  })
  await expect.poll(selected).toEqual([group])
  await page.locator('#viewport').focus()
  await page.keyboard.press('Meta+z')
  await expect.poll(positions).toEqual(original)
  await expect
    .poll(async () => Number(await x.inputValue()))
    .toBeCloseTo(origin[0], 4)
  if ((await row(group).getAttribute('aria-expanded')) === 'false') {
    await row(group).locator('button').first().click()
  }

  const click = (id: string, modifiers: ('Meta' | 'Shift')[] = []) =>
    row(id).click({ position: { x: 110, y: 16 }, modifiers })

  await expect(row(a)).toHaveAttribute('data-selection-relation', 'descendant')
  await expect(row(a)).toHaveAttribute('aria-selected', 'false')
  await click(a, ['Meta'])
  await expect.poll(selected).toEqual([a])
  await expect(row(group)).toHaveAttribute(
    'data-selection-relation',
    'ancestor'
  )
  await expect(row(group)).toHaveAttribute('aria-selected', 'false')

  const appearance = (id: string) =>
    row(id).evaluate((el) => {
      const style = getComputedStyle(el)

      return [style.backgroundColor, style.boxShadow].join(' ')
    })

  await page.mouse.move(4, 4)
  expect(
    new Set(
      await Promise.all([appearance(group), appearance(a), appearance(b)])
    ).size
  ).toBe(3)
  await expect(row(b)).not.toHaveAttribute('data-selection-relation')
  await click(b, ['Meta'])
  await expect.poll(selected).toEqual([group])
  await expect(row(b)).toHaveAttribute('data-selection-relation', 'descendant')
  await click(a)
  await click(b, ['Shift'])
  await expect.poll(selected).toEqual([group])
  await click(b)
  await click(group, ['Meta'])
  await expect.poll(selected).toEqual([group])
})

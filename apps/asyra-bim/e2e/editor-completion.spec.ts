import { readStoredModel } from './stored-model.js'
import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
})

test('hidden and locked members are excluded from canvas marquee', async ({
  page
}) => {
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  for (const flags of [
    { visible: false, lock: false },
    { visible: true, lock: true }
  ]) {
    const selected = await page.evaluate((flags) => {
      const r = window.modelStudio
      const id = [...r.model.rows.keys()][0]

      r.actions.metadata(id, flags)
      r.actions.select(null)
      r.actions.selectArea({
        start: { x: -10000, y: -10000 },
        end: { x: 10000, y: 10000 }
      })

      return r.core.getUIProperty('model.selected-ids')
    }, flags)

    expect(selected).toEqual([])
  }
})

test('theme persists and shared controls receive the theme class', async ({
  page
}) => {
  await page.click('#theme')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator('#status')).toContainText('Ready')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test('Undo during creation reverses the interrupted commit and leaves later pointer samples inert', async ({
  page
}) => {
  await page.click('#create-box')
  const b = await page.locator('#viewport').boundingBox()

  if (!b) {
    throw new Error('Missing viewport')
  }

  await page.mouse.move(b.x + 200, b.y + 200)
  await page.mouse.down()
  await page.mouse.move(b.x + 260, b.y + 240)
  await page.keyboard.press('ControlOrMeta+z')
  await page.mouse.move(b.x + 300, b.y + 260)
  await page.mouse.up()
  expect(await page.evaluate(() => window.modelStudio.model.rows.size)).toBe(0)
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  expect(await page.evaluate(() => window.modelStudio.model.rows.size)).toBe(1)
})

test('tree sibling positions and keyboard focus follow hierarchy', async ({
  page
}) => {
  for (let i = 0; i < 3; i++) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  }

  await page.evaluate(() => {
    const r = window.modelStudio

    r.actions.selectMany([...r.model.rows.keys()].slice(0, 2))
    r.actions.group()
  })
  const group = page.locator('#members [data-group]')

  // The transaction has returned. A stale sibling count is an invalid
  // projection, not a reason to wait for an unrelated tree event.
  const positions = () =>
    page
      .locator('#members [role=treeitem]')
      .evaluateAll((rows) =>
        rows.map((row) =>
          ['aria-level', 'aria-posinset', 'aria-setsize'].map((name) =>
            Number(row.getAttribute(name))
          )
        )
      )

  const grouped = [
    [1, 1, 2],
    [2, 1, 2],
    [2, 2, 2],
    [1, 2, 2]
  ]

  expect(await positions()).toEqual(grouped)
  await page.click('#undo')
  expect(await positions()).toEqual([
    [1, 1, 3],
    [1, 2, 3],
    [1, 3, 3]
  ])
  await page.click('#redo')
  expect(await positions()).toEqual(grouped)
  await group.focus()
  await page.keyboard.press('ArrowDown')
  await expect(
    page.locator('#members [role=treeitem][tabindex="0"]')
  ).toHaveCount(1)
})

test('wall openings use structured numeric fields instead of JSON', async ({
  page
}) => {
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  const initialWidth = await page.evaluate(() => {
    const r = window.modelStudio
    const id = [...r.model.rows.keys()][0]

    r.actions.edit(id, {
      geometry: {
        kind: 'wall',
        width: 5,
        height: 3,
        thickness: 0.2,
        openings: [{ x: 1, y: 0.5, width: 1, height: 2 }]
      }
    })

    return document.querySelector<HTMLInputElement>(
      '[name="geometry-openings-0-width"]'
    )?.value
  })

  expect(initialWidth).toBe('1')
  await expect(page.locator('#fields')).not.toContainText('JSON')
  const width = page.locator('[name="geometry-openings-0-width"]')

  await expect(width).toBeVisible()
  await width.fill('1.2')
  await width.press('Enter')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.geometry
    )
  ).toMatchObject({ openings: [{ width: 1.2 }] })
})

for (const interruption of [
  'escape',
  'blur',
  'capture',
  'tool',
  'dialog',
  'load'
] as const) {
  test(`creation interruption ${interruption} settles before the next edit`, async ({
    page
  }) => {
    await page.evaluate(() => window.modelStudio.actions.save())
    const savedDocument = await readStoredModel(page)

    if (!savedDocument) {
      throw new Error('Missing saved model')
    }

    await page.click('#create-box')
    const b = await page.locator('#viewport').boundingBox()

    if (!b) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(b.x + 200, b.y + 200)
    await page.mouse.down()
    await page.mouse.move(b.x + 270, b.y + 250)
    if (interruption === 'escape') {
      await page.keyboard.press('Escape')
    } else if (interruption === 'tool') {
      await page.keyboard.press('c')
    } else if (interruption === 'dialog') {
      await page.keyboard.press('ControlOrMeta+b')
    } else {
      await page.evaluate(
        async ({ kind, savedDocument }) => {
          if (kind === 'blur') {
            window.dispatchEvent(new Event('blur'))
          } else if (kind === 'capture') {
            document
              .querySelector('#viewport')
              ?.dispatchEvent(
                new PointerEvent('pointercancel', { pointerId: 1 })
              )
          } else {
            const r = window.modelStudio

            await r.actions.load(savedDocument)
          }
        },
        { kind: interruption, savedDocument }
      )
    }

    await page.mouse.up()
    expect(await page.evaluate(() => window.modelStudio.model.rows.size)).toBe(
      interruption === 'load' ? 0 : 1
    )
    if (interruption === 'dialog') {
      await page.keyboard.press('Escape')
    }

    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(interruption === 'load' ? 1 : 2)
  })
}

test('deleting a focused tree row transfers focus to the remaining row', async ({
  page
}) => {
  for (let i = 0; i < 2; i++) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  }

  const row = page.locator('#members [role=treeitem]').first()

  await row.click()
  await row.focus()
  await page.keyboard.press('Delete')
  await expect(page.locator('#members [role=treeitem]')).toHaveCount(1)
  await expect(page.locator('#members [role=treeitem]')).toBeFocused()
})

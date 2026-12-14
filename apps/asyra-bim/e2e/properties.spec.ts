import { test, expect } from '@playwright/test'
import { createColumn } from './member-input'

test('direct properties omit redundant controls and commit fields with atomic history', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const panel = page.getByRole('complementary', { name: 'Member properties' })

  await expect(panel.getByText('Properties', { exact: true })).toHaveCount(0)
  await expect(
    panel.locator(
      '[name="name"], details, #apply, #cancel, #duplicate, #delete'
    )
  ).toHaveCount(0)
  await expect(panel.locator('[name="role"]')).toBeVisible()
  const height = panel.locator('[name="geometry-height"]')

  await height.fill('6.125')
  await height.press('Enter')
  await expect(height).toHaveValue('6.125')
  await page.click('#undo')
  await expect(height).toHaveValue('3')
  await page.click('#redo')
  await expect(height).toHaveValue('6.125')
  await height.fill('-1')
  await height.press('Enter')
  await expect(page.locator('#status')).toContainText('Not applied')
  await height.press('Escape')
  await expect(height).toHaveValue('6.125')
  await page.locator('[name="fill-color"]').fill('#336699')
  await page.locator('[name="fill-color"]').press('Enter')
  await page.locator('[name="fill-opacity"]').fill('45')
  await page.locator('[name="fill-opacity"]').press('Enter')
  await expect(page.locator('#saved')).toHaveText('Saved')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.fill
    )
  ).toEqual({ kind: 'solid', color: '#336699', opacity: 0.45 })
  await page.getByTestId('member-fill-trigger').click()
  await expect(page.getByTestId('member-fill-panel')).toBeVisible()
  await expect(page.getByTestId('member-fill-hex')).toHaveValue('336699')
  await page.locator('[data-color-control="format"]').selectOption('rgb')
  await expect(page.locator('[data-color-channel="0"]')).toHaveValue('51')
  await page.locator('[data-color-control="format"]').selectOption('hex')
  await page.screenshot({
    path: info.outputPath('properties-fill-desktop.png')
  })
  await page.keyboard.press('Escape')
  await page.locator('#viewport').focus()
  await page.keyboard.press('Control+d')
  await expect(page.locator('#count')).toHaveText('2')
  await page.keyboard.press('Delete')
  await expect(page.locator('#count')).toHaveText('1')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#count')).toHaveText('1')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.fill.opacity
    )
  ).toBe(0.45)
  await page.locator('.member').first().click()
  await page.setViewportSize({ width: 390, height: 900 })
  await page.click('#pane-properties')
  await page.click('#theme')
  await page.getByTestId('member-fill-trigger').click()
  await page.screenshot({
    path: info.outputPath('properties-fill-narrow-dark.png')
  })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
})

test('direct properties migrate legacy colors and retain geometry across Fill history', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const result = await page.evaluate(async () => {
    const initial = window.modelStudio
    const codecPath = '/src/persistence/member-properties.ts'
    const { toStoredMemberProperties } = await import(
      /* @vite-ignore */ codecPath
    )
    const raw = toStoredMemberProperties(await initial.core.save())
    const before = [...initial.model.rows.values()][0]
    const props = raw.props as unknown as Record<
      string,
      Record<string, unknown>
    >

    for (const [propertyId, p] of Object.entries(props)) {
      const { id, type, fill: _fill, scale: _scale, ...data } = p

      props[propertyId] = { id, type, data: { ...data, color: 0x123456 } }
    }

    const serialized = JSON.stringify({ version: '1.0.0', core: raw })

    await initial.actions.load(serialized)
    const r = window.modelStudio
    const migrated = r.model.rows.get(before.id)

    if (!migrated) {
      throw new Error('Missing migrated member')
    }

    const builds = r.model.preparation.builds
    const migratedFill = migrated.member.fill
    const shape = migrated.shape

    r.actions.edit(before.id, {
      ...migrated.member,
      fill: { kind: 'solid', color: '#abcdef', opacity: 0.4 }
    })
    const edited = r.model.rows.get(before.id)

    await r.actions.undo()
    const undo = r.model.rows.get(before.id)?.member.fill

    await r.actions.redo()
    const redo = r.model.rows.get(before.id)?.member.fill
    const invalid = JSON.parse(serialized)

    Object.values(invalid.core.props).forEach((p) => {
      ;(p as { data: { color: number } }).data.color = -1
    })
    let rejected = false

    try {
      await r.actions.load(JSON.stringify(invalid))
    } catch {
      rejected = true
    }

    return {
      migrated: migratedFill,
      sameShape: shape === edited?.shape,
      builds: r.model.preparation.builds - builds,
      undo,
      redo,
      rejected,
      final: r.model.rows.get(before.id)?.member.fill
    }
  })

  expect(result.migrated).toEqual({
    kind: 'solid',
    color: '#123456',
    opacity: 1
  })
  expect(result.sameShape).toBe(true)
  expect(result.builds).toBe(0)
  expect(result.undo).toEqual(result.migrated)
  expect(result.redo).toEqual({ kind: 'solid', color: '#abcdef', opacity: 0.4 })
  expect(result.rejected).toBe(true)
  expect(result.final).toEqual(result.redo)
})

test('direct properties shared picker previews a continuous gesture as one undo action', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)

  const read = () =>
    page.evaluate(() => ({
      fill: [...window.modelStudio.model.rows.values()][0].member.fill,
      depth: window.modelStudio.core.getUndoHistoryDepth(),
      builds: window.modelStudio.model.preparation.builds
    }))

  const before = await read()

  await page.getByTestId('member-fill-trigger').click()
  const square = await page.getByTestId('member-fill-saturation').boundingBox()

  if (!square) {
    throw new Error('Missing shared saturation surface')
  }

  await page.mouse.move(
    square.x + square.width * 0.2,
    square.y + square.height * 0.2
  )
  await page.mouse.down()
  await page.mouse.move(
    square.x + square.width * 0.75,
    square.y + square.height * 0.65,
    { steps: 8 }
  )
  expect((await read()).fill).not.toEqual(before.fill)
  await page.mouse.up()
  const after = await read()

  expect(after.depth).toBe(before.depth + 1)
  expect(after.builds).toBe(before.builds)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('member-fill-panel')).toHaveCount(0)
  await page.click('#undo')
  expect((await read()).fill).toEqual(before.fill)
  await page.click('#redo')
  expect((await read()).fill).toEqual(after.fill)
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#count')).toHaveText('1')
  expect((await read()).fill).toEqual(after.fill)
})

test('direct properties Fill updates avoid model-wide budget scans', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const scans = await page.evaluate(() => {
    const r = window.modelStudio
    const [row] = r.model.rows.values()
    const values = r.model.rows.values.bind(r.model.rows)
    let count = 0

    r.model.rows.values = () => {
      count++

      return values()
    }

    try {
      r.actions.edit(row.id, {
        ...row.member,
        fill: { ...row.member.fill, color: '#123456' }
      })
    } finally {
      r.model.rows.values = values
    }

    return count
  })

  expect(scans).toBe(0)
})

test('direct properties picker owns keyboard focus and retires an interrupted drag', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.getByTestId('member-fill-trigger').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('#count')).toHaveText('1')
  const square = await page.getByTestId('member-fill-saturation').boundingBox()

  if (!square) {
    throw new Error('Missing saturation surface')
  }

  await page.mouse.move(square.x + 50, square.y + 50)
  await page.mouse.down()
  await page.mouse.move(square.x + 120, square.y + 90)
  await page.evaluate(() => window.modelStudio.actions.select(null))
  await page.mouse.up()
  await expect(page.getByTestId('member-fill-panel')).toHaveCount(0)
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.isTransactionBoundaryIdle()
    )
  ).toBe(true)
  await page.locator('.member').first().click()
  await page.locator('[name="geometry-height"]').fill('7')
  await page.locator('[name="geometry-height"]').press('Enter')
  await page.click('#undo')
  await expect(page.locator('[name="geometry-height"]')).toHaveValue('3')
})

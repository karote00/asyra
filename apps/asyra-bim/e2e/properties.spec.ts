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
  await page
    .getByRole('button', { name: 'Fill color picker', exact: true })
    .click()
  await expect(page.getByRole('dialog', { name: 'Fill color' })).toBeVisible()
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
  await page
    .getByRole('button', { name: 'Fill color picker', exact: true })
    .click()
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
    const r = window.modelStudio
    const raw = await r.core.save()
    const before = [...r.model.rows.values()][0]
    const props = raw.props as unknown as Record<
      string,
      { data: Record<string, unknown> }
    >

    for (const p of Object.values(props)) {
      delete p.data.fill
      p.data.color = 0x123456
    }

    const serialized = JSON.stringify({ version: '1.0.0', core: raw })

    r.actions.load(serialized)
    const migrated = r.model.rows.get(before.id)

    if (!migrated) {
      throw new Error('Missing migrated member')
    }

    const builds = r.model.preparation.builds

    r.actions.edit(before.id, {
      ...migrated.member,
      fill: { kind: 'solid', color: '#abcdef', opacity: 0.4 }
    })
    const edited = r.model.rows.get(before.id)

    r.actions.undo()
    const undo = r.model.rows.get(before.id)?.member.fill

    r.actions.redo()
    const redo = r.model.rows.get(before.id)?.member.fill
    const invalid = JSON.parse(serialized)

    Object.values(invalid.core.props).forEach((p) => {
      ;(p as { data: { color: number } }).data.color = -1
    })
    let rejected = false

    try {
      r.actions.load(JSON.stringify(invalid))
    } catch {
      rejected = true
    }

    return {
      migrated: migrated?.member.fill,
      sameShape: migrated?.shape === edited?.shape,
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

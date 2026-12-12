import { test, expect } from '@playwright/test'

test('tree rename lock and visibility use canonical metadata with undo and reload', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  const row = page.locator('#members [data-id]').first()
  const id = await row.getAttribute('data-id')

  await row.click()
  await page.keyboard.press('F2')
  const input = row.getByRole('textbox', { name: 'Element name' })

  await input.fill('Renamed structure')
  await input.press('Enter')
  await expect(row).toContainText('Renamed structure')
  await row.getByRole('button', { name: 'Lock element', exact: true }).click()
  await expect(page.locator('#fields input[name="position-0"]')).toBeDisabled()
  await expect(page.getByTestId('member-fill-trigger')).toBeDisabled()
  expect(
    await page.evaluate(
      (id) => window.modelStudio.core.getElementMetadata(id ?? '')?.lock,
      id
    )
  ).toBe(true)
  expect(
    await page.evaluate((id) => {
      try {
        window.modelStudio.actions.edit(id ?? '', { position: [20, 20, 20] })

        return false
      } catch {
        return true
      }
    }, id)
  ).toBe(true)
  await row.getByRole('button', { name: 'Hide element', exact: true }).click()
  expect(
    await page.evaluate(
      (id) => window.modelStudio.core.getElementMetadata(id ?? '')?.visible,
      id
    )
  ).toBe(false)
  await page.click('#undo')
  expect(
    await page.evaluate(
      (id) => window.modelStudio.core.getElementMetadata(id ?? '')?.visible,
      id
    )
  ).toBe(true)
  await page.click('#redo')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#members [data-id]').first()).toContainText(
    'Renamed structure'
  )
  expect(
    await page.evaluate((id) => {
      const data = window.modelStudio.core.getElementMetadata(id ?? '')

      return { lock: data?.lock, visible: data?.visible }
    }, id)
  ).toEqual({ lock: true, visible: false })
})

test('inherited flags control actual canvas picking and preserve geometry', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  const result = await page.evaluate(async () => {
    const r = window.modelStudio
    const row = [...r.model.rows.values()][0]
    const group = r.actions.group()

    r.actions.fit()
    const point = row.bounds.min.map((v, i) => (v + row.bounds.max[i]) / 2) as [
      number,
      number,
      number
    ]

    const pick = async () => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const projected = r.core.projectSpatialPoint(point).point
      const viewport = document.querySelector('#viewport')

      if (!viewport) {
        throw new Error('Missing viewport')
      }

      const rect = viewport.getBoundingClientRect()

      if (!projected) {
        throw new Error('Missing projected point')
      }

      const picked = r.core.pickSpatialAtClientPoint({
        x: rect.left + projected.x,
        y: rect.top + projected.y
      })

      return picked?.kind === 'spatial' ? picked.hit.elementId : null
    }

    const before = await pick()
    const builds = r.model.preparation.builds

    r.actions.metadata(group, { visible: false })
    const hidden = await pick()

    r.actions.metadata(group, { visible: true, lock: true })
    const locked = await pick()

    r.actions.metadata(group, { lock: false })
    const restored = await pick()

    return {
      before,
      hidden,
      locked,
      restored,
      id: row.id,
      builds: r.model.preparation.builds - builds
    }
  })

  expect(result.before).toBe(result.id)
  expect(result.hidden).not.toBe(result.id)
  expect(result.locked).not.toBe(result.id)
  expect(result.restored).toBe(result.id)
  expect(result.builds).toBe(0)
})

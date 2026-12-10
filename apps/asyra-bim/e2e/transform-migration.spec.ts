import { expect as baseExpect, test } from '@playwright/test'
import { legacyTransformDocument } from '../src/persistence/__tests__/fixtures/legacy-transform.js'
const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('legacy reflected shear remains pickable and resizable through Undo and reopening', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.evaluate(
    async (encoded) => {
      await window.modelStudio.actions.load(encoded)
    },
    legacyTransformDocument([-2, 0.5, 0, 4, 0, 3, 0.25, 5, 0, 0, 0.5, 6])
  )
  await expect(page.locator('#count')).toHaveText('1')
  const before = await page.evaluate(async () => {
    const r = window.modelStudio

    r.actions.selectMany(['a'])
    r.actions.fit()
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    const row = r.model.rows.get('a')

    if (!row) {
      throw new Error('Missing migrated member')
    }

    const center = row.bounds.min.map((v, i) => (v + row.bounds.max[i]) / 2)
    const p = r.core.projectSpatialPoint(
      center as [number, number, number]
    ).point

    if (!p) {
      throw new Error('Missing projected center')
    }

    const host = document.querySelector('#viewport')

    if (!host) {
      throw new Error('Missing viewport')
    }

    const viewport = host.getBoundingClientRect()
    const hit = r.core.pickSpatialAtClientPoint({
      x: p.x + viewport.x,
      y: p.y + viewport.y
    })

    return {
      member: row.member,
      hit: hit?.kind === 'spatial' ? hit.hit.elementId : null
    }
  })

  expect(before.hit).toBe('a')
  expect(before.member.geometry.kind).toBe('affine-solid')
  expect(before.member).not.toHaveProperty('deformation')
  await expect(page.locator('[name="extent-0"]')).toBeVisible()
  await expect(page.locator('[name^="geometry-linear"]')).toHaveCount(0)
  const input = page.locator('[name="extent-0"]')
  const width = Number(await input.inputValue())

  await input.fill(String(width * 2))
  await input.press('Enter')
  const resized = await page.evaluate(
    () => window.modelStudio.model.rows.get('a')?.member
  )

  if (!resized) {
    throw new Error('Missing resized member')
  }

  expect(resized.geometry).toEqual(before.member.geometry)
  expect(resized.scale[0]).toBeCloseTo(before.member.scale[0] * 2, 10)
  await page.evaluate(async () => {
    await window.modelStudio.actions.undo()
  })
  expect(
    await page.evaluate(() => window.modelStudio.model.rows.get('a')?.member)
  ).toEqual(before.member)
  await page.evaluate(async () => {
    await window.modelStudio.actions.redo()
    await window.modelStudio.actions.save()
  })
  await page.reload()
  await expect(page.locator('#status')).toContainText('Ready')
  expect(
    await page.evaluate(() => window.modelStudio.model.rows.get('a')?.member)
  ).toEqual(resized)
})

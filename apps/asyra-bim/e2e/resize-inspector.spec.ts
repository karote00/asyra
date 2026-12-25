import { writeFile } from 'node:fs/promises'
import { test, expect as baseExpect } from '@playwright/test'

const expect = baseExpect.configure({ timeout: 0 })

test('effective extents edit the same canonical resized solid and survive history and reload', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  await page.mouse.move(box.x + 250, box.y + 250)
  await page.mouse.down()
  await page.mouse.move(box.x + 370, box.y + 330, { steps: 8 })
  const input = page.locator('[name="extent-0"]')
  const measured = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    const r = window.modelStudio
    const [id, row] = [...r.model.rows][0]

    return {
      id,
      extent: row.bounds.max[0] - row.bounds.min[0],
      active: r.core.getUIProperty('model.selected-ids'),
      hierarchy: r.model.hierarchy.rows.has(id)
    }
  })

  const evidencePath = info.outputPath('resize-ui-context.json')

  await writeFile(
    evidencePath,
    JSON.stringify(
      await page.evaluate(() => {
        const r = window.modelStudio
        const [id, row] = [...r.model.rows][0]

        return {
          values: r.core.getUIProperty('model.inspector-extents'),
          layout: r.core.getUIProperty('model.inspector-layout'),
          computed: r.core.getElementComputedData(id, ['scale', 'x', 'y', 'z']),
          modelScale: row.member.scale,
          extent: r.model.readObjectExtents(id, row.member)
        }
      })
    )
  )
  await info.attach('resize-ui-context', {
    path: evidencePath,
    contentType: 'application/json'
  })
  expect(measured.hierarchy).toBe(true)
  expect(measured.active).toEqual([measured.id])
  await expect(input).toHaveValue(
    String(Number(measured.extent.toPrecision(12)))
  )
  await page.mouse.up()
  const before = Number(await input.inputValue())

  expect(before).toBeCloseTo(
    await page.evaluate(() => {
      const row = [...window.modelStudio.model.rows.values()][0]

      return row.bounds.max[0] - row.bounds.min[0]
    }),
    5
  )

  await input.fill(String(before * 2))
  await input.press('Tab')
  expect(Number(await input.inputValue())).toBeCloseTo(before * 2, 5)
  const extent = await page.evaluate(() => {
    const row = [...window.modelStudio.model.rows.values()][0]

    return row.bounds.max[0] - row.bounds.min[0]
  })

  expect(extent).toBeCloseTo(before * 2, 5)
  await page.keyboard.press('Escape')
  await page.click('#undo')
  expect(
    await page.evaluate(() => {
      const row = [...window.modelStudio.model.rows.values()][0]

      return row.bounds.max[0] - row.bounds.min[0]
    })
  ).toBeCloseTo(before, 5)
  await expect(input).toHaveValue(String(before))
  expect(Number(await input.inputValue())).toBeCloseTo(before, 5)
  expect(
    await page.evaluate(() => {
      const row = [...window.modelStudio.model.rows.values()][0]

      return row.bounds.max[0] - row.bounds.min[0]
    })
  ).toBeCloseTo(before, 5)
  await page.click('#redo')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#count')).toHaveText('1')
  const after = await page.evaluate(() => {
    const row = [...window.modelStudio.model.rows.values()][0]

    return row.bounds.max[0] - row.bounds.min[0]
  })

  expect(after).toBeCloseTo(before * 2, 5)
})

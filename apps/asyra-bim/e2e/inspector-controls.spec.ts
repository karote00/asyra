import { test, expect as baseExpect } from '@playwright/test'
import { ViewKeys } from '../src/init/view-keys'

const expect = baseExpect.configure({ timeout: 0 })

test('position changes publish only consumed UI Context fields and retain mounted controls', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  const result = await page.evaluate(async (keys) => {
    const r = window.modelStudio
    const id = r.model.rows.keys().next().value

    if (!id) {
      throw new Error('Missing member')
    }

    const inputs = [...document.querySelectorAll('#properties input')]
    const changed: string[] = []
    const calls = { fields: 0, fill: 0, layout: 0 }
    const releases = [
      ...['position-0', 'position-1', 'position-2'].map((name) =>
        r.core.onUIPropertyChange(`model.inspector.${name}`, () => {
          calls.fields++
          changed.push(name)
        })
      ),
      r.core.onUIPropertyChange(keys.inspectorFill, () => calls.fill++),
      r.core.onUIPropertyChange(keys.inspectorLayout, () => calls.layout++)
    ]

    changed.length = 0
    calls.fields = calls.fill = calls.layout = 0
    try {
      r.actions.editMany([{ id, values: { position: [1, 2, 3] } }])
      await new Promise(requestAnimationFrame)

      return {
        calls,
        changed: changed.sort(),
        mounted: inputs.every(
          (input, index) =>
            input === document.querySelectorAll('#properties input')[index]
        )
      }
    } finally {
      releases.forEach((release) => release())
    }
  }, ViewKeys)

  expect(result).toEqual({
    calls: { fields: 3, fill: 0, layout: 0 },
    changed: ['position-0', 'position-1', 'position-2'],
    mounted: true
  })
  await expect(page.locator('[name=position-0]')).toHaveValue('1')
  await expect(page.locator('[name=position-1]')).toHaveValue('2')
  await expect(page.locator('[name=position-2]')).toHaveValue('3')
})

test('rotation uses degree fields and unchanged formatted values preserve exact dimensions', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  await expect(page.locator('#properties')).not.toContainText('JSON')
  await expect(page.locator('[name=rotation-0]')).toBeVisible()
  await page.locator('[name=rotation-0]').fill('90')
  await page.locator('[name=rotation-0]').press('Enter')
  const q = await page.evaluate(
    () => [...window.modelStudio.model.rows.values()][0].member.rotation
  )

  expect(q[0]).toBeCloseTo(Math.SQRT1_2, 10)
  expect(q[3]).toBeCloseTo(Math.SQRT1_2, 10)
  await page.click('#undo')
  await page.locator('[name=position-0]').fill('1.234567891234567')
  await page.locator('[name=position-0]').press('Enter')
  const before = await page.evaluate(() => ({
    member: [...window.modelStudio.model.rows.values()][0].member,
    history: window.modelStudio.core.getUndoHistoryDepth()
  }))

  await page.locator('[name=position-0]').focus()
  await page.locator('[name=position-0]').press('Tab')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member
    )
  ).toEqual(before.member)
  expect(
    await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
  ).toBe(before.history)
  await page.locator('[name=position-0]').fill('999')
  await page.locator('[name=position-0]').press('Escape')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member
    )
  ).toEqual(before.member)
})

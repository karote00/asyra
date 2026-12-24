import { test, expect } from '@playwright/test'

for (const kind of ['column', 'beam', 'slab', 'wall', 'pier']) {
  test(`parameter ${kind} drafts are inert and confirmation survives Undo and reopening`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const box = await page.locator('#viewport').boundingBox()

    await page.click(`#component-${kind}`)
    await expect(
      page.getByRole('dialog', { name: `Create ${kind}`, exact: false })
    ).toBeVisible()
    expect(await page.locator('#viewport').boundingBox()).toEqual(box)
    await expect(page.locator('#count')).toHaveText('0')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('#component-dialog')).not.toBeVisible()
    await expect(page.locator(`#component-${kind}`)).toBeFocused()
    await page.click(`#component-${kind}`)
    await page
      .getByRole('button', { name: 'Create component', exact: true })
      .click()
    await expect(page.locator('#count')).toHaveText('1')
    const original = await page.evaluate(() => {
      const r = window.modelStudio

      return {
        member: [...r.model.rows.values()][0].member,
        depth: r.core.getUndoHistoryDepth(),
        selected: r.core.getUIProperty('model.selected-ids')
      }
    })

    expect(original.member.role).toBe(kind)
    expect(original.depth).toBe(1)
    expect(original.selected).toHaveLength(1)
    await page.click('#undo')
    await expect(page.locator('#count')).toHaveText('0')
    await page.click('#redo')
    await expect(page.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(
        () => [...window.modelStudio.model.rows.values()][0].member
      )
    ).toEqual(original.member)
  })
}

test('beam dialog rejects invalid sections without losing input or changing the model', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.locator('#viewport').focus()
  await page.keyboard.press('Meta+b')
  await expect(page.locator('#component-dialog')).toBeVisible()
  await page.locator('#component-dialog input[name=web]').fill('2')
  await page
    .getByRole('button', { name: 'Create component', exact: true })
    .click()
  await expect(page.locator('#component-dialog [role=alert]')).toContainText(
    'Web'
  )
  await expect(page.locator('#component-dialog input[name=web]')).toHaveValue(
    '2'
  )
  await expect(page.locator('#count')).toHaveText('0')
  expect(
    await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
  ).toBe(0)
  await page.locator('#component-dialog input[name=web]').fill('.012')
  await page
    .getByRole('button', { name: 'Create component', exact: true })
    .click()
  await expect(page.locator('#count')).toHaveText('1')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.geometry.kind
    )
  ).toBe('i-section')
})

for (const width of [390, 1440]) {
  test(`component and geometry tools remain separate at ${width}px`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await expect(
      page.getByRole('group', { name: 'Geometry tools' }).getByRole('button')
    ).toHaveCount(2)
    await expect(
      page.getByRole('group', { name: 'BIM components' }).getByRole('button')
    ).toHaveCount(5)
    await page.click('#component-beam')
    await page.screenshot({ path: info.outputPath('component-dialog.png') })
    const dialog = await page.locator('#component-dialog').boundingBox()

    if (!dialog) {
      throw new Error('Missing component dialog')
    }

    expect(dialog.x).toBeGreaterThanOrEqual(0)
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(width)
    await page
      .getByRole('button', { name: 'Create component', exact: true })
      .click()
    await page.click('#focus')
    await page.mouse.move(width / 2, 400)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, 350)
    await page.keyboard.up('Control')
    await page.waitForTimeout(200)
    await page.screenshot({ path: info.outputPath('i-section.png') })
  })
}

test('component section switching and Enter use the latest local draft independently of camera', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.keyboard.press('3')
  const camera = await page.evaluate(() => window.modelStudio.getCamera())

  await page.click('#component-beam')
  const dialog = page.locator('#component-dialog')

  await dialog.locator('input[name=startX]').fill('10')
  await dialog.locator('input[name=endX]').fill('16')
  await dialog.locator('input[name=width]').fill('.8')
  await dialog.locator('select[name=section]').selectOption('tube')
  await dialog.locator('input[name=radius]').fill('.4')
  await dialog.locator('select[name=section]').selectOption('rectangle')
  await expect(dialog.locator('input[name=width]')).toHaveValue('.8')
  await dialog.locator('select[name=section]').selectOption('tube')
  await expect(dialog.locator('input[name=radius]')).toHaveValue('.4')
  await dialog.locator('input[name=thickness]').fill('.02')
  await dialog.locator('input[name=thickness]').press('Enter')
  await expect(dialog).not.toBeVisible()
  const state = await page.evaluate(() => ({
    member: [...window.modelStudio.model.rows.values()][0].member,
    camera: window.modelStudio.getCamera()
  }))

  expect(state.member.position).toEqual([10, 0, 0])
  expect(state.member.geometry).toMatchObject({
    kind: 'ring',
    height: 6,
    radius: 0.4
  })
  if (state.member.geometry.kind !== 'ring') {
    throw new Error('Expected tube geometry')
  }

  expect(state.member.geometry.innerRadius).toBeCloseTo(0.38, 12)
  expect(state.camera).toEqual(camera)
})

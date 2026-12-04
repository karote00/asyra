import { test, expect } from '@playwright/test'
test('draw a rectangle, edit its style and replay the edit', async ({
  page
}) => {
  const errors: string[] = []

  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
  })
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: 'Rectangle', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(350, 240)
  await page.mouse.down()
  await page.mouse.move(590, 400, { steps: 10 })
  await page.mouse.up()
  await expect(
    page.getByRole('complementary', { name: 'Object properties', exact: true })
  ).toBeVisible()
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('240')
  await page.getByLabel('Border style', { exact: true }).selectOption('dashed')
  await expect(page.getByLabel('Border style', { exact: true })).toHaveValue(
    'dashed'
  )
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Border style', { exact: true })).toHaveValue(
    'solid'
  )
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByLabel('Border style', { exact: true })).toHaveValue(
    'dashed'
  )
  await page.getByLabel('Border width', { exact: true }).fill('8')
  await page.mouse.click(800, 600)
  expect(errors).toEqual([])
  await page.screenshot({ path: 'test-results/rectangle-style.png' })
})

test('acknowledged local edits reopen with their style and text', async ({
  page
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Sticky note', exact: true }).click()
  await page.mouse.move(350, 240)
  await page.mouse.down()
  await page.mouse.move(550, 420)
  await page.mouse.up()
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .fill('Persisted workshop note')
  await page
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .press('ControlOrMeta+Enter')
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  const url = page.url()

  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Sticky note', exact: true })
  ).toBeVisible()
  expect(page.url()).toBe(url)
  await page.mouse.click(420, 300)
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  await expect(
    page.getByRole('textbox', { name: 'Edit text', exact: true })
  ).toHaveValue('Persisted workshop note')
})

test('resize and rotate controls commit once and restore through Undo', async ({
  page
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(350, 240)
  await page.mouse.down()
  await page.mouse.move(590, 400)
  await page.mouse.up()
  const resize = page.getByRole('button', { name: 'Resize bottom right' })

  await resize.hover()
  await page.mouse.down()
  await page.mouse.move(650, 440, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('300')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('240')
  const rotate = page.getByRole('button', { name: 'Rotate from ne' })

  await rotate.hover()
  await page.mouse.down()
  await page.mouse.move(500, 350, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByLabel('Rotation')).not.toHaveValue('0')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Rotation')).toHaveValue('0')
  await page.screenshot({ path: 'test-results/transform-controls.png' })
})

test('group, move, duplicate and ungroup preserve visible children after reload', async ({
  page
}) => {
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  for (const x of [350, 650]) {
    await page.getByRole('button', { name: 'Sticky note', exact: true }).click()
    await page.mouse.move(x, 260)
    await page.mouse.down()
    await page.mouse.move(x + 180, 420)
    await page.mouse.up()
  }

  await page.keyboard.down('Shift')
  await page.mouse.click(400, 300)
  await page.keyboard.up('Shift')
  await page.getByRole('button', { name: 'Group selection' }).click()
  await expect(
    page.getByRole('button', { name: 'Ungroup', exact: true })
  ).toBeVisible()
  await page.mouse.move(400, 300)
  await page.mouse.down()
  await page.mouse.move(450, 350, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('400')
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('424')
  await page.getByRole('button', { name: 'Ungroup', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Group selection', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Sticky note', exact: true })
  ).toBeVisible()
  await page.mouse.click(480, 370)
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('424')
  expect(errors).toEqual([])
  await page.screenshot({ path: 'test-results/group-reload.png' })
})

test('JSON transfer opens a new board and PNG captures the same rendered content', async ({
  page
}, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Sticky note', exact: true }).click()
  await page.mouse.move(350, 240)
  await page.mouse.down()
  await page.mouse.move(550, 420)
  await page.mouse.up()
  const original = page.url()
  const jsonDownload = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const json = await jsonDownload
  const jsonPath = testInfo.outputPath('board.json')

  await json.saveAs(jsonPath)
  const pngDownload = Promise.race([
    page.waitForEvent('download'),
    page
      .getByRole('alert')
      .waitFor({ state: 'visible' })
      .then(async () => {
        throw new Error(await page.getByRole('alert').innerText())
      })
  ])

  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  const png = await pngDownload

  await png.saveAs(testInfo.outputPath('board.png'))
  expect(await png.failure()).toBeNull()
  await page.getByLabel('Import JSON', { exact: true }).setInputFiles(jsonPath)
  await expect(page).not.toHaveURL(original)
  await expect(
    page.getByRole('button', { name: 'Sticky note', exact: true })
  ).toBeVisible()
  await page.mouse.click(420, 300)
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('200')
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  await expect(
    page.getByRole('textbox', { name: 'Edit text', exact: true })
  ).toHaveValue('New note')
})

test('read-only URL allows selection and export but rejects edit controls', async ({
  page
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.click(400, 300)
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  const url = new URL(page.url())

  url.searchParams.set('readonly', '1')
  await page.goto(url.href)
  await expect(
    page.getByRole('button', { name: 'Rectangle', exact: true })
  ).toBeDisabled()
  await page.mouse.move(440, 340)
  await page.mouse.down()
  await page.mouse.move(500, 400)
  await page.mouse.up()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('400')
  await expect(page.getByLabel('Width', { exact: true })).toBeDisabled()
  await expect(
    page.getByRole('button', { name: 'Export PNG', exact: true })
  ).toBeEnabled()
})

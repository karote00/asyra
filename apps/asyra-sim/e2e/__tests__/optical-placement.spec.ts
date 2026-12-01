import { expect, test } from '@playwright/test'
test('commits and undoes one head gesture within the supported optical plane', async ({
  page
}) => {
  await page.goto('/?example=lithography')
  await page.getByText('Projection heads and scan', { exact: true }).click()
  const input = page.getByLabel('Head x (µm)'),
    head = page.getByRole('button', { name: 'Move head 1' })

  await expect(input).toHaveValue('-0.48')
  const rect = await head.locator('text').boundingBox()

  if (!rect) {
    throw Error('Head grip is unavailable')
  }

  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 48, y - 12, { steps: 10 })
  await page.mouse.up()
  await expect(input).not.toHaveValue('-0.48')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(input).toHaveValue('-0.48')
  await expect(page.getByLabel('Head height (µm)')).toHaveValue('8')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 26, y + 10)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(input).toHaveValue('-0.48')
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true })
  ).toBeDisabled()
})

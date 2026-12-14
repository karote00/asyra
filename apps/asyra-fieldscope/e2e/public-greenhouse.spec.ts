import { expect, test } from '@playwright/test'

test('opens only the editable greenhouse on every public entry and keeps the crop controls', async ({
  page
}) => {
  test.setTimeout(0)
  const requests: string[] = []
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (
      /\.(?:glb|gltf|blend)(?:$|\?)|harvester|arm-bench|robot-components/i.test(
        request.url()
      )
    ) {
      requests.push(request.url())
    }
  })

  for (const url of ['/', '/?workspace=robot', '/?workspace=arm']) {
    await page.goto(url)
    const scene = page.getByTestId('scene')

    await expect(page.getByText('空間模型已就緒')).toBeVisible({ timeout: 0 })
    await expect(scene.locator('canvas')).toHaveCount(1)
    await expect(
      page.locator(
        'a[href*="workspace="],.bench-panel,.machine-guide,.run-panel'
      )
    ).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(
      /機器人|採收操作|手臂工作台/
    )
    for (const name of ['1914 小胡瓜', '玉女小蕃茄']) {
      const layer = page.getByLabel(name, { exact: true })

      await expect(layer).toBeChecked()
      await layer.uncheck()
      await expect(layer).not.toBeChecked()
      await layer.check()
    }

    const length = page.getByLabel('溫室縱向深度', { exact: true })

    await expect(length).toHaveValue('50')
    if (url === '/') {
      await length.fill('30')
      await length.press('Enter')
      await expect(length).toHaveValue('30')
      await page.getByRole('button', { name: '復原 ⌘Z', exact: true }).click()
      await expect(length).toHaveValue('50')
      await page.getByRole('button', { name: '重做 ⇧⌘Z', exact: true }).click()
      await expect(length).toHaveValue('30')
    }
  }

  expect(requests).toEqual([])
  expect(errors).toEqual([])
})

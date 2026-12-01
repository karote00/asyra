import { expect, type Page, type TestInfo } from '@playwright/test'
import { usesCpuSoftwareRenderer } from './renderer-environment'

export async function runRobotWorkspace(
  page: Page,
  testInfo: TestInfo,
  width: 390 | 1440,
  locale: 'zh-TW' | 'en'
) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1100 })
  if (usesCpuSoftwareRenderer) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }

  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByText('空間模型已就緒')).toBeVisible({
    timeout: testInfo.timeout
  })
  const sceneHost = page.getByTestId('scene')

  // The chassis publishes its image role after the first rendered frame.
  await sceneHost
    .getByRole('img', { name: '四足採收機器人' })
    .waitFor({ timeout: testInfo.timeout })
  if (locale === 'en') {
    await page
      .getByRole('combobox', { name: '語言', exact: true })
      .selectOption('en')
  }

  const en = locale === 'en'

  if (width < 1100) {
    await page
      .getByRole('button', {
        name: en ? 'Open editor panel' : '展開編輯面板',
        exact: true
      })
      .click()
  }

  await expect(
    page.getByRole('tab', { name: en ? 'Robot' : '機器人', exact: true })
  ).toHaveCount(0)
  await expect(
    sceneHost.getByRole('img', {
      name: en ? 'Quadruped harvester' : '四足採收機器人'
    })
  ).toBeVisible({ timeout: testInfo.timeout })
  await page
    .getByRole('button', {
      name: en ? 'Close editor panel' : '收合編輯面板',
      exact: true
    })
    .click()
  if (width >= 1100) {
    await page
      .getByRole('button', {
        name: en ? 'Close layers panel' : '收合圖層面板',
        exact: true
      })
      .click()
  }

  const workspace = page.locator('.scene-workspace')

  await workspace.evaluate(async (node) => {
    await Promise.all(
      node
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished)
    )
  })
  await expect(workspace).toHaveAttribute('data-left-open', 'false')
  await expect(workspace).toHaveAttribute('data-right-open', 'false')
  const scene = await page.getByTestId('scene').boundingBox()

  if (!scene) {
    throw new Error('Missing scene bounds after closing the panels')
  }

  expect(scene.width).toBeGreaterThan(width - 80)
  if (width === 390) {
    const hint = await workspace.locator('.camera-touch-hint').boundingBox()
    const lane = await workspace
      .getByText(en ? 'Soil lane in bay 3' : '第 3 棟行間土帶', { exact: true })
      .boundingBox()

    if (!hint || !lane) {
      throw new Error('Missing mobile scene labels')
    }

    expect(hint.y + hint.height).toBeLessThanOrEqual(lane.y)
  }

  if (!usesCpuSoftwareRenderer) {
    await sceneHost.screenshot({
      path: testInfo.outputPath('robot-closeup.png')
    })
  }

  expect(errors).toEqual([])
}

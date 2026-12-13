import { test } from '@playwright/test'
import { runRobotWorkspace } from './robot-cases'

test('robot workspace en at 1440px', async ({ page }, testInfo) => {
  test.setTimeout(0)
  await runRobotWorkspace(page, testInfo, 1440, 'en')
})

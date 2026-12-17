import { expect, type Page } from '@playwright/test'

/** Check the persistence acknowledgement on each side of a real reload. */
export async function reloadSavedProject(page: Page) {
  const status = page.getByTestId('persistence-status')

  const acknowledged = async () => {
    // Startup may still be opening the database. Surface terminal errors
    // immediately and let the browser group guard catch a stalled operation.
    await status
      .filter({ hasText: /^(Saved locally - |Save\/open error)/ })
      .waitFor({ state: 'visible', timeout: 0 })
    const message = await status.innerText()

    expect(message).toMatch(/^Saved locally - .+/)

    return message
  }

  const saved = await acknowledged()
  const project = new URL(page.url()).searchParams.get('projectId')

  expect(project).toBeTruthy()
  await page.reload()
  expect(await acknowledged()).toBe(saved)
  expect(new URL(page.url()).searchParams.get('projectId')).toBe(project)
}

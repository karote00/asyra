import { test, expect } from '@playwright/test'
import { ready } from './desk'

test('three independent surfaces render a linked exercise and report actual completions', async ({
  page
}, info) => {
  await ready(page)
  const performance = page.getByRole('button', { name: 'Frame performance' })

  await expect(performance).toContainText('FPS')
  await page.screenshot({ path: info.outputPath('console.png') })
  await performance.click()
  const records = page.locator('tbody tr')

  await expect(records).toHaveCount(3)
  for (const row of await records.all()) {
    expect(
      Number(await row.locator('td').nth(1).textContent())
    ).toBeGreaterThan(0)
  }

  await info.attach('frame sample', {
    body: JSON.stringify(await records.allTextContents()),
    contentType: 'application/json'
  })
})

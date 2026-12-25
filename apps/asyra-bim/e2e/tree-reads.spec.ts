import { test, expect } from './render-test.js'
import type { ModelRuntime } from '../src/init/runtime.js'

test('a search reads the current hierarchy once independently of the member count', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#multi-101')
  await expect(page.locator('#status')).toContainText('multi-101')
  await expect(page.locator('#count')).toHaveText('45625')
  const reads = await page.evaluate(() => {
    const { apis } = (window as Window & { modelStudio: ModelRuntime })
      .modelStudio
    const search = document.querySelector<HTMLInputElement>('#search')

    if (!search) {
      throw new Error('Missing search input')
    }

    const original = apis.getUIProperty
    let count = 0

    apis.getUIProperty = (key) => {
      if (key === 'elementDataMap') {
        count++
      }

      return original(key)
    }

    try {
      search.value = 'no such building or member'
      search.dispatchEvent(new Event('input', { bubbles: true }))

      return count
    } finally {
      apis.getUIProperty = original
    }
  })

  expect(reads).toBeLessThanOrEqual(1)
  await expect(page.locator('#members [data-id]')).toHaveCount(0)
  await page.locator('#search').fill('')
  await expect(page.locator('#members [data-id]').first()).toBeVisible()
})

test('fit uses the workspace bounds until a member changes', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#multi-101')
  await expect(page.locator('#status')).toContainText('multi-101')
  const counts = await page.evaluate(() => {
    const { model, actions } = (
      window as Window & { modelStudio: ModelRuntime }
    ).modelStudio
    const read = model.rows.get
    let calls = 0

    model.rows.get = (id: string) => {
      calls++

      return read(id)
    }

    try {
      actions.fit()
      calls = 0
      actions.fit()
      const repeat = calls
      const id = model.hierarchy.members[0]

      actions.edit(id, { position: [5000, 0, 0] })
      calls = 0
      actions.fit()

      return [repeat, calls]
    } finally {
      model.rows.get = read
    }
  })

  expect(counts[0]).toBeLessThanOrEqual(1)
  expect(counts[1]).toBeGreaterThan(1)
})

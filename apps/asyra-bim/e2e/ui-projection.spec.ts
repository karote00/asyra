import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { MIXED_STRING } from '@asyra/utils'
import { createColumn } from './member-input.js'

for (const count of [40, 160]) {
  test(`one selected member edit keeps UI reads bounded with ${count} selected members`, async ({
    page
  }, info) => {
    const errors: string[] = []

    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await createColumn(page)
    const result = await page.evaluate((count) => {
      const r = window.modelStudio
      const seed = [...r.model.rows.values()][0].member

      r.actions.add(
        Array.from({ length: count - 1 }, (_, i) => ({
          ...seed,
          name: `Member ${i}`,
          position: [i * 2, 0, 0] as const
        }))
      )
      const ids = [...r.model.rows.keys()]

      r.actions.selectMany(ids)
      const get = r.model.rows.get.bind(r.model.rows)
      let reads = 0

      r.model.rows.get = (id) => {
        reads++

        return get(id)
      }

      r.actions.edit(ids[0], { position: [123, 0, 0] })
      r.model.rows.get = get

      return {
        reads,
        value: r.core.getUIProperty<string>('model.inspector.position-0')
      }
    }, count)

    expect(result.value).toBe(MIXED_STRING)
    await expect(page.locator('[name=position-0]')).toHaveValue('')
    await expect(page.locator('[name=position-0]')).toHaveAttribute(
      'placeholder',
      'Mixed'
    )
    expect(errors).toEqual([])
    expect(result.reads).toBeLessThan(35)
    await writeFile(
      info.outputPath('ui-work.json'),
      JSON.stringify({ count, ...result })
    )
  })
}

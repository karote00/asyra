import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

/** Verify installed public editing, validation, history and durable route intent. */
export async function verifyRoutingIntent(page, arrowId) {
  const authored = [{ x: 550, y: 180, tangent: 0 }]
  const state = await page.evaluate(
    ({ id, authored }) => {
      const { editor } = globalThis.fixture

      editor.update([id], { waypoints: authored })
      let rejected = false

      try {
        editor.update([id], { waypoints: [{ x: 550, y: 180, tangent: 4 }] })
      } catch {
        rejected = true
      }

      return {
        rejected,
        waypoints: editor.getNode(id).waypoints,
        copy: editor.copy([id])[0].values.waypoints
      }
    },
    { id: arrowId, authored }
  )

  assert.equal(state.rejected, true)
  assert.deepEqual(state.waypoints, authored)
  assert.deepEqual(state.copy, authored)
  const frame = page.locator('[data-workspace-host]')

  await frame.getByRole('button', { name: 'Reset route', exact: true }).click()
  assert.deepEqual(
    await page.evaluate(
      (id) => globalThis.fixture.editor.getNode(id).waypoints,
      arrowId
    ),
    []
  )
  await page.evaluate(async () => {
    await globalThis.fixture.editor.undo()
    await globalThis.fixture.editor.flush()
  })
  await page.reload()
  await page.waitForFunction(() => globalThis.fixture)
  assert.deepEqual(
    await page.evaluate(
      (id) => globalThis.fixture.editor.getNode(id).waypoints,
      arrowId
    ),
    authored
  )
  await page.evaluate((id) => globalThis.fixture.editor.select([id]), arrowId)
  await expect(
    frame.getByRole('button', { name: 'Reset route', exact: true })
  ).toBeVisible()
}

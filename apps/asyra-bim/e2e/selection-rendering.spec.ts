import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { createColumn } from './member-input.js'
import { trackRenderWork } from './render-work.js'

test('selection and hover paint each edge once in the live spatial provider', async ({
  page
}, info) => {
  await trackRenderWork(page)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await createColumn(page)
  const evidence = await page.evaluate(async () => {
    const r = window.modelStudio
    const ids = [...r.model.rows.keys()]

    r.actions.edit(ids[1], { position: [4, 0, 0] })
    r.actions.fit()

    const frame = () =>
      new Promise<number>((resolve) => {
        const before = window.modelRenderWork.draws
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          resolve(window.modelRenderWork.draws - before)
        })

        r.core.getPresetDependencies().render.requestRender()
      })

    r.actions.selectMany([])
    r.actions.hover(null)
    await frame()
    const baseline = await frame()

    r.actions.selectMany([ids[0]])
    const selected = await frame()

    r.actions.hover(ids[1])
    const hovered = await frame()

    return {
      url: location.origin,
      viewport: [innerWidth, innerHeight],
      camera: r.getCamera(),
      members: ids.map((id) => ({ id, member: r.model.rows.get(id)?.member })),
      baseline,
      selected,
      hovered,
      feedback: r.getSelectionFeedback()
    }
  })

  expect(evidence.selected - evidence.baseline).toBe(12)
  expect(evidence.hovered - evidence.baseline).toBe(24)
  expect(evidence.feedback).toMatchObject({
    selected: 1,
    hovered: 1,
    edges: 24
  })
  await writeFile(
    info.outputPath('selection-state.json'),
    JSON.stringify(evidence, null, 2)
  )
  await page
    .locator('#viewport')
    .screenshot({ path: info.outputPath('selection-hover.png') })
  const cleared = await page.evaluate(async () => {
    const r = window.modelStudio

    return new Promise<ReturnType<typeof r.getSelectionFeedback>>((resolve) => {
      const release = r.core.subscribeToFrameComplete(() => {
        release()
        resolve(r.getSelectionFeedback())
      })

      r.actions.hover(null)
    })
  })

  expect(cleared).toMatchObject({ selected: 1, hovered: 0, edges: 12 })
  await page
    .locator('#viewport')
    .screenshot({ path: info.outputPath('selection-only.png') })
})

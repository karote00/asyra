import { writeFile } from 'node:fs/promises'
import { expect as baseExpect, test } from './render-test.js'
import { pickVisibleMember } from './landmark-input.js'
import { trackRenderWork } from './render-work.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} complete App maintains 60 Hz while dragging selected members`, async ({
    page
  }, info) => {
    await trackRenderWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#${demo}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    const point = await pickVisibleMember(page)
    const result = await page.evaluate(async (point) => {
      const r = window.modelStudio
      const rows = [...r.model.rows.values()]
      const canvas =
        document.querySelector<HTMLCanvasElement>('#viewport canvas')

      if (!canvas) {
        throw new Error('Missing full-resolution surface')
      }

      const native = canvas.getContext('webgpu')

      if (!native) {
        throw new Error('Missing WebGPU context')
      }

      const adapter = await navigator.gpu.requestAdapter()
      const backend = JSON.stringify(adapter?.info)
      const records = []

      for (const count of [1, 2]) {
        const ids = [
          point.id,
          ...rows
            .filter((row) => row.id !== point.id)
            .slice(0, count - 1)
            .map((row) => row.id)
        ]

        r.actions.selectMany(ids)
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
        const before = ids.map((id) => r.model.rows.get(id)?.member.position)
        const builds = r.model.preparation.builds,
          renderUpdates = window.renderCounters.elementUpdates
        let completed = 0
        const slots: number[] = []

        await r.actions.beginGesture(point, point.id)
        const release = r.core.subscribeToFrameComplete(() => completed++)

        for (let i = 0; i < 121; i++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame((timestamp) => {
              slots.push(timestamp)
              if (i < 120) {
                r.actions.updateGesture({
                  x: point.x + 1 + i * 0.1,
                  y: point.y + 0.5 + i * 0.05
                })
              }

              resolve()
            })
          )
        }

        release()
        await r.actions.finishGesture(true)
        const work = {
          builds: r.model.preparation.builds - builds,
          renderUpdates: window.renderCounters.elementUpdates - renderUpdates
        }
        const moved = ids.every(
          (id, i) =>
            JSON.stringify(r.model.rows.get(id)?.member.position) !==
            JSON.stringify(before[i])
        )

        await r.actions.undo()
        const undone = ids.every(
          (id, i) =>
            JSON.stringify(r.model.rows.get(id)?.member.position) ===
            JSON.stringify(before[i])
        )

        records.push({
          count,
          completed,
          span: slots[120] - slots[0],
          work,
          moved,
          undone
        })
      }

      return {
        members: rows.length,
        triangles: r.model.triangleCount,
        width: canvas.width,
        height: canvas.height,
        backend,
        records
      }
    }, point)

    await writeFile(
      info.outputPath('drag-performance.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.backend).not.toMatch(/SwiftShader|Software/i)
    for (const record of result.records) {
      expect.soft(record.moved && record.undone).toBe(true)
      expect.soft(record.work.builds).toBe(0)
      expect.soft(record.work.renderUpdates).toBe(120 * record.count)
      expect.soft(record.completed).toBeGreaterThanOrEqual(120)
      expect.soft(record.span).toBeLessThanOrEqual(2000.2)
    }
  })
}

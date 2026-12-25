import { writeFile } from 'node:fs/promises'
import { expect, type Page, type TestInfo } from './render-test.js'
import type { observeDragDelivery } from './drag-delivery.js'

export function captureAreaStart(page: Page, ids: string[]) {
  return page.evaluate((ids) => {
    const { model, core } = window.modelStudio

    return {
      ids,
      initialDepth: core.getUndoHistoryDepth(),
      initialPositions: ids.map((id) => {
        const row = model.rows.get(id)

        if (!row) {
          throw new Error('Missing member at gesture start')
        }

        return row.member.position
      })
    }
  }, ids)
}

/** A rejected release can otherwise look like successful Undo and Redo of a no-op. */
export async function verifyAreaHistory(
  page: Page,
  info: TestInfo,
  start: Awaited<ReturnType<typeof captureAreaStart>>,
  origin: { x: number; y: number },
  probe?: Awaited<ReturnType<typeof observeDragDelivery>>
) {
  const history = await page.evaluate(
    async ({ ids, initialPositions, initialDepth, origin }) => {
      const r = window.modelStudio

      const positions = () =>
        ids.map((id) => r.model.rows.get(id)?.member.position)

      const moved = positions()
      const committed =
        r.core.getUndoHistoryDepth() === initialDepth + 1 &&
        moved.every(
          (p, i) => p && p.some((v, axis) => v !== initialPositions[i][axis])
        )

      if (!committed) {
        return {
          committed,
          undo: false,
          redo: false,
          cancel: false,
          timings: undefined
        }
      }

      const undoStart = performance.now()

      await r.actions.undo()
      const undoMs = performance.now() - undoStart
      const undone = positions()
      const restoredDepth = r.core.getUndoHistoryDepth() === initialDepth

      const redoStart = performance.now()

      await r.actions.redo()
      const redoMs = performance.now() - redoStart
      const redo =
        r.core.getUndoHistoryDepth() === initialDepth + 1 &&
        JSON.stringify(positions()) === JSON.stringify(moved)

      const hit = r.core.pickSpatialAtClientPoint(origin)

      if (
        hit?.kind !== 'spatial' ||
        !hit.hit.elementId ||
        !ids.includes(hit.hit.elementId) ||
        !(await r.actions.beginGesture(origin, hit.hit.elementId))
      ) {
        throw new Error('Full-selection cancellation session did not start')
      }

      await r.actions.updateGesture({ x: origin.x + 9, y: origin.y - 6 })
      const changed = positions().every(
        (position, index) =>
          JSON.stringify(position) !== JSON.stringify(moved[index])
      )

      const cancelStart = performance.now()

      await r.actions.finishGesture(false)
      const cancelMs = performance.now() - cancelStart
      const interrupted =
        r.core.getUndoHistoryDepth() === initialDepth + 2 &&
        JSON.stringify(positions()) !== JSON.stringify(moved)

      await r.actions.undo()

      return {
        timings: { undoMs, redoMs, cancelMs },
        committed,
        undo:
          restoredDepth &&
          JSON.stringify(undone) === JSON.stringify(initialPositions),
        redo,
        cancel:
          changed &&
          interrupted &&
          r.core.getUndoHistoryDepth() === initialDepth + 1 &&
          JSON.stringify(positions()) === JSON.stringify(moved)
      }
    },
    { ...start, origin }
  )

  const { timings, ...outcomes } = history

  await writeFile(info.outputPath('history.json'), JSON.stringify(outcomes))
  if (probe) {
    const metrics = await probe.evaluate((finish) => finish())

    await probe.dispose()
    await writeFile(
      info.outputPath('delivery.json'),
      JSON.stringify({ ...metrics, ...timings })
    )
    expect(metrics.failures).toEqual([])
    expect(metrics).toMatchObject({
      // Normal release and interruption each publish once. Undo of the
      // interrupted move returns to the first committed position.
      writes: 2,
      publications: 2,
      publishedBeforeRelease: 0,
      commits: 2,
      rollback: 0,
      depthDuringDrag: 0,
      finalDepth: 1
    })
    expect(metrics.samples).toBeGreaterThanOrEqual(128)
    expect(metrics.deliveries).toBe(2 * start.ids.length * 3)
    expect(metrics.verified).toBe(metrics.deliveries)
    expect(metrics.members).toBe(metrics.samples * start.ids.length)
    expect(metrics.changed).toBe(metrics.members * 3)
    expect(metrics.largestBatch).toBeGreaterThanOrEqual(start.ids.length)
    expect(metrics.observedAtMs).toBeGreaterThanOrEqual(metrics.commitMs)
    expect(metrics.nextFrameMs).toBeGreaterThanOrEqual(metrics.observedAtMs)
    expect(metrics.commitMs).toBeGreaterThanOrEqual(0)
    expect(metrics.nextFrameMs).toBeGreaterThan(0)
  }

  expect(outcomes).toEqual({
    committed: true,
    undo: true,
    redo: true,
    cancel: true
  })

  return timings
}

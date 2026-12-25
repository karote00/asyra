import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { captureAreaStart, verifyAreaHistory } from './drag-history.js'
import { createDragInput } from './drag-input.js'

for (const independent of [true, false]) {
  test(
    'multi-101 moves ' +
      (independent
        ? '40,000 individual members'
        : 'all 45,625 members in five groups') +
      ' through one gesture and history entry',
    async ({ page }, info) => {
      const failures: string[] = []

      page.on('pageerror', (error) => failures.push(error.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          failures.push(msg.location().url + ' ' + msg.text())
        }
      })
      await page.goto('/')
      const status = page.locator('#status')

      await expect(status).toContainText('Ready')
      await page.click('#multi-101')
      await expect(status).toContainText('multi-101')
      const point = await page.evaluate(async (independent) => {
        const r = window.modelStudio

        await new Promise<void>((resolve) => {
          const release = r.core.subscribeToFrameComplete(() => {
            release()
            resolve()
          })

          r.actions.view('front')
        })
        const p = r.core.projectSpatialPoint([0, 235, 25]).point
        const box = document.querySelector('#viewport')?.getBoundingClientRect()

        if (!p || !box) {
          throw new Error('Missing tower projection')
        }

        const point = { x: p.x + box.x, y: p.y + box.y }
        const hit = r.core.pickSpatialAtClientPoint(point)

        if (hit?.kind !== 'spatial' || !hit.hit.elementId) {
          throw new Error('Missing tower hit')
        }

        const ids = [...r.model.rows.keys()]
        const count = ids.length

        if (independent) {
          // Leave one sibling per parent unselected so Preset cannot promote a
          // complete set of children into a selected group.
          const omitted = new Set<string>()
          const selected: string[] = []

          for (const id of ids) {
            const parent = r.model.hierarchy.rows.get(id)?.parentId

            if (!parent) {
              throw new Error('Unparented member')
            }

            if (!omitted.has(parent) && id !== hit.hit.elementId) {
              omitted.add(parent)
              continue
            }

            selected.push(id)
          }

          const anchor = selected.indexOf(hit.hit.elementId)

          if (anchor < 0) {
            throw new Error('Missing input target')
          }

          selected.splice(anchor, 1)
          ids.splice(
            0,
            ids.length,
            hit.hit.elementId,
            ...selected.slice(0, 39999)
          )
        }

        r.actions.selectMany(ids)
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        const roots = r.core.getUIProperty<string[]>('model.selected-ids') ?? []
        const selection = new Set(ids)
        const stationary = [...r.model.rows]
          .filter(([id]) => !selection.has(id))
          .map(([id, row]) => [id, ...row.member.position])

        return {
          ...point,
          ids,
          count,
          selected: roots.length,
          allLeaves: roots.every((id) => selection.has(id)),
          stationary
        }
      }, independent)

      expect(point.count).toBe(45625)
      expect(point.ids).toHaveLength(independent ? 40000 : 45625)
      expect(point.selected).toBe(independent ? 40000 : 5)
      expect(point.allLeaves).toBe(independent)
      await page.waitForFunction(
        () =>
          document.querySelector('#saved')?.textContent === 'Saved' ||
          document.querySelector('#save-error')?.hasAttribute('hidden') ===
            false,
        null,
        { timeout: 0 }
      )
      await expect(page.locator('#save-error')).toBeHidden()
      const original = await page.evaluate(() =>
        [...window.modelStudio.model.rows].map(([id, row]) => [
          id,
          ...row.member.position
        ])
      )

      const start = await captureAreaStart(page, point.ids)
      const driver = await createDragInput(page, point)

      await page.mouse.move(point.x, point.y)
      const trace =
        process.env.MODEL_DRAG_STAGES === 'cpu'
          ? await page.context().newCDPSession(page)
          : undefined

      await trace?.send('Profiler.enable')

      async function saveProfile(name: string) {
        if (trace) {
          const { profile } = await trace.send('Profiler.stop')

          await writeFile(
            info.outputPath(name + '.json'),
            JSON.stringify(profile)
          )
        }
      }

      await trace?.send('Profiler.start')
      const down = performance.now()

      await page.mouse.down()
      const downMs = performance.now() - down

      await saveProfile('press')
      await trace?.send('Profiler.start')
      const metrics = await driver.evaluate(
        async (driver, probes) => {
          const { core, model } = window.modelStudio
          const builds = model.preparation.builds
          const selected = probes.map((id) => model.rows.get(id))
          const initial = selected.map((row) => row?.member.position)
          let firstMovementFrame = -1
          const stopFirstFrame = core.subscribeToFrameComplete(() => {
            if (
              selected.every((row, i) =>
                row?.member.position.some((v, j) => v !== initial[i]?.[j])
              )
            ) {
              firstMovementFrame = performance.now() - beginning
              stopFirstFrame()
            }
          })
          const beginning = performance.now()

          await driver.warmup(driver.move)
          if (firstMovementFrame < 0) {
            stopFirstFrame()
            throw new Error('No movement observed during warmup')
          }

          let frames = 0
          let previous = selected.map((row) => row?.member.position)
          let stale = 0
          const release = core.subscribeToFrameComplete(() => {
            frames++
            const current = selected.map((row) => row?.member.position)

            if (
              current.some(
                (p, i) => !p || p.every((v, j) => v === previous[i]?.[j])
              )
            ) {
              stale++
            }

            previous = current
          })

          try {
            const intervals: number[] = []
            const span = await driver.measure(driver.move, intervals)

            return {
              span,
              intervals,
              firstMovementFrame,
              frames,
              stale,
              builds: model.preparation.builds - builds,
              depth: core.getUndoHistoryDepth()
            }
          } finally {
            release()
          }
        },
        [
          point.ids[0],
          point.ids[Math.floor(point.ids.length / 2)],
          point.ids[point.ids.length - 1]
        ]
      )

      await saveProfile('drag')
      expect(metrics.stale).toBe(0)
      const projections = await page.evaluate(
        (ids) => {
          const { core, model } = window.modelStudio

          return ids.map((id) => ({
            native: core.getSpatialBounds(id, 'world'),
            logical: model.readBounds(id)
          }))
        },
        [
          point.ids[0],
          point.ids[Math.floor(point.ids.length / 2)],
          point.ids[point.ids.length - 1]
        ]
      )

      for (const { native, logical } of projections) {
        if (!native || !logical) {
          throw new Error('Missing native or logical bounds')
        }

        for (const key of ['min', 'max'] as const) {
          logical[key].forEach((value, i) =>
            expect(native[key][i]).toBeCloseTo(value, 5)
          )
        }
      }

      await driver.dispose()
      expect(metrics.depth).toBe(start.initialDepth)
      expect(metrics.builds).toBe(0)
      expect(metrics.frames).toBe(120)
      const end = { x: point.x + 6 + 127 * 0.2, y: point.y + 3 + 127 * 0.1 }

      await page.mouse.move(end.x, end.y)
      await trace?.send('Profiler.start')
      const timing = await page.evaluateHandle(() => {
        let commitMs = -1
        let releasedAt = 0
        const off = window.modelStudio.core.subscribeToTransactionStatus(
          (status) => {
            if (
              releasedAt &&
              status.origin === 'action' &&
              status.status === 'committed'
            ) {
              commitMs = performance.now() - releasedAt
              off()
            }
          }
        )
        const frame = new Promise<number>((resolve) => {
          document.addEventListener(
            'pointerup',
            () => {
              releasedAt = performance.now()
              requestAnimationFrame(() =>
                resolve(performance.now() - releasedAt)
              )
            },
            { capture: true, once: true }
          )
        })

        return async () => {
          const nextFrameMs = await frame

          off()

          return { commitMs, nextFrameMs }
        }
      })
      const up = performance.now()

      await page.mouse.up()
      const upMs = performance.now() - up
      const release = await timing.evaluate((read) => read())

      await timing.dispose()
      expect(release.commitMs).toBeGreaterThanOrEqual(0)
      expect(release.nextFrameMs).toBeGreaterThanOrEqual(release.commitMs)
      await saveProfile('release')
      await trace?.send('Profiler.start')
      const history = await verifyAreaHistory(page, info, start, end)

      await saveProfile('history')
      await trace?.detach()
      await writeFile(
        info.outputPath('multi-101.json'),
        JSON.stringify({
          members: point.ids.length,
          selected: point.selected,
          downMs,
          upMs,
          ...release,
          ...metrics,
          ...history,
          fps: (1000 * metrics.frames) / metrics.span
        })
      )
      await expect(page.locator('#saved')).toHaveText('Saved')
      await expect(page.locator('#save-error')).toBeHidden()

      const snapshot = () =>
        page.evaluate(() =>
          [...window.modelStudio.model.rows].map(([id, row]) => [
            id,
            ...row.member.position
          ])
        )

      const moved = await snapshot()

      expect(moved).not.toEqual(original)
      const ids = new Set(point.ids)

      expect(moved.filter(([id]) => !ids.has(String(id)))).toEqual(
        point.stationary
      )
      await page.evaluate(() => window.modelStudio.actions.reopen())
      expect(await snapshot()).toEqual(moved)
      expect(failures).toEqual([])
    }
  )
}

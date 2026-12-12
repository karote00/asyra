import { writeFile } from 'node:fs/promises'
import { test, expect as baseExpect } from './render-test.js'
import { selectRecordedArea } from './recorded-area-selection.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('compares public property routing while preserving full BIM gesture cancellation', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 1728, height: 882 })
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  const point = await selectRecordedArea(page)
  const results = await page.evaluate(async (point) => {
    const r = window.modelStudio
    const core = r.core
    const scene = core.getPresetDependencies().sceneTree
    const hit = core.pickSpatialAtClientPoint(point)

    if (hit?.kind !== 'spatial' || !hit.hit.elementId) {
      throw new Error('Missing selected surface')
    }

    const before = point.ids.map((id) => {
      const row = r.model.rows.get(id)

      if (!row) {
        throw new Error('Missing selected member')
      }

      return { id, position: row.member.position, shape: row.shape }
    })
    const history = core.getUndoHistoryDepth()
    const originalUpdate = core.updateElementProperties
    const originalTargets = scene.resolveElementPropertyTargets
    const originalBindings = scene.resolveElementPropertyBindings
    const results = []

    for (const route of ['values', 'targets'] as const) {
      if (!(await r.actions.beginGesture(point, hit.hit.elementId))) {
        throw new Error('Movement session did not start')
      }

      const durations: number[] = []
      let targets = 0,
        bindings = 0

      scene.resolveElementPropertyTargets = function (...args) {
        targets++

        return originalTargets.apply(this, args)
      }

      scene.resolveElementPropertyBindings = function (...args) {
        bindings++

        return originalBindings.apply(this, args)
      }

      core.updateElementProperties = (updates, options) => {
        const start = performance.now()

        try {
          if (route === 'values') {
            return originalUpdate.call(core, updates, options)
          }

          return core.updateElementPropertyTargets(
            updates.map(({ elementId, values }) => {
              if (
                Object.keys(values).some(
                  (key) => !['x', 'y', 'z'].includes(key)
                )
              ) {
                throw new Error('This comparison admits position intent only')
              }

              return {
                target: { elementId, propertyName: 'memberPosition', path: [] },
                values
              }
            }),
            options
          )
        } finally {
          durations.push(performance.now() - start)
        }
      }

      let moved = false,
        shapes = false

      try {
        for (const offset of [6, 12, 18]) {
          await r.actions.updateGesture({
            x: point.x + offset,
            y: point.y + offset / 2
          })
          await new Promise(requestAnimationFrame)
        }

        moved = before.every(({ id, position }) =>
          r.model.rows
            .get(id)
            ?.member.position.some((v, axis) => v !== position[axis])
        )
        shapes = before.every(
          ({ id, shape }) => r.model.rows.get(id)?.shape === shape
        )
      } finally {
        core.updateElementProperties = originalUpdate
        scene.resolveElementPropertyTargets = originalTargets
        scene.resolveElementPropertyBindings = originalBindings
        await r.actions.finishGesture(false)
      }

      results.push({
        route,
        count: point.ids.length,
        durations,
        targets,
        bindings,
        moved,
        shapes,
        restored: before.every(({ id, position }) =>
          r.model.rows
            .get(id)
            ?.member.position.every((v, axis) => v === position[axis])
        ),
        historyUnchanged: core.getUndoHistoryDepth() === history
      })
    }

    if (!(await r.actions.beginGesture(point, hit.hit.elementId))) {
      throw new Error('Rejection session did not start')
    }

    let rejected = false
    const notifications = window.renderCounters.uiFlushes

    core.updateElementProperties = (updates, options) => {
      const invalid = updates.map((update, index) =>
        index === updates.length - 1
          ? { ...update, values: { x: Infinity } }
          : update
      )

      try {
        return originalUpdate.call(core, invalid, options)
      } catch (error) {
        rejected = true
        throw error
      }
    }

    try {
      await r.actions.updateGesture({ x: point.x + 25, y: point.y + 12 })
    } catch {
      // The assertion below requires rejection by Core, not an unrelated session error.
    } finally {
      core.updateElementProperties = originalUpdate
      await r.actions.finishGesture(false)
    }

    return {
      routes: results,
      rejection: {
        rejected,
        projections: window.renderCounters.uiFlushes - notifications,
        unchanged: before.every(({ id, position }) =>
          r.model.rows
            .get(id)
            ?.member.position.every((v, axis) => v === position[axis])
        ),
        historyUnchanged: core.getUndoHistoryDepth() === history
      }
    }
  }, point)

  await writeFile(
    info.outputPath('property-routing.json'),
    JSON.stringify(results, null, 2)
  )
  expect(results.rejection).toEqual({
    rejected: true,
    projections: 0,
    unchanged: true,
    historyUnchanged: true
  })
  for (const result of results.routes) {
    expect(result.count).toBe(4512)
    expect(result.durations).toHaveLength(3)
    expect(result).toMatchObject({
      moved: true,
      shapes: true,
      restored: true,
      historyUnchanged: true
    })
  }
})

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
    const originalUpdate = core.syncComputedToProperty
    const originalTargets = scene.resolveElementPropertyTargets
    const originalBindings = scene.resolveElementPropertyBindings
    const results = []

    const samples = (ids: readonly string[], keys: readonly string[]) =>
      ids.map((elementId) => {
        const values = core.getElementComputedData(elementId, keys)

        if (!values) {
          throw new Error('Missing movement member')
        }

        return { elementId, values }
      })

    for (const route of ['computed', 'values', 'targets'] as const) {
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

      core.syncComputedToProperty = (ids, keys, options) => {
        const start = performance.now()

        try {
          if (route === 'computed') {
            return originalUpdate.call(core, ids, keys, options)
          }

          const updates = samples(ids, keys)

          if (route === 'values') {
            return core.updateElementProperties(updates, options)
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
        if (durations.length || targets || bindings) {
          throw new Error('Preview admitted a canonical mutation')
        }

        await r.actions.finishGesture(true)
        if (core.getUndoHistoryDepth() !== history + 1) {
          throw new Error('Release did not commit exactly once')
        }

        shapes = before.every(
          ({ id, shape }) => r.model.rows.get(id)?.shape === shape
        )
      } finally {
        core.syncComputedToProperty = originalUpdate
        scene.resolveElementPropertyTargets = originalTargets
        scene.resolveElementPropertyBindings = originalBindings
        await r.actions.finishGesture(false)
      }

      await r.actions.undo()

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
    let publications = 0
    const unsubscribe = core.subscribeToSharedPublication(() => publications++)
    const beforeRelease = window.renderCounters.elementUpdates

    core.syncComputedToProperty = (ids, keys, options) => {
      const updates = samples(ids, keys)
      const invalid = updates.map((update, index) =>
        index === updates.length - 1
          ? { ...update, values: { x: Infinity } }
          : update
      )

      try {
        return core.updateElementProperties(invalid, options)
      } catch (error) {
        rejected = true
        throw error
      }
    }

    try {
      await r.actions.updateGesture({ x: point.x + 25, y: point.y + 12 })
      await r.actions.finishGesture(true)
    } catch {
      // The assertion below requires rejection by Core, not an unrelated session error.
    } finally {
      core.syncComputedToProperty = originalUpdate
      await r.actions.finishGesture(false)
      unsubscribe()
    }

    return {
      routes: results,
      rejection: {
        rejected,
        publications,
        rendered: window.renderCounters.elementUpdates - beforeRelease,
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
    publications: 0,
    rendered: 4512 * 2,
    unchanged: true,
    historyUnchanged: true
  })
  for (const result of results.routes) {
    expect(result.count).toBe(4512)
    expect(result.durations).toHaveLength(1)
    expect(result).toMatchObject({
      moved: true,
      shapes: true,
      restored: true,
      historyUnchanged: true
    })
  }
})

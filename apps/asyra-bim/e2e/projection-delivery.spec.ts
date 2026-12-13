import { writeFile } from 'node:fs/promises'
import { expect as baseExpect, test } from '@playwright/test'
import type { moveAndObserve } from './fixtures/projection-delivery.js'
import { selectRecordedArea } from './recorded-area-selection.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

// Collect execution counts separately from frame timings. V8 precise coverage
// disables optimized code and cannot provide representative duration evidence.
for (const count of [1, 211, 4512]) {
  test(`moving ${count} Taipei members delivers only their position detail to the model and meshes`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width: 1728, height: 882 })
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#taipei')
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    const point = await selectRecordedArea(
      page,
      count === 4512 ? undefined : count
    )
    const move = await page.evaluateHandle(
      async (url) =>
        (await import(url)).moveAndObserve as typeof moveAndObserve,
      '/e2e/fixtures/projection-delivery.ts'
    )
    const session = await page.context().newCDPSession(page)

    const depth = await page.evaluate(() =>
      window.modelStudio.core.getUndoHistoryDepth()
    )

    const positions = () =>
      page.evaluate(
        (ids) =>
          ids.map(
            (id) => window.modelStudio.model.rows.get(id)?.member.position
          ),
        point.ids
      )

    const initial = await page.evaluate(async (point) => {
      const r = window.modelStudio
      const hit = r.core.pickSpatialAtClientPoint(point)

      if (
        hit?.kind !== 'spatial' ||
        !hit.hit.elementId ||
        !point.ids.includes(hit.hit.elementId) ||
        !(await r.actions.beginGesture(point, hit.hit.elementId))
      ) {
        throw new Error('Missing selected surface for projection delivery')
      }

      await new Promise(requestAnimationFrame)

      return point.ids.map((id) => r.model.rows.get(id)?.member.position)
    }, point)

    try {
      await session.send('Profiler.enable')
      await session.send('Profiler.startPreciseCoverage', {
        callCount: true,
        detailed: false
      })
      const read = await move.evaluateHandle((run, point) => run(point), point)
      const coverage = await session.send('Profiler.takePreciseCoverage')

      // Probe the public alternative separately from the real drag. A query can
      // have its own lookup and precision costs even if the values look alike.
      const bounds = await page.evaluate((id) => {
        const { core, model } = window.modelStudio

        return {
          retained: model.readBounds(id),
          queried: core.getSpatialBounds(id, 'world')
        }
      }, point.ids[0])
      const query = await session.send('Profiler.takePreciseCoverage')

      await session.send('Profiler.stopPreciseCoverage')
      await session.send('Profiler.disable')
      const result = await read.evaluate((inspect) => inspect())

      await read.dispose()

      const collect = (data: typeof coverage) =>
        data.result.flatMap((script) => {
          const path = script.url.split('?')[0]

          if (!path.includes('/packages/') && !path.includes('/src/')) {
            return []
          }

          return script.functions.flatMap((fn) => {
            const block = fn.ranges[0]

            return block?.count && fn.functionName
              ? [
                  {
                    path: path.split('/').slice(-3).join('/'),
                    name: fn.functionName,
                    start: block.startOffset,
                    calls: block.count
                  }
                ]
              : []
          })
        })

      await writeFile(
        info.outputPath('delivery.json'),
        JSON.stringify(
          {
            result,
            counts: collect(coverage),
            bounds,
            queryCounts: collect(query)
          },
          null,
          2
        )
      )
      expect(point.ids.length).toBe(count)
      const calls = collect(coverage)

      // Only the computed publication reaches spatial adaptation during a drag.
      expect(
        calls.find(({ name }) => name === 'spatialSceneChanges')?.calls
      ).toBe(1)

      // A position change must reach the registered strategy directly. Reading
      // selection bounds is legitimate, maintaining another member pose is not.
      expect(
        calls.filter(
          ({ path, name }) =>
            (path.startsWith('src/derived-state/') &&
              ['applyComputedChanges', 'updateRow', 'publishRows'].includes(
                name
              )) ||
            (path.endsWith('/spatial/bounds.js') &&
              name === 'updatePlacement') ||
            (path.endsWith('/geometry/prepare.ts') && name === 'prepare') ||
            (path.endsWith('/member-geometry.ts') && name.startsWith('get ')) ||
            [
              'prepareGraphic',
              'getAllComputedData',
              'getElementComputedData'
            ].includes(name)
        )
      ).toEqual([])
      const handoff =
        count === 1
          ? [
              ['spatial/three-engine.js', 'update'],
              ['spatial/mesh-pose.js', 'applyMeshPose'],
              ['spatial/components.js', 'updateSpatialCoordinates']
            ]
          : [
              ['spatial/three-engine.js', 'updateMeshCoordinates'],
              ['spatial/components.js', 'updateSpatialCoordinateRows']
            ]

      for (const [file, name] of handoff) {
        expect(
          calls.find((c) => c.path.endsWith(file) && c.name === name)?.calls,
          name
        ).toBe(1)
      }

      for (const [file, name] of [
        ['spatial/mesh-pose.js', 'applyCoordinates'],
        ['render-layers/selection-feedback.ts', 'markBounds']
      ]) {
        expect(
          calls.find((c) => c.path.endsWith(file) && c.name === name)?.calls,
          name
        ).toBe(count)
      }

      expect(
        calls.find(
          ({ name, path }) =>
            name === 'writePlacement' &&
            path.endsWith('spatial/mesh-batches.js')
        )?.calls
      ).toBe(count)
      expect(result).toMatchObject({
        positionChanges: point.ids.length * 3,
        distinct: point.ids.length,
        unexpected: 0,
        retained: point.ids.length,
        rendered: point.ids.length,
        builds: 0
      })
      const held = await positions()

      await page.evaluate(() => window.modelStudio.actions.finishGesture(false))
      expect(await positions()).toEqual(held)
      expect(
        await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
      ).toBe(depth + 1)
      await page.evaluate(() => window.modelStudio.actions.undo())
      expect(await positions()).toEqual(initial)
      expect(
        await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
      ).toBe(depth)
    } finally {
      await move.dispose()
      await session.detach()
    }
  })
}

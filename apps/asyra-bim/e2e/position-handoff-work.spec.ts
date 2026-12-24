import { writeFile } from 'node:fs/promises'
import { expect as baseExpect, test } from '@playwright/test'
import { selectRecordedArea } from './recorded-area-selection.js'
import { measurePositionHandoff } from './position-handoff-probe.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('movement hands position changes through owners without snapshot loads or duplicate copies', async ({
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
  const hitId = await page.evaluate((point) => {
    const hit = window.modelStudio.core.pickSpatialAtClientPoint(point)

    if (hit?.kind !== 'spatial' || !hit.hit.elementId) {
      throw new Error('Missing selected surface')
    }

    return hit.hit.elementId
  }, point)
  const orderedIds = [hitId, ...point.ids.filter((id) => id !== hitId)]
  const results = []

  for (const count of [1, 211, point.ids.length]) {
    const ids = orderedIds.slice(0, count)

    await page.evaluate(
      async ({ ids, point }) => {
        const r = window.modelStudio

        r.actions.selectMany(ids)
        await new Promise(requestAnimationFrame)
        if (!(await r.actions.beginGesture(point, ids[0]))) {
          throw new Error('Movement session did not start')
        }
      },
      { ids, point }
    )
    try {
      results.push(
        await page.evaluate(measurePositionHandoff, {
          point: { x: point.x + 25, y: point.y + 12 },
          ids,
          sampleStacks: count === 1
        })
      )
      await page.evaluate(() => window.modelStudio.actions.undo())
    } finally {
      await page.evaluate(() => window.modelStudio.actions.finishGesture(false))
    }
  }

  const path = info.outputPath('position-handoff-work.json')

  await writeFile(path, JSON.stringify(results, null, 2))
  await info.attach('position-handoff-work', {
    path,
    contentType: 'application/json'
  })
  for (const result of results) {
    expect(result.moved && result.sameShape).toBe(true)
    expect(result.counts.preview.calls).toBe(1)
    expect(result.counts.command.calls).toBe(1)
    expect(result.counts['computed-reader']?.calls ?? 0).toBe(0)
    expect(result.counts['value-command']?.calls ?? 0).toBe(0)
    expect(result.counts.targets['element-lookup']).toBe(result.selected)
    expect(result.counts['preview-targets'].calls).toBe(1)
    expect(result.counts.targets['property-lookup']).toBe(result.selected)
    expect(result.counts['owner-intent']['property-lookup'] ?? 0).toBe(0)
    expect(result.references.previewFields).toBe(
      result.references.previewTargets
    )
    expect(result.references.preview).toBe(result.references.presented)
    expect(result.requestedKeys).toEqual(['x', 'y', 'z'])
    expect(result.sharedRoots + result.inheritedRoots).toBe(0)
    expect
      .soft(
        Object.values(result.counts).reduce(
          (total, phase) => total + (phase['property-reread'] ?? 0),
          0
        ),
        `${result.selected} property rereads instead of applied field values`
      )
      .toBe(0)
    expect
      .soft(
        Object.values(result.counts).reduce(
          (total, phase) => total + (phase['property-load'] ?? 0),
          0
        ),
        `${result.selected} snapshot loads`
      )
      .toBe(0)
    expect
      .soft(result.references.resolved, `${result.selected} target identity`)
      .toBe(result.references.command)
    expect(result.references.admittedFields).toBe(
      result.references.requestedFields
    )
    expect(result.references.applied).toBe(result.references.command)
    expect(result.references.presented).toBe(result.references.command)
    expect(
      Object.values(result.counts).reduce(
        (total, phase) => total + (phase['property-save'] ?? 0),
        0
      )
    ).toBe(0)
  }
})

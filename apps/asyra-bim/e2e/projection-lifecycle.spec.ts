import { readStoredModel } from './stored-model.js'
import { createColumn } from './member-input.js'
import { test, expect } from './render-test.js'

/** Exercise applied state, not a second mock implementation of the observer route. */
test('projection follows creation, deletion and history replay', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const result = await page.evaluate(async () => {
    const r = window.modelStudio
    const id = [...r.model.rows.keys()][0]
    const diagnostics: unknown[] = []
    const release = r.core.subscribeToTransactionStatus((value) =>
      diagnostics.push(value)
    )
    const historyBefore = r.core.getUndoHistoryDepth()

    const state = () => ({
      canonical: !!r.core.getElementData(id),
      row: !!r.model.rows.get(id),
      triangles: r.model.triangleCount,
      expected: (r.model.rows.get(id)?.shape.indices.length ?? 0) / 3,
      hierarchy: r.model.hierarchy.rows.has(id)
    })

    const created = state()

    await r.actions.undo()
    const undone = state()
    const historyAfter = r.core.getUndoHistoryDepth()

    await r.actions.redo()
    const redone = state()

    r.actions.remove(id)
    const removed = state()

    await r.actions.undo()
    const restored = state()
    const revision = r.getRevision()

    await r.actions.reopen()
    const reopened = state()

    release()

    return {
      created,
      undone,
      redone,
      removed,
      restored,
      reopened,
      revision,
      historyBefore,
      historyAfter,
      diagnostics
    }
  })

  for (const state of [
    result.created,
    result.undone,
    result.redone,
    result.removed,
    result.restored,
    result.reopened
  ]) {
    expect(state.triangles, JSON.stringify(state)).toBe(state.expected)
  }

  expect(result, JSON.stringify(result)).toMatchObject({
    created: { canonical: true, row: true, hierarchy: true },
    undone: { canonical: false, row: false, hierarchy: false },
    redone: { canonical: true, row: true, hierarchy: true },
    removed: { canonical: false, row: false, hierarchy: false },
    restored: { canonical: true, row: true, hierarchy: true },
    reopened: { canonical: true, row: true, hierarchy: true }
  })
})

test('registered camera state drives presentation without model or storage work', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const result = await page.evaluate(async () => {
    const r = window.modelStudio
    const before = r.getCamera()
    const row = [...r.model.rows.values()][0]
    const point = row.member.position
    const projectedBefore = r.core.projectSpatialPoint(point).point
    const renderUpdates = window.renderCounters.elementUpdates
    const revision = r.getRevision()
    const next = {
      ...before,
      position: before.position.map((v, i) => v + (i === 0 ? 3 : 0)),
      target: before.target.map((v, i) => v + (i === 0 ? 3 : 0))
    }

    r.core.setUIProperty('model.camera', next)
    await new Promise(requestAnimationFrame)

    return {
      projectedBefore,
      projectedAfter: r.core.projectSpatialPoint(point).point,
      actual: r.getCamera(),
      next,
      renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
      revision: r.getRevision() - revision
    }
  })

  expect(result.actual).toEqual(result.next)
  expect(result.projectedBefore).not.toEqual(result.projectedAfter)
  expect(result.renderUpdates).toBe(0)
  expect(result.revision).toBe(0)
})

for (const tool of ['box', 'cylinder']) {
  test(`interrupted ${tool} creation persists canonical data and presentation until undo`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const before = await readStoredModel(page)

    await page.click(`#create-${tool}`)
    const bounds = await page.locator('#viewport').boundingBox()

    if (!bounds) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(bounds.x + 160, bounds.y + 180)
    await page.mouse.down()
    await page.mouse.move(bounds.x + 260, bounds.y + 240, { steps: 5 })
    expect(await page.evaluate(() => window.modelStudio.model.rows.size)).toBe(
      1
    )
    expect(await page.evaluate(() => window.modelStudio.getRevision())).toBe(0)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    const result = await page.evaluate(() => ({
      canonical: window.modelStudio.core.getCanonicalElementCount(),
      projected: window.modelStudio.model.rows.size,
      history: window.modelStudio.core.getUndoHistoryDepth(),
      selected: window.modelStudio.core.getUIProperty('model.selected-ids')
    }))

    expect(result).toMatchObject({ canonical: 1, projected: 1, history: 1 })
    await expect(page.locator('#saved')).toHaveText('Saved')
    expect(await readStoredModel(page)).not.toBe(before)
    await page.evaluate(() => window.modelStudio.actions.undo())
    expect(await page.evaluate(() => window.modelStudio.model.rows.size)).toBe(
      0
    )
  })
}

test('unrelated hierarchy edits do not republish selected member inputs', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await createColumn(page)
  const result = await page.evaluate(async () => {
    const r = window.modelStudio
    const [selected, other] = [...r.model.rows.keys()]

    r.actions.selectMany([selected])
    let derivations = 0
    const write = r.core.setUIProperty.bind(r.core)

    r.core.setUIProperty = (key, value) => {
      if (key === 'model.movement-targets') {
        derivations++
      }

      return write(key, value)
    }

    try {
      r.actions.remove(other)
      const afterRemove = derivations

      await r.actions.undo()

      return {
        afterRemove,
        afterRestore: derivations,
        selected: r.core.getUIProperty('model.movement-targets'),
        expected: [selected]
      }
    } finally {
      r.core.setUIProperty = write
    }
  })

  expect(result.selected).toEqual(result.expected)
  expect(result.afterRemove).toBe(0)
  expect(result.afterRestore).toBe(0)
})

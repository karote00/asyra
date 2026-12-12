import { test, expect as baseExpect } from '@playwright/test'
import { createColumn } from './member-input.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('unchanged authored owner reads retain values without mutation drafts', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const result = await page.evaluate(() => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()
    const target = [{ elementId: id, propertyName: 'memberGeometry', path: [] }]
    const history = r.core.getUndoHistoryDepth()
    const first =
      r.core.readElementPropertyTargets(target)[0].effective.geometry
    const second =
      r.core.readElementPropertyTargets(target)[0].effective.geometry

    return {
      sameValue: first === second,
      sameHistory: r.core.getUndoHistoryDepth() === history
    }
  })

  expect(result).toEqual({ sameValue: true, sameHistory: true })
})

test('a coordinate input submits only the edited scalar without reading its siblings', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.evaluate(() => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()

    r.core.updateLocalComputedData([
      { elementId: id, values: { x: 7, y: 8, z: 9 } }
    ])
    const read = r.core.readElementPropertyTargets.bind(r.core)
    const update = r.core.updateElementProperties.bind(r.core)
    const requests: string[][] = []
    const writes: string[][] = []

    r.core.readElementPropertyTargets = (targets) => {
      requests.push(targets.map((target) => target.propertyName))

      return read(targets)
    }

    r.core.updateElementProperties = (updates, options) => {
      writes.push(updates.flatMap(({ values }) => Object.keys(values)))

      return update(updates, options)
    }

    Object.assign(window, { propertyWork: { requests, writes } })
  })
  const input = page.locator('[name=position-0]')

  await expect(input).toHaveValue('7')
  await input.fill('11')
  await input.press('Enter')
  const work = await page.evaluate(async () => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()
    const edited = r.model.rows.get(id)?.member.position
    const work = Reflect.get(window, 'propertyWork')

    await r.actions.undo()
    const undone = r.model.rows.get(id)?.member.position

    await r.actions.redo()

    return {
      work,
      edited,
      undone,
      redone: r.model.rows.get(id)?.member.position
    }
  })

  expect(work.edited).toEqual([11, 8, 9])
  expect(work.undone).toEqual([0, 8, 9])
  expect(work.redone).toEqual([11, 8, 9])
  expect(work.work).toEqual({
    requests: [],
    writes: [['x']]
  })
})

test('a numeric geometry input retains unedited geometry branches', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.evaluate(() => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()

    r.actions.edit(id, {
      geometry: {
        kind: 'wall',
        width: 10,
        height: 3,
        thickness: 0.2,
        openings: [{ x: 2, y: 0.5, width: 1, height: 2 }]
      }
    })
    const geometry = r.model.rows.get(id)?.member.geometry

    Object.assign(window, { geometryBeforeEdit: geometry })
    const read = r.core.readElementPropertyTargets.bind(r.core)

    r.core.readElementPropertyTargets = (targets) => {
      const result = read(targets)

      if (
        targets.length === 1 &&
        targets[0].propertyName === 'memberGeometry'
      ) {
        Object.assign(window, {
          geometryReadForEdit: result[0].effective.geometry
        })
      }

      return result
    }
  })
  // Wait for the wall-specific controls. The preceding column also has a height.
  await expect(page.locator('[name=geometry-thickness]')).toHaveValue('0.2')
  const height = page.locator('[name=geometry-height]')

  await height.fill('4')
  await height.press('Enter')
  const result = await page.evaluate(() => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()
    const before = Reflect.get(window, 'geometryBeforeEdit')
    const source = Reflect.get(window, 'geometryReadForEdit')
    const after = r.model.rows.get(id)?.member.geometry

    if (after?.kind !== 'wall') {
      throw new Error('Missing wall')
    }

    return {
      height: after.height,
      previousHeight: before.height,
      appRetainsOpenings: after.openings === source.openings,
      sourceReadRetainsOpenings: source.openings === before.openings,
      sameOpenings: after.openings === before.openings,
      sameOpening: after.openings[0] === before.openings[0]
    }
  })

  expect(result).toEqual({
    height: 4,
    previousHeight: 3,
    appRetainsOpenings: true,
    sourceReadRetainsOpenings: true,
    sameOpenings: true,
    sameOpening: true
  })
})

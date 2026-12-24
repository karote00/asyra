import { readStoredModel } from './stored-model.js'
import { test, expect } from './render-test.js'
import { createColumn } from './member-input.js'

test.describe.configure({ timeout: 0 })

test('held movement updates the model and visible inspector without publishing or writing the document', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready', { timeout: 0 })
  await createColumn(page)
  await page.click('#mode-select')
  await expect(page.locator('#saved')).toHaveText('Saved', { timeout: 0 })
  const viewport = await page.locator('#viewport').boundingBox()

  if (!viewport) {
    throw new Error('Missing viewport')
  }

  const x = viewport.x + viewport.width / 2,
    y = viewport.y + viewport.height / 2
  const saved = await readStoredModel(page)

  expect(saved).toBeTruthy()
  const audit = await page.evaluateHandle(() => {
    const { core, model } = window.modelStudio
    const [id] = model.rows.keys()
    const target = [{ elementId: id, propertyName: 'memberPosition', path: [] }]

    const depth = core.getUndoHistoryDepth()
    let publications = 0
    const off = core.subscribeToSharedPublication(() => publications++)

    return (end = false) => {
      if (end) {
        off()
      }

      const { x, y, z } = core.readElementPropertyTargets(target)[0].effective

      return {
        authored: [x, y, z],
        displayed: model.rows.get(id)?.member.position,
        panel: [0, 1, 2].map((i) =>
          Number(
            document.querySelector<HTMLInputElement>(
              'input[name="position-' + i + '"]'
            )?.value
          )
        ),
        history: core.getUndoHistoryDepth() - depth,
        publications
      }
    }
  })

  const read = async (end = false) => ({
    ...(await audit.evaluate((check, finish) => check(finish), end)),
    sameFile: saved === (await readStoredModel(page))
  })

  const initial = await read()

  await page.mouse.move(x, y)
  await page.mouse.down()
  let previous = initial.displayed

  for (const [dx, dy] of [
    [39, -20],
    [78, 27]
  ]) {
    await page.mouse.move(x + dx, y + dy)
    await page.evaluate(() => new Promise(requestAnimationFrame))
    const held = await read()

    expect(held.displayed).not.toEqual(previous)
    held.displayed?.forEach((v, i) => expect(held.panel[i]).toBeCloseTo(v, 8))
    expect(held).toMatchObject({
      authored: initial.authored,
      history: 0,
      publications: 0,
      sameFile: true
    })
    previous = held.displayed
  }

  await page.mouse.up()
  await expect(page.locator('#saved')).toHaveText('Saved', { timeout: 0 })
  const settled = await read(true)

  await audit.dispose()
  expect(settled).toMatchObject({
    authored: previous,
    displayed: previous,
    history: 1,
    publications: 1,
    sameFile: false
  })
  await page.reload()
  await expect(page.locator('#status')).toContainText('Ready', { timeout: 0 })
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.position
    )
  ).toEqual(previous)
})

test('Returning to the origin and a rejected release retain a prior computed position without history', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready', { timeout: 0 })
  await createColumn(page)
  await page.click('#mode-select')
  const result = await page.evaluate(async () => {
    const { core, model, actions } = window.modelStudio
    const [id] = model.rows.keys()
    const depth = core.getUndoHistoryDepth()

    const position = () => model.rows.get(id)?.member.position

    const bounds = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!bounds) {
      throw new Error('Missing viewport')
    }

    const point = {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2
    }
    const hit = core.pickSpatialAtClientPoint(point)

    if (hit?.kind !== 'spatial') {
      throw new Error('Missing member')
    }

    core.updateLocalComputedData([
      { elementId: id, values: { x: 3, y: 1, z: 2 } }
    ])
    const write = core.updateElementProperties
    let writes = 0,
      publications = 0
    const off = core.subscribeToSharedPublication(() => publications++)

    core.updateElementProperties = () => {
      writes++
      throw new Error('Rejected gesture')
    }

    const outcomes = []

    try {
      for (const mode of ['origin', 'reject']) {
        if (!(await actions.beginGesture(point, id, hit.hit.point))) {
          throw new Error('No session')
        }

        await actions.updateGesture({ x: point.x + 21, y: point.y + 8 })
        const preview = position()

        if (mode === 'origin') {
          await actions.updateGesture(point)
        }

        try {
          await actions.finishGesture(true)
        } catch (error) {
          if (
            mode !== 'reject' ||
            !(error instanceof Error) ||
            !error.message.includes('Rejected gesture')
          ) {
            throw error
          }
        }

        outcomes.push({
          preview,
          final: position(),
          writes,
          publications,
          history: core.getUndoHistoryDepth() - depth
        })
      }
    } finally {
      off()
      core.updateElementProperties = write
    }

    return outcomes
  })

  for (const [index, outcome] of result.entries()) {
    expect(outcome.preview).not.toEqual([3, 1, 2])
    expect(outcome).toMatchObject({
      final: [3, 1, 2],
      writes: index === 1 ? 1 : 0,
      publications: 0,
      history: 0
    })
  }
})

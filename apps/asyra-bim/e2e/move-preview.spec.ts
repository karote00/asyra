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

test('returning to the origin leaves no edit and the next drag starts at the displayed position', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready', { timeout: 0 })
  await createColumn(page)
  await page.click('#mode-select')
  const viewport = await page.locator('#viewport').boundingBox()
  if (!viewport) throw Error('Missing viewport')
  const x = Math.round(viewport.x + viewport.width / 2),
    y = Math.round(viewport.y + viewport.height / 2)
  const audit = await page.evaluateHandle(() => {
    const { core, model } = window.modelStudio
    const [id] = model.rows.keys()
    const depth = core.getUndoHistoryDepth()
    let publications = 0
    const off = core.subscribeToSharedPublication(() => publications++)
    return {
      off,
      read() {
        const { x, y, z } = core.readElementPropertyTargets([
          { elementId: id, propertyName: 'memberPosition', path: [] }
        ])[0].effective
        return {
          authored: [x, y, z],
          displayed: model.rows.get(id)?.member.position,
          history: core.getUndoHistoryDepth() - depth,
          publications
        }
      }
    }
  })
  const read = () => audit.evaluate((handle) => handle.read())
  try {
    const start = await read()
    expect(start.displayed).toEqual(start.authored)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 21, y + 8)
    const preview = await read()
    expect(preview.displayed).not.toEqual(start.displayed)
    expect(preview.authored).toEqual(start.authored)
    await page.mouse.move(x, y)
    await page.mouse.up()
    expect(await read()).toEqual(start)
    await page.mouse.down()
    await page.mouse.move(x + 21, y + 8)
    expect(await read()).toEqual(preview)
    await page.mouse.up()
    expect(await read()).toEqual({
      authored: preview.displayed,
      displayed: preview.displayed,
      history: 1,
      publications: 1
    })
  } finally {
    await audit.evaluate((handle) => handle.off())
    await audit.dispose()
  }
})

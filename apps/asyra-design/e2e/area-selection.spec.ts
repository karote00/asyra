import { expect, test } from '@playwright/test'
import {
  clickCanvas,
  createOval,
  createRectangle,
  createTestDocumentURL,
  getElementRectClientCenter,
  getSelectedElementRect,
  hasSelectedElement,
  resetCanvas,
  waitForAppReady
} from './test-utils'

test.beforeEach(async ({ page }) => {
  await page.goto(createTestDocumentURL())
  await waitForAppReady(page)
  await resetCanvas(page)
})

test('ignores empty corners and the center of a hollow oval for canvas clicks', async ({
  page
}) => {
  await createOval(page, 0.5, 0.5)
  const oval = await getSelectedElementRect(page)

  if (!oval) {
    throw new Error('Expected the new oval to be selected')
  }

  const center = await getElementRectClientCenter(page, oval)

  const centerHit = () =>
    page.evaluate(async (position) => {
      const { core } = await import('../src/testing/runtime-access')

      return core.getElementIdAtClientPos(position)
    }, center)

  const corner = await getElementRectClientCenter(page, {
    ...oval,
    width: oval.width / 5,
    height: oval.height / 5
  })

  await expect.poll(centerHit).toBe(oval.id)
  await clickCanvas(page, 0.9, 0.9)
  await page.mouse.click(corner.x, corner.y)
  expect(await hasSelectedElement(page)).toBe(false)
  await page.mouse.click(center.x, center.y)
  await expect
    .poll(() => getSelectedElementRect(page))
    .toMatchObject({ id: oval.id })
  await page.evaluate(async (id) => {
    const { workspaceCommands } = await import('../src/workspace/commands')
    const commands = workspaceCommands(() => Promise.resolve())
    const fills = commands.getElementProperties(id, ['fills'])?.fills as {
      id: string
    }[]

    if (!fills.length) {
      throw new Error('Expected a filled oval before removing its fill')
    }

    for (const fill of fills) {
      if (!commands.removeFill(id, fill.id)) {
        throw new Error('The selected oval did not accept the fill removal')
      }
    }
  }, oval.id)
  // The command updates the model before the renderer publishes its hit surface.
  await expect.poll(centerHit).toBeNull()
  await clickCanvas(page, 0.9, 0.9)
  await expect.poll(() => hasSelectedElement(page)).toBe(false)
  await page.mouse.click(center.x, center.y)
  expect(await getSelectedElementRect(page)).toBeNull()
  expect(await hasSelectedElement(page)).toBe(false)
})

test('workspace area selection replaces and toggles the live canvas selection', async ({
  page
}) => {
  await createRectangle(page, 0.5, 0.5)
  const bounds = await getSelectedElementRect(page)

  if (!bounds) {
    throw new Error('Expected the new rectangle to be selected')
  }

  const select = (additive: boolean) =>
    page.evaluate(
      async ({ bounds, additive }) => {
        const { workspaceCommands } = await import('../src/workspace/commands')
        const commands = workspaceCommands(() => Promise.resolve())

        commands.selectArea(bounds, additive)
      },
      { bounds, additive }
    )

  await select(true)
  await expect.poll(() => hasSelectedElement(page)).toBe(false)
  await select(false)
  await expect
    .poll(() => getSelectedElementRect(page))
    .toMatchObject({ id: bounds.id })
})

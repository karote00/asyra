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

  const description = () =>
    page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')
      const { UI_PROPERTIES } = await import('../src/constants/ui-properties')

      return core.getUIProperty(UI_PROPERTIES.SELECTION_INSPECTOR)
    })

  await expect
    .poll(description)
    .toMatchObject({ title: 'Rectangle', ownerId: bounds.id })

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
  await expect.poll(description).toBeNull()
  await select(false)
  await expect
    .poll(description)
    .toMatchObject({ title: 'Rectangle', ownerId: bounds.id })
  await expect
    .poll(() => getSelectedElementRect(page))
    .toMatchObject({ id: bounds.id })
})

test('uses one scene pick for motion and no extra pick on an area gesture', async ({
  page
}) => {
  const point = await page.getByTestId('canvas-render-container').boundingBox()

  if (!point) {
    throw new Error('Missing canvas')
  }

  const midX = point.x + point.width / 2
  const midY = point.y + point.height / 2

  await page.mouse.move(midX - 15, midY)
  await page.evaluate(async () => {
    const { core, testRuntimeState } =
      await import('../src/testing/runtime-access')
    const engine = core
      .getPresetDependencies()
      .render.getEngine() as unknown as {
      app: {
        renderer: {
          events: {
            rootBoundary: {
              hitTest(x: number, y: number): unknown
            }
          }
        }
      }
    }
    const boundary = engine.app.renderer.events.rootBoundary
    const pick = boundary.hitTest.bind(boundary)
    const lookup = core.getElementIdAtClientPos.bind(core)

    core.getElementIdAtClientPos = (point) => {
      testRuntimeState.set(
        'pointRequests',
        (testRuntimeState.get<number>('pointRequests') ?? 0) + 1
      )

      return lookup(point)
    }

    const render = core.getPresetDependencies().render
    const region = render.getElementChangesInBounds.bind(render)
    let querying = false

    core.subscribeToFrameComplete(() => {
      if (querying) {
        testRuntimeState.set('nestedFrame', true)
      }
    })
    render.getElementChangesInBounds = (bounds) => {
      testRuntimeState.set('queried', true)
      querying = true
      try {
        return region(bounds)
      } finally {
        querying = false
      }
    }

    const samples: number[][] = []

    boundary.hitTest = (x, y) => {
      samples.push([x, y])

      return pick(x, y)
    }

    testRuntimeState.set('picks', samples)
  })

  const picks = () =>
    page.evaluate(async () => {
      const { testRuntimeState } = await import('../src/testing/runtime-access')

      return [
        testRuntimeState.get('pointRequests'),
        testRuntimeState.get('picks')
      ]
    })

  await page.mouse.move(midX, midY)
  expect(await picks()).toEqual([1, []])
  await page.mouse.down()
  await page.mouse.move(midX + 30, midY + 18)
  await page.mouse.move(midX + 60, midY + 26)
  await page.mouse.up()
  expect(await picks()).toEqual([1, []])
  expect(
    await page.evaluate(async () => {
      const { testRuntimeState } = await import('../src/testing/runtime-access')

      return [
        testRuntimeState.get('queried'),
        !!testRuntimeState.get('nestedFrame')
      ]
    })
  ).toEqual([true, false])
})

test('picks a negative child outside the fixed frame and keeps frame area membership independent', async ({
  page
}) => {
  const { point, partial, whole, child } = await page.evaluate(async () => {
    const { core, elementApis } = await import('../src/testing/runtime-access')
    const { transactionApis } = await import('../src/common-apis')
    const origin = elementApis.getMousePosInWorkspace({ x: 565, y: 302 })

    if (!origin) {
      throw new Error('Missing camera')
    }

    transactionApis.runTransaction(() => {
      core.createElementInParent(
        { type: 'frame', id: 'outer', ...origin, width: 180, height: 130 },
        core.getCurrentWorkspaceId()
      )
      core.createElementInParent(
        { type: 'rect', id: 'outside', x: -70, y: -55, width: 40, height: 30 },
        'outer'
      )
    })
    await new Promise(requestAnimationFrame)
    const box = elementApis.getElementClientBounds('outside')

    if (!box) {
      throw new Error('Missing child')
    }

    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const { selectionApis } = await import('../src/common-apis/selection')

    const select = (x: number, y: number, width: number, height: number) => {
      selectionApis.selectArea(
        { x: origin.x + x, y: origin.y + y, width, height },
        []
      )

      return core.getSelectedElementIds()
    }

    const partial = select(100, 95, 20, 10)
    const whole = select(-1, -1, 182, 132)
    const child = select(-61, -52, 10, 10)

    selectionApis.selectElements([])

    return { point, partial, whole, child }
  })

  expect(partial).toEqual([])
  expect(whole).toEqual(['outer'])
  expect(child).toEqual(['outer'])

  const hovered = () =>
    page.evaluate(async () =>
      (await import('../src/testing/runtime-access')).core.getSystemProperty(
        'hoveredElementId'
      )
    )

  await page.mouse.move(point.x, point.y)
  await expect.poll(hovered).toBe('outer')
  await page.keyboard.down('Meta')
  await page.mouse.move(point.x + 1, point.y)
  await expect.poll(hovered).toBe('outside')
  await page.mouse.click(point.x + 1, point.y)
  await page.keyboard.up('Meta')
  expect(
    await page.evaluate(async () =>
      (
        await import('../src/testing/runtime-access')
      ).core.getSelectedElementIds()
    )
  ).toEqual(['outside'])
})

test('hovers the first selectable shape under a locked overlapping sibling', async ({
  page
}) => {
  await createRectangle(page, 0.42, 0.42)
  const lower = await getSelectedElementRect(page)

  if (!lower) {
    throw Error('Missing lower shape')
  }

  await createRectangle(page, 0.42, 0.42)
  const upper = await getSelectedElementRect(page)

  if (!upper) {
    throw Error('Missing upper shape')
  }

  expect(upper.id).not.toBe(lower.id)
  const center = await getElementRectClientCenter(page, lower)

  await clickCanvas(page, 0.86, 0.84)

  const hover = () =>
    page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')

      return core.getSystemProperty('hoveredElementId')
    })

  await page.mouse.move(center.x, center.y)
  await expect.poll(hover).toBe(upper.id)
  await page.evaluate(async (id) => {
    const { elementApis } = await import('../src/common-apis')

    elementApis.setElementLock(id, true)
  }, upper.id)
  await page.mouse.move(center.x + 1, center.y)
  await expect.poll(hover).toBe(lower.id)
  await page.mouse.click(center.x + 1, center.y)
  await expect
    .poll(() => getSelectedElementRect(page))
    .toMatchObject({ id: lower.id })
})

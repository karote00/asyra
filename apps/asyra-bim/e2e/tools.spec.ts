import { test, expect } from './render-test.js'

test('one-shot creation tools arm without writes and return to selection', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await expect(page.locator('#kind, #add')).toHaveCount(0)
  const before = await page.evaluate(() => window.modelStudio.getRevision())

  await page.getByRole('button', { name: 'Create box', exact: true }).click()
  await expect(page.locator('#create-box')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(await page.evaluate(() => window.modelStudio.getRevision())).toBe(
    before
  )
  await page.locator('#viewport').click({ position: { x: 400, y: 400 } })
  await expect(page.locator('#count')).toHaveText('1')
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.keyboard.press('Escape')
  await page.keyboard.press('b')
  await expect(page.locator('#create-box')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.keyboard.press('Escape')
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.click('#undo')
  await expect(page.locator('#count')).toHaveText('0')
  await page.click('#redo')
  await expect(page.locator('#count')).toHaveText('1')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#count')).toHaveText('1')
})

test('view cube follows camera and face actions preserve document state', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await expect(page.locator('#view-direction')).toHaveCount(0)
  const cube = page.locator('#view-cube')

  await expect(cube).toBeVisible()
  const before = await page.evaluate(() => ({
    camera: window.modelStudio.getCamera(),
    revision: window.modelStudio.getRevision(),
    builds: window.modelStudio.model.preparation.builds
  }))

  await cube.getByRole('button', { name: 'Front view', exact: true }).click()
  const after = await page.evaluate(() => ({
    camera: window.modelStudio.getCamera(),
    revision: window.modelStudio.getRevision(),
    builds: window.modelStudio.model.preparation.builds
  }))

  expect(after.camera.target).toEqual(before.camera.target)
  expect(after.camera.position[0]).toBe(after.camera.target[0])
  expect(after.camera.position[1]).toBe(after.camera.target[1])
  expect(after.revision).toBe(before.revision)
  expect(after.builds).toBe(before.builds)
  const shape = await cube.locator('[data-face="front"]').getAttribute('points')

  await page.keyboard.press('ArrowRight')
  expect(
    await page.evaluate(() => window.modelStudio.getCamera().position)
  ).not.toEqual(after.camera.position)
  await expect(cube.locator('[data-face="front"]')).not.toHaveAttribute(
    'points',
    shape ?? ''
  )
})

for (const [shortcut, id, role] of [
  ['b', 'box', 'geometry'],
  ['c', 'cylinder', 'geometry']
]) {
  test(`one-shot creation shortcut ${shortcut} creates ${role} once`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toHaveText(
      'Ready - dimensions in metres'
    )
    await page.keyboard.press(shortcut)
    await expect(page.locator(`#create-${id}`)).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
    await page.locator('#viewport').click({ position: { x: 420, y: 410 } })
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(
        () => [...window.modelStudio.model.rows.values()][0].member.role
      )
    ).toBe(role)
    await expect(page.locator('#mode-select')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await page.locator('#viewport').click({ position: { x: 460, y: 430 } })
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(1)
  })
}

test('one-shot creation commits started gestures and protects text input', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  const before = await page.evaluate(() => window.modelStudio.getRevision())

  await page.locator('#search').fill('')
  await page.keyboard.type('cbswp')
  await expect(page.locator('#search')).toHaveValue('cbswp')
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.click('#create-box')
  const viewport = page.locator('#viewport')

  await page.mouse.move(600, 400)
  await page.mouse.down()
  await viewport.dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.click('#create-box')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.click('#create-box')
  await page.click('#mode-pan')
  await viewport.click({ position: { x: 400, y: 400 } })
  await expect(page.locator('#count')).toHaveText('1')
  expect(await page.evaluate(() => window.modelStudio.getRevision())).toBe(
    before + 1
  )
})

test('view cube drag, six faces and viewport orbit share one camera without model work', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#taipei')
  await expect(page.locator('#count')).toHaveText('9125')
  await expect(page.locator('#saved')).toHaveText('Saved')

  const read = () =>
    page.evaluate(() => ({
      camera: window.modelStudio.getCamera(),
      revision: window.modelStudio.getRevision(),
      renderUpdates: window.renderCounters.elementUpdates,
      builds: window.modelStudio.model.preparation.builds
    }))

  const before = await read()
  const cube = page.locator('#view-cube')
  const box = await cube.boundingBox()

  if (!box) {
    throw new Error('Missing cube')
  }

  await page.mouse.move(box.x + 64, box.y + 55)
  await page.mouse.down()
  await page.mouse.move(box.x + 96, box.y + 70, { steps: 8 })
  await page.mouse.up()
  expect((await read()).camera.position).not.toEqual(before.camera.position)
  for (const view of [
    'front',
    'back',
    'left',
    'right',
    'top',
    'bottom'
  ] as const) {
    await page.evaluate((direction) => {
      window.modelStudio.actions.view(direction)
      window.modelStudio.actions.orbit(0.1, 0.1)
    }, view)
    const label = view[0].toUpperCase() + view.slice(1)

    await cube
      .getByRole('button', { name: `${label} view`, exact: true })
      .click()
    expect(
      await page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.view-direction')
      )
    ).toBe(view)
    const camera = (await read()).camera

    expect(camera.target).toEqual(before.camera.target)
    expect(
      Math.hypot(...camera.position.map((value, i) => value - camera.target[i]))
    ).toBeCloseTo(
      Math.hypot(
        ...before.camera.position.map(
          (value, i) => value - before.camera.target[i]
        )
      ),
      6
    )
  }

  await cube.focus()
  await page.keyboard.press('Home')
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.view-direction')
    )
  ).toBe('perspective')
  const points = await cube
    .locator('[data-face="front"]')
    .getAttribute('points')

  await page.click('#mode-orbit')
  const viewport = await page.locator('#viewport').boundingBox()

  if (!viewport) {
    throw new Error('Missing viewport')
  }

  await page.mouse.move(viewport.x + 200, viewport.y + 300)
  await page.mouse.down()
  await page.mouse.move(viewport.x + 250, viewport.y + 320, { steps: 8 })
  await page.mouse.up()
  await expect(cube.locator('[data-face="front"]')).not.toHaveAttribute(
    'points',
    points ?? ''
  )
  const after = await read()

  expect(after.revision).toBe(before.revision)
  expect(after.renderUpdates).toBe(before.renderUpdates)
  expect(after.builds).toBe(before.builds)
  await page.screenshot({ path: info.outputPath('view-cube-desktop.png') })
  await page.setViewportSize({ width: 390, height: 900 })
  await page.click('#theme')
  await page.click('#create-box')
  await expect(page.locator('#create-box')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('creation-tools-narrow-dark.png')
  })
})

test('view cube reuses projection on unchanged camera frames', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 420, y: 410 } })
  await page.mouse.move(10, 10)
  const work = await page.evaluate(async () => {
    const r = window.modelStudio

    r.actions.select(null)
    r.actions.hover(null)
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )
    const project = r.core.projectSpatialPoint.bind(r.core)
    let calls = 0

    r.core.projectSpatialPoint = (...args) => {
      calls++

      return project(...args)
    }

    const row = [...r.model.rows.values()][0]

    try {
      r.actions.edit(row.id, { name: 'Unchanged camera' })
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
      const modelFrame = calls

      calls = 0
      await new Promise<void>((resolve) => {
        const stop = r.core.subscribeToFrameComplete(() => {
          stop()
          resolve()
        })

        r.actions.orbit(0.1, 0.1)
      })

      return { modelFrame, cameraFrame: calls }
    } finally {
      r.core.projectSpatialPoint = project
    }
  })

  expect(work.modelFrame).toBe(0)
  expect(work.cameraFrame).toBeGreaterThan(0)
  expect(work.cameraFrame).toBeLessThanOrEqual(20)
})

test('view cube keyboard focus owns Home and Space without viewport framing', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#taipei')
  await expect(page.locator('#count')).toHaveText('9125')
  await page.evaluate(() => window.modelStudio.actions.zoom(1.5))

  const distance = () =>
    page.evaluate(() => {
      const c = window.modelStudio.getCamera()

      return Math.hypot(...c.position.map((v, i) => v - c.target[i]))
    })

  const before = await distance()
  const front = page.locator('#view-cube [data-face="front"]')

  await front.focus()
  await page.keyboard.press('Home')
  expect(await distance()).toBeCloseTo(before, 6)
  await page.keyboard.press('Space')
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.view-direction')
    )
  ).toBe('front')
  await page.locator('#view-cube [data-axis="0"]').focus()
  await page.keyboard.press('Enter')
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.view-direction')
    )
  ).toBe('right')
})

test('view cube axes retain fixed spatial endpoints and upright labels', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  for (const view of [
    'front',
    'back',
    'left',
    'right',
    'top',
    'bottom',
    'perspective'
  ] as const) {
    await page.evaluate((value) => window.modelStudio.actions.view(value), view)
    await page.waitForFunction(
      (value) =>
        window.modelStudio.core.getUIProperty('model.view-direction') === value,
      view
    )
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    )
    const error = await page.evaluate(() => {
      const r = window.modelStudio,
        c = r.getCamera()
      const radius =
        Math.hypot(...c.position.map((v, i) => v - c.target[i])) * 0.05

      const project = (offset: number[]) =>
        r.core.projectSpatialPoint(
          c.target.map((v, i) => v + radius * offset[i]) as [
            number,
            number,
            number
          ]
        ).point

      const center = project([0, 0, 0])
      const corner = project([-0.7, -0.7, 0.7])
      const next = project([0.7, -0.7, 0.7])

      if (!center || !corner || !next) {
        throw new Error('Missing projection')
      }

      const polygon = document.querySelector<SVGPolygonElement>(
        '[data-face="front"]'
      )

      if (!polygon) {
        throw new Error('Missing cube face')
      }

      const points = polygon.points
      const scale =
        Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) /
        Math.hypot(next.x - corner.x, next.y - corner.y)
      const origin = {
        x: points[0].x + (center.x - corner.x) * scale,
        y: points[0].y + (center.y - corner.y) * scale
      }

      return [
        ...document.querySelectorAll<SVGLineElement>('[data-axis-stem]')
      ].flatMap((line, index) => {
        const endpoint = project(
          [0, 1, 2].map((axis) => (axis === index ? 1.7 : 0))
        )
        const marker = document.querySelector<SVGCircleElement>(
          `[data-axis="${index}"] circle`
        )
        const label = document.querySelector<SVGTextElement>(
          `[data-axis="${index}"] text`
        )

        if (!endpoint || !marker || !label) {
          throw new Error('Missing axis projection')
        }

        const matrix = label.getCTM()

        if (!matrix) {
          throw new Error('Missing label transform')
        }

        return [
          Math.abs(matrix.b),
          Math.abs(matrix.c),
          Math.hypot(
            marker.cx.baseVal.value -
              (origin.x + (endpoint.x - center.x) * scale),
            marker.cy.baseVal.value -
              (origin.y + (endpoint.y - center.y) * scale)
          ),
          Math.hypot(
            line.x1.baseVal.value - origin.x,
            line.y1.baseVal.value - origin.y
          ),
          Math.hypot(
            line.x2.baseVal.value -
              (origin.x + (endpoint.x - center.x) * scale),
            line.y2.baseVal.value - (origin.y + (endpoint.y - center.y) * scale)
          )
        ]
      })
    })

    expect(Math.max(...error)).toBeLessThan(0.01)
  }

  await page.evaluate(() => window.modelStudio.actions.view('perspective'))
  await page.screenshot({ path: info.outputPath('integrated-cube.png') })
  await page.setViewportSize({ width: 390, height: 900 })
  await page.click('#theme')
  await page.screenshot({
    path: info.outputPath('integrated-cube-narrow-dark.png')
  })
})

test('view cube has no browser focus outline', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const cube = page.locator('#view-cube')

  await cube.focus()
  await page.keyboard.press('ArrowRight')
  await expect(cube).toHaveCSS('outline-style', 'none')
  await expect(cube).toHaveCSS('box-shadow', 'none')
  const axis = cube.locator('[data-axis="0"]')

  await axis.focus()
  await expect(axis).toHaveCSS('outline-style', 'none')
})

test('view cube axis strokes stay straight through pole rotations', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  let maximumDeviation = 0

  for (let step = 0; step < 24; step++) {
    const deviation = await page.evaluate(async () => {
      const r = window.modelStudio

      await new Promise<void>((resolve) => {
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          resolve()
        })

        r.actions.orbit(0.19, 0.23)
      })

      return Math.max(
        ...[
          ...document.querySelectorAll<SVGGElement>('#view-cube [data-axis]')
        ].flatMap((group) => {
          const marker = group.querySelector('circle')

          if (!marker) {
            throw new Error('Missing marker')
          }

          const dx = marker.cx.baseVal.value - 64,
            dy = marker.cy.baseVal.value - 64
          const lines = document.querySelectorAll<SVGLineElement>(
            `[data-axis-stem="${group.dataset.axis}"], [data-axis-leader="${group.dataset.axis}"]`
          )

          return [...lines].flatMap((line) =>
            [
              [line.x1.baseVal.value, line.y1.baseVal.value],
              [line.x2.baseVal.value, line.y2.baseVal.value]
            ].map(
              ([x, y]) =>
                Math.abs((x - 64) * dy - (y - 64) * dx) / Math.hypot(dx, dy)
            )
          )
        })
      )
    })

    maximumDeviation = Math.max(maximumDeviation, deviation)
  }

  expect(maximumDeviation).toBeLessThan(0.01)
  await page
    .locator('#view-cube')
    .screenshot({ path: info.outputPath('straight-axis-strokes.png') })
})

test(
  'demo buttons restore the full-model camera after navigation and switching',
  { tag: '@full-model' },
  async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const cameras = new Map<string, unknown>()

    for (const id of ['taipei', 'bridge']) {
      await page.click(`#${id}`)
      await expect(page.locator('#count')).toHaveText(
        id === 'taipei' ? '9125' : '6921'
      )
      cameras.set(id, await page.evaluate(() => window.modelStudio.getCamera()))
    }

    for (const id of ['taipei', 'taipei', 'bridge']) {
      await page.evaluate(() => {
        const { actions } = window.modelStudio

        actions.orbit(1.2, 2.1)
        actions.pan(700, -400)
        actions.zoom(2)
      })
      await page.click(`#${id}`)
      await expect(page.locator('#count')).toHaveText(
        id === 'taipei' ? '9125' : '6921'
      )
      const camera = await page.evaluate(() => window.modelStudio.getCamera())

      const expected = cameras.get(id) as typeof camera

      expect(camera).toEqual({
        ...expected,
        position: expected.position.map((value) => expect.closeTo(value, 8))
      })
      await expect
        .poll(() =>
          page.evaluate(() =>
            window.modelStudio.core.getUIProperty('model.view-direction')
          )
        )
        .toBe('perspective')
    }
  }
)

test(
  'landmark groups survive reload and keep a bounded expandable scene tree',
  { tag: '@full-model' },
  async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#taipei')
    await expect(page.locator('#members [data-group]')).not.toHaveCount(0)
    await expect(page.locator('#members')).toContainText('Taipei 101')
    expect(await page.locator('#members [data-id]').count()).toBeLessThan(50)
    await page
      .locator('#members [data-group]')
      .filter({ hasText: 'Podium' })
      .locator('[data-tree-disclosure]')
      .click()
    await expect(page.locator('#members')).toContainText('podium')
    await expect(page.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await expect(page.locator('#members')).toContainText('Taipei 101')
    await expect(page.locator('#count')).toHaveText('9125')
    await page.evaluate(async () => {
      const r = window.modelStudio
      const [id, row] = [...r.model.rows][0]

      r.actions.edit(id, { ...row.member, name: 'Previous document edit' })
      await r.actions.undo()
      r.actions.select(id)
      r.actions.hover(id)
    })
    await page.click('#bridge')
    await expect(page.locator('#members')).toContainText('Danjiang Bridge')
    await expect(page.locator('#members')).toContainText('Stay cables')
    await page.evaluate(async () => {
      const r = window.modelStudio

      await r.actions.undo()
      await r.actions.redo()
    })
    expect(
      await page.evaluate(() => ({
        selected: window.modelStudio.core.getUIProperty('model.selected-ids'),
        hovered: window.modelStudio.core.getUIProperty('model.hovered')
      }))
    ).toEqual({ selected: [], hovered: null })
    const graph = await page.evaluate(async () => {
      const r = window.modelStudio
      const saved = await r.core.save()

      return {
        canonical: Object.values(saved.sceneTree.elements).filter(
          (e) => e.type === 'model-member'
        ).length,
        projection: r.model.rows.size,
        stale: [...r.model.rows.keys()].filter(
          (id) => !r.core.getElementData(id)
        ).length
      }
    })

    expect(graph).toEqual({ canonical: 6921, projection: 6921, stale: 0 })
    await expect(page.locator('#members')).not.toContainText('Taipei 101')
    await expect(page.locator('#count')).toHaveText('6921')
    await page.evaluate(async () => {
      const r = window.modelStudio
      const [id, row] = [...r.model.rows][0]
      const original = row.member.name

      r.actions.edit(id, { ...row.member, name: 'Current document edit' })
      await r.actions.undo()
      if (r.model.rows.get(id)?.member.name !== original) {
        throw new Error('New document Undo failed')
      }

      await r.actions.redo()
      if (r.model.rows.get(id)?.member.name !== 'Current document edit') {
        throw new Error('New document Redo failed')
      }
    })
    await expect(page.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await expect(page.locator('#members')).toContainText('Danjiang Bridge')
    await expect(page.locator('#count')).toHaveText('6921')
    await expect(
      page.locator('main').getByText('3D', { exact: true })
    ).toHaveCount(0)
  }
)

test('group disclosure, search and modifiers preserve member interaction', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  const tier = page
    .locator('#members [data-group]')
    .filter({ hasText: 'Tower tiers' })

  await tier.click()
  await expect(tier).toHaveAttribute('aria-selected', 'true')
  await expect(tier).toHaveAttribute('aria-expanded', 'false')
  await tier.locator('[data-tree-disclosure]').click()
  await expect(tier).toHaveAttribute('aria-expanded', 'true')
  await tier.press('ArrowLeft')
  await expect(tier).toHaveAttribute('aria-expanded', 'false')
  await tier.press('ArrowRight')
  await expect(tier).toHaveAttribute('aria-expanded', 'true')
  await page.locator('#search').fill('Tier 3 - cornice course 1')
  const leaf = page.locator('#members [data-id]:not([data-group])')

  await expect(leaf).toHaveCount(1)
  await leaf.click()
  await expect(leaf).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#search').fill('')
  const root = page
    .locator('#members [data-group]')
    .filter({ hasText: 'Taipei 101' })

  await root.click({ modifiers: ['Meta'] })
  await expect(root).toHaveAttribute('aria-pressed', 'true')
  await root.click({ modifiers: ['Meta'] })
  await expect(root).toHaveAttribute('aria-pressed', 'false')
  await page.screenshot({ path: info.outputPath('grouped-tree.png') })
  await page.setViewportSize({ width: 473, height: 900 })
  await page.click('#pane-scene')
  await expect(root).toBeVisible()
  await root.press('ArrowLeft')
  await expect(page.locator('#members [data-id]')).toHaveCount(1)
  await root.press('ArrowRight')
  await expect(tier).toBeVisible()
  await page.screenshot({ path: info.outputPath('grouped-tree-narrow.png') })

  await expect(
    page.locator('main').getByText('3D', { exact: true })
  ).toHaveCount(0)
})

test('view cube uses compact single-letter face labels', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const cube = page.locator('#view-cube')
  const box = await cube.boundingBox()

  expect(box?.width).toBe(104)
  expect(box?.height).toBe(104)
  for (const [face, letter] of Object.entries({
    top: 'T',
    right: 'R',
    front: 'F',
    back: 'B',
    left: 'L',
    bottom: 'D'
  })) {
    await expect(cube.locator(`[data-label="${face}"]`)).toHaveText(letter)
  }
})

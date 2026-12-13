import { test, expect } from '@playwright/test'

for (const tool of ['box', 'cylinder']) {
  test(`semantic creation ${tool} live and completed visual review`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.keyboard.press('7')
    const viewport = page.locator('#viewport')
    const box = await viewport.boundingBox()

    await page.click(`#create-${tool}`)
    expect(await viewport.boundingBox()).toEqual(box)

    if (!box) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(box.x + 300, box.y + 300)
    await page.mouse.down()
    await page.mouse.move(box.x + 450, box.y + 410, { steps: 8 })
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
    await page.screenshot({ path: info.outputPath('live-preview.png') })
    await page.mouse.up()
    expect(await viewport.boundingBox()).toEqual(box)
    await expect(page.locator('#mode-select')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(1)
    await page.keyboard.press('0')
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const r = window.modelStudio
          const release = r.core.subscribeToFrameComplete(() => {
            release()
            resolve()
          })

          r.actions.fit([...r.model.rows.keys()])
        })
    )
    await expect(page.locator('#saved')).toHaveText('Saved')
    await page.screenshot({ path: info.outputPath('completed-component.png') })
    await info.attach('canonical-visual-state', {
      body: JSON.stringify(
        await page.evaluate(() => ({
          camera: window.modelStudio.getCamera(),
          members: [...window.modelStudio.model.rows.values()].map((row) => ({
            id: row.id,
            member: row.member,
            bounds: row.bounds
          }))
        }))
      ),
      contentType: 'application/json'
    })
  })
}

for (const width of [1440, 390]) {
  test(`semantic creation keeps the viewport stable at ${width}px`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const viewport = page.locator('#viewport')
    const original = await viewport.boundingBox()

    for (const tool of ['box', 'cylinder']) {
      await page.click(`#create-${tool}`)
      expect(await viewport.boundingBox()).toEqual(original)
      await page.keyboard.press('Escape')
      expect(await viewport.boundingBox()).toEqual(original)
    }

    await page.click('#create-box')

    await expect(page.locator('#construction')).toHaveCount(0)
    await page.screenshot({
      path: info.outputPath('creation-without-parameters.png')
    })
    expect(await viewport.boundingBox()).toEqual(original)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(width)
  })
}

for (const tool of ['box', 'cylinder']) {
  test(`semantic creation ${tool} completes a drag as one undoable member`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.keyboard.press('7')
    await page.click(`#create-${tool}`)
    const box = await page.locator('#viewport').boundingBox()

    if (!box) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(box.x + 250, box.y + 250)
    await page.mouse.down()
    await page.mouse.move(box.x + 420, box.y + 370, { steps: 8 })
    await page.mouse.up()
    await expect(page.locator('#mode-select')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    const created = await page.evaluate(() => {
      const r = window.modelStudio

      return {
        rows: [...r.model.rows.values()].map((row) => ({
          id: row.id,
          member: row.member
        })),
        history: r.core.getUndoHistoryDepth()
      }
    })

    expect(created.rows).toHaveLength(1)
    expect(created.history).toBe(1)
    const geometry = created.rows[0].member.geometry

    expect(geometry.kind).toBe(tool === 'box' ? 'prism' : 'round')

    await page.click('#undo')
    await expect(page.locator('#count')).toHaveText('0')
    await page.click('#redo')
    await expect(page.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(() =>
        [...window.modelStudio.model.rows.values()].map((row) => ({
          id: row.id,
          member: row.member
        }))
      )
    ).toEqual(created.rows)
  })
}

for (const item of [
  {
    tool: 'box',
    geometry: { kind: 'prism', height: 1 }
  },
  {
    tool: 'cylinder',
    geometry: { kind: 'round', height: 1 }
  }
]) {
  test(`semantic creation ${item.tool} drag preserves its default source and anchor through undo and reopen`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.keyboard.press('7')
    await page.click(`#create-${item.tool}`)
    const viewport = await page.locator('#viewport').boundingBox()

    if (!viewport) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(viewport.x + 250, viewport.y + 250)
    await page.mouse.down()
    await page.mouse.move(viewport.x + 500, viewport.y + 450, { steps: 12 })
    await page.mouse.up()
    const member = await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0]?.member
    )

    expect(member?.geometry).toMatchObject(item.geometry)
    const placement = await page.evaluate(() => {
      const r = window.modelStudio
      const { position, scale, rotation, geometry } = [
        ...r.model.rows.values()
      ][0].member

      if (geometry.kind !== 'prism' && geometry.kind !== 'round') {
        throw new Error('Expected a primitive')
      }

      // The catalog origin is the base center. The pointer fixes the first
      // signed envelope corner, including for a circular footprint.
      const dx =
        (geometry.kind === 'prism' ? geometry.width / 2 : geometry.radius) *
        scale[0]
      const dz =
        (geometry.kind === 'prism' ? geometry.depth / 2 : geometry.radius) *
        scale[2]
      const anchor: [number, number, number] = [
        position[0] - dx,
        position[1],
        position[2] - dz
      ]
      const opposite: [number, number, number] = [
        position[0] + dx,
        position[1],
        position[2] + dz
      ]
      const camera = r.getCamera()
      const direction = camera.target.map(
        (value, i) => value - camera.position[i]
      )
      const depthError =
        direction.reduce(
          (sum, value, i) => sum + value * (anchor[i] - camera.target[i]),
          0
        ) / Math.hypot(...direction)

      return {
        depthError,
        rotation,
        point: r.core.projectSpatialPoint(anchor).point,
        end: r.core.projectSpatialPoint(opposite).point
      }
    })

    expect(Math.abs(placement.depthError)).toBeLessThan(1e-7)

    expect(placement.rotation).toEqual([0, 0, 0, 1])
    expect(placement.end?.x).toBeCloseTo(500, 1)
    expect(placement.end?.y).toBeCloseTo(450, 1)
    expect(placement.point?.x).toBeCloseTo(250, 1)
    expect(placement.point?.y).toBeCloseTo(250, 1)
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(1)
    await page.click('#undo')
    await expect(page.locator('#count')).toHaveText('0')
    await page.click('#redo')
    await expect(page.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(
        () => [...window.modelStudio.model.rows.values()][0]?.member
      )
    ).toEqual(member)
  })
}

for (const tool of ['box', 'cylinder']) {
  test(`semantic creation ${tool} interruption preserves current geometry in one undo step`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.keyboard.press('7')
    await page.click(`#create-${tool}`)
    const box = await page.locator('#viewport').boundingBox()

    if (!box) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(box.x + 300, box.y + 300)
    await page.mouse.down()
    await expect(page.locator('#count')).toHaveText('1')
    await page.mouse.move(box.x + 400, box.y + 380, { steps: 8 })
    await expect(page.locator('#count')).toHaveText('1')

    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
    await expect(page.locator(`#create-${tool}`)).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(1)
    await page.evaluate(() => window.modelStudio.actions.undo())
    await expect(page.locator('#count')).toHaveText('0')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
  })
}

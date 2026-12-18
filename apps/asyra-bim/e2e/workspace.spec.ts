import { createColumn } from './member-input.js'
import { test, expect } from './render-test.js'
import type { ModelRuntime } from '../src/init/runtime'

declare global {
  interface Window {
    modelStudio: ModelRuntime
  }
}

test('navigation pan translates eye and target without document work', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#taipei')
  await expect(page.locator('#count')).toHaveText('9125')
  const before = await page.evaluate(() => ({
    camera: window.modelStudio.getCamera(),
    renderUpdates: window.renderCounters.elementUpdates,
    builds: window.modelStudio.model.preparation.builds,
    revision: window.modelStudio.getRevision()
  }))
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.down('Shift')
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(
    box.x + box.width / 2 + 60,
    box.y + box.height / 2 + 35,
    { steps: 5 }
  )
  await page.mouse.up({ button: 'middle' })
  await page.keyboard.up('Shift')
  const after = await page.evaluate(() => ({
    camera: window.modelStudio.getCamera(),
    renderUpdates: window.renderCounters.elementUpdates,
    builds: window.modelStudio.model.preparation.builds,
    revision: window.modelStudio.getRevision()
  }))

  expect(after.camera.target).not.toEqual(before.camera.target)
  for (let i = 0; i < 3; i++) {
    expect(after.camera.position[i] - after.camera.target[i]).toBeCloseTo(
      before.camera.position[i] - before.camera.target[i],
      8
    )
  }

  expect(after.renderUpdates).toBe(before.renderUpdates)
  expect(after.builds).toBe(before.builds)
  expect(after.revision).toBe(before.revision)
})

test('responsive workspace does not overlay the viewport or keep a bottom bar', async ({
  page
}) => {
  await page.setViewportSize({ width: 473, height: 700 })
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  const layout = await page.evaluate(() => {
    const viewport = document.querySelector('#viewport'),
      inspector = document.querySelector('.inspector')

    if (!viewport || !inspector) {
      throw new Error('Missing layout panels')
    }

    const v = viewport.getBoundingClientRect(),
      p = inspector.getBoundingClientRect()

    return {
      overlap:
        p.width > 0 &&
        p.height > 0 &&
        p.left < v.right &&
        p.right > v.left &&
        p.top < v.bottom &&
        p.bottom > v.top,
      overflow: document.documentElement.scrollWidth > innerWidth,
      footer: !!document.querySelector('footer')
    }
  })

  expect(layout).toEqual({ overlap: false, overflow: false, footer: false })
})

test('autosave restores a completed edit without a save button', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.locator('[name="geometry-height"]').fill('9.25')
  await page.keyboard.press('Enter')
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.core.getUIProperty('model.dirty'))
    )
    .toBe(false)
  await page.reload()
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await expect
    .poll(() =>
      page.evaluate(() => {
        const geometry = [...window.modelStudio.model.rows.values()][0]?.member
          .geometry

        return geometry && 'height' in geometry ? geometry.height : undefined
      })
    )
    .toBe(9.25)
  await expect(page.locator('#save')).toHaveCount(0)
})

for (const width of [390, 473, 768, 1024, 1440]) {
  test(
    `responsive workspace ${width}px keeps controls reachable`,
    { tag: '@full-model' },
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await expect(page.locator('#status')).toHaveText(
        'Ready - dimensions in metres'
      )
      await page.click('#taipei')
      await expect(page.locator('#count')).toHaveText('9125')
      await expect(page.locator('#saved')).toHaveText('Saved')
      await expect(page.locator('#status')).toBeHidden({ timeout: 6000 })
      const box = await page.locator('#viewport').boundingBox()

      expect(box?.width).toBeGreaterThan(300)
      expect(box?.height).toBeGreaterThan(500)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      await page.screenshot({
        path: info.outputPath(`workspace-${width}-model.png`)
      })
      if (width < 1024) {
        await page.click('#pane-scene')
      }

      await page.locator('#search').fill('podium')
      await page.locator('.member:visible:not([data-group])').first().click()
      if (width < 1024) {
        await page.click('#pane-properties')
      }

      await expect(page.locator('[name="role"]')).toBeVisible()
      await page.locator('[name="role"]').fill('Reviewed podium')
      await page.keyboard.press('Enter')
      await expect(page.locator('#saved')).toHaveText('Saved')
      await page.screenshot({
        path: info.outputPath(`workspace-${width}-properties.png`)
      })
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      if (width < 1024) {
        await page.click('#pane-model')
      }

      await page.click('#theme')
      await page.click('#bridge')
      await expect(page.locator('#count')).toHaveText('6921')
      await expect(page.locator('#saved')).toHaveText('Saved')
      await expect(page.locator('#status')).toBeHidden({ timeout: 6000 })
      await page.screenshot({
        path: info.outputPath(`workspace-${width}-dark.png`)
      })
      await info.attach('viewport', {
        body: JSON.stringify({
          width,
          height: 900,
          url: page.url(),
          dpr: 1,
          scenes: ['taipei', 'bridge'],
          overlays: 'framing controls; no footer'
        }),
        contentType: 'application/json'
      })
    }
  )
}

test('navigation shortcuts share commands and protect field editing', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.locator('[name="role"]').fill('Keep this draft')
  await page.keyboard.press('Backspace')
  expect(await page.evaluate(() => window.modelStudio.model.rows.size)).toBe(1)
  await page.keyboard.press('Escape')
  await page.locator('#viewport').focus()
  await page.keyboard.press('Control+d')
  await expect(page.locator('#count')).toHaveText('2')
  await page.keyboard.press('Control+z')
  await expect(page.locator('#count')).toHaveText('1')
  expect(
    await page.evaluate(() => ({
      canonical: [
        ...(window.modelStudio.core.getSelection('element')?.getSelectedIds() ??
          [])
      ],
      projected: window.modelStudio.core.getUIProperty('model.selected-ids')
    }))
  ).toEqual({ canonical: [], projected: [] })
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('#count')).toHaveText('2')
  await page.keyboard.press('h')
  await expect(page.locator('#mode-pan')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  const before = await page.evaluate(() => ({
    revision: window.modelStudio.getRevision(),
    renderUpdates: window.renderCounters.elementUpdates,
    builds: window.modelStudio.model.preparation.builds
  }))

  await page.keyboard.press('1')
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.view-direction')
    )
  ).toBe('front')
  const camera = await page.evaluate(() => window.modelStudio.getCamera())

  expect(camera.position[0]).toBe(camera.target[0])
  expect(camera.position[1]).toBe(camera.target[1])
  await page.keyboard.press('7')
  await page.keyboard.press('0')
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.selected')
    )
  ).toBeNull()
  expect(
    await page.evaluate(() => ({
      revision: window.modelStudio.getRevision(),
      renderUpdates: window.renderCounters.elementUpdates,
      builds: window.modelStudio.model.preparation.builds
    }))
  ).toEqual(before)
  await page.keyboard.press('Shift+/')
  await expect(page.locator('#help-dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#help-dialog')).not.toBeVisible()
})

test('navigation space pan, wheel modes and cancellation do not persist camera changes', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.evaluate(() => {
    const original = Storage.prototype.setItem

    Object.assign(window, { cameraWrites: 0 })
    Storage.prototype.setItem = function (key, value) {
      Object.assign(window, {
        cameraWrites:
          (window as unknown as { cameraWrites: number }).cameraWrites + 1
      })
      original.call(this, key, value)
    }
  })
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw Error('Missing viewport')
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.down('Space')
  const target = await page.evaluate(
    () => window.modelStudio.getCamera().target
  )

  await page.mouse.down()
  await page.mouse.move(
    box.x + box.width / 2 + 40,
    box.y + box.height / 2 + 20,
    { steps: 3 }
  )
  await page.mouse.up()
  await page.keyboard.up('Space')
  expect(
    await page.evaluate(() => window.modelStudio.getCamera().target)
  ).not.toEqual(target)
  await page
    .locator('#viewport')
    .dispatchEvent('wheel', { deltaY: 2, deltaMode: 1 })
  const before = await page.evaluate(() => window.modelStudio.getCamera())

  await page.mouse.down()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30)
  await page.mouse.up()
  expect(await page.evaluate(() => window.modelStudio.getCamera())).toEqual(
    before
  )
  expect(
    await page.evaluate(
      () => (window as unknown as { cameraWrites: number }).cameraWrites
    )
  ).toBe(0)
})

test('responsive property errors remain visible while the model panel is hidden', async ({
  page
}) => {
  await page.setViewportSize({ width: 473, height: 700 })
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.locator('[name="geometry-height"]').fill('-2')
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toContainText('Not applied')
  await expect(page.locator('#status')).toBeVisible()
})

test('autosave imported documents cannot acknowledge a failed local write', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await expect(page.locator('#saved')).toHaveText('Saved')
  const serialized = await page.evaluate(async () => {
    const codecPath = '/src/persistence/member-properties.ts'
    const { toStoredMemberProperties } = await import(
      /* @vite-ignore */ codecPath
    )
    const raw = toStoredMemberProperties(await window.modelStudio.core.save())
    const property = Object.values(raw.props)[0] as unknown as {
      position: number[]
      data: Record<string, unknown>
    }

    property.position[0] = 44
    const record = property as unknown as Record<string, unknown>
    const { id, type, scale: _scale, ...data } = record

    ;(raw.props as unknown as Record<string, unknown>)[String(id)] = {
      id,
      type,
      data
    }
    Object.assign(window, { originalSetItem: Storage.prototype.setItem })
    Storage.prototype.setItem = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    }

    return JSON.stringify({ version: '2.0.0', core: raw })
  })

  await page.locator('#import').setInputFiles({
    name: 'import.json',
    mimeType: 'application/json',
    buffer: Buffer.from(serialized)
  })
  await expect(page.locator('#save-error')).toContainText('Quota exceeded')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.position[0]
    )
  ).toBe(44)
  await expect(page.locator('#saved')).toHaveText('Unsaved changes')
  await page.evaluate(() => {
    Storage.prototype.setItem = (
      window as unknown as { originalSetItem: Storage['setItem'] }
    ).originalSetItem
  })
  await page.click('#retry-save')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await expect(page.locator('#save-error')).toBeHidden()
  await page.reload()
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.position[0]
    )
  ).toBe(44)
})

for (const input of ['middle', 'touchpad'] as const) {
  test(`navigation ${input} orbit remains available while left drag selects an area`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toHaveText(
      'Ready - dimensions in metres'
    )
    await expect(page.locator('#mode-select')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await createColumn(page)
    await page.click('#mode-select')
    const box = await page.locator('#viewport').boundingBox()

    if (!box) {
      throw new Error('Missing viewport')
    }

    const read = () =>
      page.evaluate(() => ({
        camera: window.modelStudio.getCamera(),
        revision: window.modelStudio.getRevision(),
        builds: window.modelStudio.model.preparation.builds,
        selected: window.modelStudio.core.getUIProperty('model.selected-ids')
      }))

    const before = await read()
    const pivot = await page.evaluate(
      (point) => {
        const r = window.modelStudio
        const ray = r.core.getSpatialRayAtClientPoint(point)

        return (
          (ray && r.core.raycastSpatial(ray)[0]?.point) ?? r.getCamera().target
        )
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    )

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    if (input === 'touchpad') {
      await page.keyboard.down('Alt')
    }

    await page.mouse.down({ button: input === 'middle' ? 'middle' : 'left' })
    await page.mouse.move(
      box.x + box.width / 2 + 70,
      box.y + box.height / 2 + 30,
      { steps: 5 }
    )
    await page.mouse.up({ button: input === 'middle' ? 'middle' : 'left' })
    if (input === 'touchpad') {
      await page.keyboard.up('Alt')
    }

    const rotated = await read()

    expect(rotated.camera.position).not.toEqual(before.camera.position)
    expect(rotated.camera.position[1]).toBeGreaterThan(
      before.camera.position[1]
    )
    rotated.camera.target.forEach((value, index) =>
      expect(value).toBeCloseTo(pivot[index], 5)
    )
    expect(rotated.selected).toEqual(before.selected)
    if (input === 'touchpad') {
      await page.keyboard.down('Alt')
      await page.keyboard.down('Shift')
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(
        box.x + box.width / 2 + 30,
        box.y + box.height / 2 + 20,
        { steps: 5 }
      )
      await page.mouse.up()
      await page.keyboard.up('Shift')
      await page.keyboard.up('Alt')
      const panned = await read()

      expect(panned.camera.target).not.toEqual(rotated.camera.target)
      expect(panned.selected).toEqual(before.selected)
      expect(panned.revision).toBe(before.revision)
      expect(panned.builds).toBe(before.builds)
    }

    const navigated = await read()

    await expect(page.locator('#mode-select')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await page.evaluate(() => window.modelStudio.actions.select(null))
    await page.mouse.move(box.x + 5, box.y + 5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 5, box.y + box.height - 5, {
      steps: 5
    })
    await page.mouse.up()
    const selected = await read()

    expect(selected.camera).toEqual(navigated.camera)
    expect(selected.revision).toBe(before.revision)
    expect(selected.builds).toBe(before.builds)
    expect(selected.selected).toHaveLength(1)
  })
}

test('touchpad orbit crosses both poles and retains selection and geometry', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.click('#mode-select')

  const read = () =>
    page.evaluate(() => ({
      camera: window.modelStudio.getCamera(),
      builds: window.modelStudio.model.preparation.builds,
      revision: window.modelStudio.getRevision(),
      selected: window.modelStudio.core.getUIProperty('model.selected-ids')
    }))

  const before = await read()
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  await page.keyboard.down('Alt')
  for (let i = 0; i < 8; i++) {
    await page.mouse.move(box.x + box.width / 2, box.y + 30)
    await page.mouse.down()
    await page.mouse.move(
      box.x + box.width / 2,
      box.y + 30 + Math.PI / (4 * 0.006),
      { steps: 8 }
    )
    await page.mouse.up()
    if (i === 3) {
      const inverted = await read()

      expect(inverted.camera.up?.[1]).toBeLessThan(0)
    }
  }

  await page.keyboard.up('Alt')
  const after = await read()

  before.camera.position.forEach((v, i) =>
    expect(after.camera.position[i]).toBeCloseTo(v, 2)
  )
  expect(after.builds).toBe(before.builds)
  expect(after.revision).toBe(before.revision)
  expect(after.selected).toEqual(before.selected)
})

import { createColumn } from './member-input.js'
import { test, expect, type Page, type TestInfo } from './render-test.js'
import type { ModelRuntime } from '../src/init/runtime'
import type { CoreRawData } from '@asyra/utils'

declare global {
  interface Window {
    modelStudio: ModelRuntime
  }
}

async function ready(page: Page) {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
}

async function state(page: Page) {
  return page.evaluate(() => {
    const r = window.modelStudio

    return {
      members: [...r.model.rows.values()].map((row) => ({
        id: row.id,
        ...row.member
      })),
      builds: r.model.preparation.builds,
      renderUpdates: window.renderCounters.elementUpdates,
      revision: r.getRevision(),
      history: r.core.getUndoHistoryDepth()
    }
  })
}

async function capture(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(name) })
  const metadata = await page.evaluate(async () => {
    const r = window.modelStudio
    const canvas = document.querySelector<HTMLCanvasElement>('#viewport canvas')

    if (!canvas) {
      throw new Error('Missing live canvas')
    }

    const source = JSON.stringify(
      [...r.model.rows.values()].map((row) => ({
        id: row.id,
        member: row.member
      }))
    )
    const hash = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(source)
    )

    return {
      url: location.href,
      modelHash: Array.from(new Uint8Array(hash), (byte) =>
        byte.toString(16).padStart(2, '0')
      ).join(''),
      members: r.model.rows.size,
      selectedIds: r.core.getUIProperty('model.selected-ids'),
      camera: r.getCamera(),
      viewport: {
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio
      },
      buffer: { width: canvas.width, height: canvas.height },
      overlays: 'View direction and framing controls visible'
    }
  })

  await info.attach(`${name}-state`, {
    body: JSON.stringify(metadata),
    contentType: 'application/json'
  })

  return metadata
}

async function capturePerspective(page: Page, info: TestInfo, name: string) {
  const metadata = await capture(page, info, name)
  // Fit restores the standard perspective. Focus keeps that view axis.
  const [x, y, z] = metadata.camera.position.map(
    (v, i) => v - metadata.camera.target[i]
  )

  expect(z).toBeGreaterThan(0)
  expect(x / z).toBeCloseTo(1, 6)
  expect(y / z).toBeCloseTo(0.65, 6)
  expect(metadata.buffer).toEqual({ width: 1824, height: 1750 })
  expect(metadata.selectedIds).toHaveLength(name.includes('overview') ? 0 : 1)
}

test('normal member editing, atomic history, invalid draft and saved reopen', async ({
  page
}) => {
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await ready(page)
  await createColumn(page)
  await expect(page.locator('#count')).toHaveText('1')
  await page.locator('[name="geometry-height"]').fill('6.125')
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toHaveText('Member updated')
  expect((await state(page)).members[0].geometry).toHaveProperty(
    'height',
    6.125
  )
  await page.click('#undo')
  await expect(page.locator('[name="geometry-height"]')).toHaveValue('3')
  await page.click('#redo')
  await expect(page.locator('[name="geometry-height"]')).toHaveValue('6.125')
  const before = await state(page)

  await page.locator('[name="geometry-height"]').fill('-1')
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toContainText('Not applied')
  expect((await state(page)).members).toEqual(before.members)
  await page.locator('[name="geometry-height"]').press('Escape')
  await expect(page.locator('[name="geometry-height"]')).toHaveValue('6.125')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.locator('#viewport').focus()
  await page.keyboard.press('Control+d')
  await expect(page.locator('#count')).toHaveText('2')
  await page.locator('#viewport').focus()
  await page.keyboard.press('Delete')
  await expect(page.locator('#count')).toHaveText('1')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#reopen')
  await expect(page.locator('#status')).toHaveText('Saved model reopened')
  await expect(page.locator('#count')).toHaveText('1')
  expect((await state(page)).members).toEqual(before.members)
  expect(errors).toEqual([])
})

for (const demo of ['taipei', 'bridge']) {
  const frameLandmark = async (page: Page) => {
    const errors: string[] = []

    page.on('pageerror', (error) => errors.push(error.message))
    await ready(page)
    await page.click(`#${demo}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction',
      { timeout: 0 }
    )
    const before = await state(page)

    expect(before.members.length).toBeGreaterThan(100)
    const camera = await page.evaluate(() => {
      const r = window.modelStudio,
        start = performance.now()

      for (let i = 0; i < 100; i++) {
        r.actions.orbit(0.001, 0)
      }

      return {
        elapsed: performance.now() - start,
        builds: r.model.preparation.builds,
        revision: r.getRevision()
      }
    })

    expect(camera.builds).toBe(before.builds)
    expect(camera.revision).toBe(before.revision)
    expect(camera.elapsed).toBeLessThan(1000)
    await page.click('#fit')

    return { before, camera, errors }
  }

  const verifyReopen = async (
    page: Page,
    before: Awaited<ReturnType<typeof state>>
  ) => {
    const settled = expect.configure({ timeout: 0 })

    await settled(page.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await settled(page.locator('#status')).toHaveText(
      'Ready - dimensions in metres'
    )
    await page.click('#reopen')
    await settled(page.locator('#status')).toHaveText('Saved model reopened')
    await settled(page.locator('#count')).toHaveText(
      String(before.members.length)
    )
    expect((await state(page)).members).toEqual(before.members)
  }

  test(
    `${demo} editable reconstruction and camera work budget`,
    { tag: '@full-model' },
    async ({ page }, info) => {
      const { before, camera, errors } = await frameLandmark(page)

      await verifyReopen(page, before)
      await info.attach('performance', {
        body: JSON.stringify({ demo, camera }),
        contentType: 'application/json'
      })
      expect(errors).toEqual([])
    }
  )

  test(
    `${demo} landmark visual precision`,
    { tag: '@full-model' },
    async ({ page }, info) => {
      const { before, errors } = await frameLandmark(page)

      await capturePerspective(page, info, `${demo}-overview.png`)
      await expect
        .soft(page.locator('#viewport'))
        .toHaveScreenshot(`${demo}-overview.png`, { maxDiffPixels: 150 })
      await page
        .locator('#search')
        .fill(demo === 'taipei' ? 'Spire - section 4' : 'Sculpted mast')
      await page.locator('.member:visible:not([data-group])').first().click()
      await page.click('#focus')
      await capturePerspective(page, info, `${demo}-detail.png`)
      await expect
        .soft(page.locator('#viewport'))
        .toHaveScreenshot(`${demo}-detail.png`, { maxDiffPixels: 150 })
      await page
        .locator('#search')
        .fill(
          demo === 'taipei' ? 'Tier 4 - estimated' : 'Bali - stay 12 side 1'
        )
      await page.evaluate(
        (name) => {
          const runtime = window.modelStudio
          const row = [...runtime.model.rows.values()].find(
            (row) => row.member.name === name
          )

          if (!row) {
            throw new Error(`Missing review member: ${name}`)
          }

          runtime.actions.select(row.id)
        },
        demo === 'taipei' ? 'Tier 4 - estimated' : 'Bali - stay 12 side 1'
      )
      await page.click('#focus')
      await expect
        .soft(page.locator('#viewport'))
        .toHaveScreenshot(`${demo}-surface.png`, { maxDiffPixels: 150 })
      await capturePerspective(page, info, `${demo}-surface.png`)

      await verifyReopen(page, before)
      expect(errors).toEqual([])
    }
  )
}

test('selection updates only old and new rows and a pose edit reuses geometry', async ({
  page
}) => {
  await ready(page)
  await createColumn(page)
  await page.locator('#viewport').focus()
  await page.keyboard.press('Control+d')
  await page.locator('#viewport').focus()
  await page.keyboard.press('Control+d')
  await expect(page.locator('#count')).toHaveText('3')
  await page.evaluate(() => {
    const changed = new Set<Element>()
    const observer = new MutationObserver((records) =>
      records.forEach((record) => changed.add(record.target as Element))
    )

    observer.observe(document.querySelector('#members') as Element, {
      attributes: true,
      subtree: true
    })
    Object.assign(window, { rowChanges: changed, rowObserver: observer })
  })
  await page.locator('.member').first().click()
  const changed = await page.evaluate(
    () => (window as unknown as { rowChanges: Set<Element> }).rowChanges.size
  )

  expect(changed).toBeLessThanOrEqual(2)
  const before = await state(page)

  await page.locator('[name="position-0"]').fill('12.123456')
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toHaveText('Member updated')
  const after = await state(page)

  expect(after.builds).toBe(before.builds)
  expect(after.renderUpdates - before.renderUpdates).toBe(1)
  expect(after.history - before.history).toBe(1)
  expect(after.members[0].position[0]).toBe(12.123456)
})

test('invalid files and quota errors preserve the live and saved documents', async ({
  page
}) => {
  await ready(page)
  await createColumn(page)
  await expect(page.locator('#saved')).toHaveText('Saved')
  const before = await state(page)

  for (const text of [
    '{broken',
    JSON.stringify({ version: 'future', core: {} })
  ]) {
    await page.locator('#import').setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text)
    })
    await expect(page.locator('#status')).toContainText('Not applied')
    expect((await state(page)).members).toEqual(before.members)
  }

  const invalid = await page.evaluate(async () => {
    const codecPath = '/src/persistence/member-properties.ts'
    const { toStoredMemberProperties } = await import(
      /* @vite-ignore */ codecPath
    )
    const core: CoreRawData = toStoredMemberProperties(
      await window.modelStudio.core.save()
    )
    const property = Object.values(core.props).find(
      (v) => v.type === 'model-member-data'
    ) as unknown as { geometry: { height: number } }

    property.geometry.height = -10

    return JSON.stringify({ version: '5.0.0', core })
  })

  await page.locator('#import').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from(invalid)
  })
  await expect(page.locator('#status')).toContainText('Not applied')
  expect((await state(page)).members).toEqual(before.members)
  // Fail the journal head write in the active storage transaction. The
  // attempted tail entry must roll back with it before the document reopens.
  const restoreStorage = await page.evaluateHandle(() => {
    const original = IDBObjectStore.prototype.put

    IDBObjectStore.prototype.put = function () {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    }

    return () => {
      IDBObjectStore.prototype.put = original
    }
  })

  try {
    await page.locator('[name="geometry-height"]').fill('7')
    await page.keyboard.press('Enter')
    await expect(page.locator('#save-error')).toContainText('Quota exceeded')
    await expect(page.locator('#saved')).toHaveText('Unsaved changes')
  } finally {
    await restoreStorage.evaluate((restore) => restore())
    await restoreStorage.dispose()
  }

  const live = (await state(page)).members

  expect(live[0].geometry).toHaveProperty('height', 7)
  await page.click('#reopen')
  await expect(page.locator('#status')).toHaveText(
    'Not applied - Quota exceeded'
  )
  expect((await state(page)).members).toEqual(live)
  await page.reload()
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  expect((await state(page)).members).toEqual(before.members)
  await page.click('#reopen')
  await expect(page.locator('#status')).toHaveText('Saved model reopened')
  expect((await state(page)).members).toEqual(before.members)
})

test('captured saves cannot acknowledge newer edits and edits invalidate redo', async ({
  page
}) => {
  await ready(page)
  await createColumn(page)
  const result = await page.evaluate(async () => {
    const r = window.modelStudio,
      row = [...r.model.rows.values()][0]
    const saving = r.actions.save()

    r.actions.edit(row.id, { ...row.member, position: [2, 0, 0] })
    await saving

    return r.core.getUIProperty('model.dirty')
  })

  expect(result).toBe(true)
  await page.click('#undo')
  await page.locator('[name="position-0"]').fill('4')
  await page.keyboard.press('Enter')
  const before = await state(page)

  await page.click('#redo')
  expect((await state(page)).members).toEqual(before.members)
  await page.click('#reopen')
  await expect(page.locator('#status')).toHaveText('Saved model reopened')
  await expect(page.locator('#saved')).toHaveText('Saved')
  expect((await state(page)).members[0].position[0]).toBe(4)
})

test('awaited teardown retires APIs and repeated mounts retain one canvas', async ({
  page
}) => {
  await ready(page)
  const result = await page.evaluate(async () => {
    const old = window.modelStudio
    const view = (
      window as unknown as { modelStudioView: { dispose(): Promise<void> } }
    ).modelStudioView

    await Promise.all([view.dispose(), view.dispose()])
    let retired = false

    try {
      old.actions.add([])
    } catch {
      retired = true
    }

    const modulePath = '/src/ui/studio.ts'
    const { mountStudio } = await import(modulePath)

    await mountStudio(document.querySelector('#app'))

    return {
      retired,
      canvases: document.querySelectorAll('#viewport canvas').length
    }
  })

  expect(result).toEqual({ retired: true, canvases: 1 })
  await createColumn(page)
  await expect(page.locator('#count')).toHaveText('1')
})

test('consecutive public commands consume current canonical publications', async ({
  page
}) => {
  await ready(page)
  await createColumn(page)
  const result = await page.evaluate(() => {
    const r = window.modelStudio,
      source = [...r.model.rows.values()][0].member
    const [id] = r.actions.add([{ ...source, name: 'Second' }])

    r.actions.edit(id, {
      ...source,
      name: 'Second edited',
      position: [5, 0, 0]
    })

    return {
      name: r.model.rows.get(id)?.member.name,
      history: r.core.getUndoHistoryDepth()
    }
  })

  expect(result).toEqual({ name: 'Second edited', history: 3 })
})

test('requested render resolution reaches the live canvas', async ({
  page
}) => {
  await ready(page)
  const size = await page.locator('#viewport canvas').evaluate((node) => {
    const canvas = node as HTMLCanvasElement,
      rect = canvas.getBoundingClientRect()

    return {
      width: canvas.width,
      height: canvas.height,
      cssWidth: rect.width,
      cssHeight: rect.height
    }
  })

  expect(size.width).toBe(Math.round(size.cssWidth * 2))
  expect(size.height).toBe(Math.round(size.cssHeight * 2))
})

test('1000-member normal command workload preserves affected-entity work bounds', async ({
  page
}, info) => {
  await ready(page)
  await createColumn(page)
  const metrics = await page.evaluate(() => {
    const r = window.modelStudio,
      source = [...r.model.rows.values()][0].member
    const started = performance.now()
    const ids = r.actions.add(
      Array.from({ length: 999 }, (_, i) => ({
        ...source,
        name: `Column ${i + 2}`,
        position: [(i % 40) * 2, 0, Math.floor(i / 40) * 2] as const
      }))
    )
    const createMs = performance.now() - started,
      row = r.model.rows.get(ids[499])

    if (!row) {
      throw new Error('Missing workload member')
    }

    const before = {
        renderUpdates: window.renderCounters.elementUpdates,
        builds: r.model.preparation.builds
      },
      editStart = performance.now()

    r.actions.edit(row.id, { ...row.member, position: [1, 2, 3] })

    return {
      createMs,
      editMs: performance.now() - editStart,
      renderUpdates:
        window.renderCounters.elementUpdates - before.renderUpdates,
      builds: r.model.preparation.builds - before.builds,
      count: r.model.rows.size
    }
  })

  expect(metrics.count).toBe(1000)
  expect(metrics.createMs).toBeLessThan(10000)
  expect(metrics.editMs).toBeLessThan(500)
  expect(metrics.renderUpdates).toBe(1)
  expect(metrics.builds).toBe(0)
  await info.attach('workload', {
    body: JSON.stringify(metrics),
    contentType: 'application/json'
  })
})

test('viewport picking selects the canonical member and close-up geometry remains editable', async ({
  page
}, info) => {
  await ready(page)
  await createColumn(page)
  await page.waitForTimeout(200)
  const point = await page.evaluate(
    () => window.modelStudio.core.projectSpatialPoint([0, 1.5, 0]).point
  )

  if (!point) {
    throw new Error('Member center did not project')
  }

  const viewport = await page.locator('#viewport').boundingBox()

  if (!viewport) {
    throw new Error('Missing viewport')
  }

  await page.mouse.click(viewport.x + point.x, viewport.y + point.y)
  await expect(page.locator('[name="role"]')).toHaveValue('column')
  await expect(page.locator('.member.selected')).toHaveCount(1)
  await capture(page, info, 'picked-column.png')
})

for (const demo of ['taipei', 'bridge'] as const) {
  test(
    `${demo} engineering reconstruction detail review`,
    { tag: '@full-model' },
    async ({ page }, info) => {
      await ready(page)
      await page.click(`#${demo}`)
      await expect(page.locator('#status')).toContainText(
        'public-source reconstruction',
        { timeout: 0 }
      )
      // Fit resets the whole view. Frame the members in the requested elevation.
      await page.evaluate(() => {
        const r = window.modelStudio

        return new Promise<void>((resolve) => {
          const off = r.core.subscribeToFrameComplete(() => {
            off()
            resolve()
          })

          r.actions.view('front')
          r.actions.fit([...r.model.rows.keys()])
        })
      })
      const elevation = await capture(page, info, `${demo}-front-elevation.png`)

      expect(elevation.camera.position.slice(0, 2)).toEqual(
        elevation.camera.target.slice(0, 2)
      )
      expect(elevation.camera.position[2]).toBeGreaterThan(
        elevation.camera.target[2]
      )
      await page.evaluate(() => window.modelStudio.actions.view('perspective'))
      for (const [label, query] of demo === 'taipei'
        ? [
            ['podium', 'Mall podium'],
            ['facade', 'Tier 4 - estimated'],
            ['coin', 'Coin 1'],
            ['crown', 'Upper crown'],
            ['pinnacle', 'Spire -'],
            ['ornament', 'Tier 4 - cloud medallion 0'],
            ['entrance', 'Entrance 0 -']
          ]
        : [
            ['pylon', 'Sculpted mast'],
            ['deck', 'Deck 1 - station 0'],
            ['anchor', 'Bali - anchor sleeve 12'],
            ['pier', 'Pier -450 - Y arm']
          ]) {
        await page.locator('#search').fill(query)
        await page.evaluate((query) => {
          const r = window.modelStudio

          const ids = [...r.model.rows.values()]
            .filter((row) => row.member.name.includes(query))
            .map((row) => row.id)

          if (!ids.length) {
            throw new Error('Missing landmark review member ' + query)
          }

          r.actions.selectMany(ids)
        }, query)
        await page.click('#focus')
        await page.evaluate((pier) => {
          const r = window.modelStudio

          return new Promise<void>((resolve) => {
            const off = r.core.subscribeToFrameComplete(() => {
              off()
              resolve()
            })

            r.actions.select(null)
            if (pier) {
              r.actions.orbit(0, 0.85)
            }
          })
        }, label === 'pier')
        await capture(page, info, `${demo}-${label}-review.png`)
      }
    }
  )
}

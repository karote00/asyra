import { trackNativeWork } from './native-work.js'
import { pickVisibleMember } from './landmark-input.js'
import { writeFile } from 'node:fs/promises'
import { test, expect as baseExpect } from './render-test.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} full App keeps instance identity, sparse uploads, edits and Undo`, async ({
    page
  }, info) => {
    const report = (state: string) => {
      process.stdout.write(demo + ' - ' + state + '\n')

      return info.attach(state, { body: demo, contentType: 'text/plain' })
    }

    if (
      process.env.BIM_BROWSER_FILES &&
      process.env.MODEL_HARDWARE_RENDER !== '1'
    ) {
      // Functional workload only. Keep both panels and the real 3D viewport.
      await page.setViewportSize({ width: 1024, height: 480 })
    }

    await trackNativeWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#${demo}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    await report('landmark-ready')
    const target = await pickVisibleMember(page)

    await page.mouse.click(target.x, target.y)
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.modelStudio.core.getUIProperty('model.selected-ids')
        )
      )
      .toEqual([target.id])
    const evidence = await page.evaluate(async (id) => {
      const r = window.modelStudio

      const readRow = (key: string) => {
        const row = r.model.rows.get(key)

        if (!row) {
          throw new Error(`Missing member ${key}`)
        }

        return row
      }

      const row = readRow(id)
      const before = row.member
      const initialPosition = before.position
      const initialShape = row.shape
      const siblings = [...r.model.rows].filter(([key]) => key !== id)
      const renderUpdates = window.renderCounters.elementUpdates,
        builds = r.model.preparation.builds
      const uploads = window.nativeRenderWork.matrices

      uploads.length = 0

      const frame = () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )

      {
        r.actions.edit(id, {
          ...before,
          position: [
            before.position[0] + 0.25,
            before.position[1],
            before.position[2]
          ]
        })
        await frame()
        const edited = readRow(id)
        const editedPosition = edited.member.position
        const sameShape = edited.shape === initialShape
        const editUploads = [...uploads]
        const work = {
          renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
          builds: r.model.preparation.builds - builds
        }
        const stable = siblings.every(
          ([key, value]) => r.model.rows.get(key) === value
        )

        await r.actions.undo()
        await frame()
        const undo = readRow(id).member.position

        await r.actions.redo()
        await frame()
        const redo = readRow(id).member.position

        r.actions.selectMany([id, siblings[0][0]])
        const selection = r.core.getUIProperty<string[]>('model.selected-ids')
        const selectedIds = [id, siblings[0][0]]
        const positions = selectedIds.map((key) => readRow(key).member.position)

        r.actions.editMany(
          selectedIds.map((key, i) => ({
            id: key,
            values: {
              position: [
                positions[i][0],
                positions[i][1] + 0.5,
                positions[i][2]
              ]
            }
          }))
        )
        await frame()
        const multiChanged = selectedIds.every(
          (key, i) => readRow(key).member.position[1] === positions[i][1] + 0.5
        )

        await r.actions.undo()
        await frame()
        const multiUndo = selectedIds.every(
          (key, i) => readRow(key).member.position[1] === positions[i][1]
        )

        r.actions.remove([id])
        await frame()
        const removed = !r.model.rows.has(id)

        await r.actions.undo()
        await frame()
        const restored = r.model.rows.has(id)

        await r.actions.save()

        return {
          id,
          members: r.model.rows.size,
          before: initialPosition,
          after: editedPosition,
          sameShape,
          stable,
          work,
          editUploads,
          undo,
          redo,
          selection,
          multiChanged,
          multiUndo,
          removed,
          restored
        }
      }
    }, target.id)

    await writeFile(
      info.outputPath('editing.json'),
      JSON.stringify(evidence, null, 2)
    )
    expect(evidence.sameShape).toBe(true)
    expect(evidence.stable).toBe(true)
    expect(evidence.work).toEqual({ renderUpdates: 1, builds: 0 })
    expect(evidence.editUploads).toEqual([
      { offset: expect.any(Number), bytes: 64 }
    ])
    expect(evidence.after).toEqual([
      evidence.before[0] + 0.25,
      evidence.before[1],
      evidence.before[2]
    ])
    expect(evidence.undo).toEqual(evidence.before)
    expect(evidence.redo).toEqual(evidence.after)
    expect(evidence.selection).toHaveLength(2)
    expect(
      evidence.multiChanged &&
        evidence.multiUndo &&
        evidence.removed &&
        evidence.restored
    ).toBe(true)
    // Keep the same origin storage and release the writer's complete WebGPU
    // scene before the reader requests a device and restores the model.
    await expect(page.locator('#saved')).toHaveText('Saved')
    await report('saved')
    const reopened = await page.context().newPage()

    const viewport = page.viewportSize()

    if (viewport) {
      await reopened.setViewportSize(viewport)
    }

    await report('reader-created')
    const url = page.url()

    await page.close()
    expect(page.isClosed()).toBe(true)
    await reopened.goto(url, { waitUntil: 'commit' })
    await report('navigation-committed')
    const status = reopened
      .locator('#status')
      .or(reopened.getByText(/^Unable to start model:/))

    await expect(status).toHaveText(/^(Ready|Unable to start model:)/)
    expect(await status.textContent()).toMatch(/^Ready/)
    await expect(reopened.locator('#count')).toHaveText(
      demo === 'taipei' ? '9125' : '6921'
    )
    expect(
      await reopened.evaluate(
        (id) => window.modelStudio.model.rows.get(id)?.member.position,
        target.id
      )
    ).toEqual(evidence.after)
    await report('persisted-member-verified')
    // CI captures failure diagnostics through Playwright. A success image is
    // useful for local inspection, but is not an assertion on GPU readback.
    if (!process.env.BIM_BROWSER_FILES) {
      await reopened.screenshot({ path: info.outputPath('full-app.png') })
    }
  })
}

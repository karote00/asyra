import { pickVisibleMember } from './landmark-input.js'
import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

declare global {
  interface Window {
    instanceUploads: { offset: number; bytes: number }[]
  }
}

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} full App keeps instance identity, sparse uploads, edits and Undo`, async ({
    page
  }, info) => {
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype
      const bind = gl.bindBuffer,
        pointer = gl.vertexAttribPointer,
        upload = gl.bufferSubData
      const matrices = new WeakSet<WebGLBuffer>()
      let arrayBuffer: WebGLBuffer | null = null

      window.instanceUploads = []
      gl.bindBuffer = function (target, buffer) {
        if (target === this.ARRAY_BUFFER) {
          arrayBuffer = buffer
        }

        return bind.call(this, target, buffer)
      }

      gl.vertexAttribPointer = function (...args) {
        if (arrayBuffer && args[1] === 4 && args[4] === 64) {
          matrices.add(arrayBuffer)
        }

        return pointer.apply(this, args)
      }

      gl.bufferSubData = function (...args: unknown[]) {
        if (
          args[0] === this.ARRAY_BUFFER &&
          arrayBuffer &&
          matrices.has(arrayBuffer)
        ) {
          const source = args[2] as ArrayBufferView & {
            BYTES_PER_ELEMENT?: number
          }

          window.instanceUploads.push({
            offset: args[1] as number,
            bytes:
              typeof args[4] === 'number'
                ? args[4] * (source.BYTES_PER_ELEMENT ?? 1)
                : source.byteLength
          })
        }

        return Reflect.apply(upload, this, args)
      }
    })
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#${demo}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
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
      const siblings = [...r.model.rows].filter(([key]) => key !== id)
      const reads = r.model.reads,
        builds = r.model.preparation.builds
      const uploads = window.instanceUploads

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
        const editUploads = [...uploads]
        const work = {
          reads: r.model.reads - reads,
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
          before: before.position,
          after: edited.member.position,
          sameShape: edited.shape === row.shape,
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
    expect(evidence.work).toEqual({ reads: 1, builds: 0 })
    expect(evidence.editUploads).toEqual([
      { offset: expect.any(Number), bytes: 64 }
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
    await page.reload()
    await expect(page.locator('#status')).toContainText('Ready')
    expect(
      await page.evaluate(
        (id) => window.modelStudio.model.rows.get(id)?.member.position,
        target.id
      )
    ).toEqual(evidence.after)
    await page.screenshot({ path: info.outputPath('full-app.png') })
  })
}

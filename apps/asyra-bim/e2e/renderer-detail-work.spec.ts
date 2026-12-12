import { writeFile } from 'node:fs/promises'
import { expect as baseExpect, test } from '@playwright/test'
import { selectRecordedArea } from './recorded-area-selection.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('a full BIM position batch retains Render storage instead of recomposing element snapshots', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 1728, height: 882 })
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  const point = await selectRecordedArea(page)
  const result = await page.evaluate(async (point) => {
    const r = window.modelStudio
    const { renderSceneTreeStore, render } = r.core.getPresetDependencies()
    // Inspect retained owner identities only; every write uses the real App session.
    const mirror = (
      renderSceneTreeStore as unknown as {
        computedDataMirror: {
          get(id: string):
            | {
                rawDataSnapshot: object
                computedDataSnapshot: object
                renderDataSnapshot: object
              }
            | undefined
        }
      }
    ).computedDataMirror

    const required = (id: string) => {
      const value = mirror.get(id)

      if (!value) {
        throw new Error('Missing Render projection')
      }

      return value
    }

    const hit = r.core.pickSpatialAtClientPoint(point)

    if (hit?.kind !== 'spatial' || !hit.hit.elementId) {
      throw new Error('Missing selected member')
    }

    if (!(await r.actions.beginGesture(point, hit.hit.elementId))) {
      throw new Error('Missing movement session')
    }

    try {
      const before = point.ids.map((id) => {
        const entry = required(id)
        const mesh = render.getElementById(id)?.children[0] as unknown as {
          meshProperties: object
        }

        if (!mesh?.meshProperties) {
          throw new Error('Missing retained render mesh')
        }

        return {
          mesh,
          meshFields: mesh.meshProperties,
          id,
          raw: entry.rawDataSnapshot,
          computed: entry.computedDataSnapshot,
          rendered: entry.renderDataSnapshot,
          position: r.model.rows.get(id)?.member.position
        }
      })

      await r.actions.updateGesture({ x: point.x + 25, y: point.y + 12 })
      const result = {
        selected: point.ids.length,
        moved: 0,
        rawReplaced: 0,
        computedReplaced: 0,
        renderReplaced: 0,
        meshReplaced: 0
      }

      for (const {
        id,
        raw,
        computed,
        rendered,
        position,
        mesh,
        meshFields
      } of before) {
        const current = required(id)

        result.meshReplaced += Number(mesh.meshProperties !== meshFields)

        result.moved += Number(
          r.model.rows.get(id)?.member.position !== position
        )
        result.rawReplaced += Number(current.rawDataSnapshot !== raw)
        result.computedReplaced += Number(
          current.computedDataSnapshot !== computed
        )
        result.renderReplaced += Number(current.renderDataSnapshot !== rendered)
      }

      return result
    } finally {
      await r.actions.finishGesture(false)
    }
  }, point)

  await writeFile(
    info.outputPath('renderer-detail-work.json'),
    JSON.stringify(result)
  )
  expect(result.selected).toBe(4512)
  expect(result.moved).toBe(result.selected)
  expect(result).toMatchObject({
    rawReplaced: 0,
    computedReplaced: 0,
    renderReplaced: 0,
    meshReplaced: 0
  })
})

import { modelReader } from './stored-model.js'
import { test, expect as baseExpect } from './render-test.js'
import { SpatialFieldKeys, SpatialCoordinateKeys } from '@asyra/preset/spatial'
import { createColumn } from './member-input.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('computed-only values and record patches update presentation without authored writes', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const read = await modelReader(page)
  const evidence = await read.evaluate(
    async (storedModel, keys) => {
      const r = window.modelStudio
      const [id, initialRow] = [...r.model.rows][0]
      // Keep the oracle's field references; the presentation row now updates in place.
      const original = {
        member: { ...initialRow.member },
        shape: initialRow.shape
      }
      const originalBounds = r.model.readBounds(id)
      const [siblingId] = r.actions.add([
        { ...original.member, position: [30, 0, 0] }
      ])

      r.actions.selectMany([id])
      await r.actions.save()
      const sibling = r.model.rows.get(siblingId)
      const authored = JSON.stringify(r.core.save())
      const stored = await storedModel()

      if (!stored) {
        throw new Error('Missing saved model')
      }

      const history = r.core.getUndoHistoryDepth()
      let publications = 0
      const release = r.core.subscribeToSharedPublication(() => {
        publications++
      })
      const renderUpdates = window.renderCounters.elementUpdates
      const builds = r.model.preparation.builds
      // A local computed sample does not end an authored transaction.
      // Observe the actual inspector subscription, including duplicate delivery.
      const notices: unknown[] = []
      const unsubscribe = r.core.onUIPropertyChange(
        'model.inspector.position-0',
        (value) => notices.push(value)
      )

      notices.length = 0
      const rotation = [0, Math.sin(0.15), 0, Math.cos(0.15)]
      const scale = [2, 1, 0.5]
      const graphic = r.core.getPresetDependencies().render.getElementById(id)
      const mesh = graphic?.children[0]

      if (!mesh) {
        throw new Error('Missing member graphic')
      }

      try {
        r.core.updateLocalComputedData([
          { elementId: id, values: { x: 2, y: 1, rotation, scale } }
        ])
        const transformed = r.model.rows.get(id)
        const pose = {
          position: transformed?.member.position,
          rotation: transformed?.member.rotation,
          scale: transformed?.member.scale,
          boundsChanged:
            JSON.stringify(r.model.readBounds(id)) !==
            JSON.stringify(originalBounds),
          sameShape: transformed?.shape === original.shape,
          renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
          builds: r.model.preparation.builds - builds,
          notifications: notices.slice(),
          engineScale: mesh.getEngineProperties()[keys.scale],
          enginePosition: [keys.x, keys.y, keys.z].map(
            (key) => mesh.getEngineProperties()[key]
          )
        }
        const same = r.model.rows.get(id)

        r.core.updateLocalComputedData([
          { elementId: id, values: { x: 2, y: 1, rotation, scale } }
        ])
        const noOp =
          same === r.model.rows.get(id) &&
          notices.length === pose.notifications.length

        r.core.patchLocalComputedData([
          {
            elementId: id,
            patch: {
              values: { x: 3, fillColor: '#ff3300' }
            }
          }
        ])
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        const colored = r.model.rows.get(id)
        const properties = r.core.getElementData(id)?.props

        if (!properties) {
          throw new Error('Missing property identities')
        }

        const patched = {
          position: colored?.member.position,
          color: colored?.member.fill.color,
          engineColor: graphic.children[0].getEngineProperties()[keys.color],
          sameShape: colored?.shape === original.shape
        }

        r.core.patchLocalComputedData([
          {
            elementId: id,
            patch: {
              records: { geometry: { set: { height: 6 } } }
            }
          }
        ])
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        const shaped = r.model.rows.get(id)
        const shape = shaped?.shape
        const engineShape =
          graphic.children[0].getEngineProperties()[keys.shape]
        const hits = r.core.raycastSpatial({
          origin: [3, 4, 10],
          direction: [0, 0, -1]
        })

        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        const presented = {
          height:
            shaped && 'height' in shaped.member.geometry
              ? shaped.member.geometry.height
              : null,
          maxY: shaped?.bounds.max[1],
          shapeChanged: shape !== original.shape,
          engineShapeMatches:
            JSON.stringify(engineShape) === JSON.stringify(shape),
          picked: hits.some((hit) => hit.elementId === id),
          selected: r.getSelectionFeedback().selected,
          inspector: document.querySelector<HTMLInputElement>(
            'input[name="position-0"]'
          )?.value,
          siblingStable: sibling === r.model.rows.get(siblingId),
          authoredStable: authored === JSON.stringify(r.core.save()),
          storedStable: stored === (await storedModel()),
          historyStable: history === r.core.getUndoHistoryDepth(),
          publications
        }

        r.core.projectLocalComputedDataFromPropertyIds(
          Object.values(properties)
        )
        const restored = r.model.rows.get(id)?.member

        return {
          pose,
          noOp,
          patched,
          presented,
          restored,
          original: original.member
        }
      } finally {
        unsubscribe()
        release()
      }
    },
    { ...SpatialFieldKeys, ...SpatialCoordinateKeys }
  )

  await read.dispose()
  expect(evidence.pose.position).toEqual([2, 1, 0])
  expect(evidence.pose.rotation).toEqual([0, Math.sin(0.15), 0, Math.cos(0.15)])
  expect(evidence.pose.scale).toEqual([2, 1, 0.5])
  expect(evidence.pose).toMatchObject({
    boundsChanged: true,
    sameShape: true,
    renderUpdates: 1,
    builds: 0,
    notifications: [2],
    engineScale: [2, 1, 0.5],
    enginePosition: [2, 1, 0]
  })
  expect(evidence.noOp).toBe(true)
  expect(evidence.patched).toEqual({
    position: [3, 1, 0],
    color: '#ff3300',
    engineColor: 0xff3300,
    sameShape: true
  })
  expect(evidence.presented).toMatchObject({
    height: 6,
    maxY: 7,
    shapeChanged: true,
    engineShapeMatches: true,
    picked: true,
    selected: 1,
    inspector: '3',
    siblingStable: true,
    authoredStable: true,
    storedStable: true,
    historyStable: true,
    publications: 0
  })
  expect(evidence.restored).toEqual(evidence.original)
})

test('authored edits and duplication do not bake a computed frame and restore through history and reopen', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const evidence = await page.evaluate(async () => {
    const r = window.modelStudio
    const [id, row] = [...r.model.rows][0]
    const initial = { ...row.member }

    r.core.updateLocalComputedData([
      { elementId: id, values: { x: 7, y: 8, z: 9, scale: [2, 3, 4] } }
    ])
    r.actions.selectMany([id])
    const [copy] = r.actions.duplicate()
    const copied = { ...r.model.rows.get(copy)?.member }

    await r.actions.undo()

    r.core.updateLocalComputedData([
      { elementId: id, values: { x: 7, y: 8, z: 9 } }
    ])
    const depth = r.core.getUndoHistoryDepth()

    // An explicit authored edit equal to the displayed value is still a source edit.
    r.actions.edit(id, { position: [7, 8, 9] })
    const historyDelta = r.core.getUndoHistoryDepth() - depth
    const props = r.core.getElementData(id)?.props

    if (!props) {
      throw new Error('Missing source properties')
    }

    r.core.projectLocalComputedDataFromPropertyIds(Object.values(props))
    const restoredBase = { ...r.model.rows.get(id)?.member }

    await r.actions.undo()
    const undone = { ...r.model.rows.get(id)?.member }

    await r.actions.redo()
    const redone = { ...r.model.rows.get(id)?.member }

    await r.actions.save()
    await r.actions.reopen()

    return {
      initial,
      copied,
      historyDelta,
      restoredBase,
      undone,
      redone,
      reopened: r.model.rows.get(id)?.member
    }
  })

  expect(evidence.copied).toEqual({
    ...evidence.initial,
    name: `${evidence.initial.name} - copy`,
    position: [
      evidence.initial.position[0] + 2,
      ...evidence.initial.position.slice(1)
    ]
  })
  expect(evidence.historyDelta).toBe(1)
  expect(evidence.restoredBase).toEqual({
    ...evidence.initial,
    position: [7, 8, 9]
  })
  expect(evidence.undone).toEqual(evidence.initial)
  expect(evidence.redone).toEqual(evidence.restoredBase)
  expect(evidence.reopened).toEqual(evidence.restoredBase)
})

test('inspector component edits preserve untouched authored axes', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.evaluate(() => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()

    r.actions.selectMany([id])
    r.core.updateLocalComputedData([
      { elementId: id, values: { x: 7, y: 8, z: 9 } }
    ])
  })
  const x = page.locator('input[name="position-0"]')

  await expect(x).toHaveValue('7')
  await x.fill('11')
  await x.press('Enter')
  const evidence = await page.evaluate(async () => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()
    const edited = r.model.rows.get(id)?.member.position

    await r.actions.undo()

    const undone = r.model.rows.get(id)?.member.position
    const props = r.core.getElementData(id)?.props

    if (!props) {
      throw new Error('Missing source position')
    }

    r.core.projectLocalComputedDataFromPropertyIds(Object.values(props))

    return { edited, undone, authored: r.model.rows.get(id)?.member.position }
  })

  expect(evidence).toEqual({
    edited: [11, 8, 9],
    undone: [0, 8, 9],
    authored: [0, 0, 0]
  })
})

test('drag sessions apply pointer deltas to authored positions during computed presentation', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const result = await page.evaluate(async () => {
    const r = window.modelStudio
    const [id] = r.model.rows.keys()

    r.actions.selectMany([id])
    r.core.updateLocalComputedData([
      { elementId: id, values: { x: 2, y: 3, z: 1 } }
    ])
    r.actions.fit()
    r.actions.view('front')
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    const row = r.model.rows.get(id)
    const box = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!row || !box) {
      throw new Error('Missing presented member')
    }

    const center = row.bounds.min.map(
      (v, i) => (v + row.bounds.max[i]) / 2
    ) as [number, number, number]
    const projected = r.core.projectSpatialPoint(center).point

    if (!projected) {
      throw new Error('Missing projection')
    }

    const point = { x: projected.x + box.x, y: projected.y + box.y }
    const ray = r.core.getSpatialRayAtClientPoint(point)
    const hit =
      ray && r.core.raycastSpatial(ray).find((hit) => hit.elementId === id)

    if (!hit) {
      throw new Error(
        JSON.stringify({
          reason: 'Missing presented hit',
          point,
          ray,
          center,
          bounds: row.bounds,
          camera: r.getCamera(),
          viewport: {
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height
          },
          allHits: ray && r.core.raycastSpatial(ray)
        })
      )
    }

    const end = { x: point.x + 20, y: point.y + 10 }
    const endRay = r.core.getSpatialRayAtClientPoint(end)

    if (!endRay) {
      throw new Error('Missing end ray')
    }

    const t = (hit.point[2] - endRay.origin[2]) / endRay.direction[2]
    const delta = endRay.origin.map(
      (v, i) => v + t * endRay.direction[i] - hit.point[i]
    )
    const depth = r.core.getUndoHistoryDepth()

    await r.actions.beginGesture(point, id)
    await r.actions.updateGesture(end)
    await r.actions.finishGesture(true)
    const position = r.model.rows.get(id)?.member.position
    const commits = r.core.getUndoHistoryDepth() - depth

    await r.actions.undo()

    const undone = r.model.rows.get(id)?.member.position
    const props = r.core.getElementData(id)?.props

    if (!props) {
      throw new Error('Missing source position')
    }

    r.core.projectLocalComputedDataFromPropertyIds(Object.values(props))

    return {
      position,
      delta,
      commits,
      undone,
      authored: r.model.rows.get(id)?.member.position
    }
  })

  expect(result.commits).toBe(1)
  result.delta.forEach((value, i) =>
    expect(result.position?.[i]).toBeCloseTo(i === 2 ? 1 : value, 8)
  )
  expect(result.undone).toEqual([0, 0, 1])
  expect(result.authored).toEqual([0, 0, 0])
})

test('a live computed-only position leaves the property component and history untouched', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const evidence = await page.evaluate(() => {
    const { core, model } = window.modelStudio
    const [id] = model.rows.keys()
    const targets = [
      { elementId: id, propertyName: 'memberPosition', path: [] }
    ]

    const read = () => core.readElementPropertyTargets(targets)[0].effective.x

    const initial = read()
    const history = core.getUndoHistoryDepth()
    let shared = 0
    const release = core.subscribeToSharedPublication(() => shared++)

    try {
      for (const x of [12, 3, 5]) {
        core.updateLocalComputedData([{ elementId: id, values: { x } }])
      }

      return {
        initial,
        author: read(),
        presented: model.rows.get(id)?.member.position,
        depth: core.getUndoHistoryDepth() - history,
        shared
      }
    } finally {
      release()
    }
  })

  expect(evidence.initial).toBe(0)
  expect(evidence.author).toEqual(evidence.initial)
  expect(evidence.presented).toEqual([5, 0, 0])
  expect(evidence.depth).toBe(0)
  expect(evidence.shared).toBe(0)
})

test('immediate delivery with Undo disabled still changes authored position', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const result = await page.evaluate(async (fixture) => {
    const { writeWithoutHistory } = (await import(
      /* @vite-ignore */ fixture
    )) as typeof import('./fixtures/owner-changes.js')
    const { core, model } = window.modelStudio
    const [elementId] = model.rows.keys()
    const depth = core.getUndoHistoryDepth()
    let publications = 0
    const release = core.subscribeToSharedPublication(() => publications++)

    try {
      writeWithoutHistory(elementId, 11)

      return {
        x: core.readElementPropertyTargets([
          { elementId, propertyName: 'memberPosition', path: [] }
        ])[0].effective.x,
        presentation: model.rows.get(elementId)?.member.position,
        publications,
        undo: core.getUndoHistoryDepth() - depth
      }
    } finally {
      release()
    }
  }, '/e2e/fixtures/owner-changes.ts')

  expect(result).toEqual({
    x: 11,
    presentation: [11, 0, 0],
    publications: 1,
    undo: 0
  })
})

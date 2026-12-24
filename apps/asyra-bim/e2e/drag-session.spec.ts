import { resolve } from 'node:path'
import { expect as baseExpect, test } from './render-test.js'
import { pickVisibleMember } from './landmark-input.js'
import { trackNativeWork } from './native-work.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('member drag uses Framework session ownership and skips identical samples before canonical mutation', async ({
  page
}) => {
  await trackNativeWork(page)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  const point = await pickVisibleMember(page)
  const result = await page.evaluate(async (point) => {
    const r = window.modelStudio

    const row = () => {
      const value = r.model.rows.get(point.id)

      if (!value) {
        throw new Error('Missing dragged member')
      }

      return value
    }

    const frame = async () => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
    }

    r.actions.selectMany([point.id])
    const initial = row().member.position
    const manager = r.core.getSessionManager()
    const initialHistory = r.core.getUndoHistoryDepth()
    let commits = 0
    const releaseHistory = r.core.subscribeToTransactionStatus((status) => {
      if (status.status === 'committed') {
        commits++
      }
    })

    const history = () => ({
      commits,
      depth: r.core.getUndoHistoryDepth() - initialHistory
    })

    const duringDrag: ReturnType<typeof history>[] = []
    let previews = 0,
      requests = 0,
      extraProjections = 0
    const sourceRead = r.core.readElementPropertyTargets.bind(r.core)
    let sourceReads = 0

    r.core.readElementPropertyTargets = (...args) => {
      sourceReads++

      return sourceRead(...args)
    }

    const preview = r.core.updateLocalComputedData

    r.core.updateLocalComputedData = (updates) => {
      previews++

      return preview.call(r.core, updates)
    }

    const update = r.core.updateElementProperties.bind(r.core)
    const project = r.core.projectLocalComputedDataFromPropertyIds.bind(r.core)
    const { sceneTree } = r.core.getPresetDependencies()
    const canonicalProject =
      sceneTree.projectLocalComputedDataFromChanges.bind(sceneTree)
    let canonicalPasses = 0

    sceneTree.projectLocalComputedDataFromChanges = (...args) => {
      canonicalPasses++

      return canonicalProject(...args)
    }

    r.core.updateElementProperties = (...args) => {
      requests++

      return update(...args)
    }

    r.core.projectLocalComputedDataFromPropertyIds = (...args) => {
      extraProjections++

      return project(...args)
    }

    try {
      const started = await r.actions.beginGesture(point, point.id)
      const active = manager.getAllActiveSessions().size

      duringDrag.push(history())
      const initialSourceReads = sourceReads
      const next = { x: point.x + 25, y: point.y + 12 }

      await r.actions.updateGesture(next)
      await frame()
      const moved = row().member.position

      duringDrag.push(history())
      await r.actions.updateGesture({ x: next.x + 10, y: next.y + 5 })
      duringDrag.push(history())
      await r.actions.updateGesture(next)
      duringDrag.push(history())
      await frame()
      const before = {
        requests,
        previews,
        sourceReads,
        renderUpdates: window.renderCounters.elementUpdates,
        builds: r.model.preparation.builds,
        matrices: window.nativeRenderWork.matrices.length
      }

      for (let i = 0; i < 8; i++) {
        await r.actions.updateGesture(next)
        duringDrag.push(history())
      }

      await frame()
      const repeated = {
        previews: previews - before.previews,
        requests: requests - before.requests,
        sourceReads: sourceReads - before.sourceReads,
        renderUpdates:
          window.renderCounters.elementUpdates - before.renderUpdates,
        builds: r.model.preparation.builds - before.builds,
        matrices: window.nativeRenderWork.matrices.length - before.matrices
      }
      const projections = extraProjections
      const appliedPasses = canonicalPasses

      await r.actions.finishGesture(true)
      const ended = manager.getAllActiveSessions().size
      const releasedHistory = history()
      const releaseWrites = requests

      await r.actions.undo()
      const undone = row().member.position

      await r.actions.redo()
      const redone = row().member.position
      const beforeCancel = history()

      await r.actions.beginGesture(next, point.id)
      await r.actions.updateGesture({ x: next.x + 15, y: next.y + 5 })
      const updatingCancel = history()

      await r.actions.finishGesture(false)
      const cancelled = row().member.position
      const cancelledHistory = history()

      await r.actions.undo()
      const afterInterruptUndo = row().member.position

      return {
        started,
        active,
        ended,
        initial,
        moved,
        undone,
        redone,
        cancelled,
        repeated,
        projections,
        appliedPasses,
        heldWrites: before.requests,
        heldPreviews: before.previews,
        releaseWrites,
        totalWrites: requests,
        duringDrag,
        releasedHistory,
        beforeCancel,
        updatingCancel,
        cancelledHistory,
        afterInterruptUndo,
        movementSourceReads: before.sourceReads - initialSourceReads
      }
    } finally {
      await r.actions.finishGesture(false)
      releaseHistory()
      r.core.readElementPropertyTargets = sourceRead
      r.core.updateLocalComputedData = preview
      r.core.updateElementProperties = update
      r.core.projectLocalComputedDataFromPropertyIds = project
      sceneTree.projectLocalComputedDataFromChanges = canonicalProject
    }
  }, point)

  expect.soft(result.active).toBe(1)
  expect.soft(result.repeated).toEqual({
    requests: 0,
    previews: 0,
    sourceReads: 0,
    renderUpdates: 0,
    builds: 0,
    matrices: 0
  })
  expect.soft(result.movementSourceReads).toBe(0)
  expect.soft(result.projections).toBe(0)
  expect.soft(result.heldWrites).toBe(0)
  expect.soft(result.heldPreviews).toBe(3)
  expect.soft(result.appliedPasses).toBe(0)
  expect.soft(result.releaseWrites).toBe(1)
  expect.soft(result.totalWrites).toBe(2)
  expect(result.duringDrag).toEqual(
    Array.from({ length: 12 }, () => ({ commits: 0, depth: 0 }))
  )
  expect(result.releasedHistory).toEqual({ commits: 1, depth: 1 })
  expect(result.updatingCancel).toEqual(result.beforeCancel)
  expect(result.cancelledHistory).toEqual({
    commits: result.beforeCancel.commits + 1,
    depth: result.beforeCancel.depth + 1
  })
  expect(result.started).toBe(true)
  expect(result.ended).toBe(0)
  expect(result.moved).not.toEqual(result.initial)
  expect(result.undone).toEqual(result.initial)
  expect(result.redone).toEqual(result.moved)
  expect(result.cancelled).not.toEqual(result.moved)
  expect(result.afterInterruptUndo).toEqual(result.moved)
})

test('moving a member does not snapshot or project unchanged geometry data', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  const point = await pickVisibleMember(page)
  const result = await page.evaluate(
    async ({ point, coreUrl }) => {
      const { getPropertyComponentAccessor } = await import(
        /* @vite-ignore */ coreUrl
      )
      const r = window.modelStudio
      const target = r.core.readElementPropertyTargets([
        {
          elementId: point.id,
          propertyName: 'memberGeometry',
          path: []
        }
      ])[0]
      const component = getPropertyComponentAccessor().getPropertyById(
        target.propertyId
      )

      if (!component) {
        throw new Error('Missing geometry property owner')
      }

      let snapshots = 0,
        projections = 0
      const save = component.save.bind(component)
      const value = component.getValue.bind(component)

      component.save = () => {
        snapshots++

        return save()
      }

      component.getValue = () => {
        projections++

        return value()
      }

      try {
        r.actions.selectMany([point.id])
        await r.actions.beginGesture(point, point.id)
        await r.actions.updateGesture({ x: point.x + 25, y: point.y + 12 })

        return { snapshots, projections }
      } finally {
        component.save = save
        component.getValue = value
        await r.actions.finishGesture(false)
      }
    },
    { point, coreUrl: '/@fs' + resolve('../../packages/core/dist/index.js') }
  )

  expect(result).toEqual({ snapshots: 0, projections: 0 })
})

test('a front-view drag changes X and Y independently and keeps both in one history entry', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  await page.evaluate(async () => {
    const r = window.modelStudio

    await new Promise<void>((resolve) => {
      const release = r.core.subscribeToFrameComplete(() => {
        release()
        resolve()
      })

      r.actions.view('front')
    })
  })
  const point = await pickVisibleMember(page)
  const result = await page.evaluate(async (point) => {
    const { actions, model, core } = window.modelStudio

    actions.selectMany([point.id])

    const read = () => model.rows.get(point.id)?.member.position

    const initial = read()
    const depth = core.getUndoHistoryDepth()
    const writes: string[][] = []
    const previews: string[][] = []
    const preview = core.updateLocalComputedData

    core.updateLocalComputedData = function (updates) {
      if ('fields' in updates) {
        const keys = updates.fields.map((field) => field.key)

        for (const id of updates.elementIds) {
          if (id !== point.id) {
            throw new Error('Unexpected preview target')
          }

          previews.push(keys)
        }
      } else {
        previews.push(...updates.map((item) => Object.keys(item.values)))
      }

      return preview.call(core, updates)
    }

    const update = core.updateElementProperties

    core.updateElementProperties = function (updates, options) {
      writes.push(...updates.map((item) => Object.keys(item.values)))

      return update.call(core, updates, options)
    }

    try {
      if (!(await actions.beginGesture(point, point.id))) {
        throw new Error('Failed to start front-view drag')
      }

      await actions.updateGesture({ x: point.x + 12, y: point.y })
      await actions.updateGesture({ x: point.x + 12, y: point.y + 9 })
      await actions.updateGesture({ x: point.x + 20, y: point.y + 9 })
      await actions.finishGesture(true)
    } finally {
      core.updateLocalComputedData = preview
      core.updateElementProperties = update
    }

    const moved = read()
    const commits = core.getUndoHistoryDepth() - depth

    await actions.undo()
    const undone = read()

    await actions.redo()

    return { initial, previews, writes, moved, commits, undone, redone: read() }
  }, point)

  expect(result.previews).toEqual([['x'], ['y'], ['x']])
  expect(result.writes).toEqual([['x', 'y']])
  expect(result.moved?.[0]).not.toBe(result.initial?.[0])
  expect(result.moved?.[1]).not.toBe(result.initial?.[1])
  expect(result.moved?.[2]).toBe(result.initial?.[2])
  expect(result.commits).toBe(1)
  expect(result.undone).toEqual(result.initial)
  expect(result.redone).toEqual(result.moved)
})

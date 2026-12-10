import { resolve } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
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
    let requests = 0,
      extraProjections = 0
    const update = r.core.updateElementProperties.bind(r.core)
    const project = r.core.projectLocalComputedDataFromPropertyIds.bind(r.core)
    const { sceneTree } = r.core.getPresetDependencies()
    const canonicalProject =
      sceneTree.projectLocalComputedDataFromPropertyIds.bind(sceneTree)
    let canonicalPasses = 0

    sceneTree.projectLocalComputedDataFromPropertyIds = (...args) => {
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
      const next = { x: point.x + 25, y: point.y + 12 }

      await r.actions.updateGesture(next)
      await frame()
      const moved = row().member.position
      const before = {
        requests,
        reads: r.model.reads,
        builds: r.model.preparation.builds,
        matrices: window.nativeRenderWork.matrices.length
      }

      for (let i = 0; i < 8; i++) {
        await r.actions.updateGesture(next)
      }

      await frame()
      const repeated = {
        requests: requests - before.requests,
        reads: r.model.reads - before.reads,
        builds: r.model.preparation.builds - before.builds,
        matrices: window.nativeRenderWork.matrices.length - before.matrices
      }
      const projections = extraProjections
      const appliedPasses = canonicalPasses

      await r.actions.finishGesture(true)
      const ended = manager.getAllActiveSessions().size

      await r.actions.undo()
      const undone = row().member.position

      await r.actions.redo()
      const redone = row().member.position

      await r.actions.beginGesture(next, point.id)
      await r.actions.updateGesture({ x: next.x + 15, y: next.y + 5 })
      await r.actions.finishGesture(false)
      const cancelled = row().member.position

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
        appliedPasses
      }
    } finally {
      await r.actions.finishGesture(false)
      r.core.updateElementProperties = update
      r.core.projectLocalComputedDataFromPropertyIds = project
      sceneTree.projectLocalComputedDataFromPropertyIds = canonicalProject
    }
  }, point)

  expect.soft(result.active).toBe(1)
  expect
    .soft(result.repeated)
    .toEqual({ requests: 0, reads: 0, builds: 0, matrices: 0 })
  expect.soft(result.projections).toBe(0)
  expect.soft(result.appliedPasses).toBe(1)
  expect(result.started).toBe(true)
  expect(result.ended).toBe(0)
  expect(result.moved).not.toEqual(result.initial)
  expect(result.undone).toEqual(result.initial)
  expect(result.redone).toEqual(result.moved)
  expect(result.cancelled).toEqual(result.moved)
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

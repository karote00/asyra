import { writeFile } from 'node:fs/promises'
import { test, expect as baseExpect } from '@playwright/test'
import { trackRenderWork } from './render-work.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

for (const tool of ['create-box', 'create-cylinder'] as const) {
  test(`creation updates retain unrelated landmark work and save only the completed gesture for ${tool}`, async ({
    page
  }, info) => {
    await trackRenderWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#taipei')
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    const result = await page.evaluate(async (tool) => {
      const r = window.modelStudio

      r.actions.view('top')
      await r.actions.setTool(tool)
      const canvas = document
        .querySelector('#viewport')
        ?.getBoundingClientRect()

      if (!canvas) {
        throw new Error('Missing viewport')
      }

      const point = {
        x: canvas.x + canvas.width * 0.4,
        y: canvas.y + canvas.height * 0.5
      }

      let createdId: string | undefined

      const captureCreated = (ids: readonly string[], membership: boolean) => {
        if (membership) {
          createdId = ids.find((id) => r.model.rows.has(id))
        }
      }

      r.model.listeners.add(captureCreated)
      try {
        await r.actions.beginGesture(point, null)
        await r.actions.updateGesture({ x: point.x + 10, y: point.y + 10 })
        await new Promise((resolve) => requestAnimationFrame(resolve))
      } finally {
        r.model.listeners.delete(captureCreated)
      }

      let enumerations = 0
      let captures = 0
      const values = r.model.rows.values.bind(r.model.rows)
      const save = r.core.save.bind(r.core)

      r.model.rows.values = () => {
        enumerations++

        return values()
      }

      r.core.save = (...args) => {
        captures++

        return save(...args)
      }

      const before = {
        builds: r.model.preparation.builds,
        reflections: r.model.preparation.reflections,
        reads: r.model.reads,
        uploads: window.modelRenderWork.uploads
      }
      const frames: number[] = []
      const memberId = createdId

      if (!memberId) {
        throw new Error('Missing created member')
      }

      const readScale = () => {
        const member = r.model.rows.get(memberId)?.member

        if (!member) {
          throw new Error('Missing created member')
        }

        return [...member.scale]
      }

      const scales = [readScale()]

      try {
        for (let i = 0; i < 24; i++) {
          const started = performance.now()

          await new Promise<void>((resolve) => {
            const release = r.core.subscribeToFrameComplete(() => {
              release()
              resolve()
            })

            r.actions.updateGesture({
              x: point.x + 12 + i * 2,
              y: point.y + 12 + i
            })
          })
          frames.push(performance.now() - started)
          scales.push(readScale())
        }

        const updates = {
          enumerations,
          captures,
          builds: r.model.preparation.builds - before.builds,
          reflections: r.model.preparation.reflections - before.reflections,
          reads: r.model.reads - before.reads,
          uploads: window.modelRenderWork.uploads - before.uploads
        }

        await r.actions.finishGesture(true)
        await new Promise((resolve) => setTimeout(resolve, 100))

        return {
          ...updates,
          scales,
          completedCaptures: captures,
          frames,
          p95: [...frames].sort((a, b) => a - b)[22]
        }
      } finally {
        r.model.rows.values = values
        r.core.save = save
        await r.actions.finishGesture()
      }
    }, tool)

    await writeFile(
      info.outputPath('creation-work-budget.json'),
      JSON.stringify(result)
    )
    await info.attach('creation-work-budget', {
      body: JSON.stringify(result),
      contentType: 'application/json'
    })
    expect(result.enumerations).toBe(0)
    expect(result.captures).toBe(0)
    expect(result.completedCaptures).toBe(1)
    // The gesture grows monotonically. A retained precision level may change
    // only when the admitted stretch exceeds its conservative doubling bound.
    let retainedStretch = 1

    while (Math.max(...result.scales[0].map(Math.abs)) > retainedStretch) {
      retainedStretch *= 2
    }

    let refinements = 0

    for (const scale of result.scales.slice(1)) {
      expect(scale.map(Math.sign)).toEqual(result.scales[0].map(Math.sign))
      const stretch = Math.max(...scale.map(Math.abs))

      if (stretch > retainedStretch) {
        while (stretch > retainedStretch) {
          retainedStretch *= 2
        }

        refinements++
      }
    }

    const geometryBudget = tool === 'create-cylinder' ? refinements : 0

    expect(result.builds).toBeLessThanOrEqual(geometryBudget)
    expect(result.reflections).toBeLessThanOrEqual(geometryBudget)
    expect(result.reads).toBeLessThanOrEqual(48)
    if (process.env.MODEL_HARDWARE_RENDER === '1') {
      expect(result.p95).toBeLessThan(35)
    }
  })
}

test('moving 211 selected landmark members retains geometry and avoids snapshot work during drag', async ({
  page
}, info) => {
  await trackRenderWork(page)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  // Sampling changes execution cost; collect profiles separately from timing runs.
  const profile =
    process.env.MODEL_PROFILE_MOVEMENT === '1'
      ? await page.context().newCDPSession(page)
      : undefined

  await profile?.send('Profiler.enable')
  await profile?.send('Profiler.start')
  const result = await page.evaluate(async () => {
    const r = window.modelStudio

    await new Promise<void>((resolve) => {
      const release = r.core.subscribeToFrameComplete(() => {
        release()
        resolve()
      })

      r.actions.view('front')
    })
    const projected = r.core.projectSpatialPoint([0, 235, 25]).point
    const box = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!projected || !box) {
      throw new Error('Missing landmark projection')
    }

    const point = { x: projected.x + box.x, y: projected.y + box.y }
    const hit = r.core.pickSpatialAtClientPoint(point)

    if (hit?.kind !== 'spatial' || !hit.hit.elementId) {
      throw new Error('Expected landmark hit')
    }

    const ids = [
      hit.hit.elementId,
      ...[...r.model.rows.values()]
        .filter((row) => row.id !== hit.hit.elementId)
        .sort(
          (a, b) =>
            Math.abs(a.member.position[1] - 235) -
            Math.abs(b.member.position[1] - 235)
        )
        .slice(0, 210)
        .map((row) => row.id)
    ]
    const initial = ids.map((id) => {
      const row = r.model.rows.get(id)

      if (!row) {
        throw new Error('Missing selected member')
      }

      return row.member.position
    })

    r.actions.selectMany(ids)
    if (!(await r.actions.beginGesture(point, hit.hit.elementId))) {
      throw new Error('Gesture rejected')
    }

    let geometryPublications = 0
    const releasePublications = r.core.subscribeToSharedPublication(
      (publication) => {
        if (JSON.stringify(publication.slices).includes('"geometry"')) {
          geometryPublications++
        }
      }
    )
    const before = { builds: r.model.preparation.builds, reads: r.model.reads }
    let captures = 0
    const save = r.core.save.bind(r.core)

    r.core.save = (...args) => {
      captures++

      return save(...args)
    }

    const frames: number[] = []

    try {
      for (let i = 0; i < 24; i++) {
        const started = performance.now()

        await new Promise<void>((resolve) => {
          const release = r.core.subscribeToFrameComplete(() => {
            release()
            resolve()
          })

          r.actions.updateGesture({ x: point.x + i + 6, y: point.y + i * 0.5 })
        })
        frames.push(performance.now() - started)
      }

      const capturesDuringDrag = captures
      const first = r.model.rows.get(ids[0])

      if (!first) {
        throw new Error('Missing moved member')
      }

      const delta = first.member.position.map((v, i) => v - initial[0][i])
      const relativeError = Math.max(
        ...ids.flatMap((id, index) => {
          const row = r.model.rows.get(id)

          if (!row) {
            throw new Error('Missing moved member')
          }

          return row.member.position.map((v, i) =>
            Math.abs(v - initial[index][i] - delta[i])
          )
        })
      )

      await r.actions.finishGesture(true)

      return {
        geometryPublications,
        count: ids.length,
        builds: r.model.preparation.builds - before.builds,
        reads: r.model.reads - before.reads,
        capturesDuringDrag,
        captures,
        relativeError,
        p95: [...frames].sort((a, b) => a - b)[22],
        frames
      }
    } finally {
      releasePublications()
      r.core.save = save
      await r.actions.finishGesture()
    }
  })

  if (profile) {
    const captured = await profile.send('Profiler.stop')

    await writeFile(
      info.outputPath('movement-cpu-profile.json'),
      JSON.stringify(captured.profile)
    )
    await profile.detach()
  }

  await writeFile(
    info.outputPath('movement-work-budget.json'),
    JSON.stringify(result)
  )
  expect(result.geometryPublications).toBe(0)
  expect(result.count).toBe(211)
  expect(result.builds).toBe(0)
  expect(result.capturesDuringDrag).toBe(0)
  expect(result.captures).toBe(1)
  expect(result.relativeError).toBeLessThan(1e-9)
  expect(result.reads).toBeLessThanOrEqual(24 * 211 * 2)
  if (process.env.MODEL_HARDWARE_RENDER === '1') {
    expect(result.p95).toBeLessThan(35)
  }
})

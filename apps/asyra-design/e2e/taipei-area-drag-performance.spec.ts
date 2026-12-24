import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { MIXED_STRING } from '@asyra/utils'
import { expect, test } from '@playwright/test'
import { createTestDocumentIdentity, waitForAppReady } from './test-utils'

test.beforeEach(async ({ page }, info) => {
  if (process.env.DESIGN_AREA_DRAG !== '1') {
    return
  }

  const errors: string[] = []

  page.on('pageerror', (error) => {
    errors.push(error.stack ?? error.message)
  })
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
  })
  page.on('close', () => {
    void writeFile(
      info.outputPath('browser-errors.json'),
      JSON.stringify(errors, null, 2)
    )
  })
})

test.afterEach(async ({ page }, info) => {
  if (process.env.DESIGN_AREA_DRAG !== '1') {
    return
  }

  await writeFile(
    info.outputPath('runtime.json'),
    JSON.stringify(
      await page.evaluate(async () => {
        const { core, getActiveCollaborationHandle } =
          await import('../src/testing/runtime-access')

        return {
          count: core.getCanonicalElementCount(),
          projected: core.getProjectedElementCount(),
          bounds: core.getAllElementsBounds(),
          collaboration: getActiveCollaborationHandle()?.getSessionState()
        }
      }),
      null,
      2
    )
  )
})

test('records full Taipei area selection and real movement without substituting a small fixture', async ({
  page
}, info) => {
  test.skip(
    process.env.DESIGN_AREA_DRAG !== '1',
    'Explicit full-document comparison only'
  )
  test.setTimeout(0)
  const storage = process.env.DOCUMENT_BACKEND_DATA_DIR

  if (!storage || !process.env.E2E_DOCUMENT_BACKEND_URL) {
    throw new Error('Isolated document service and evidence directory required')
  }

  const fixture = resolve('e2e/fixtures/large-document')
  const manifest = JSON.parse(
    await readFile(resolve(fixture, 'manifest.json'), 'utf8')
  )
  const bytes = execFileSync(
    'unzip',
    ['-p', resolve(fixture, 'Taipei-101-full-document.zip'), 'document.json'],
    { maxBuffer: 160 * 1024 * 1024 }
  )

  expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.sha256)
  const document = JSON.parse(bytes.toString('utf8'))
  const identity = createTestDocumentIdentity()

  await mkdir(storage, { recursive: true })
  await writeFile(
    resolve(
      storage,
      `${Buffer.from(identity.fileId).toString('base64url')}.json`
    ),
    JSON.stringify({
      protocolVersion: 1,
      documentId: identity.fileId,
      record: {
        document,
        documentGeneration: 0,
        durableSequence: 0,
        publicationSequences: {},
        batches: {}
      }
    })
  )
  await page.setViewportSize({ width: 1728, height: 882 })
  await page.goto(identity.url)
  await waitForAppReady(page)
  await page.waitForFunction(
    async (count) => {
      const { core, getActiveCollaborationHandle } =
        await import('../src/testing/runtime-access')

      return (
        core.getCanonicalElementCount() === count &&
        core.getProjectedElementCount() === count &&
        getActiveCollaborationHandle()?.getStatus() === 'connected' &&
        core.getAllElementsBounds() !== null
      )
    },
    manifest.elements,
    { timeout: 0 }
  )
  const canvas = await page.evaluate(async () => {
    const { viewportApis } = await import('../src/common-apis/viewport')
    const { core } = await import('../src/testing/runtime-access')

    viewportApis.zoomFit()
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    const bounds = core.getCanvasBounds()
    const canvas = document.querySelector('canvas')

    if (!bounds || !canvas) {
      throw new Error('Missing canvas')
    }

    return {
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
      backing: [canvas.width, canvas.height]
    }
  })

  await page.screenshot({ path: info.outputPath('loaded.png') })
  const from = {
    x: canvas.left + canvas.width * 0.309,
    y: canvas.top + canvas.height * 0.355
  }
  const to = {
    x: canvas.left + canvas.width * 0.7,
    y: canvas.top + canvas.height * 0.672
  }

  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 15 })
  await page.mouse.up()
  const comparison = process.env.DESIGN_DRAG_COMPARISON === '1'

  if (comparison) {
    await page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')
      const { selectionApis, transactionApis } =
        await import('../src/common-apis')

      await new Promise(requestAnimationFrame)
      const ids = core.getSelectedElementIds()

      if (ids.length !== 8407) {
        throw new Error('The source marquee changed')
      }

      transactionApis.runTransaction(() =>
        selectionApis.selectElements(ids.slice(0, 4512))
      )
      await new Promise(requestAnimationFrame)
    })
  }

  const selected = await page.evaluate(async () => {
    const { core, elementApis } = await import('../src/testing/runtime-access')

    await new Promise(requestAnimationFrame)
    const ids = core.getSelectedElementIds()
    const bounds = ids
      .map((id) => elementApis.getElementClientBounds(id))
      .filter((b) => b !== null)

    if (!bounds.length) {
      throw new Error('The recorded marquee selected no elements')
    }

    const x = Math.min(...bounds.map((b) => b.x))
    const y = Math.min(...bounds.map((b) => b.y))
    const maxX = Math.max(...bounds.map((b) => b.x + b.width))
    const maxY = Math.max(...bounds.map((b) => b.y + b.height))

    return {
      ids,
      types: ids.reduce<Record<string, number>>((counts, id) => {
        const type = core.getElementMetadata(id)?.type ?? 'unknown'

        counts[type] = (counts[type] ?? 0) + 1

        return counts
      }, {}),
      point: { x: (x + maxX) / 2, y: (y + maxY) / 2 }
    }
  })

  // A faster result on a different selection is not a comparable run.
  const count = comparison ? 4512 : 8407

  expect(selected.types).toEqual({ vector: count })
  expect(new Set(selected.ids).size).toBe(count)
  await page.screenshot({ path: info.outputPath('selected.png') })
  await writeFile(
    info.outputPath('selection.json'),
    JSON.stringify({ manifest, identity, canvas, ...selected }, null, 2)
  )
  const history = await page.evaluateHandle(async (ids) => {
    const { elementApis } = await import('../src/testing/runtime-access')
    const { historyApis } = await import('../src/common-apis/history')

    const positions = () =>
      JSON.stringify(ids.map((id) => elementApis.getElementPosition(id)))

    const before = positions()

    return async () => {
      const moved = positions()

      const timed = async (fn: () => Promise<void>) => {
        const start = performance.now()

        await fn()
        await new Promise(requestAnimationFrame)

        return performance.now() - start
      }

      const undoMs = await timed(() => historyApis.undo())
      const restored = positions() === before
      const redoMs = await timed(() => historyApis.redo())

      return {
        undoMs,
        redoMs,
        restored,
        repeated: positions() === moved,
        changed: before !== moved
      }
    }
  }, selected.ids)
  const trace = await page.context().newCDPSession(page)
  const countWork = process.env.DESIGN_DRAG_WORK === '1'
  const profile = process.env.DESIGN_DRAG_STAGES === '1'

  if (profile) {
    await trace.send('Profiler.enable')
    await trace.send('Profiler.start')
  }

  await trace.send('Tracing.start', {
    categories:
      'benchmark,disabled-by-default-devtools.timeline.frame,blink.user_timing',
    transferMode: 'ReturnAsStream'
  })
  await page.mouse.move(selected.point.x, selected.point.y)
  const down = performance.now()

  await page.mouse.down()
  const downMs = performance.now() - down
  const result = await page.evaluate(
    async ({ selected, profile, countWork }) => {
      const {
        core,
        elementApis,
        subscribeToBrowserDragPhases,
        subscribeToDiagnosticCounters
      } = await import('../src/testing/runtime-access')
      const before = selected.ids.map((id) =>
        elementApis.getElementPosition(id)
      )
      const phases: Record<
        string,
        { calls: number; total: number; maximum: number }
      > = {}
      const releaseProfile = profile
        ? subscribeToBrowserDragPhases((name, ms) => {
            const row = (phases[name] ??= { calls: 0, total: 0, maximum: 0 })

            row.calls++
            row.total += ms
            row.maximum = Math.max(row.maximum, ms)
          })
        : () => undefined
      const update = core.updateElementProperties.bind(core)
      const preview = core.updateLocalComputedData.bind(core)
      const previews: number[] = []
      const writes: number[] = []
      const host = document.querySelector('canvas')

      if (!host) {
        throw new Error('Missing canvas input surface')
      }

      core.updateLocalComputedData = (updates) => {
        previews.push(
          'fields' in updates ? updates.elementIds.length : updates.length
        )

        return preview(updates)
      }

      core.updateElementProperties = (...args) => {
        writes.push(args[0].length)

        return update(...args)
      }

      const move = (i: number) => {
        host.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            bubbles: true,
            buttons: 1,
            clientX: selected.point.x + 6 + i * 2,
            clientY: selected.point.y + 3 + i
          })
        )
        host.dispatchEvent(
          new MouseEvent('mousemove', {
            bubbles: true,
            buttons: 1,
            clientX: selected.point.x + 6 + i * 2,
            clientY: selected.point.y + 3 + i
          })
        )
      }

      let firstMovementFrame = 0
      const beginning = performance.now()
      const first = core.subscribeToFrameComplete(() => {
        firstMovementFrame = performance.now() - beginning
        first()
      })

      for (let i = 0; i < 8; i++) {
        move(i)
        await new Promise(requestAnimationFrame)
      }

      await new Promise(requestAnimationFrame)
      const work: Record<string, number> = {}

      const count = (name: string, value = 1) => {
        work[name] = (work[name] ?? 0) + value
      }

      let releaseWork: (() => void) | undefined

      if (countWork) {
        const { PixiRenderEngine } =
          await import('../e2e/fixtures/__tests__/render-engine-access')
        const engine = PixiRenderEngine.prototype
        const execute = engine.execute
        const updatePositions = engine.updateObjectPositions
        const unsubscribe = subscribeToDiagnosticCounters(count)

        engine.execute = function (command) {
          if (
            command.type === 'update-object' &&
            typeof command.properties.x === 'number' &&
            typeof command.properties.y === 'number'
          ) {
            count('xy-commands')
          }

          return execute.call(this, command)
        }

        engine.updateObjectPositions = function (handles, rows) {
          const accepted = updatePositions.call(this, handles, rows)

          if (accepted) {
            count('xy-batches')
            count('xy-rows', rows.length)
          }

          return accepted
        }

        releaseWork = () => {
          engine.updateObjectPositions = updatePositions
          unsubscribe()
          engine.execute = execute
        }
      }

      let completed = 0
      const release = core.subscribeToFrameComplete(() => completed++)
      const tasks = new MessageChannel()
      const slots: number[] = []

      try {
        for (let i = 0; i <= 120; i++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame((time) => {
              slots.push(time)
              if (i === 0) {
                performance.mark('design-drag-start')
              }

              if (i === 120) {
                performance.mark('design-drag-end')
              }

              resolve()
            })
          )
          if (i < 120) {
            await new Promise<void>((resolve) => {
              tasks.port1.onmessage = () => resolve()
              tasks.port2.postMessage(null)
            })
            move(i + 8)
          }
        }

        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)

        return {
          intervals: slots.slice(1).map((time, i) => time - slots[i]),
          span: slots[120] - slots[0],
          completed,
          inspector: { x: core.getUIProperty('x'), y: core.getUIProperty('y') },
          firstMovementFrame,
          phases,
          work,
          previews,
          writes,
          moved: selected.ids.filter(
            (id, i) =>
              JSON.stringify(elementApis.getElementPosition(id)) !==
              JSON.stringify(before[i])
          ).length,
          selected: core.getSelectedElementIds().length
        }
      } finally {
        core.updateLocalComputedData = preview
        core.updateElementProperties = update
        release()
        releaseWork?.()
        releaseProfile()
        tasks.port1.close()
        tasks.port2.close()
      }
    },
    { selected, profile, countWork }
  )
  const done = new Promise<{ stream: string }>((resolve, reject) => {
    trace.once('Tracing.tracingComplete', (event) => {
      if (!event.stream) {
        reject(new Error('Missing trace stream'))

        return
      }

      resolve({ stream: event.stream })
    })
  })

  await trace.send('Tracing.end')
  if (profile) {
    const { profile: cpu } = await trace.send('Profiler.stop')

    await writeFile(info.outputPath('cpu.json'), JSON.stringify(cpu))
  }

  const { stream } = await done
  let contents = ''

  for (;;) {
    const chunk = await trace.send('IO.read', { handle: stream })

    contents += chunk.data
    if (chunk.eof) {
      break
    }

    if (contents.length > 48 * 1024 * 1024) {
      throw new Error('Trace exceeds bound')
    }
  }

  await trace.send('IO.close', { handle: stream })
  await writeFile(info.outputPath('trace.json'), contents)
  await writeFile(
    info.outputPath('drag.json'),
    JSON.stringify(
      {
        ...result,
        fixture: manifest.sha256,
        elements: manifest.elements,
        selection: selected.types,
        canvas,
        profile
      },
      null,
      2
    )
  )
  await page.evaluate(async () => {
    const { startSharedPublicationCapture } =
      await import('../src/testing/runtime-access')

    startSharedPublicationCapture('release')
  })
  await page.mouse.move(selected.point.x + 260, selected.point.y + 130)
  const releaseProbe = await page.evaluateHandle(async () => {
    const { core, subscribeToEventBatches } =
      await import('../src/testing/runtime-access')
    const metrics = {
      commitMs: -1,
      nextFrameMs: -1,
      mouseUpMs: -1,
      fields: 0,
      largestBatch: 0,
      observedAtMs: -1
    }
    let start: number | undefined
    const batch = subscribeToEventBatches((events) => {
      if (start !== undefined && events.length > metrics.largestBatch) {
        metrics.largestBatch = events.length
        metrics.observedAtMs = performance.now() - start
      }
    })
    const unsubscribe = core.subscribeToTransactionStatus((status) => {
      if (
        start !== undefined &&
        status.origin === 'action' &&
        status.status === 'committed'
      ) {
        metrics.commitMs = performance.now() - start
        metrics.fields = status.changeCount
        unsubscribe()
      }
    })

    document.addEventListener(
      'pointerup',
      () => {
        const releasedAt = performance.now()

        start = releasedAt
        requestAnimationFrame(() => {
          metrics.nextFrameMs = performance.now() - releasedAt
          batch.unsubscribe()
        })
      },
      { capture: true, once: true }
    )
    document.addEventListener(
      'mouseup',
      () => {
        if (start !== undefined) {
          metrics.mouseUpMs = performance.now() - start
        }
      },
      { capture: true, once: true }
    )

    return metrics
  })

  await page.mouse.up()
  // Keep screenshot capture outside the release measurement.
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  )
  const timings = await releaseProbe.jsonValue()

  await releaseProbe.dispose()
  await writeFile(info.outputPath('release.json'), JSON.stringify(timings))
  expect(timings.largestBatch).toBeGreaterThanOrEqual(selected.ids.length)
  expect(timings.observedAtMs).toBeGreaterThanOrEqual(timings.commitMs)
  expect(timings.nextFrameMs).toBeGreaterThanOrEqual(timings.observedAtMs)
  expect(timings.commitMs).toBeGreaterThanOrEqual(0)
  expect(timings.nextFrameMs).toBeGreaterThanOrEqual(0)
  expect(timings.fields).toBeGreaterThan(0)
  await page.screenshot({ path: info.outputPath('moved.png') })
  if (countWork) {
    const rows = selected.ids.length * 120

    expect(result.work['render-projection-field-submission']).toBe(120)
    expect(result.work['dirty-change-count']).toBe(rows * 2)
    expect(result.work['computed-mirror-batch-apply-count']).toBe(rows)
    expect(result.work['xy-batches']).toBe(120)
    expect(result.work['xy-rows']).toBe(rows)
    expect(result.work['xy-commands'] ?? 0).toBe(0)
  }

  expect(result.inspector).toEqual({ x: MIXED_STRING, y: MIXED_STRING })
  expect(result.completed).toBeGreaterThanOrEqual(120)
  expect(result.selected).toBe(selected.ids.length)
  expect(result.moved).toBe(selected.ids.length)
  expect(result.writes).toHaveLength(0)
  expect(result.previews).toHaveLength(128)
  expect(new Set(result.previews)).toEqual(new Set([selected.ids.length]))
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { readTestCapture } =
          await import('../src/testing/runtime-access')

        return readTestCapture('release').length
      })
    )
    .toBe(1)
  if (profile) {
    await trace.send('Profiler.start')
  }

  const replay = await history.evaluate((run) => run())

  if (profile) {
    const { profile: cpu } = await trace.send('Profiler.stop')

    await writeFile(info.outputPath('history-cpu.json'), JSON.stringify(cpu))
  }

  await history.dispose()
  await writeFile(
    info.outputPath('history.json'),
    JSON.stringify({ downMs, ...replay })
  )
  expect(replay).toMatchObject({
    changed: true,
    restored: true,
    repeated: true
  })
})

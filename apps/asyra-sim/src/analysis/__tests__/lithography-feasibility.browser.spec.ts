import { expect, test } from '@playwright/test'
import { cpus, totalmem, platform } from 'node:os'
import { opticalDefaults, optics } from '../lithography/model'
import type { OpticalRun } from '../lithography/process'

test('measures coupled optical error, cold and warm time, live bytes and cancellation latency', async ({
  page,
  browser
}, info) => {
  await page.goto('/')
  const metric = await page.evaluate(async (source) => {
    const start = performance.now()
    const worker = new Worker(
      '/src/analysis/lithography/lithography.worker.ts',
      { type: 'module' }
    )

    function run() {
      return new Promise<OpticalRun>((resolve, reject) => {
        worker.onmessage = (e) =>
          e.data.run ? resolve(e.data.run) : reject(Error(e.data.error))
        worker.onerror = (e) => reject(Error(e.message))
        worker.postMessage({ source, id: 'benchmark' })
      })
    }

    try {
      const first = await run(),
        warm = performance.now(),
        second = await run(),
        done = performance.now()
      const last = second.frames[second.frames.length - 1]
      const error = Math.max(
        ...last.concentration.map((m, i) =>
          Math.abs(m - Math.exp(-0.065 * last.dose[i]))
        )
      )

      worker.postMessage({ source, id: 'cancel' })
      const cancel = performance.now()

      worker.terminate()

      return {
        coldMs: warm - start,
        warmMs: done - warm,
        terminateMs: performance.now() - cancel,
        error,
        outputBytes: new TextEncoder().encode(JSON.stringify(first)).byteLength
      }
    } finally {
      worker.terminate()
    }
  }, opticalDefaults)

  const cancellationMs = await page.evaluate(async (source) => {
    const runnerPath = '/src/analysis/process-worker.ts'
    const modelPath = '/src/analysis/lithography/model.ts'
    const resultPath = '/src/analysis/lithography/process.ts'
    const { ProcessWorker }: typeof import('../process-worker') = await import(
      runnerPath
    )
    const { validOpticalRecipe }: typeof import('../lithography/model') =
      await import(modelPath)
    const { validOpticalRun }: typeof import('../lithography/process') =
      await import(resultPath)
    const runner = new ProcessWorker(
      () =>
        new Worker('/src/analysis/lithography/lithography.worker.ts', {
          type: 'module'
        }),
      validOpticalRecipe,
      validOpticalRun,
      'Exposure'
    )
    const controller = new AbortController()
    const pending = runner.run(source, controller.signal)
    const start = performance.now()

    controller.abort()
    try {
      await pending
      throw new Error('Cancelled exposure unexpectedly completed')
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !== 'Exposure cancelled' ||
        runner.running
      ) {
        throw error
      }

      return performance.now() - start
    } finally {
      runner.dispose()
    }
  }, opticalDefaults)

  expect(cancellationMs).toBeLessThan(1000)
  expect(metric.coldMs).toBeLessThan(30000)
  expect(metric.warmMs).toBeLessThan(30000)
  expect(metric.error).toBeLessThan(1e-8)
  const cells = optics.columns * (optics.layers + 1)
  const liveNumericBytes =
    8 * (cells * (4 * (optics.intervals + 1) + 8) + optics.columns * 10) + cells

  expect(liveNumericBytes + metric.outputBytes).toBeLessThan(32 * 1024 ** 2)
  await info.attach('optical-worker-budget', {
    body: JSON.stringify({
      ...metric,
      liveNumericBytes,
      cancellationMs,
      browser: browser.version(),
      cpu: cpus()[0].model,
      ram: totalmem(),
      os: platform(),
      grid: [optics.columns, optics.layers],
      steps: optics.steps
    }),
    contentType: 'application/json'
  })
})

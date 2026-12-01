import { expect, test } from '@playwright/test'
import { cpus, totalmem, platform } from 'node:os'
import { etchingDefaults } from '../etching/model'

test('measures etching error, cold and warm time, live bytes and cancellation latency', async ({
  page,
  browser
}, info) => {
  await page.goto('/')
  const input = { ...etchingDefaults, slow: 0.3e-6 }
  const metrics = await page.evaluate(async (input) => {
    const url = new URL(
      './src/analysis/etching/etching.worker.ts',
      location.href
    )
    const start = performance.now()
    const worker = new Worker(url, { type: 'module' })

    const run = () =>
      new Promise<{ error: number; workingBytes: number; outputBytes: number }>(
        (resolve, reject) => {
          let error = 0

          worker.onerror = (e) => reject(new Error(e.message))
          worker.onmessage = (e) => {
            if (e.data.kind === 'error') {
              reject(new Error(e.data.message))
            }

            if (e.data.kind === 'slice') {
              const s = e.data.slice

              for (let i = 0; i < s.contour.length; i += 2) {
                error = Math.max(
                  error,
                  Math.abs(
                    Math.hypot(
                      Math.max(0, Math.abs(s.contour[i]) - input.opening / 2),
                      s.contour[i + 1]
                    ) -
                      s.time * input.fast
                  )
                )
              }
            }

            if (e.data.kind === 'complete') {
              resolve({
                error,
                workingBytes: e.data.workingBytes,
                outputBytes: e.data.outputBytes
              })
            }
          }

          worker.postMessage(input)
        }
      )

    try {
      const first = await run(),
        warmStart = performance.now()
      const second = await run(),
        done = performance.now()

      worker.postMessage(input)
      const cancel = performance.now()

      worker.terminate()

      return {
        first,
        second,
        coldMs: warmStart - start,
        warmMs: done - warmStart,
        terminationCallMs: performance.now() - cancel
      }
    } finally {
      worker.terminate()
    }
  }, input)

  const cancellationMs = await page.evaluate(async (input) => {
    const path = '/src/analysis/etching/runner.ts'
    const { EtchingRunner }: typeof import('../etching/runner') = await import(
      path
    )
    const runner = new EtchingRunner(),
      abort = new AbortController()
    const pending = runner.run(input, abort.signal)
    const start = performance.now()

    abort.abort()
    try {
      await pending
      throw new Error('Unexpected completion')
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !error.message.includes('cancelled') ||
        runner.running
      ) {
        throw error
      }
    } finally {
      runner.dispose()
    }

    return performance.now() - start
  }, input)

  expect(metrics.first).toEqual(metrics.second)
  expect(metrics.first.error).toBeLessThan((2 * input.width) / input.resolution)
  expect(metrics.first.workingBytes).toBeLessThan(16 * 1024)
  expect(metrics.first.outputBytes).toBeLessThan(32 * 1024 * 1024)
  expect(metrics.coldMs).toBeLessThan(30000)
  const evidence = {
    input,
    browser: browser.version(),
    channel: 'chrome',
    os: platform(),
    cpu: cpus()[0].model,
    ram: totalmem(),
    cancellationMs,
    ...metrics
  }

  await info.attach('worker-baseline', {
    body: JSON.stringify(evidence),
    contentType: 'application/json'
  })
})

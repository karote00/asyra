import { test, expect } from '@playwright/test'
import { cpus, totalmem, platform } from 'node:os'
import { defaultStudy } from '../pattern/study'
import type { StudyRun } from '../pattern/search'

test('measures the full study in a browser and verifies cancellation and restart', async ({
  page,
  browser
}, info) => {
  test.setTimeout(0)

  const times = (start: number, step: number) =>
    Array.from({ length: 10 }, (_, i) => start + i * step)

  const source = {
    ...defaultStudy,
    exposureSeconds: times(1, 0.5),
    developmentSeconds: times(3, 0.5),
    etchSeconds: times(290, 10)
  }

  await page.goto('/')
  const metrics = await page.evaluate(async (study) => {
    const reusePath = '/src/analysis/pattern/reuse.ts'
    const { cacheBytes } = (await import(
      /* @vite-ignore */ reusePath
    )) as typeof import('../pattern/reuse')
    const start = performance.now()
    const worker = new Worker('/src/analysis/pattern/study.worker.ts', {
      type: 'module'
    })

    function run() {
      return new Promise<StudyRun>((resolve, reject) => {
        let completed = 0

        worker.onmessage = ({ data }) => {
          if (data.progress) {
            completed += data.progress.length
          } else if (data.run && completed === 999) {
            resolve(data.run)
          } else {
            reject(Error(data.error ?? 'Missing trials'))
          }
        }

        worker.onerror = (e) => reject(Error(e.message))
        worker.postMessage({ source: study, id: 'benchmark' })
      })
    }

    const [first, second, coldMs, warmMs] = await (async () => {
      try {
        const initial = await run(),
          warm = performance.now()
        const repeat = await run()

        return [
          initial,
          repeat,
          warm - start,
          performance.now() - warm
        ] as const
      } finally {
        worker.terminate()
      }
    })()
    const runnerPath = '/src/analysis/pattern/runner.ts'
    const { StudyRunner } = (await import(
      /* @vite-ignore */ runnerPath
    )) as typeof import('../pattern/runner')
    const runner = new StudyRunner()

    try {
      const controller = new AbortController()
      let stop = 0
      const partial = await runner.run(study, controller.signal, (count) => {
        if (count === 3) {
          stop = performance.now()
          controller.abort()
        }
      })
      const cancelMs = performance.now() - stop
      const restart = await runner.run(study, new AbortController().signal)
      const changed = await runner.run(
        { ...study, etchSeconds: [300] },
        new AbortController().signal
      )
      const n = study.columns
      // Sum the mask, horizontal, power, arrival, two distances, hull and kernel.
      // Include overlapping generations even though the scratch arrays can retire.
      const arrayBytes =
        cacheBytes +
        ((n * n) / 2) * (1 + 5 * 8) +
        (n + 1) * (8 + 4 + 8) +
        2 * 33 * 8

      return {
        coldMs,
        warmMs,
        cancelMs,
        arrayBytes,
        runBytes: new TextEncoder().encode(JSON.stringify([first, second]))
          .byteLength,
        count: first.trials.length,
        changedOnlyEtch:
          changed.trials.length === 100 &&
          changed.trials.every(
            (t, i) =>
              JSON.stringify(t) === JSON.stringify(first.trials[i * 10 + 1])
          ),
        interrupted: partial.outcome,
        validPrefix:
          JSON.stringify(partial.trials) ===
          JSON.stringify(first.trials.slice(0, 3)),
        repeatable: [second, restart].every(
          (r) =>
            r.outcome === 'complete' &&
            JSON.stringify(r.trials) === JSON.stringify(first.trials)
        )
      }
    } finally {
      runner.dispose()
    }
  }, source)

  await info.attach('pattern-resources', {
    body: JSON.stringify({
      ...metrics,
      cpu: cpus()[0].model,
      memory: totalmem(),
      platform: platform(),
      browser: browser.version()
    }),
    contentType: 'application/json'
  })
  expect(metrics).toMatchObject({
    count: 1000,
    changedOnlyEtch: true,
    interrupted: 'cancelled',
    validPrefix: true,
    repeatable: true
  })
  expect(Math.max(metrics.coldMs, metrics.warmMs)).toBeLessThan(30000)
  expect(metrics.cancelMs).toBeLessThan(1000)
  expect(metrics.arrayBytes).toBeLessThan(32 * 1024 ** 2)
  expect(metrics.runBytes).toBeLessThan(64 * 1024 ** 2)
})

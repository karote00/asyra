import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test.use({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 })

test('cold Office navigation presents the furnished interactive scene promptly', async ({
  page
}, info) => {
  test.skip(
    process.env.OFFICE_HARDWARE_REVIEW !== '1',
    'Local Chrome startup benchmark'
  )
  const profiler = await page.context().newCDPSession(page)

  await profiler.send('Profiler.enable')
  await profiler.send('Profiler.start')
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(2000)
    // Capture the same two-frame milestone in the page as well as at the driver.
    const observer = new MutationObserver(() => {
      if (
        document.querySelector('[aria-label="Scene status"]')?.textContent !==
        'Demo scene ready'
      ) {
        return
      }

      observer.disconnect()
      requestAnimationFrame(() =>
        requestAnimationFrame(() => performance.mark('scene-presented'))
      )
    })

    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true
    })
    const gl = WebGL2RenderingContext.prototype
    const draw = gl.drawElements

    gl.drawElements = function (...args) {
      performance.mark('first-indexed-draw')
      gl.drawElements = draw

      return draw.apply(this, args)
    }
  })
  const downloads: string[] = []

  page.on('request', (request) => {
    if (/\/assets\/office-[a-f0-9]+\.bin$/.test(request.url())) {
      downloads.push(request.url())
    }
  })
  await page.goto('/')
  // Resolve on the measured frame. A locator wait can sleep for 500 ms past it.
  await page.waitForFunction(
    () =>
      performance.getEntriesByName('scene-presented').length > 0 ||
      document.querySelector('[aria-label="Scene status"]')?.textContent ===
        'Scene unavailable'
  )
  await expect(page.getByLabel('Scene status')).toHaveText('Demo scene ready')
  const canvas = page.getByLabel('Office 3D scene').locator('canvas')
  const measurements = await canvas.evaluate((element) => {
    const context = (element as HTMLCanvasElement).getContext('webgl2')

    if (!context || context.isContextLost()) {
      throw new Error('Missing live WebGL2 context')
    }

    const resources = performance.getEntriesByType(
      'resource'
    ) as PerformanceResourceTiming[]
    const extension = context.getExtension('WEBGL_debug_renderer_info')

    return {
      ready: Math.round(performance.now()),
      presented: Math.round(
        performance.getEntriesByName('scene-presented')[0]?.startTime
      ),
      firstDraw: Math.round(
        performance.getEntriesByName('first-indexed-draw')[0]?.startTime
      ),
      content: Math.round(
        performance.getEntriesByName('first-contentful-paint')[0]?.startTime
      ),
      gpu: extension && context.getParameter(extension.UNMASKED_RENDERER_WEBGL),
      resources: resources.map(
        ({ name, startTime, duration, decodedBodySize }) => [
          new URL(name).pathname,
          Math.round(startTime),
          Math.round(duration),
          decodedBodySize
        ]
      )
    }
  })
  const { profile } = await profiler.send('Profiler.stop')

  await profiler.detach()
  await writeFile(
    info.outputPath('startup.cpuprofile'),
    JSON.stringify(profile)
  )
  await writeFile(info.outputPath('startup.json'), JSON.stringify(measurements))
  await page
    .getByRole('button', { name: 'Tea point Coffee, chats, ideas' })
    .click()
  await expect(page.getByLabel('Current view')).toHaveText('Tea point')
  expect(downloads).toHaveLength(1)
  expect(measurements.gpu).toBeTruthy()
  expect(measurements.gpu).not.toMatch(/swiftshader|llvmpipe|softpipe/i)
  expect(measurements.content).toBeGreaterThan(0)
  expect(measurements.content).toBeLessThan(1500)
  expect(measurements.firstDraw).toBeGreaterThan(0)
  expect(measurements.presented).toBeGreaterThan(measurements.firstDraw)
  expect(measurements.ready).toBeLessThan(2000)
})

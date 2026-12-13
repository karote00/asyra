/// <reference types="@webgpu/types" />
import { chromium } from '@playwright/test'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const displays = ['swiftshader', 'vulkan'] as const

// Keep the software device and render settings fixed. Only the browser's
// presentation backend varies between Linux runner images.
export function softwareOptions(display?: string) {
  if (display && !displays.some((name) => name === display)) {
    throw new Error('Unknown BIM display')
  }

  return {
    headless: !display,
    args: [
      '--enable-unsafe-webgpu',
      '--enable-features=Vulkan',
      '--use-vulkan=swiftshader',
      '--disable-vulkan-surface',
      // Headless Chrome already exempts long CPU frames from the hardware
      // watchdog. Keep that behavior in Xvfb, under the same CI job guard.
      ...(display ? ['--disable-gpu-watchdog'] : []),
      '--use-angle=' + (display || 'swiftshader'),
      '--enable-unsafe-swiftshader'
    ]
  }
}

type Probe = (options: ReturnType<typeof softwareOptions>) => Promise<{
  read: boolean
  shown: boolean
}>

// Test an opaque WebGPU swap chain before launching any application case.
// A texture read alone cannot detect a transparent compositor image.
export const probeDisplay: Probe = async (options) => {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  const browser = await chromium.launch({
    ...options,
    timeout: 0,
    channel: executablePath ? undefined : 'chrome',
    executablePath
  })

  try {
    const page = await browser.newPage({
      viewport: { width: 128, height: 128 }
    })
    const url = 'http://127.0.0.1/'

    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<body style="margin:0"><canvas width="128" height="128"></canvas>'
      })
    )
    await page.goto(url, { timeout: 0 })
    const read = await page.evaluate(async () => {
      const adapter = await navigator.gpu.requestAdapter()
      const canvas = document.querySelector('canvas')?.getContext('webgpu')

      if (!adapter?.info.isFallbackAdapter || !canvas) {
        return false
      }

      const device = await adapter.requestDevice()

      canvas.configure({
        device,
        format: navigator.gpu.getPreferredCanvasFormat(),
        alphaMode: 'opaque',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC
      })
      const texture = canvas.getCurrentTexture()
      const buffer = device.createBuffer({
        size: 4,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      })
      const encoder = device.createCommandEncoder()

      encoder
        .beginRenderPass({
          colorAttachments: [
            {
              view: texture.createView(),
              clearValue: [0, 1, 0, 1],
              loadOp: 'clear',
              storeOp: 'store'
            }
          ]
        })
        .end()
      encoder.copyTextureToBuffer({ texture }, { buffer }, [1, 1])
      device.queue.submit([encoder.finish()])
      await buffer.mapAsync(GPUMapMode.READ)
      const pixel = Array.from(new Uint8Array(buffer.getMappedRange()))

      buffer.destroy()
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )

      return pixel.join() === '0,255,0,255'
    })
    const png = await page.screenshot({ timeout: 0 })
    const shown = await page.evaluate(async (data) => {
      const image = new Image()

      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const context = new OffscreenCanvas(1, 1).getContext('2d')

      if (!context) {
        throw new Error('Missing screenshot decoder')
      }

      context.drawImage(image, -64, -64)

      return context.getImageData(0, 0, 1, 1).data.join() === '0,255,0,255'
    }, png.toString('base64'))

    return { read, shown }
  } finally {
    await browser.close()
  }
}

export async function verifyDisplay(probe: Probe) {
  const failures: string[] = []

  for (const name of displays) {
    try {
      const { read, shown } = await probe(softwareOptions(name))

      if (read && shown) {
        return name
      }

      failures.push(`${name} - read ${read}, shown ${shown}`)
    } catch (error) {
      failures.push(`${name} - ${String(error)}`)
    }
  }

  throw new Error('No verified WebGPU display. ' + failures.join('\n'))
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  void verifyDisplay(probeDisplay).then((name) => process.stdout.write(name))
}

import { trackNativeWork } from './native-work.js'
import { expect as baseExpect, test } from './render-test.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('BIM starts the native 3D driver through official composition', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  expect(
    await page.evaluate(
      () =>
        !!document
          .querySelector<HTMLCanvasElement>('#viewport canvas')
          ?.getContext('webgpu')
    )
  ).toBe(true)
})

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} native App submits no frames or geometry writes while idle`, async ({
    page
  }) => {
    await trackNativeWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#${demo}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    const work = await page.evaluate(async () => {
      const frames = async (count: number) => {
        for (let i = 0; i < count; i++) {
          await new Promise(requestAnimationFrame)
        }
      }

      await frames(8)
      const before = {
        ...window.nativeRenderWork,
        matrices: window.nativeRenderWork.matrices.length
      }
      const renderUpdates = window.renderCounters.elementUpdates
      const builds = window.modelStudio.model.preparation.builds

      await frames(30)

      return {
        draws: window.nativeRenderWork.draws - before.draws,
        submissions: window.nativeRenderWork.submissions - before.submissions,
        uploads: window.nativeRenderWork.uploads - before.uploads,
        matrices: window.nativeRenderWork.matrices.length - before.matrices,
        renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
        builds: window.modelStudio.model.preparation.builds - builds
      }
    })

    expect(work).toEqual({
      draws: 0,
      submissions: 0,
      uploads: 0,
      matrices: 0,
      renderUpdates: 0,
      builds: 0
    })
  })
}

test('native counters count direct draws and every retained bundle replay', async ({
  page
}) => {
  await trackNativeWork(page)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const counts = await page.evaluate(async () => {
    const adapter = await navigator.gpu.requestAdapter()

    if (!adapter) {
      throw new Error('Missing native adapter')
    }

    const device = await adapter.requestDevice()

    try {
      const code = `@vertex fn vertexMain(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
        let p = array<vec2f, 3>(vec2f(-1, -1), vec2f(1, -1), vec2f(0, 1));
        return vec4f(p[i], 0, 1);
      }
      @fragment fn fragmentMain() -> @location(0) vec4f { return vec4f(1); }`
      const module = device.createShaderModule({ code })
      const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vertexMain' },
        fragment: {
          module,
          entryPoint: 'fragmentMain',
          targets: [{ format: 'rgba8unorm' }]
        }
      })
      const texture = device.createTexture({
        size: [2, 2],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.RENDER_ATTACHMENT
      })
      const before = window.nativeRenderWork.draws
      const bundle = device.createRenderBundleEncoder({
        colorFormats: ['rgba8unorm']
      })

      bundle.setPipeline(pipeline)
      bundle.draw(3)
      bundle.draw(3)
      const commands = bundle.finish()
      const afterRecording = window.nativeRenderWork.draws - before
      const samples = []

      for (const direct of [true, false]) {
        const encoder = device.createCommandEncoder()
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view: texture.createView(), loadOp: 'clear', storeOp: 'store' }
          ]
        })

        if (direct) {
          pass.setPipeline(pipeline)
          pass.draw(3)
        }

        pass.executeBundles([commands])
        pass.end()
        device.queue.submit([encoder.finish()])
        samples.push(window.nativeRenderWork.draws - before)
      }

      return { afterRecording, samples }
    } finally {
      device.destroy()
    }
  })

  expect(counts).toEqual({ afterRecording: 0, samples: [3, 5] })
})

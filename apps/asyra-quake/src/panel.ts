import core from '@asyra/core'
import { createOverlayLayerRegistration } from '@asyra/render'
import { PixiRenderEngine } from '@asyra/render-engine-pixi'
import type { RenderEngineInitializeOptions } from '@asyra/render-engine'
import { configure, startSurface } from './runtime/surface'
import { gestures } from './runtime/gestures'
import { Labels } from './render/plot'
import { orbital, floorPlan } from './render/plans'
import { timeline, responseChart } from './render/charts'
import { relay } from './render/relay'
import { section } from './render/section'
import type { Frame } from './domain/model'
import { locale } from './i18n/text'

class TransparentSurface extends PixiRenderEngine {
  override initialize(options: RenderEngineInitializeOptions) {
    return super.initialize({
      ...options,
      backgroundColor: 0,
      backgroundAlpha: 0
    })
  }
}
const factories = {
  orbital,
  floor: floorPlan,
  time: timeline,
  relay,
  section,
  response: responseChart
}

window.mountPane = async (panel, inputs) => {
  document.documentElement.lang = locale
  const host = document.getElementById('field')
  const layer = document.getElementById('labels')

  if (!host || !layer) {
    throw new Error('Missing panel')
  }

  const invalidate = configure()
  const plot = factories[panel]({
    ...inputs,
    host,
    labels: new Labels(layer),
    invalidate
  })
  let width = 1,
    height = 1,
    prior: unknown,
    dirty = true
  let frame: Frame | undefined

  host.style.cursor =
    panel === 'time' || panel === 'orbital' || panel === 'response'
      ? 'ew-resize'
      : 'pointer'
  core.setRenderEngineProvider(() => new TransparentSurface())
  core.registerRenderLayer(
    createOverlayLayerRegistration({
      name: 'panel.static',
      zIndex: -1,

      update(canvas) {
        if (!frame) {
          return false
        }

        const key = plot.key(frame)

        if (!dirty && prior === key) {
          return false
        }

        dirty = false
        prior = key
        canvas.clear()
        plot.render(canvas, frame, width, height)

        return true
      }
    })
  )
  core.registerRenderLayer(
    createOverlayLayerRegistration({
      name: 'panel.motion',

      update(canvas) {
        if (!frame) {
          return false
        }

        canvas.clear()
        plot.draw(canvas, frame, width, height)

        return true
      }
    })
  )
  const release = gestures(host, (p) => {
    if (!frame) {
      throw new Error('Uninitialized panel')
    }

    return plot.gesture(p, frame, width, height)
  })
  let stop: (() => void) | undefined
  let close: (() => void) | undefined
  let disposed = false

  const dispose = async () => {
    if (disposed) {
      return
    }

    disposed = true
    stop?.()
    close?.()
    release()
    await core.destroy()
  }

  try {
    stop = await startSurface(
      host,
      (size) => {
        width = size.width
        height = size.height
        dirty = true
        invalidate()
      },
      true
    )
    close = core.subscribeToFrameComplete(inputs.complete)

    return {
      show(next) {
        if (!disposed) {
          frame = next
          invalidate()
        }
      },

      dispose
    }
  } catch (e) {
    await dispose()
    throw e
  }
}

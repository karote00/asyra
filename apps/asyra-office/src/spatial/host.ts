import core, { type Core } from '@asyra/core'
import {
  applyPreset,
  PresetProfiles,
  type ApplyPresetOptions
} from '@asyra/preset'
import { SpatialLayer } from '@asyra/preset/spatial'

interface Viewport {
  width: number
  height: number
  pixelRatio: number
}

interface Presentation<T> {
  runtime: T
  resize: (size: Viewport) => void
  dispose: () => void
  connect?: () => () => void
}

interface SpatialHost<T> {
  defaults: ApplyPresetOptions['defaults']
  spatial: ApplyPresetOptions['spatial']
  backgroundColor: number
  create: (
    owner: Core,
    layer: SpatialLayer,
    size: Viewport
  ) => Presentation<T> | Promise<Presentation<T>>
}

// Scene and review share the live Core export, including its reset successor.
let active = false

export async function startSpatialHost<T>(
  host: HTMLElement,
  config: SpatialHost<T>
) {
  if (active) {
    throw new Error('Spatial presentation already active')
  }

  const browser = host.ownerDocument.defaultView

  if (!browser) {
    throw new Error('Spatial host requires a browser window')
  }

  const measure = (): Viewport => ({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
    pixelRatio: Math.min(browser.devicePixelRatio, 2)
  })

  active = true
  const owner = core
  let layer: SpatialLayer | undefined
  let registered = false
  let observer: ResizeObserver | undefined
  let presentation: Presentation<T> | undefined
  let release: (() => void) | undefined
  let retired = false
  let cleanup: Promise<void> | undefined

  const close = async () => {
    retired = true
    observer?.disconnect()
    try {
      release?.()
      presentation?.dispose()
    } finally {
      try {
        if (layer && registered) {
          owner.unregisterRenderLayer(layer.registration.name)
        }
      } finally {
        layer?.dispose()
        await owner.resetRuntime()
        active = false
      }
    }
  }

  const dispose = () => (cleanup ??= close())

  try {
    applyPreset(owner, {
      profile: PresetProfiles['3D'],
      defaults: config.defaults,
      spatial: config.spatial
    })
    const { render } = owner.getPresetDependencies()

    layer = new SpatialLayer(() => {
      if (!retired) {
        render.requestRender()
      }
    })
    owner.registerRenderLayer(layer.registration)
    registered = true
    let size = measure()
    const view = await config.create(owner, layer, size)

    presentation = view
    owner.load({
      version: '1.0.0',
      props: {},
      sceneTree: { workspace: '', workspaceList: [], elements: {} }
    })
    await owner.start(host, {
      width: size.width,
      height: size.height,
      backgroundColor: config.backgroundColor
    })
    release = view.connect?.()
    observer = new ResizeObserver(() => {
      if (retired) {
        return
      }

      const next = measure()
      const resized = next.width !== size.width || next.height !== size.height

      if (!resized && next.pixelRatio === size.pixelRatio) {
        return
      }

      size = next
      if (resized) {
        owner.resizeRenderer(next.width, next.height)
      }

      view.resize(next)
    })
    observer.observe(host)

    return { ...view.runtime, dispose }
  } catch (error) {
    await dispose()
    throw error
  }
}

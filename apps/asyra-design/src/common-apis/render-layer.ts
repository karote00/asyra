import type { RegisterRenderLayerOptions } from '@asyra/core'
import type { RenderLayerRegistration } from '@asyra/render'
import core from '../contexts'

export const renderLayerApis = {
  registerRenderLayer: (
    registration: RenderLayerRegistration,
    options?: RegisterRenderLayerOptions
  ) => {
    core.registerRenderLayer(registration, options)
  },

  unregisterRenderLayer: (name: string) => {
    return core.unregisterRenderLayer(name)
  }
}

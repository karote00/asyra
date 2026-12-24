import {
  createPixiRenderEngine,
  PixiRenderEngine
} from '@asyra/render-engine-pixi'
import { PresetCatalog } from '../catalog.js'
import { PRESET_APPLY_ERROR_CODES, PresetProfiles } from '../constants.js'
import type {
  ApplyPresetOptions,
  PresetCoreAPIs,
  PresetProfile
} from '../types.js'
import { PresetApplyError } from './error.js'
import { createSpatialRenderEngine } from '../spatial/lazy-engine.js'
import type { SpatialPresentationOptions } from '../spatial/lighting.js'

export interface PresetProfileProviderResult {
  readonly presetEngineId: string | null
  readonly cleanup: (() => void) | null
}

export const bindPresetProfileProvider = (
  core: Pick<PresetCoreAPIs, 'setRenderEngineProvider'>,
  profile: PresetProfile,
  spatial?: SpatialPresentationOptions,
  dragging?: {
    subscribe: (next: (active: boolean) => void) => { unsubscribe: () => void }
  },
  enginePointerEvents: ApplyPresetOptions['enginePointerEvents'] = 'all'
): PresetProfileProviderResult => {
  const descriptor = PresetCatalog.profiles.find(({ id }) => id === profile)

  if (!descriptor?.available) {
    throw new PresetApplyError(
      PRESET_APPLY_ERROR_CODES.UNAVAILABLE_PROFILE,
      `Preset profile "${profile}" is unavailable`
    )
  }

  if (profile === PresetProfiles.CUSTOM) {
    return Object.freeze({ presetEngineId: null, cleanup: null })
  }

  try {
    const spatialOptions =
      enginePointerEvents === 'all'
        ? spatial
        : Object.freeze({ ...spatial, enginePointerEvents })
    const spatialProvider = spatialOptions
      ? () => createSpatialRenderEngine({}, spatialOptions)
      : createSpatialRenderEngine
    const defaultProvider =
      enginePointerEvents === 'all'
        ? createPixiRenderEngine
        : () => new PixiRenderEngine(undefined, enginePointerEvents)
    const planarProvider = dragging
      ? () =>
          new PixiRenderEngine((enable) => {
            const binding = dragging.subscribe((active) => enable(!active))

            return () => binding.unsubscribe()
          }, enginePointerEvents)
      : defaultProvider
    const cleanup = core.setRenderEngineProvider(
      profile === PresetProfiles['3D'] ? spatialProvider : planarProvider
    )

    return Object.freeze({
      presetEngineId: descriptor.presetEngineId,
      cleanup
    })
  } catch (cause) {
    throw new PresetApplyError(
      PRESET_APPLY_ERROR_CODES.ENGINE_PROVIDER_CONFLICT,
      'Core rejected the preset render engine provider',
      { cause }
    )
  }
}

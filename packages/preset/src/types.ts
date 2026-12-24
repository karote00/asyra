import type { CorePresetDependencies, CorePresetInstallAPIs } from '@asyra/core'
import type { SpatialPresentationOptions } from './spatial/lighting.js'
import type {
  PRESET_APPLY_ERROR_CODES,
  PresetDefaults,
  PresetProfiles
} from './constants.js'

export type PresetProfile = (typeof PresetProfiles)[keyof typeof PresetProfiles]

export type PresetDefaultId =
  (typeof PresetDefaults)[keyof typeof PresetDefaults]

export type PresetApplyErrorCode =
  (typeof PRESET_APPLY_ERROR_CODES)[keyof typeof PRESET_APPLY_ERROR_CODES]

export interface ApplyPresetOptions {
  /** Keep targeted Pixi move events during a 2D drag. Defaults to true. */
  pointerMoveDuringDrag?: boolean
  /** Automatic engine targeting. Explicit queries and Input remain available in all modes. */
  enginePointerEvents?: 'all' | 'move' | 'none'
  profile?: PresetProfile
  defaults?: readonly PresetDefaultId[]
  spatial?: SpatialPresentationOptions
}

export interface PresetApplyResult {
  readonly profile: PresetProfile
  readonly presetEngineId: string | null
  readonly selectedDefaults: readonly PresetDefaultId[]
  readonly appliedDefaults: readonly PresetDefaultId[]
}

export interface PresetProfileCatalogEntry {
  readonly id: PresetProfile
  readonly available: boolean
  readonly presetEngineId: string | null
}

export interface PresetDefaultCatalogEntry {
  readonly id: PresetDefaultId
  readonly available: boolean
  readonly requires: readonly PresetDefaultId[]
  /** Capability groups installed by this default, excluding its prerequisites. */
  readonly provides: readonly string[]
  /** Profiles that can install this default and its prerequisites. */
  readonly profiles: readonly PresetProfile[]
}

export interface PresetCatalogContract {
  readonly profiles: readonly PresetProfileCatalogEntry[]
  readonly defaults: readonly PresetDefaultCatalogEntry[]
}

export type PresetCoreAPIs = CorePresetInstallAPIs
export type PresetDependencies = CorePresetDependencies

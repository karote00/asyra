import { PresetCatalog } from '../catalog.js'
import {
  PRESET_APPLY_ERROR_CODES,
  PresetDefaults,
  PresetProfiles
} from '../constants.js'
import type {
  ApplyPresetOptions,
  PresetCoreAPIs,
  PresetDefaultId,
  PresetProfile
} from '../types.js'
import { PresetApplyError } from './error.js'
import {
  readSpatialPresentationOptions,
  type SpatialPresentationOptions
} from '../spatial/lighting.js'

export interface PresetRequestResolutionState {
  readonly alreadyApplied?: boolean
}

export interface ResolvedPresetRequest {
  readonly profile: PresetProfile
  readonly selectedDefaults: readonly PresetDefaultId[]
  readonly appliedDefaults: readonly PresetDefaultId[]
  readonly pointerMoveDuringDrag?: boolean
  readonly enginePointerEvents?: ApplyPresetOptions['enginePointerEvents']
  readonly spatial?: SpatialPresentationOptions
}

const allowedOptionKeys = new Set<keyof ApplyPresetOptions>([
  'profile',
  'defaults',
  'spatial',
  'pointerMoveDuringDrag',
  'enginePointerEvents'
])

const fail = (code: PresetApplyError['code'], message: string): never => {
  throw new PresetApplyError(code, message)
}

const parseOptions = (value: unknown): ApplyPresetOptions => {
  if (value === undefined) {
    return {}
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(
      PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
      'Preset options must be an object'
    )
  }

  const unknownKey = Object.keys(value).find(
    (key) => !allowedOptionKeys.has(key as keyof ApplyPresetOptions)
  )

  if (unknownKey) {
    return fail(
      PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
      `Unknown preset option "${unknownKey}"`
    )
  }

  return value as ApplyPresetOptions
}

const resolveProfile = (value: unknown): PresetProfile => {
  const profile = value ?? PresetProfiles['2D']
  const entry = PresetCatalog.profiles.find(({ id }) => id === profile)

  if (!entry) {
    return fail(
      PRESET_APPLY_ERROR_CODES.UNKNOWN_PROFILE,
      `Unknown preset profile "${String(profile)}"`
    )
  }

  if (!entry.available) {
    return fail(
      PRESET_APPLY_ERROR_CODES.UNAVAILABLE_PROFILE,
      `Preset profile "${entry.id}" is unavailable`
    )
  }

  return entry.id
}

const resolveSelectedDefaults = (
  value: unknown
): readonly PresetDefaultId[] => {
  if (value === undefined) {
    return PresetCatalog.defaults
      .filter(({ available }) => available)
      .map(({ id }) => id)
  }

  if (!Array.isArray(value)) {
    return fail(
      PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
      'Preset defaults must be an array'
    )
  }

  const requested = [...value]
  const seen = new Set<PresetDefaultId>()

  requested.forEach((candidate) => {
    const entry = PresetCatalog.defaults.find(({ id }) => id === candidate)

    if (!entry) {
      return fail(
        PRESET_APPLY_ERROR_CODES.UNKNOWN_DEFAULT,
        `Unknown preset default "${String(candidate)}"`
      )
    }

    if (!entry.available) {
      fail(
        PRESET_APPLY_ERROR_CODES.UNAVAILABLE_DEFAULT,
        `Preset default "${entry.id}" is unavailable`
      )
    }

    if (seen.has(entry.id)) {
      fail(
        PRESET_APPLY_ERROR_CODES.DUPLICATE_DEFAULT,
        `Preset default "${entry.id}" is duplicated`
      )
    }

    seen.add(entry.id)
  })

  return PresetCatalog.defaults
    .filter(({ id }) => seen.has(id))
    .map(({ id }) => id)
}

const expandDefaults = (
  selectedDefaults: readonly PresetDefaultId[]
): readonly PresetDefaultId[] => {
  const applied = new Set<PresetDefaultId>()

  const addWithDependencies = (id: PresetDefaultId): void => {
    if (applied.has(id)) {
      return
    }

    const entry = PresetCatalog.defaults.find(
      (candidate) => candidate.id === id
    )

    entry?.requires.forEach(addWithDependencies)
    applied.add(id)
  }

  selectedDefaults.forEach(addWithDependencies)

  return PresetCatalog.defaults
    .filter(({ id }) => applied.has(id))
    .map(({ id }) => id)
}

export const resolvePresetRequest = (
  core: Pick<PresetCoreAPIs, 'hasRenderEngineProvider' | 'isCompositionOpen'>,
  rawOptions?: ApplyPresetOptions,
  state: PresetRequestResolutionState = {}
): ResolvedPresetRequest => {
  const options = parseOptions(rawOptions)
  const profile = resolveProfile(options.profile)
  const selectedDefaults = resolveSelectedDefaults(options.defaults)
  const appliedDefaults = expandDefaults(selectedDefaults)

  const { enginePointerEvents, pointerMoveDuringDrag } = options

  if (
    enginePointerEvents !== undefined &&
    (!['all', 'move', 'none'].includes(enginePointerEvents) ||
      profile === PresetProfiles.CUSTOM ||
      !appliedDefaults.includes(PresetDefaults.INPUT))
  ) {
    return fail(
      PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
      'enginePointerEvents requires all, move or none and a built-in profile with Input'
    )
  }

  if (
    pointerMoveDuringDrag !== undefined &&
    (typeof pointerMoveDuringDrag !== 'boolean' ||
      profile !== PresetProfiles['2D'] ||
      enginePointerEvents === 'none' ||
      !appliedDefaults.includes(PresetDefaults.INPUT))
  ) {
    return fail(
      PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
      'pointerMoveDuringDrag requires a boolean and 2D input with engine movement'
    )
  }

  let spatial: SpatialPresentationOptions | undefined

  if (options.spatial !== undefined) {
    if (profile !== PresetProfiles['3D']) {
      return fail(
        PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
        'Spatial presentation settings require profile 3D'
      )
    }

    try {
      spatial = readSpatialPresentationOptions(options.spatial)
    } catch (cause) {
      throw new PresetApplyError(
        PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
        'Invalid spatial presentation settings',
        { cause }
      )
    }
  }

  const unsupported = PresetCatalog.defaults
    .filter(
      (entry) =>
        appliedDefaults.includes(entry.id) && !entry.profiles.includes(profile)
    )
    .map((entry) => entry.id)

  if (unsupported.length > 0) {
    const selected = selectedDefaults.filter((id) => unsupported.includes(id))

    return fail(
      PRESET_APPLY_ERROR_CODES.INVALID_OPTIONS,
      `Profile ${profile} does not support selected defaults [${selected.join(', ')}] or applied defaults [${unsupported.join(', ')}]`
    )
  }

  if (!core.isCompositionOpen()) {
    return fail(
      PRESET_APPLY_ERROR_CODES.COMPOSITION_CLOSED,
      'Core composition is permanently closed'
    )
  }

  if (state.alreadyApplied) {
    return fail(
      PRESET_APPLY_ERROR_CODES.ALREADY_APPLIED,
      'Preset has already been applied to this Core composition'
    )
  }

  if (profile !== PresetProfiles.CUSTOM && core.hasRenderEngineProvider()) {
    return fail(
      PRESET_APPLY_ERROR_CODES.ENGINE_PROVIDER_CONFLICT,
      `Profile ${profile} cannot replace an existing Core render engine provider`
    )
  }

  return Object.freeze({
    profile,
    ...(enginePointerEvents !== undefined ? { enginePointerEvents } : {}),
    ...(options.pointerMoveDuringDrag !== undefined
      ? { pointerMoveDuringDrag: options.pointerMoveDuringDrag }
      : {}),
    ...(spatial ? { spatial } : {}),
    selectedDefaults: Object.freeze([...selectedDefaults]),
    appliedDefaults: Object.freeze([...appliedDefaults])
  })
}

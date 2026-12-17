import { PresetDefaults, PresetProfiles } from './constants.js'
import type {
  PresetCatalogContract,
  PresetDefaultCatalogEntry,
  PresetProfileCatalogEntry
} from './types.js'

const profiles: readonly PresetProfileCatalogEntry[] = [
  {
    id: PresetProfiles['2D'],
    available: true,
    presetEngineId: '@asyra/render-engine-pixi'
  },
  {
    id: PresetProfiles['3D'],
    available: true,
    presetEngineId: '@asyra/preset/spatial-engine'
  },
  {
    id: PresetProfiles.HYBRID,
    available: false,
    presetEngineId: null
  },
  {
    id: PresetProfiles.CUSTOM,
    available: true,
    presetEngineId: null
  }
]

const planarAndCustom = Object.freeze([
  PresetProfiles['2D'],
  PresetProfiles.CUSTOM
])
const allAvailable = Object.freeze(
  profiles.filter((entry) => entry.available).map((entry) => entry.id)
)

const defaults: readonly PresetDefaultCatalogEntry[] = [
  {
    id: PresetDefaults.BASIC_SHAPES,
    profiles: planarAndCustom,
    provides: ['basic-shapes', 'render-scene'],
    available: true,
    requires: []
  },
  {
    id: PresetDefaults.CONTAINERS,
    profiles: planarAndCustom,
    provides: ['containers', 'render-scene'],
    available: true,
    requires: []
  },
  {
    id: PresetDefaults.VECTOR,
    profiles: planarAndCustom,
    provides: ['vector', 'render-scene'],
    available: true,
    requires: []
  },
  {
    id: PresetDefaults.INPUT,
    profiles: allAvailable,
    provides: ['input-events', 'input-properties'],
    available: true,
    requires: []
  },
  {
    id: PresetDefaults.SELECTION,
    profiles: allAvailable,
    provides: ['element-selection', 'selection-projection'],
    available: true,
    requires: []
  },
  {
    id: PresetDefaults.VECTOR_EDITING,
    profiles: planarAndCustom,
    provides: ['vector-selection', 'vector-editing-overlay'],
    available: true,
    requires: [PresetDefaults.VECTOR, PresetDefaults.SELECTION]
  },
  {
    id: PresetDefaults.VIEWPORT,
    profiles: planarAndCustom,
    provides: ['viewport-properties', 'viewport-subscriptions'],
    available: true,
    requires: []
  },
  {
    id: PresetDefaults.UI_CONTEXT,
    profiles: allAvailable,
    provides: ['ui-properties', 'ui-projection'],
    available: true,
    requires: [PresetDefaults.SELECTION]
  }
]

const freezeCatalog = (
  catalog: PresetCatalogContract
): PresetCatalogContract => {
  catalog.profiles.forEach(Object.freeze)
  catalog.defaults.forEach((entry) => {
    Object.freeze(entry.requires)
    Object.freeze(entry.provides)
    Object.freeze(entry)
  })
  Object.freeze(catalog.profiles)
  Object.freeze(catalog.defaults)

  return Object.freeze(catalog)
}

export const PresetCatalog = freezeCatalog({ profiles, defaults })

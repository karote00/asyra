/**
 * Feature Registry types
 * Defines how features are registered and queried
 */

import type { FeatureDefinition, FeatureAPI } from './feature.js'

export interface FeatureInteraction {
  readonly priority: number
  readonly exclusive: boolean
}

/**
 * Feature entry stored in registry
 */
export interface FeatureEntry {
  definition: FeatureDefinition
  api: FeatureAPI
  registeredAt: number
}

/**
 * Feature registry map
 */
export type FeatureRegistryMap = Map<string, FeatureEntry>

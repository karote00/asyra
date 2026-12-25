import { MapRegistry } from '@asyra/utils'
import type { FeatureDefinition, FeatureAPI } from '../types/feature.js'
import type { FeatureEntry, FeatureInteraction } from '../types/registry.js'

/** A new enabled period only accepts inputs received from that point on. */
export class InteractionEligibility {
  private readonly enabledSince = new Map<string, number>()

  private revision = 0

  set(name: string, enabled: boolean) {
    if (enabled === this.has(name)) {
      return
    }

    this.enabledSince.set(name, enabled ? ++this.revision : Infinity)
  }

  has(name: string, receipt = this.revision) {
    return (this.enabledSince.get(name) ?? 0) <= receipt
  }

  capture() {
    const receipt = this.revision

    return ({ featureName }: { featureName: string }) =>
      this.has(featureName, receipt)
  }

  remove(name: string) {
    this.enabledSince.delete(name)
  }

  clear() {
    this.enabledSince.clear()
  }
}

/**
 * Feature Registry
 * Manages feature registration and API lookup
 */
export class FeatureRegistry {
  constructor(
    private readonly interactionChanged?: (
      name: string,
      interaction: FeatureInteraction
    ) => void,
    private readonly eligibility = new InteractionEligibility()
  ) {}

  private readonly registry = new MapRegistry<string, FeatureEntry>()

  private readonly interactions = new WeakMap<
    FeatureEntry,
    FeatureInteraction
  >()

  /**
   * Register a feature
   * @param name - Unique feature name
   * @param definition - Feature definition
   * @returns Feature public API
   */
  register(
    name: string,
    definition: FeatureDefinition,
    input?: string
  ): FeatureAPI {
    const api = definition.api || {}
    const interaction =
      input && (definition.execution || definition.session)
        ? createInteraction(
            definition.priority ?? 0,
            definition.exclusive ?? true
          )
        : undefined
    const entry = {
      definition,
      api,
      registeredAt: Date.now()
    }

    this.registry.register(name, entry, {
      duplicateErrorMessage: `Feature "${name}" is already registered`
    })

    if (interaction) {
      this.interactions.set(entry, interaction)
    }

    return api
  }

  /**
   * Get feature's public API
   * @param name - Feature name
   * @returns Public API or undefined if not found
   */
  getAPI(name: string): FeatureAPI {
    if (!this.isInteractionEnabled(name)) {
      return {}
    }

    const entry = this.registry.get(name)

    return entry?.api || ({} as FeatureAPI)
  }

  /**
   * Get feature definition
   * @param name - Feature name
   * @returns Feature definition or undefined if not found
   */
  getDefinition(name: string): FeatureDefinition | undefined {
    const entry = this.registry.get(name)

    return entry?.definition
  }

  /** Each successful registration owns a distinct entry, even for a reused definition. */
  getRegistration(name: string): Readonly<FeatureEntry> | undefined {
    return this.registry.get(name)
  }

  /**
   * Check if feature is registered
   * @param name - Feature name
   * @returns True if registered
   */
  has(name: string): boolean {
    return this.registry.has(name)
  }

  /**
   * Unregister a feature
   * @param name - Feature name
   * @returns True if feature was removed
   */
  unregister(name: string): boolean {
    this.eligibility.remove(name)

    return this.registry.delete(name)
  }

  getInteraction(name: string): FeatureInteraction | undefined {
    const entry = this.registry.get(name)

    return entry && this.interactions.get(entry)
  }

  updateInteraction(
    name: string,
    patch: Partial<FeatureInteraction>
  ): FeatureInteraction {
    const entry = this.registry.get(name)
    const current = entry && this.interactions.get(entry)

    if (!entry || !current) {
      throw new Error(`Feature "${name}" has no input interaction`)
    }

    const { priority, exclusive } = { ...current, ...patch }

    if (priority === current.priority && exclusive === current.exclusive) {
      return current
    }

    const next = createInteraction(priority, exclusive)

    this.interactionChanged?.(name, next)
    this.interactions.set(entry, next)

    return next
  }

  // Gate input participation and interactive API lookup without changing the
  // registration, task ownership or a document's persisted schema.
  setInteractionEnabled(name: string, enabled: boolean) {
    if (this.has(name)) {
      this.eligibility.set(name, enabled)
    }
  }

  isInteractionEnabled(name: string) {
    return this.eligibility.has(name)
  }

  /**
   * Get all registered feature names
   * @returns Array of feature names
   */
  getFeatureNames(): string[] {
    return this.registry.keys()
  }

  /**
   * Get all features
   * @returns Map of feature name to feature entry
   */
  getAll(): Map<string, FeatureEntry> {
    return this.registry.cloneMap()
  }

  /**
   * Clear all registered features
   */
  clear(): void {
    this.eligibility.clear()
    this.registry.clear()
  }

  /**
   * Get count of registered features
   * @returns Number of features
   */
  size(): number {
    return this.registry.size()
  }
}

function createInteraction(
  priority: number,
  exclusive: boolean
): FeatureInteraction {
  if (!Number.isFinite(priority) || typeof exclusive !== 'boolean') {
    throw new TypeError('Expected a finite priority and boolean exclusive flag')
  }

  return Object.freeze({ priority, exclusive })
}

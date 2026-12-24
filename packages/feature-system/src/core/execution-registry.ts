import { ParticipantGroups, type Candidates } from './participant-groups.js'
import type { FeatureInteraction } from '../types/registry.js'
import type {
  ExecutionConfig,
  ExecutionHandler,
  ExecutionParticipant,
  ExecutionRegistry
} from '../types/execution.js'
import type { SystemContextSnapshot } from '@asyra/utils'
import {
  runTransaction,
  runWithTransactionOwner,
  type TransactionOwner
} from '@asyra/reactive-events'

export function resolveExecutionMode(
  eventName: string,
  config: ExecutionConfig,
  existing?: ExecutionConfig
) {
  const mode = config.executionMode ?? 'queued'

  if (existing && (existing.executionMode ?? 'queued') !== mode) {
    throw new Error(`Execution event ${eventName} cannot mix execution modes`)
  }

  return mode
}

/**
 * Execution Registry
 * Handles priority-based one-time execution for features
 * Used for one-time actions like selection (click), not for continuous actions like drag
 */
export class ExecutionRegistryClass implements ExecutionRegistry {
  constructor(private readonly owner?: () => TransactionOwner) {}

  private readonly executionHandlers =
    new ParticipantGroups<ExecutionParticipant>()

  readonly order = this.executionHandlers.order

  updateInteraction(name: string, interaction: FeatureInteraction) {
    this.executionHandlers.update(name, interaction)
  }

  private activeFeatureCounts = new Map<string, number>()

  register(
    eventName: string,
    featureName: string,
    config: ExecutionConfig,
    handler: ExecutionHandler
  ): void {
    const mode = resolveExecutionMode(
      eventName,
      config,
      this.getHandlers(eventName)[0]
    )

    const participant: ExecutionParticipant = {
      executionMode: mode,
      featureName,
      priority: config.priority ?? 0,
      exclusive: config.exclusive ?? true,
      handler,
      result: null
    }

    this.executionHandlers.add(eventName, participant)
  }

  capture(
    eventName: string,
    enabled?: (participant: ExecutionParticipant) => boolean
  ) {
    return this.executionHandlers.capture(eventName, enabled)
  }

  async execute(
    eventName: string,
    snapshot: SystemContextSnapshot,
    candidates = this.capture(eventName)
  ): Promise<boolean> {
    if (!candidates?.hasEligible()) {
      return false
    }

    const execute = () =>
      runTransaction(
        async () => {
          let ranAny = false

          for (const participant of candidates.entries) {
            if (await this.invoke(candidates, participant, snapshot)) {
              ranAny = true
              if (participant.exclusive) {
                break
              }
            }
          }

          return ranAny
        },
        { failureKind: 'handler-error' }
      )

    return this.owner
      ? runWithTransactionOwner(this.owner(), execute)
      : execute()
  }

  /** Invoke within the transaction already owned by this dispatch. */
  async invoke(
    candidates: Candidates<ExecutionParticipant>,
    participant: ExecutionParticipant,
    snapshot: SystemContextSnapshot
  ): Promise<boolean> {
    if (!candidates.allows(participant)) {
      return false
    }

    this.markFeatureActive(participant.featureName)
    try {
      const result = await participant.handler(snapshot)

      if (result === null || result === undefined) {
        return false
      }

      participant.result = result

      return true
    } finally {
      this.markFeatureInactive(participant.featureName)
    }
  }

  getHandlers(eventName: string): ExecutionParticipant[] {
    return this.executionHandlers.get(eventName) || []
  }

  unregisterFeature(featureName: string): string[] {
    return this.executionHandlers.unregisterFeature(featureName)
  }

  hasHandlers(eventName: string): boolean {
    return (this.executionHandlers.get(eventName)?.length ?? 0) > 0
  }

  isFeatureActive(featureName: string): boolean {
    return (this.activeFeatureCounts.get(featureName) ?? 0) > 0
  }

  private markFeatureActive(featureName: string): void {
    this.activeFeatureCounts.set(
      featureName,
      (this.activeFeatureCounts.get(featureName) ?? 0) + 1
    )
  }

  private markFeatureInactive(featureName: string): void {
    const count = this.activeFeatureCounts.get(featureName) ?? 0

    if (count <= 1) {
      this.activeFeatureCounts.delete(featureName)

      return
    }

    this.activeFeatureCounts.set(featureName, count - 1)
  }
}

const executionRegistry = new ExecutionRegistryClass()

export default executionRegistry

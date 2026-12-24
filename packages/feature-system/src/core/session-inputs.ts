import { prepareSnapshot, type SnapshotSource } from './input-snapshot.js'
import type { PendingStart, SessionManager } from './session-manager.js'
import type { SystemContextSnapshot } from '@asyra/utils'
import type { SessionParticipant } from '../types/feature.js'
import type { ExecutionRegistryClass } from './execution-registry.js'
import type { InteractionEligibility } from './feature-registry.js'
import { ParticipantGroups } from './participant-groups.js'

export interface StartCandidates {
  immediate: boolean
  hasEligible(): boolean
  dispatch(
    snapshot: SystemContextSnapshot,
    visit: (participant: SessionParticipant) => Promise<boolean>
  ): Promise<void>
}

/** Only a new start arbitrates between one-shot commands and session handlers. */
export class SessionInputs extends ParticipantGroups<SessionParticipant> {
  // A start owns its phases until a fresh press or the entire stream detaches.
  readonly starts = new Map<string, PendingStart | 'retired'>()

  constructor(
    private readonly executions?: ExecutionRegistryClass,
    private readonly eligibility?: InteractionEligibility,
    readonly hasStream: (name: string) => boolean = () => false
  ) {
    super(executions?.order)
  }

  command(eventName: string, enabled = this.eligibility?.capture()) {
    const registry = this.executions
    const candidates = registry?.capture(eventName, enabled)

    if (!registry || !candidates) {
      return
    }

    return {
      candidates,
      mode: candidates.entries[0].executionMode,
      hasEligible: candidates.hasEligible,

      execute: (snapshot: SystemContextSnapshot) =>
        registry.execute(eventName, snapshot, candidates)
    }
  }

  start(sessionName: string, eventName?: string): StartCandidates {
    const enabled = this.eligibility?.capture()
    const sessions = this.capture(sessionName, enabled)
    const execution = eventName ? this.command(eventName, enabled) : undefined
    const commands = execution?.candidates

    return {
      immediate: execution?.mode === 'immediate' && execution.hasEligible(),

      hasEligible: () => !!(sessions?.hasEligible() || commands?.hasEligible()),

      dispatch: async (snapshot, visit) => {
        const entries = sessions?.entries ?? []
        const ordered = commands
          ? this.order.merge(entries, commands.entries)
          : entries

        for (const participant of ordered) {
          const accepted =
            'executionMode' in participant
              ? commands &&
                (await this.executions?.invoke(commands, participant, snapshot))
              : sessions?.allows(participant) && (await visit(participant))

          if (accepted && participant.exclusive) {
            break
          }
        }
      }
    }
  }
}

export function inputRunner(manager: SessionManager, immediate: boolean) {
  return immediate
    ? manager.runImmediatelyAfterCancellingActiveSessions.bind(manager)
    : manager.runAfterCancellingActiveSessions.bind(manager)
}

/** Standalone inputs share one admission path, including unclaimed phases. */
export function runInputCommand(
  manager: SessionManager,
  eventName: string,
  source: SnapshotSource,
  command: ReturnType<SessionInputs['command']>
) {
  // Ignored inputs must not take the immediate slot or cancel a session.
  if (!command?.hasEligible()) {
    return Promise.resolve(undefined)
  }

  const getSnapshot = prepareSnapshot(source)
  const run = inputRunner(manager, command.mode === 'immediate')

  return run(
    () => (command.hasEligible() ? command : undefined),
    (ready) => (ready.hasEligible() ? ready.execute(getSnapshot()) : undefined),
    eventName
  )
}

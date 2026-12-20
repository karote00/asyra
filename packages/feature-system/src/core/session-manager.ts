import type {
  ActiveSession,
  SessionHandler,
  SessionParticipant,
  SessionState
} from '../types/feature.js'
import {
  SessionCancelPolicies,
  type SessionCancelOutcome,
  type SessionCancelPolicy,
  measureBrowserDragAsyncPhase,
  type SystemContextSnapshot,
  type SystemContextSnapshotWithDetail,
  type TransactionFailure
} from '@asyra/utils'
import {
  endTransaction,
  startTransaction,
  runWithTransactionOwner,
  type TransactionOwner
} from '@asyra/reactive-events'
import { interactionQueue, type InteractionQueue } from './interaction-queue.js'

const DEFAULT_HANDLER_TIMEOUT_MS = 5000

export class FeatureHandlerTimeoutError extends Error {
  readonly label: string

  readonly timeoutMs: number

  constructor(label: string, timeoutMs: number) {
    super(`Session handler timeout: ${label}`)
    this.name = 'FeatureHandlerTimeoutError'
    this.label = label
    this.timeoutMs = timeoutMs
  }
}

interface CleanupResult {
  outcome: SessionCancelOutcome
  failure: CapturedFailure
}

interface CapturedFailure {
  failed: boolean
  error: unknown
}

export class SessionRuntime {
  active?: SessionManager

  // Drain the actual handler even after its timeout race settles.
  readonly pendingHandlers = new Map<
    Promise<unknown>,
    AbortController | undefined
  >()

  constructor(
    readonly queue: InteractionQueue,
    readonly owner?: () => TransactionOwner
  ) {}

  run<T>(operation: () => T): T {
    return this.owner
      ? runWithTransactionOwner(this.owner(), operation)
      : operation()
  }
}

export const sharedSessions = new SessionRuntime(interactionQueue)

export class SessionManager {
  private readonly enqueue

  private readonly runImmediately

  constructor(private readonly runtime = sharedSessions) {
    this.enqueue = runtime.queue.createRunner()
    this.runImmediately = runtime.queue.createImmediateRunner()
  }

  private endTransaction(options?: Parameters<typeof endTransaction>[0]) {
    this.runtime.run(() => endTransaction(options))
  }

  private activeSessions = new Map<string, ActiveSession>()

  private sessionHandlers = new Map<string, SessionParticipant[]>()

  private startingFeatureCounts = new Map<string, number>()

  private handlerTimeoutMs = DEFAULT_HANDLER_TIMEOUT_MS

  private withDetail(
    snapshot: SystemContextSnapshot,
    detail: Record<string, unknown>,
    signal?: AbortSignal
  ): SystemContextSnapshot {
    const existingDetail =
      (snapshot as SystemContextSnapshotWithDetail).detail ?? {}

    return {
      ...snapshot,
      detail: {
        ...existingDetail,
        ...detail,
        ...(signal ? { signal } : {})
      }
    } as SystemContextSnapshot
  }

  private async runWithTimeout<T>(
    handler: (() => T | Promise<T>) | undefined,
    label: string,
    abortController?: AbortController
  ): Promise<T | undefined> {
    if (!handler) {
      return
    }

    const invocation = Promise.resolve().then(handler)

    this.runtime.pendingHandlers.set(invocation, abortController)
    void invocation.then(
      () => this.runtime.pendingHandlers.delete(invocation),
      () => this.runtime.pendingHandlers.delete(invocation)
    )
    let timeoutId: ReturnType<typeof setTimeout> | undefined

    try {
      return (await Promise.race([
        invocation,
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            abortController?.abort()
            reject(new FeatureHandlerTimeoutError(label, this.handlerTimeoutMs))
          }, this.handlerTimeoutMs)
        })
      ])) as T
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId)
      }
    }
  }

  private toTransactionFailure(error: unknown): TransactionFailure {
    return {
      kind:
        error instanceof FeatureHandlerTimeoutError
          ? 'handler-timeout'
          : 'handler-error',
      message: error instanceof Error ? error.message : undefined,
      cause: error
    }
  }

  private async cleanupParticipants(
    participants: readonly SessionParticipant[],
    states: ReadonlyMap<string, SessionState>,
    snapshot: SystemContextSnapshot,
    abortController?: AbortController,
    forcedRollback = false
  ): Promise<CleanupResult> {
    let outcome: SessionCancelOutcome = SessionCancelPolicies.COMMIT_CURRENT
    let failed = false
    let firstError: unknown

    for (const participant of participants) {
      const state = states.get(participant.featureName)

      if (state === undefined) {
        continue
      }

      try {
        const shouldFinalizeCurrent =
          !forcedRollback &&
          participant.cancelPolicy === SessionCancelPolicies.COMMIT_CURRENT
        let requestedOutcome: SessionCancelOutcome | undefined

        if (shouldFinalizeCurrent) {
          await this.runWithTimeout(
            () => participant.handler.onEnd?.(snapshot, state),
            `${participant.featureName}.onEnd(interrupted)`,
            abortController
          )
        } else if (participant.handler.onCancel) {
          requestedOutcome = await this.runWithTimeout(
            () => participant.handler.onCancel?.(snapshot, state),
            `${participant.featureName}.onCancel`,
            abortController
          )
        } else {
          await this.runWithTimeout(
            () => participant.handler.onEnd?.(snapshot, state),
            `${participant.featureName}.onEnd(cancel-fallback)`,
            abortController
          )
        }

        let participantOutcome: SessionCancelOutcome

        if (
          participant.cancelPolicy === SessionCancelPolicies.FEATURE_DEFINED
        ) {
          if (
            requestedOutcome !== SessionCancelPolicies.ROLLBACK &&
            requestedOutcome !== SessionCancelPolicies.COMMIT_CURRENT
          ) {
            throw new Error(
              `Feature ${participant.featureName} onCancel must return rollback or commit-current`
            )
          }

          participantOutcome = requestedOutcome
        } else {
          participantOutcome = participant.cancelPolicy
        }

        if (participantOutcome === SessionCancelPolicies.ROLLBACK) {
          outcome = SessionCancelPolicies.ROLLBACK
        }
      } catch (error) {
        if (!failed) {
          failed = true
          firstError = error
        }

        outcome = SessionCancelPolicies.ROLLBACK
      }
    }

    return {
      outcome,
      failure: { failed, error: firstError }
    }
  }

  private async cancelSession(
    sessionName: string,
    snapshot: SystemContextSnapshotWithDetail,
    forcedFailure?: CapturedFailure,
    forcedRollback = false
  ): Promise<CapturedFailure> {
    const session = this.activeSessions.get(sessionName)

    if (!session) {
      return forcedFailure ?? { failed: false, error: undefined }
    }

    session.abortController?.abort()
    const currentDetail = snapshot.detail ?? {}
    const cleanupSnapshot = this.withDetail(
      snapshot,
      {
        cancelled: true,
        cancelledBy: currentDetail.cancelledBy ?? sessionName
      },
      session.abortController?.signal
    )
    const cleanup = await this.cleanupParticipants(
      session.participants,
      session.states,
      cleanupSnapshot,
      session.abortController,
      forcedRollback || forcedFailure?.failed === true
    )

    this.activeSessions.delete(sessionName)
    this.releaseRuntimeOwnershipIfIdle()

    const failure = forcedFailure?.failed ? forcedFailure : cleanup.failure
    const shouldRollback =
      forcedRollback ||
      failure.failed ||
      cleanup.outcome === SessionCancelPolicies.ROLLBACK

    this.endTransaction(
      shouldRollback
        ? {
            outcome: 'rollback',
            failure: failure.failed
              ? this.toTransactionFailure(failure.error)
              : { kind: 'cancelled' }
          }
        : { outcome: 'commit' }
    )

    return failure
  }

  /**
   * Registers either the legacy handler-only form or an explicit cancel policy.
   */
  registerSession(
    sessionName: string,
    featureName: string,
    priority: number,
    exclusive: boolean,
    handler: SessionHandler
  ): void
  registerSession(
    sessionName: string,
    featureName: string,
    priority: number,
    exclusive: boolean,
    cancelPolicy: SessionCancelPolicy,
    handler: SessionHandler
  ): void
  registerSession(
    sessionName: string,
    featureName: string,
    priority: number,
    exclusive: boolean,
    cancelPolicyOrHandler: SessionCancelPolicy | SessionHandler,
    explicitHandler?: SessionHandler
  ): void {
    const cancelPolicy =
      typeof cancelPolicyOrHandler === 'string'
        ? cancelPolicyOrHandler
        : SessionCancelPolicies.COMMIT_CURRENT
    const handler =
      typeof cancelPolicyOrHandler === 'string'
        ? explicitHandler
        : cancelPolicyOrHandler

    if (!handler) {
      throw new Error(`Feature ${featureName} must provide a session handler`)
    }

    if (
      cancelPolicy === SessionCancelPolicies.FEATURE_DEFINED &&
      !handler.onCancel
    ) {
      throw new Error(
        `Feature ${featureName} uses feature-defined cancelPolicy without onCancel`
      )
    }

    const participant: SessionParticipant = {
      featureName,
      priority,
      exclusive,
      cancelPolicy,
      handler,
      state: null
    }

    const handlers = this.sessionHandlers.get(sessionName) ?? []

    handlers.push(participant)
    handlers.sort((left, right) => right.priority - left.priority)
    this.sessionHandlers.set(sessionName, handlers)
  }

  handleStart(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<boolean> {
    return this.enqueue(async () => {
      if (!this.sessionHandlers.has(sessionName)) {
        return false
      }

      await this.cancelRuntimeActiveSessionsNow(
        this.withDetail(snapshot, {
          cancelled: true,
          cancelledBy: `${sessionName}.start`
        }) as SystemContextSnapshotWithDetail
      )

      return this.handleStartNow(sessionName, snapshot)
    })
  }

  handleSessionInput(
    sessionName: string,
    phase: 'start' | 'update' | 'end',
    getSnapshot: () => SystemContextSnapshotWithDetail,
    cancelledBy: string,
    contact?: AbortSignal
  ): Promise<boolean | undefined> {
    return this.enqueue(async () => {
      const snapshot = getSnapshot()

      if (phase === 'start') {
        await this.cancelRuntimeActiveSessionsNow({
          ...snapshot,
          detail: {
            ...snapshot.detail,
            cancelled: true,
            cancelledBy
          }
        })

        const started = await this.handleStartNow(sessionName, snapshot)

        if (started && contact) {
          this.watchContact(sessionName, contact, getSnapshot)
        }

        return started
      }

      if (phase === 'update') {
        await this.handleUpdateNow(sessionName, snapshot)

        return
      }

      await this.handleEndNow(sessionName, snapshot)

      return
    })
  }

  private watchContact(
    sessionName: string,
    contact: AbortSignal,
    getSnapshot: () => SystemContextSnapshotWithDetail
  ) {
    const session = this.activeSessions.get(sessionName)

    if (!session) {
      return
    }

    const cancel = () => {
      void this.enqueue(async () => {
        // A queued abort cannot retire a replacement with the same name.
        if (this.activeSessions.get(sessionName) !== session) {
          return
        }

        // A commit-current handler must not interpret the initial press as a final move.
        const failure = await this.cancelSession(sessionName, {
          ...getSnapshot(),
          detail: { cancelledBy: 'pointercancel' }
        })

        if (failure.failed) {
          throw failure.error
        }
      }).catch(console.error)
    }

    if (contact.aborted) {
      cancel()
    } else {
      contact.addEventListener('abort', cancel, {
        once: true,
        signal: session.abortController?.signal
      })
    }
  }

  handleUpdate(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    return this.enqueue(() => this.handleUpdateNow(sessionName, snapshot))
  }

  handleEnd(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    return this.enqueue(() => this.handleEndNow(sessionName, snapshot))
  }

  cancelActiveSessions(
    snapshot: SystemContextSnapshotWithDetail
  ): Promise<void> {
    return this.enqueue(() => this.cancelRuntimeActiveSessionsNow(snapshot))
  }

  /** Settle only the running handler, then reuse the ordinary session finalizer. */
  runImmediatelyAfterCancellingActiveSessions<T>(
    getSnapshot: () => SystemContextSnapshotWithDetail,
    operation: (snapshot: SystemContextSnapshotWithDetail) => T | Promise<T>,
    cancelledBy: string
  ): Promise<T | undefined> {
    return this.runImmediately((assertOpen) => {
      const snapshot = getSnapshot()

      if (!this.runtime.active) {
        return operation(snapshot)
      }

      return this.cancelRuntimeActiveSessionsNow({
        ...snapshot,
        detail: { ...snapshot.detail, cancelled: true, cancelledBy }
      }).then(() => {
        assertOpen()

        return operation(snapshot)
      })
    })
  }

  runAfterCancellingActiveSessions<T>(
    getSnapshot: () => SystemContextSnapshotWithDetail,
    operation: (snapshot: SystemContextSnapshotWithDetail) => T | Promise<T>,
    cancelledBy: string
  ): Promise<T> {
    return this.enqueue(async () => {
      const snapshot = getSnapshot()

      await this.cancelRuntimeActiveSessionsNow({
        ...snapshot,
        detail: {
          ...snapshot.detail,
          cancelled: true,
          cancelledBy
        }
      })

      return operation(snapshot)
    })
  }

  private async handleStartNow(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<boolean> {
    const handlers = this.sessionHandlers.get(sessionName)

    if (!handlers || handlers.length === 0) {
      return false
    }

    this.runtime.run(startTransaction)
    const abortController = new AbortController()
    const snapshotWithSignal = this.withDetail(
      snapshot,
      { sessionName },
      abortController.signal
    )
    const participants: SessionParticipant[] = []
    const states = new Map<string, SessionState>()
    let exclusiveFound = false

    for (const participant of handlers) {
      if (exclusiveFound) {
        break
      }

      if (!this.sessionHandlers.get(sessionName)?.includes(participant)) {
        continue
      }

      this.markFeatureStarting(participant.featureName)
      try {
        const state = await this.runWithTimeout(
          () => participant.handler.onStart?.(snapshotWithSignal),
          `${participant.featureName}.onStart`,
          abortController
        )

        if (state === null || state === undefined) {
          continue
        }

        participants.push({ ...participant, state })
        states.set(participant.featureName, state)
        if (participant.exclusive) {
          exclusiveFound = true
        }
      } catch (error) {
        abortController.abort()
        await this.cleanupParticipants(
          participants,
          states,
          this.withDetail(
            snapshotWithSignal,
            {
              cancelled: true,
              cancelledBy: `${participant.featureName}.onStart`
            },
            abortController.signal
          ),
          abortController,
          true
        )
        this.endTransaction({
          outcome: 'rollback',
          failure: this.toTransactionFailure(error)
        })
        throw error
      } finally {
        this.markFeatureStartComplete(participant.featureName)
      }
    }

    if (participants.length === 0) {
      this.endTransaction()

      return false
    }

    this.activeSessions.set(sessionName, {
      name: sessionName,
      participants,
      startTime: Date.now(),
      states,
      abortController
    })
    this.runtime.active = this

    return true
  }

  private async handleUpdateNow(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    const session = this.activeSessions.get(sessionName)

    if (!session) {
      return
    }

    const snapshotWithSignal = this.withDetail(
      snapshot,
      { sessionName },
      session.abortController?.signal
    )

    for (const participant of session.participants) {
      const state = session.states.get(participant.featureName)

      if (state === undefined) {
        continue
      }

      try {
        await measureBrowserDragAsyncPhase(
          `feature-session:${participant.featureName}.onUpdate`,
          () =>
            this.runWithTimeout(
              () => participant.handler.onUpdate?.(snapshotWithSignal, state),
              `${participant.featureName}.onUpdate`,
              session.abortController
            )
        )
      } catch (error) {
        await this.cancelSession(
          sessionName,
          this.withDetail(snapshotWithSignal, {
            cancelled: true,
            cancelledBy: `${participant.featureName}.onUpdate`
          }) as SystemContextSnapshotWithDetail,
          { failed: true, error }
        )
        throw error
      }
    }
  }

  private async handleEndNow(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    const session = this.activeSessions.get(sessionName)

    if (!session) {
      return
    }

    const snapshotWithSignal = this.withDetail(
      snapshot,
      { sessionName },
      session.abortController?.signal
    )
    let failed = false
    let firstError: unknown

    for (const participant of session.participants) {
      const state = session.states.get(participant.featureName)

      if (state === undefined) {
        continue
      }

      try {
        await this.runWithTimeout(
          () => participant.handler.onEnd?.(snapshotWithSignal, state),
          `${participant.featureName}.onEnd`,
          session.abortController
        )
      } catch (error) {
        if (!failed) {
          failed = true
          firstError = error
        }
      }
    }

    this.activeSessions.delete(sessionName)
    this.releaseRuntimeOwnershipIfIdle()
    if (failed) {
      session.abortController?.abort()
    }

    this.endTransaction(
      failed
        ? {
            outcome: 'rollback',
            failure: this.toTransactionFailure(firstError)
          }
        : { outcome: 'commit' }
    )
    if (failed) {
      throw firstError
    }
  }

  private async cancelActiveSessionsNow(
    snapshot: SystemContextSnapshotWithDetail
  ): Promise<void> {
    let failed = false
    let firstError: unknown

    for (const sessionName of [...this.activeSessions.keys()]) {
      const failure = await this.cancelSession(sessionName, snapshot)

      if (failure.failed && !failed) {
        failed = true
        firstError = failure.error
      }
    }

    if (failed) {
      throw firstError
    }
  }

  private async cancelRuntimeActiveSessionsNow(
    snapshot: SystemContextSnapshotWithDetail
  ): Promise<void> {
    const manager = this.runtime.active

    if (!manager) {
      return
    }

    await manager.cancelActiveSessionsNow(snapshot)
  }

  private releaseRuntimeOwnershipIfIdle(): void {
    if (this.runtime.active === this && this.activeSessions.size === 0) {
      this.runtime.active = undefined
    }
  }

  /** Lifecycle owner only: admission must close before this synchronous abort. */
  abortRuntime(): void {
    for (const controller of this.runtime.pendingHandlers.values()) {
      controller?.abort()
    }

    for (const session of this.runtime.active?.activeSessions.values() ?? []) {
      session.abortController?.abort()
    }
  }

  /** Called after the queue drains; never admits another interaction. */
  async disposeRuntime(
    getSnapshot: () => SystemContextSnapshot
  ): Promise<void> {
    try {
      const manager = this.runtime.active

      if (manager) {
        const snapshot = getSnapshot()
        let failed = false
        let firstError: unknown

        for (const sessionName of [...manager.activeSessions.keys()]) {
          const result = await manager.cancelSession(
            sessionName,
            {
              ...snapshot,
              detail: { cancelled: true, cancelledBy: 'runtime-disposal' }
            },
            undefined,
            true
          )

          if (result.failed && !failed) {
            failed = true
            firstError = result.error
          }
        }

        if (failed) {
          throw firstError
        }
      }
    } finally {
      // Cleanup itself can time out. Do not signal quiescence until its actual
      // promises settle, even when the reset will ultimately report failure.
      await Promise.allSettled([...this.runtime.pendingHandlers.keys()])
    }
  }

  getActiveSession(sessionName: string): ActiveSession | undefined {
    return this.activeSessions.get(sessionName)
  }

  getRegisteredSessionNames(): string[] {
    return Array.from(this.sessionHandlers.keys())
  }

  hasSessionHandlers(sessionName: string): boolean {
    return (this.sessionHandlers.get(sessionName)?.length ?? 0) > 0
  }

  isFeatureActive(featureName: string): boolean {
    if ((this.startingFeatureCounts.get(featureName) ?? 0) > 0) {
      return true
    }

    for (const session of this.activeSessions.values()) {
      if (
        session.participants.some(
          (participant) => participant.featureName === featureName
        )
      ) {
        return true
      }
    }

    return false
  }

  private markFeatureStarting(featureName: string): void {
    this.startingFeatureCounts.set(
      featureName,
      (this.startingFeatureCounts.get(featureName) ?? 0) + 1
    )
  }

  private markFeatureStartComplete(featureName: string): void {
    const count = this.startingFeatureCounts.get(featureName) ?? 0

    if (count <= 1) {
      this.startingFeatureCounts.delete(featureName)

      return
    }

    this.startingFeatureCounts.set(featureName, count - 1)
  }

  unregisterFeature(featureName: string): string[] {
    const affectedSessions: string[] = []

    for (const [sessionName, handlers] of this.sessionHandlers) {
      const nextHandlers = handlers.filter(
        (participant) => participant.featureName !== featureName
      )

      if (nextHandlers.length === handlers.length) {
        continue
      }

      affectedSessions.push(sessionName)
      if (nextHandlers.length === 0) {
        this.sessionHandlers.delete(sessionName)
      } else {
        this.sessionHandlers.set(sessionName, nextHandlers)
      }
    }

    return affectedSessions
  }

  getAllActiveSessions(): Map<string, ActiveSession> {
    return new Map(this.activeSessions)
  }

  clearAll(): void {
    this.activeSessions.clear()
    this.startingFeatureCounts.clear()
    this.releaseRuntimeOwnershipIfIdle()
  }

  unregisterSession(sessionName: string, featureName: string): boolean {
    const handlers = this.sessionHandlers.get(sessionName)

    if (!handlers) {
      return false
    }

    const index = handlers.findIndex(
      (handler) => handler.featureName === featureName
    )

    if (index === -1) {
      return false
    }

    handlers.splice(index, 1)
    if (handlers.length === 0) {
      this.sessionHandlers.delete(sessionName)
    }

    return true
  }
}

import {
  preparePhaseSnapshot,
  prepareSnapshot,
  type SnapshotSource,
  withLastInput
} from './input-snapshot.js'
import {
  inputRunner,
  runInputCommand,
  SessionInputs,
  type StartCandidates
} from './session-inputs.js'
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

interface RunningSession extends ActiveSession {
  lastInput: SystemContextSnapshotWithDetail
  releaseInput?: () => void
}

export interface PendingStart {
  session?: RunningSession | null
  onDecline?: (() => void)[]
}

interface Cancellation {
  detail: Record<string, unknown>
  context?: SystemContextSnapshot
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

  // A command can suspend start before a session owns the shared signal.
  starting?: AbortController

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

  constructor(
    private readonly runtime = sharedSessions,
    private readonly sessionHandlers = new SessionInputs()
  ) {
    this.enqueue = runtime.queue.createRunner()
    this.runImmediately = runtime.queue.createImmediateRunner()
  }

  private endTransaction(options?: Parameters<typeof endTransaction>[0]) {
    this.runtime.run(() => endTransaction(options))
  }

  private activeSessions = new Map<string, RunningSession>()

  private get starts() {
    return this.sessionHandlers.starts
  }

  private readonly startingFeatures = new Set<string>()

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
    cancellation: Cancellation,
    forcedFailure?: CapturedFailure,
    forcedRollback = false
  ): Promise<CapturedFailure> {
    const session = this.activeSessions.get(sessionName)

    if (!session) {
      return forcedFailure ?? { failed: false, error: undefined }
    }

    session.abortController?.abort()
    const { context, detail } = cancellation
    const cleanupSnapshot = this.withDetail(
      context ? withLastInput(context, session.lastInput) : session.lastInput,
      {
        ...detail,
        cancelled: true,
        cancelledBy: detail.cancelledBy ?? sessionName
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

    this.retireSession(sessionName)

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

    if (
      this.sessionHandlers
        .get(sessionName)
        ?.some((entry) => entry.featureName === featureName)
    ) {
      throw new Error(
        `Feature "${featureName}" is already registered for session "${sessionName}"`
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

    this.sessionHandlers.add(sessionName, participant)
  }

  handleStart(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<boolean> {
    return this.enqueueStart(sessionName, () => snapshot)
  }

  private enqueueStart(
    sessionName: string,
    source: SnapshotSource,
    eventName?: string,
    assertBound?: () => void
  ): Promise<boolean> {
    const candidates = this.sessionHandlers.start(sessionName, eventName)

    if (!candidates.hasEligible()) {
      // A fresh press ends the previous claim even when every start is
      // disabled. Never displace a start that is still being admitted.
      if (this.starts.get(sessionName) === 'retired') {
        this.starts.delete(sessionName)
      }

      // A retired manager has no bindings. Its runner must still reject stale calls.
      return eventName || this.hasSessionHandlers(sessionName)
        ? Promise.resolve(false)
        : this.enqueue(() => false)
    }

    // Ignored overlapping inputs cannot replace the original press.
    if (candidates.immediate && this.runtime.queue.immediateActive) {
      return Promise.resolve(false)
    }

    let getSnapshot: ReturnType<typeof prepareSnapshot>

    try {
      getSnapshot = prepareSnapshot(source)
    } catch (error) {
      // A failed sample owns its tail, but cannot replace a live or pending press.
      if (
        !this.activeSessions.has(sessionName) &&
        !this.starts.has(sessionName)
      ) {
        this.starts.set(sessionName, 'retired')
      }

      throw error
    }

    const pending: PendingStart = {}
    const onCancel = typeof source === 'function' ? undefined : source.onCancel
    const releaseInput = onCancel?.((reason) =>
      this.enqueueCancellation(sessionName, pending, reason)
    )

    this.starts.set(sessionName, pending)

    const run = inputRunner(this, candidates.immediate)
    const result = run(
      () => {
        assertBound?.()

        return candidates.hasEligible() ? candidates : undefined
      },
      async (ready) => {
        if (!ready.hasEligible()) {
          return false
        }

        const started = await this.handleStartNow(
          sessionName,
          getSnapshot(),
          ready,
          eventName
        )

        pending.session = started ? this.activeSessions.get(sessionName) : null
        if (pending.session && releaseInput) {
          pending.session.releaseInput = releaseInput
        }

        return started
      },
      eventName ?? `${sessionName}.start`
    )

    // Closing the queue can reject a start before the operation runs.
    return result
      .finally(() => {
        if (this.starts.get(sessionName) === pending) {
          if (
            pending.session === undefined &&
            !this.activeSessions.has(sessionName)
          ) {
            this.starts.set(sessionName, 'retired')
          } else {
            this.starts.delete(sessionName)
          }
        }

        if (!pending.session) {
          releaseInput?.()
        }

        if (pending.session === null) {
          pending.onDecline?.forEach((dispatch) => dispatch())
        }

        pending.onDecline = undefined
      })
      .then((started) => started ?? false)
  }

  // A press can end before its queued start resolves. Follow that exact start
  // through the queue, even if another interaction has since reused its name.
  private enqueueCancellation(
    sessionName: string,
    start: PendingStart,
    cancelledBy: string
  ) {
    return this.enqueue(async () => {
      if (
        !start.session ||
        this.activeSessions.get(sessionName) !== start.session
      ) {
        return
      }

      const result = await this.cancelSession(sessionName, {
        detail: { cancelledBy }
      })

      if (result.failed) {
        throw result.error
      }
    })
  }

  handleSessionInput(
    sessionName: string,
    phase: 'start' | 'update' | 'end',
    source: SnapshotSource,
    eventName: string,
    assertBound?: () => void
  ): Promise<boolean | undefined> {
    if (phase === 'start') {
      return this.enqueueStart(sessionName, source, eventName, assertBound)
    }

    return this.enqueuePhase(sessionName, phase, source, eventName)
  }

  private enqueuePhase(
    sessionName: string,
    phase: 'update' | 'end',
    source: SnapshotSource,
    eventName?: string
  ) {
    const pending = this.starts.get(sessionName)
    const active = pending ? undefined : this.activeSessions.get(sessionName)

    if (pending === 'retired') {
      return Promise.resolve(undefined)
    }

    // A declined start may leave the phase available to an independent command.
    // An admitted session uses its own participants without a registry read.
    const command =
      !active && eventName ? this.sessionHandlers.command(eventName) : undefined

    if (!active && !pending && eventName) {
      return runInputCommand(this, eventName, source, command)
    }

    const getSnapshot = preparePhaseSnapshot(source)

    // Reserve the phase's position in case its session accepts the start.
    const queued = this.enqueue(async () => {
      const session = pending ? pending.session : active

      if (session && this.activeSessions.get(sessionName) === session) {
        let snapshot: SystemContextSnapshot

        try {
          snapshot = getSnapshot()
        } catch (error) {
          await this.cancelSession(
            sessionName,
            { detail: { cancelledBy: eventName ?? `${sessionName}.${phase}` } },
            { failed: true, error }
          )
          throw error
        }

        if (phase === 'update') {
          await this.handleUpdateNow(session, snapshot)
        } else {
          await this.handleEndNow(session, snapshot)
        }
      } else if (
        session === null &&
        eventName &&
        command?.mode === 'queued' &&
        command.hasEligible()
      ) {
        await this.cancelForInput(eventName)

        return command.hasEligible()
          ? command.execute(getSnapshot())
          : undefined
      }

      return undefined
    })

    if (
      !pending ||
      !eventName ||
      command?.mode !== 'immediate' ||
      !command.hasEligible()
    ) {
      return queued
    }

    // A declined start releases the command before the next ordinary input.
    // Adopt its result immediately, without waiting on the reserved queue slot.
    return new Promise<boolean | undefined>((resolve, reject) => {
      pending.onDecline ??= []
      pending.onDecline.push(() => {
        resolve(runInputCommand(this, eventName, getSnapshot, command))
      })
      queued.then(resolve, reject)
    })
  }

  async handleUpdate(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    await this.enqueuePhase(sessionName, 'update', () => snapshot)
  }

  async handleEnd(
    sessionName: string,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    await this.enqueuePhase(sessionName, 'end', () => snapshot)
  }

  cancelActiveSessions(
    snapshot: SystemContextSnapshotWithDetail
  ): Promise<void> {
    return this.enqueue(() =>
      this.cancelRuntimeActiveSessionsNow({
        context: snapshot,
        detail: snapshot.detail ?? {}
      })
    )
  }

  /** Admission must precede cancellation. Only the admitted operation
   * resolves the live context, after the previous session has settled. */
  runImmediatelyAfterCancellingActiveSessions<
    T,
    Input = SystemContextSnapshotWithDetail
  >(
    admit: () => Input | undefined,
    operation: (input: Input) => T | Promise<T>,
    cancelledBy: string
  ): Promise<T | undefined> {
    return this.runImmediately((assertOpen) => {
      const input = admit()

      if (input === undefined) {
        return
      }

      if (!this.runtime.active) {
        return operation(input)
      }

      return this.cancelForInput(cancelledBy).then(() => {
        assertOpen()

        return operation(input)
      })
    })
  }

  runAfterCancellingActiveSessions<T, Input = SystemContextSnapshotWithDetail>(
    admit: () => Input,
    operation: (input: Input) => T | Promise<T>,
    cancelledBy: string
  ): Promise<T>
  runAfterCancellingActiveSessions<T, Input = SystemContextSnapshotWithDetail>(
    admit: () => Input | undefined,
    operation: (input: Input) => T | Promise<T>,
    cancelledBy: string
  ): Promise<T | undefined>
  runAfterCancellingActiveSessions<T, Input = SystemContextSnapshotWithDetail>(
    admit: () => Input | undefined,
    operation: (input: Input) => T | Promise<T>,
    cancelledBy: string
  ): Promise<T | undefined> {
    return this.enqueue(async () => {
      const input = admit()

      if (input === undefined) {
        return
      }

      await this.cancelForInput(cancelledBy)

      return operation(input)
    })
  }

  private cancelForInput(cancelledBy: string) {
    return this.cancelRuntimeActiveSessionsNow({ detail: { cancelledBy } })
  }

  private async handleStartNow(
    sessionName: string,
    snapshot: SystemContextSnapshot,
    candidates: StartCandidates,
    eventName?: string
  ): Promise<boolean> {
    this.runtime.run(startTransaction)
    const abortController = new AbortController()

    this.runtime.starting = abortController
    const snapshotWithSignal = this.withDetail(
      snapshot,
      { sessionName },
      abortController.signal
    )
    const participants: SessionParticipant[] = []
    const states = new Map<string, SessionState>()
    let cancelledBy = eventName

    try {
      await candidates.dispatch(snapshotWithSignal, async (participant) => {
        const { featureName } = participant

        const label = `${featureName}.onStart`

        this.startingFeatures.add(featureName)
        cancelledBy = label
        const state = await this.runWithTimeout(
          () => participant.handler.onStart?.(snapshotWithSignal),
          label,
          abortController
        )

        cancelledBy = eventName
        if (state === null || state === undefined) {
          if (!states.has(featureName)) {
            this.startingFeatures.delete(featureName)
          }

          return false
        }

        const active = { ...participant, state }

        participants.push(active)
        states.set(featureName, state)

        return true
      })
    } catch (error) {
      abortController.abort()
      await this.cleanupParticipants(
        participants,
        states,
        this.withDetail(
          snapshotWithSignal,
          { cancelled: true, cancelledBy },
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
      // The interaction queue serializes starts. Protect all admissions until it settles.
      this.startingFeatures.clear()
      this.runtime.starting = undefined
    }

    if (participants.length === 0) {
      this.endTransaction()

      return false
    }

    this.activeSessions.set(sessionName, {
      name: sessionName,
      lastInput: snapshotWithSignal,
      participants,
      startTime: Date.now(),
      states,
      abortController
    })
    this.runtime.active = this

    return true
  }

  private async handleUpdateNow(
    session: RunningSession,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    const sessionName = session.name
    const input = this.withDetail(
      snapshot,
      { sessionName },
      session.abortController?.signal
    )

    for (const participant of session.participants) {
      const state = session.states.get(participant.featureName)

      if (state === undefined) {
        continue
      }

      const label = `${participant.featureName}.onUpdate`

      try {
        await measureBrowserDragAsyncPhase(`feature-session:${label}`, () =>
          this.runWithTimeout(
            () => participant.handler.onUpdate?.(input, state),
            label,
            session.abortController
          )
        )
      } catch (error) {
        await this.cancelSession(
          sessionName,
          { detail: { cancelledBy: label } },
          { failed: true, error }
        )
        throw error
      }
    }

    session.lastInput = input
  }

  private async handleEndNow(
    session: RunningSession,
    snapshot: SystemContextSnapshot
  ): Promise<void> {
    const sessionName = session.name
    const input = this.withDetail(
      snapshot,
      { sessionName },
      session.abortController?.signal
    )
    let failure: CapturedFailure | undefined

    for (const participant of session.participants) {
      const state = session.states.get(participant.featureName)

      if (state === undefined) {
        continue
      }

      try {
        await this.runWithTimeout(
          () => participant.handler.onEnd?.(input, state),
          `${participant.featureName}.onEnd`,
          session.abortController
        )
      } catch (error) {
        // Every admitted participant gets its finalizer even if an earlier one failed.
        failure ??= { failed: true, error }
      }
    }

    this.retireSession(sessionName)
    if (failure) {
      session.abortController?.abort()
      this.endTransaction({
        outcome: 'rollback',
        failure: this.toTransactionFailure(failure.error)
      })
      throw failure.error
    }

    this.endTransaction({ outcome: 'commit' })
  }

  private async cancelActiveSessionsNow(
    cancellation: Cancellation
  ): Promise<void> {
    let failed = false
    let firstError: unknown

    for (const sessionName of [...this.activeSessions.keys()]) {
      const failure = await this.cancelSession(sessionName, cancellation)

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
    cancellation: Cancellation
  ): Promise<void> {
    const manager = this.runtime.active

    if (!manager) {
      return
    }

    await manager.cancelActiveSessionsNow(cancellation)
  }

  private retireSession(sessionName: string) {
    this.activeSessions.get(sessionName)?.releaseInput?.()
    this.activeSessions.delete(sessionName)
    if (!this.starts.has(sessionName)) {
      this.starts.set(sessionName, 'retired')
    }

    this.releaseRuntimeOwnershipIfIdle()
  }

  private releaseRuntimeOwnershipIfIdle(): void {
    if (this.runtime.active === this && this.activeSessions.size === 0) {
      this.runtime.active = undefined
    }
  }

  /** Lifecycle owner only: admission must close before this synchronous abort. */
  abortRuntime(): void {
    this.runtime.starting?.abort()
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
        let snapshot: SystemContextSnapshot | undefined
        let failure: CapturedFailure | undefined

        try {
          snapshot = getSnapshot()
        } catch (error) {
          // Cleanup can still roll back using each session's last input.
          failure = { failed: true, error }
        }

        for (const sessionName of [...manager.activeSessions.keys()]) {
          const result = await manager.cancelSession(
            sessionName,
            {
              context: snapshot,
              detail: { cancelledBy: 'runtime-disposal' }
            },
            failure,
            true
          )

          if (result.failed) {
            failure ??= result
          }
        }

        if (failure) {
          throw failure.error
        }
      }
    } finally {
      // Cleanup itself can time out. Do not signal quiescence until its actual
      // promises settle, even when the reset will ultimately report failure.
      await Promise.allSettled([...this.runtime.pendingHandlers.keys()])
      this.starts.clear()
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
    if (this.startingFeatures.has(featureName)) {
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

  unregisterFeature(featureName: string): string[] {
    const removed = this.sessionHandlers.unregisterFeature(featureName)

    for (const name of removed) {
      this.releaseUnusedStart(name)
    }

    return removed
  }

  getAllActiveSessions(): Map<string, ActiveSession> {
    return new Map(this.activeSessions)
  }

  clearAll(): void {
    for (const session of this.activeSessions.values()) {
      session.releaseInput?.()
    }

    this.activeSessions.clear()
    this.startingFeatures.clear()
    this.starts.clear()
    this.releaseRuntimeOwnershipIfIdle()
  }

  unregisterSession(sessionName: string, featureName: string): boolean {
    const removed = this.sessionHandlers.remove(sessionName, featureName, true)

    if (removed) {
      this.releaseUnusedStart(sessionName)
    }

    return removed
  }

  private releaseUnusedStart(sessionName: string) {
    // Queued phases retain their own reference to the original start.
    if (
      !this.hasSessionHandlers(sessionName) &&
      !this.sessionHandlers.hasStream(sessionName)
    ) {
      this.starts.delete(sessionName)
    }
  }
}

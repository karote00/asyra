import {
  runConfirmedActions,
  type AiActionBatchRunner
} from './batch-runner.js'
import { detachAiJsonValue } from './json-value.js'
import { AiToolContractError } from './tool-contract.js'
import { isExecutionActivity } from './provider.js'
import { createAiExecutionProfiler } from './profiler/recorder.js'
import type { ExecutionRecordSink } from './profiler/records.js'
import {
  AiActionRegistryError,
  createAiActionRegistry
} from './action-registry.js'
import {
  AiAuditError,
  createAiRuntimeAudit,
  type AiRuntimeAudit
} from './audit.js'
import {
  AiActionBatchResolutionError,
  AiActionBatchContractError,
  resolveAiActionBatchWithRegistry,
  type AiActionBatchResolutionErrorCode,
  type ResolvedAiAction,
  type ResolvedAiActionBatch
} from './action-batch.js'
import {
  AiRetryPolicyError,
  MAX_AI_PROVIDER_ATTEMPTS,
  shouldRetryAiProviderFailure,
  toAiProviderRequestFailure,
  type AiProviderRequestFailure,
  type AiRetryPolicy
} from './provider-retry.js'
import type {
  AiActionBatch,
  AiProvider,
  ExecutionActivity
} from './provider.js'
import {
  AI_REDACTED_VALUE,
  redactAiValue,
  type AiRedactionOptions
} from './redaction.js'
import type {
  AiActionDefinition,
  AiActionRegistry,
  AiActionRegistryErrorCode,
  AiJsonValue,
  AiExecutionContext,
  AiMutationExecutor
} from './types.js'

export interface AiContextProvider {
  getContext(input: { intent: string; signal: AbortSignal }): Promise<unknown>
}

export type AiPermissionDecision = 'allow' | 'confirm' | 'deny'

export interface AiPermissionAction {
  readonly id: string
  readonly name: string
  readonly arguments: ResolvedAiAction['arguments']
}

export interface AiPermissionPolicy<TContext = unknown> {
  evaluate(input: {
    action: AiPermissionAction
    context: TContext
  }): AiPermissionDecision | Promise<AiPermissionDecision>
}

export interface AiConfirmationHandler {
  confirm(
    preview: AiActionBatchPreview,
    options: { signal: AbortSignal }
  ): Promise<boolean>
}

export interface AiTransactionRunner {
  /** Reject with the original callback error only after successful rollback;
   * reject with a distinct error if transaction settlement itself fails. */
  run<T>(
    label: string,
    execute: (runMutation?: AiMutationExecutor) => Promise<T>,
    options?: { readonly signal: AbortSignal }
  ): Promise<T>
}

/** Explicit host evidence for a mutation member or final history settlement.
 * It never performs rollback or infers retained writes. */
export class AiTransactionSettlementError extends Error {
  constructor(
    readonly cause: unknown,
    readonly status: 'committed' | 'rolled-back' | 'unknown'
  ) {
    super('AI request transaction settlement reported by its host.')
    this.name = 'AiTransactionSettlementError'
  }
}

export const AI_ACTION_BATCH_TRANSACTION_LABEL = 'AI-assisted action'

export class AiTransactionError extends Error {
  readonly code = 'AI_TRANSACTION_ABORTED' as const

  readonly stage = 'transaction' as const

  constructor() {
    super('AI action batch transaction was aborted.')
    this.name = 'AiTransactionError'
  }
}

export interface AiActionExecutionResult {
  readonly actionId: string
  readonly actionName: string
  readonly result: AiJsonValue
}

export interface AiActionExecutionBatch {
  readonly actionResults: readonly AiActionExecutionResult[]
}

export class AiExecutionError extends Error {
  readonly code = 'AI_EXECUTION_ABORTED' as const

  readonly stage = 'execution' as const

  constructor(readonly receipt?: AiActionExecutionError['receipt']) {
    super('AI action execution was aborted.')
    this.name = 'AiExecutionError'
    if (receipt) {
      this.receipt = Object.freeze({
        ...receipt,
        result: detachAiJsonValue(receipt.result)
      })
    }
  }
}

/** An executor-recognized authored input rejection. Settlement is reported
 * independently by the transaction host; this error never authorizes a retry. */
export class AiActionInputError extends Error {
  readonly code = 'AI_ACTION_INPUT_INVALID' as const

  readonly stage = 'execution' as const

  readonly issue: AiJsonValue

  constructor(publicMessage: string, issue: AiJsonValue) {
    super(publicMessage)
    this.name = 'AiActionInputError'
    this.issue = detachAiJsonValue(issue)
  }
}

/** Registered executors may explicitly expose a bounded, safe explanation.
 * Never construct this from raw provider, transport, or canonical exceptions. */
export class AiActionExecutionError extends Error {
  readonly code = 'AI_EXECUTION_FAILED' as const

  readonly stage = 'execution' as const

  constructor(
    publicMessage: string,
    readonly receipt?: {
      readonly result: AiJsonValue
      readonly settlement: 'not-started' | 'partial' | 'completed' | 'unknown'
    }
  ) {
    super(
      publicMessage.trim() && Array.from(publicMessage).length <= 1000
        ? publicMessage
        : 'AI action execution failed.'
    )
    this.name = 'AiActionExecutionError'
    if (receipt) {
      this.receipt = Object.freeze({
        ...receipt,
        result: detachAiJsonValue(receipt.result)
      })
    }
  }
}

export interface AiRuntimeOwnedResource {
  dispose(): void | Promise<void>
}

export interface AiRuntimeOptions {
  /** Commit applied progress on ordinary failure; cancellation still rolls back. */
  readonly failurePolicy?: 'rollback' | 'preserve-progress'
  readonly redaction?: AiRedactionOptions
  readonly retryPolicy?: AiRetryPolicy
}

export interface CreateAiAgentRuntimeInput {
  batchRunner?: AiActionBatchRunner
  createRecordingSink?: () => ExecutionRecordSink
  provider: AiProvider
  actionDefinitions: readonly AiActionDefinition[]
  contextProvider: AiContextProvider
  permissionPolicy: AiPermissionPolicy
  confirmationHandler: AiConfirmationHandler
  transactionRunner: AiTransactionRunner
  options?: AiRuntimeOptions
  ownedResources?: readonly AiRuntimeOwnedResource[]
}

export type AiRuntimeProgressPhase =
  | 'confirmation'
  | 'context'
  | 'execution'
  | 'permission'
  | 'provider'
  | 'resolution'
  | 'settled'
  | 'settlement'

export type AiRuntimeProgressOutcome = 'cancelled' | 'executed' | 'failed'

export interface AiRuntimeProgressUpdate {
  readonly activity?: ExecutionActivity
  readonly message?: string
  readonly tool?: string
  readonly toolStatus?: 'running' | 'completed'
  readonly actionCount?: number
  readonly attempt: number
  readonly outcome?: AiRuntimeProgressOutcome
  readonly phase: AiRuntimeProgressPhase
  readonly batchId?: string
  readonly summary: string
}

export type AiRuntimeProgressObserver = (
  update: AiRuntimeProgressUpdate
) => unknown

export interface AiRunRequest {
  readonly intent: string
  readonly metadata?: AiJsonValue
  readonly progressObserver?: AiRuntimeProgressObserver
  readonly signal: AbortSignal
}

export type AiRuntimeStage =
  | 'audit'
  | 'confirmation'
  | 'context'
  | 'execution'
  | 'permission'
  | 'provider'
  | 'registry'
  | 'resolution'
  | 'runtime'
  | 'transaction'

export type AiRuntimeFailureCode =
  | AiActionRegistryErrorCode
  | AiActionBatchResolutionErrorCode
  | AiConfirmationErrorCode
  | AiPermissionErrorCode
  | AiProviderRequestFailure['code']
  | 'AI_ACTION_INPUT_INVALID'
  | 'AI_ACTION_REGISTRY_FAILED'
  | 'AI_AUDIT_FAILED'
  | 'AI_AUDIT_INVALID_INPUT'
  | 'AI_CONTEXT_FAILED'
  | 'AI_EXECUTION_ABORTED'
  | 'AI_EXECUTION_FAILED'
  | 'AI_RESOLUTION_FAILED'
  | 'AI_RETRY_POLICY_FAILED'
  | 'AI_RETRY_POLICY_INVALID'
  | 'AI_RUNTIME_DISPOSED'
  | 'AI_RUNTIME_FAILED'
  | 'AI_RUNTIME_INVALID_INTENT'
  | 'AI_TRANSACTION_ABORTED'
  | 'AI_TRANSACTION_FAILED'

export interface AiRuntimeExecutedResult {
  readonly status: 'executed'
  readonly batchId: string
  readonly preview: AiActionBatchPreview
  readonly actionResults: readonly AiActionExecutionResult[]
  readonly transaction: {
    readonly status: 'committed'
  }
  readonly audit: AiRuntimeAudit
}

export interface AiRuntimeCancelledResult {
  readonly actionResults?: readonly AiActionExecutionResult[]
  readonly transaction?: {
    readonly status: 'committed' | 'rolled-back' | 'unknown'
  }
  readonly status: 'cancelled'
  readonly reason: 'aborted' | 'confirmation-cancelled'
  readonly preview?: AiActionBatchPreview
  readonly audit: AiRuntimeAudit
}

export interface AiRuntimeFailedResult {
  readonly actionResults?: readonly AiActionExecutionResult[]
  readonly failedAction?: string
  readonly transaction?: {
    readonly status: 'committed' | 'rolled-back' | 'unknown'
  }
  readonly status: 'failed'
  readonly batchId?: string
  readonly code: AiRuntimeFailureCode
  readonly message: string
  readonly preview?: AiActionBatchPreview
  readonly stage: AiRuntimeStage
  readonly retryCount: number
  readonly audit: AiRuntimeAudit
}

export type AiRuntimeResult = (
  AiRuntimeCancelledResult | AiRuntimeExecutedResult | AiRuntimeFailedResult
) & { readonly recordingId?: string }

export interface AiAgentRuntime {
  resolveAiActionBatch(
    batch: AiActionBatch,
    options: { readonly signal: AbortSignal }
  ): ResolvedAiActionBatch
  run(request: AiRunRequest): Promise<AiRuntimeResult>
  observe?(input: {
    sourceRequestId: string
    purpose: string
    metadata?: AiJsonValue
    evidence?: AiJsonValue
  }): void
  dispose(): Promise<void>
}

export interface AiPermissionReadyAction extends ResolvedAiAction {
  readonly permission: Exclude<AiPermissionDecision, 'deny'>
}

export interface PermissionReadyAiActionBatch {
  readonly batchId: string
  readonly explanation?: string
  readonly actions: readonly AiPermissionReadyAction[]
  readonly confirmationRequired: boolean
}

export interface AiActionBatchPreviewAction {
  readonly id: string
  readonly name: string
  readonly permission: Exclude<AiPermissionDecision, 'deny'>
  readonly summary: AiJsonValue
}

export interface AiActionBatchPreview {
  readonly batchId: string
  readonly explanation?: string
  readonly actions: readonly AiActionBatchPreviewAction[]
}

export interface ConfirmedAiActionBatch extends PermissionReadyAiActionBatch {
  readonly confirmation: 'accepted' | 'bypassed'
  readonly preview: AiActionBatchPreview
}

export type AiPermissionErrorCode =
  'AI_PERMISSION_DENIED' | 'AI_PERMISSION_POLICY_FAILED'

export class AiPermissionError extends Error {
  readonly code: AiPermissionErrorCode

  readonly deniedActionIds: readonly string[]

  readonly stage = 'permission' as const

  constructor(
    code: AiPermissionErrorCode,
    message: string,
    deniedActionIds: readonly string[] = []
  ) {
    super(message)
    this.name = 'AiPermissionError'
    this.code = code
    this.deniedActionIds = Object.freeze([...deniedActionIds])
  }
}

export type AiConfirmationErrorCode =
  | 'AI_CONFIRMATION_ABORTED'
  | 'AI_CONFIRMATION_CANCELLED'
  | 'AI_CONFIRMATION_HANDLER_FAILED'

export class AiConfirmationError extends Error {
  readonly code: AiConfirmationErrorCode

  readonly stage = 'confirmation' as const

  constructor(code: AiConfirmationErrorCode, message: string) {
    super(message)
    this.name = 'AiConfirmationError'
    this.code = code
  }
}

const permissionPolicyFailed = (): never => {
  throw new AiPermissionError(
    'AI_PERMISSION_POLICY_FAILED',
    'App permission policy failed.'
  )
}

const isPermissionDecision = (value: unknown): value is AiPermissionDecision =>
  value === 'allow' || value === 'confirm' || value === 'deny'

export const evaluateAiActionBatchPermissions = async <TContext>(
  batch: ResolvedAiActionBatch,
  context: TContext,
  policy: AiPermissionPolicy<TContext>
): Promise<PermissionReadyAiActionBatch> => {
  const decisions: AiPermissionDecision[] = []

  for (const action of batch.actions) {
    let decision: unknown

    try {
      decision = await policy.evaluate({
        action: Object.freeze({
          arguments: action.arguments,
          id: action.id,
          name: action.name
        }),
        context
      })
    } catch {
      return permissionPolicyFailed()
    }

    if (!isPermissionDecision(decision)) {
      return permissionPolicyFailed()
    }

    decisions.push(decision)
  }

  const deniedActionIds = batch.actions.flatMap((action, index) =>
    decisions[index] === 'deny' ? [action.id] : []
  )

  if (deniedActionIds.length > 0) {
    throw new AiPermissionError(
      'AI_PERMISSION_DENIED',
      'App permission policy denied the complete action batch.',
      deniedActionIds
    )
  }

  const actions = batch.actions.map((action, index) =>
    Object.freeze({
      ...action,
      permission: decisions[index] as Exclude<AiPermissionDecision, 'deny'>
    })
  )
  const ready: PermissionReadyAiActionBatch = {
    actions: Object.freeze(actions),
    batchId: batch.batchId,
    confirmationRequired: decisions.includes('confirm')
  }

  if (batch.explanation !== undefined) {
    Object.defineProperty(ready, 'explanation', {
      configurable: true,
      enumerable: true,
      value: batch.explanation,
      writable: true
    })
  }

  return Object.freeze(ready)
}

const confirmationError = (
  code: AiConfirmationErrorCode,
  message: string
): never => {
  throw new AiConfirmationError(code, message)
}

const createAiActionBatchPreview = (
  batch: PermissionReadyAiActionBatch,
  redactionOptions: AiRedactionOptions
): AiActionBatchPreview => {
  const actions = batch.actions.map((action) =>
    Object.freeze({
      id: action.id,
      name: action.name,
      permission: action.permission,
      summary: redactAiValue(action.summary, redactionOptions)
    })
  )
  const preview: AiActionBatchPreview = {
    actions: Object.freeze(actions),
    batchId: batch.batchId
  }

  if (batch.explanation !== undefined) {
    const explanation = redactAiValue(batch.explanation, redactionOptions)

    Object.defineProperty(preview, 'explanation', {
      configurable: true,
      enumerable: true,
      value: typeof explanation === 'string' ? explanation : '[REDACTED]',
      writable: true
    })
  }

  return Object.freeze(preview)
}

const createConfirmedActionBatch = (
  batch: PermissionReadyAiActionBatch,
  preview: AiActionBatchPreview,
  confirmation: ConfirmedAiActionBatch['confirmation']
): ConfirmedAiActionBatch =>
  Object.freeze({
    ...batch,
    confirmation,
    preview
  })

const CONFIRMATION_ABORTED = Symbol('CONFIRMATION_ABORTED')

export const confirmAiActionBatch = async (
  batch: PermissionReadyAiActionBatch,
  handler: AiConfirmationHandler,
  signal: AbortSignal,
  redactionOptions: AiRedactionOptions = {}
): Promise<ConfirmedAiActionBatch> => {
  if (signal.aborted) {
    return confirmationError(
      'AI_CONFIRMATION_ABORTED',
      'AI action batch confirmation was aborted.'
    )
  }

  const preview = createAiActionBatchPreview(batch, redactionOptions)

  if (!batch.confirmationRequired) {
    return createConfirmedActionBatch(batch, preview, 'bypassed')
  }

  let abortListener: (() => void) | undefined
  const aborted = new Promise<never>((_resolve, reject) => {
    abortListener = () => reject(CONFIRMATION_ABORTED)
    signal.addEventListener('abort', abortListener, {
      once: true
    })
  })

  try {
    const decision = await Promise.race([
      Promise.resolve().then(() =>
        handler.confirm(preview, {
          signal
        })
      ),
      aborted
    ])

    if (signal.aborted) {
      return confirmationError(
        'AI_CONFIRMATION_ABORTED',
        'AI action batch confirmation was aborted.'
      )
    }

    if (typeof decision !== 'boolean') {
      return confirmationError(
        'AI_CONFIRMATION_HANDLER_FAILED',
        'App confirmation handler failed.'
      )
    }

    if (!decision) {
      return confirmationError(
        'AI_CONFIRMATION_CANCELLED',
        'AI action batch confirmation was cancelled.'
      )
    }

    return createConfirmedActionBatch(batch, preview, 'accepted')
  } catch (error) {
    if (error instanceof AiConfirmationError) {
      throw error
    }

    if (signal.aborted || error === CONFIRMATION_ABORTED) {
      return confirmationError(
        'AI_CONFIRMATION_ABORTED',
        'AI action batch confirmation was aborted.'
      )
    }

    return confirmationError(
      'AI_CONFIRMATION_HANDLER_FAILED',
      'App confirmation handler failed.'
    )
  } finally {
    if (abortListener) {
      signal.removeEventListener('abort', abortListener)
    }
  }
}

const assertTransactionNotAborted = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw new AiTransactionError()
  }
}

export const runAiActionBatchTransaction = async <T>(
  runner: AiTransactionRunner,
  signal: AbortSignal,
  execute: (runMutation?: AiMutationExecutor) => Promise<T>
): Promise<T> => {
  assertTransactionNotAborted(signal)

  return runner.run(
    AI_ACTION_BATCH_TRANSACTION_LABEL,
    async (runMutation) => {
      assertTransactionNotAborted(signal)
      const result = await execute(runMutation)

      assertTransactionNotAborted(signal)

      return result
    },
    { signal }
  )
}

const assertExecutionNotAborted = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw new AiExecutionError()
  }
}

export const runAiMutation = async <T>(
  context: AiExecutionContext,
  mutate: () => T,
  settled?: (value: T) => void
): Promise<T> => {
  assertExecutionNotAborted(context.signal)

  const guardedMutation = () => {
    assertExecutionNotAborted(context.signal)

    return mutate()
  }

  if (context.runMutation) {
    return context.runMutation(guardedMutation, settled)
  }

  const value = guardedMutation()

  settled?.(value)

  return value
}

const executeAiAction = async (
  action: AiPermissionReadyAction,
  context: AiExecutionContext,
  redactionOptions: AiRedactionOptions
): Promise<AiActionExecutionResult> => {
  assertExecutionNotAborted(context.signal)
  const result = await action.execute(action.arguments, context)

  if (context.signal.aborted) {
    throw new AiExecutionError({
      result: redactAiValue(result, redactionOptions),
      settlement: 'completed'
    })
  }

  return Object.freeze({
    actionId: action.id,
    actionName: action.name,
    result: redactAiValue(result, redactionOptions)
  })
}

export const executeAiActions = async (
  batch: ConfirmedAiActionBatch,
  signal: AbortSignal,
  redactionOptions: AiRedactionOptions = {},
  runMutation?: AiMutationExecutor,
  observation?: Pick<AiExecutionContext, 'observe' | 'reportProgress'>
): Promise<AiActionExecutionBatch> => {
  const context = Object.freeze({
    ...observation,
    signal,
    ...(runMutation ? { runMutation } : {})
  })

  return Object.freeze({
    actionResults: await runConfirmedActions(
      batch.actions,
      (action) => executeAiAction(action, context, redactionOptions),
      signal
    )
  })
}

const INVOCATION_ABORTED = Symbol('INVOCATION_ABORTED')

interface AiInvocationEvidence {
  readonly batch?: Pick<ResolvedAiActionBatch, 'batchId' | 'explanation'>
  readonly preview?: AiActionBatchPreview
  readonly retryCount: number
  readonly executionStarted?: boolean
  readonly transactionStatus?: 'committed' | 'rolled-back' | 'unknown'
}

interface AiStableFailure {
  readonly code: AiRuntimeFailureCode
  readonly message: string
  readonly stage: AiRuntimeStage
}

interface ActiveAiInvocation {
  readonly controller: AbortController
  settlement: Promise<AiRuntimeResult>
}

const emitAiRuntimeProgress = (
  observer: AiRuntimeProgressObserver | undefined,
  signal: AbortSignal,
  update: AiRuntimeProgressUpdate,
  redactionOptions: AiRedactionOptions
): unknown => {
  if (!observer || signal.aborted) {
    return
  }

  try {
    let batchId = update.batchId

    if (batchId !== undefined) {
      const redacted = redactAiValue({ batchId }, redactionOptions)
      const redactedBatchId =
        typeof redacted === 'object' && redacted !== null
          ? Reflect.get(redacted, 'batchId')
          : undefined

      batchId =
        typeof redactedBatchId === 'string'
          ? redactedBatchId
          : AI_REDACTED_VALUE
    }

    return observer(
      Object.freeze({
        ...update,
        ...(batchId === undefined ? {} : { batchId })
      })
    )
  } catch {
    // Progress is observational and cannot alter runtime execution.
  }
}

const runAbortable = async <T>(
  signal: AbortSignal,
  operation: () => Promise<T>
): Promise<T> => {
  if (signal.aborted) {
    throw INVOCATION_ABORTED
  }

  let abortListener: (() => void) | undefined
  const aborted = new Promise<never>((_resolve, reject) => {
    abortListener = () => reject(INVOCATION_ABORTED)
    signal.addEventListener('abort', abortListener, {
      once: true
    })
  })

  try {
    return await Promise.race([Promise.resolve().then(operation), aborted])
  } finally {
    if (abortListener) {
      signal.removeEventListener('abort', abortListener)
    }
  }
}

const stableFailure = (
  error: unknown,
  fallback: AiStableFailure
): AiStableFailure => {
  if (error instanceof AiActionBatchContractError) {
    return toAiProviderRequestFailure(error, 1)
  }

  if (error instanceof AiActionBatchResolutionError) {
    return {
      code: error.code,
      message: error.message,
      stage: error.stage
    }
  }

  if (error instanceof AiPermissionError) {
    return {
      code: error.code,
      message: error.message,
      stage: error.stage
    }
  }

  if (error instanceof AiConfirmationError) {
    return {
      code: error.code,
      message: error.message,
      stage: error.stage
    }
  }

  if (error instanceof AiToolContractError) {
    return {
      code: 'AI_EXECUTION_FAILED',
      message: error.message.slice(0, 1000),
      stage: 'execution'
    }
  }

  if (error instanceof AiTransactionError) {
    return {
      code: error.code,
      message: error.message,
      stage: error.stage
    }
  }

  if (
    error instanceof AiActionInputError ||
    error instanceof AiExecutionError ||
    error instanceof AiActionExecutionError
  ) {
    return {
      code: error.code,
      message: error.message,
      stage: error.stage
    }
  }

  if (error instanceof AiRetryPolicyError) {
    return {
      code: error.code,
      message: error.message,
      stage: 'provider'
    }
  }

  if (error instanceof AiActionRegistryError) {
    return {
      code: error.code,
      message: error.message,
      stage: 'registry'
    }
  }

  if (error instanceof AiAuditError) {
    return {
      code: error.code,
      message: error.message,
      stage: error.stage
    }
  }

  return fallback
}

const STAGE_FAILURES: Readonly<Record<AiRuntimeStage, AiStableFailure>> =
  Object.freeze({
    audit: Object.freeze({
      code: 'AI_AUDIT_FAILED',
      message: 'AI audit output failed.',
      stage: 'audit'
    }),
    confirmation: Object.freeze({
      code: 'AI_CONFIRMATION_HANDLER_FAILED',
      message: 'App confirmation handler failed.',
      stage: 'confirmation'
    }),
    context: Object.freeze({
      code: 'AI_CONTEXT_FAILED',
      message: 'AI context collection failed.',
      stage: 'context'
    }),
    execution: Object.freeze({
      code: 'AI_EXECUTION_FAILED',
      message: 'AI action execution failed.',
      stage: 'execution'
    }),
    permission: Object.freeze({
      code: 'AI_PERMISSION_POLICY_FAILED',
      message: 'App permission policy failed.',
      stage: 'permission'
    }),
    provider: Object.freeze({
      code: 'AI_RETRY_POLICY_FAILED',
      message: 'AI provider retry policy failed.',
      stage: 'provider'
    }),
    registry: Object.freeze({
      code: 'AI_ACTION_REGISTRY_FAILED',
      message: 'AI action registry failed.',
      stage: 'registry'
    }),
    runtime: Object.freeze({
      code: 'AI_RUNTIME_FAILED',
      message: 'AI runtime failed.',
      stage: 'runtime'
    }),
    transaction: Object.freeze({
      code: 'AI_TRANSACTION_FAILED',
      message: 'AI action batch transaction failed.',
      stage: 'transaction'
    }),
    resolution: Object.freeze({
      code: 'AI_RESOLUTION_FAILED',
      message: 'AI action batch resolution failed.',
      stage: 'resolution'
    })
  })

const createFailedResult = (
  failure: AiStableFailure,
  evidence: AiInvocationEvidence,
  redactionOptions: AiRedactionOptions
): AiRuntimeFailedResult =>
  Object.freeze({
    audit: createAiRuntimeAudit(
      {
        ...(evidence.batch?.explanation === undefined
          ? {}
          : {
              explanation: evidence.batch.explanation
            }),
        ...(evidence.batch?.batchId === undefined
          ? {}
          : {
              batchId: evidence.batch.batchId
            }),
        outcome: 'failed',
        retryCount: evidence.retryCount
      },
      redactionOptions
    ),
    ...(evidence.batch?.batchId === undefined
      ? {}
      : {
          batchId: evidence.batch.batchId
        }),
    ...(evidence.executionStarted
      ? {
          transaction: Object.freeze({
            status: evidence.transactionStatus ?? ('unknown' as const)
          })
        }
      : {}),
    code: failure.code,
    message: failure.message,
    ...(evidence.preview === undefined
      ? {}
      : {
          preview: evidence.preview
        }),
    retryCount: evidence.retryCount,
    stage: failure.stage,
    status: 'failed'
  })

const createCancelledResult = (
  reason: AiRuntimeCancelledResult['reason'],
  evidence: AiInvocationEvidence,
  redactionOptions: AiRedactionOptions
): AiRuntimeCancelledResult => {
  const result: {
    audit: AiRuntimeAudit
    preview?: AiActionBatchPreview
    reason: AiRuntimeCancelledResult['reason']
    status: 'cancelled'
  } = {
    audit: createAiRuntimeAudit(
      {
        ...(evidence.batch?.explanation === undefined
          ? {}
          : {
              explanation: evidence.batch.explanation
            }),
        ...(evidence.batch?.batchId === undefined
          ? {}
          : {
              batchId: evidence.batch.batchId
            }),
        outcome: 'cancelled',
        retryCount: evidence.retryCount
      },
      redactionOptions
    ),
    reason,
    status: 'cancelled'
  }

  if (evidence.preview) {
    result.preview = evidence.preview
  }

  return Object.freeze({
    ...result,
    ...(evidence.executionStarted
      ? {
          transaction: Object.freeze({
            status: evidence.transactionStatus ?? ('unknown' as const)
          })
        }
      : {})
  })
}

const validateRuntimeOptions = (
  options: AiRuntimeOptions | undefined
): {
  readonly redaction: AiRedactionOptions
  readonly retryPolicy?: AiRetryPolicy
} => {
  const retryPolicy = options?.retryPolicy

  if (
    retryPolicy &&
    (!Number.isInteger(retryPolicy.maxAttempts) ||
      retryPolicy.maxAttempts < 1 ||
      retryPolicy.maxAttempts > MAX_AI_PROVIDER_ATTEMPTS)
  ) {
    throw new AiRetryPolicyError()
  }

  const redaction: AiRedactionOptions = Object.freeze({
    additionalSecretKeys: Object.freeze([
      ...(options?.redaction?.additionalSecretKeys ?? [])
    ])
  })
  const validated: {
    redaction: AiRedactionOptions
    retryPolicy?: AiRetryPolicy
  } = {
    redaction
  }

  if (retryPolicy) {
    validated.retryPolicy = Object.freeze({
      maxAttempts: retryPolicy.maxAttempts,
      ...(retryPolicy.shouldRetry
        ? {
            shouldRetry: retryPolicy.shouldRetry
          }
        : {})
    })
  }

  return Object.freeze(validated)
}

class DefaultAiAgentRuntime implements AiAgentRuntime {
  private readonly preserveProgress: boolean

  private readonly activeInvocations = new Set<ActiveAiInvocation>()

  private readonly confirmationHandler: AiConfirmationHandler

  private readonly contextProvider: AiContextProvider

  private readonly ownedResources: readonly AiRuntimeOwnedResource[]

  private readonly permissionPolicy: AiPermissionPolicy

  private readonly provider: AiProvider

  private readonly redactionOptions: AiRedactionOptions

  private readonly registry: AiActionRegistry

  private readonly retryPolicy: AiRetryPolicy | undefined

  private readonly createRecordingSink?: () => ExecutionRecordSink

  private readonly batchRunner?: AiActionBatchRunner

  private readonly transactionRunner: AiTransactionRunner

  private disposal: Promise<void> | undefined

  private disposed = false

  constructor(input: CreateAiAgentRuntimeInput) {
    const options = validateRuntimeOptions(input.options)

    this.preserveProgress = input.options?.failurePolicy === 'preserve-progress'
    this.createRecordingSink = input.createRecordingSink
    this.provider = input.provider
    this.contextProvider = input.contextProvider
    this.permissionPolicy = input.permissionPolicy
    this.confirmationHandler = input.confirmationHandler
    this.batchRunner = input.batchRunner
    this.transactionRunner = input.transactionRunner
    this.redactionOptions = options.redaction
    this.retryPolicy = options.retryPolicy
    this.ownedResources = Object.freeze([...(input.ownedResources ?? [])])
    this.registry = createAiActionRegistry()
    for (const action of input.actionDefinitions) {
      this.registry.register(action)
    }
  }

  resolveAiActionBatch(
    batch: AiActionBatch,
    options: { readonly signal: AbortSignal }
  ): ResolvedAiActionBatch {
    return resolveAiActionBatchWithRegistry(batch, this.registry, options)
  }

  observe(input: {
    sourceRequestId: string
    purpose: string
    metadata?: AiJsonValue
    evidence?: AiJsonValue
  }): void {
    if (
      this.disposed ||
      !/^[a-zA-Z0-9_-]{1,160}$/.test(input.sourceRequestId)
    ) {
      return
    }

    let sink: ExecutionRecordSink | undefined

    try {
      sink = this.createRecordingSink?.()
      if (!sink) {
        return
      }

      const observation = createAiExecutionProfiler(
        {
          intent: '',
          context: {},
          actions: [],
          attempt: 1,
          ...(input.metadata === undefined
            ? {}
            : {
                metadata: redactAiValue(input.metadata, this.redactionOptions)
              })
        },
        'none',
        {
          sink,
          sourceRequestId: input.sourceRequestId,
          provider: 'host',
          purpose: input.purpose.slice(0, 160),

          log: () => undefined
        }
      )

      observation.trace(
        'host_observation',
        redactAiValue(input.evidence ?? {}, this.redactionOptions)
      )
      observation.finish('completed')
    } catch {
      /* Host observation cannot affect publication. */
    } finally {
      try {
        void sink?.flush().catch(() => undefined)
      } catch {
        /* Nonblocking. */
      }
    }
  }

  run(request: AiRunRequest): Promise<AiRuntimeResult> {
    if (this.disposed) {
      return Promise.resolve(
        createFailedResult(
          {
            code: 'AI_RUNTIME_DISPOSED',
            message: 'AI runtime has been disposed.',
            stage: 'runtime'
          },
          {
            retryCount: 0
          },
          this.redactionOptions
        )
      )
    }

    const controller = new AbortController()

    const abortInvocation = () => controller.abort(request.signal.reason)

    if (request.signal.aborted) {
      abortInvocation()
    } else {
      request.signal.addEventListener('abort', abortInvocation, {
        once: true
      })
    }

    const active: ActiveAiInvocation = {
      controller,
      settlement: Promise.resolve(
        createCancelledResult(
          'aborted',
          {
            retryCount: 0
          },
          this.redactionOptions
        )
      )
    }

    this.activeInvocations.add(active)
    let recording: ReturnType<typeof createAiExecutionProfiler> | undefined
    let sink: ExecutionRecordSink | undefined

    try {
      sink = this.createRecordingSink?.()
      if (sink) {
        recording = createAiExecutionProfiler(
          {
            intent: request.intent,
            context: {},
            actions: [],
            attempt: 1,
            ...(request.metadata === undefined
              ? {}
              : { metadata: request.metadata })
          },
          'runtime',
          {
            sink,
            lifecycle: true,
            provider: 'runtime',
            purpose: 'user-request',

            log: () => undefined
          }
        )
      }
    } catch {
      /* Recording admission cannot prevent product execution. */
    }

    let metadata =
      request.metadata === undefined
        ? undefined
        : redactAiValue(request.metadata, this.redactionOptions)

    if (
      recording &&
      (metadata === undefined ||
        (metadata !== null &&
          typeof metadata === 'object' &&
          !Array.isArray(metadata)))
    ) {
      metadata = {
        ...(metadata as Record<string, AiJsonValue>),
        sourceRequestId: recording.requestId
      }
    }

    active.settlement = this.runInvocation(
      {
        intent: request.intent,
        ...(metadata === undefined ? {} : { metadata }),
        signal: controller.signal
      },
      controller.signal,
      request.progressObserver,
      recording
    )
      .then(
        (result) => {
          recording?.trace('settlement', { outcome: result.status })
          recording?.finish(
            result.status === 'executed' ? 'completed' : result.status
          )

          return recording
            ? Object.freeze({ ...result, recordingId: recording.requestId })
            : result
        },
        (error) => {
          recording?.finish(controller.signal.aborted ? 'cancelled' : 'failed')
          throw error
        }
      )
      .finally(() => {
        // Product settlement never waits for diagnostic I/O.
        try {
          void sink?.flush().catch(() => undefined)
        } catch {
          /* Non-authoritative observer. */
        }

        request.signal.removeEventListener('abort', abortInvocation)
        this.activeInvocations.delete(active)
      })

    return active.settlement
  }

  dispose(): Promise<void> {
    if (!this.disposal) {
      this.disposal = this.disposeRuntime()
    }

    return this.disposal
  }

  private async disposeRuntime(): Promise<void> {
    this.disposed = true
    const active = [...this.activeInvocations]

    for (const invocation of active) {
      invocation.controller.abort()
    }

    await Promise.allSettled(active.map((invocation) => invocation.settlement))

    this.registry.dispose()
    const cleanups = await Promise.allSettled(
      this.ownedResources.map((resource) =>
        Promise.resolve().then(() => resource.dispose())
      )
    )
    const failed = cleanups.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )

    if (failed) {
      throw failed.reason
    }
  }

  private async runInvocation(
    request: AiRunRequest,
    signal: AbortSignal,
    progressObserver: AiRuntimeProgressObserver | undefined,
    recording?: ReturnType<typeof createAiExecutionProfiler>
  ): Promise<AiRuntimeResult> {
    let evidence: AiInvocationEvidence = {
      retryCount: 0
    }
    let runMutation: AiMutationExecutor | undefined
    let failedAction: string | undefined
    let failedActionId: string | null = null
    let actionStartedAt: number | undefined
    let currentStage: AiRuntimeStage = 'context'
    let progressSequence = 0

    const emitProgress = (update: AiRuntimeProgressUpdate): void => {
      const event = {
        ...update,
        ...(update.activity
          ? { activity: { ...update.activity, sequence: ++progressSequence } }
          : {})
      }
      const decision = emitAiRuntimeProgress(
        progressObserver,
        signal,
        event,
        this.redactionOptions
      )

      recording?.trace('progress_projection', {
        phase: event.phase,
        activity: event.activity,
        tool: event.tool,
        decision
      })
    }

    let providerFailure: AiStableFailure | undefined
    let attempt = 1
    const allResults: AiActionExecutionResult[] = []
    const batchIds = new Set<string>()
    let acceptingBatches = false
    let batchPending = false
    let callbackFailure: unknown
    let batchSettlement: Promise<void> | undefined

    try {
      const intent =
        typeof request.intent === 'string' ? request.intent.trim() : ''

      if (!intent) {
        return createFailedResult(
          {
            code: 'AI_RUNTIME_INVALID_INTENT',
            message: 'AI runtime requires a non-empty intent.',
            stage: 'runtime'
          },
          evidence,
          this.redactionOptions
        )
      }

      if (signal.aborted) {
        throw INVOCATION_ABORTED
      }

      emitProgress({
        attempt,
        phase: 'context',
        summary: 'Understanding the request'
      })
      let contextRead = 0

      const readContext = async () => {
        const end = recording?.span({
          callId: `context-${++contextRead}`,
          owner: 'app',
          purpose: 'Read current request context'
        })

        try {
          return redactAiValue(
            await runAbortable(signal, () =>
              this.contextProvider.getContext({ intent, signal })
            ),
            this.redactionOptions
          )
        } finally {
          end?.()
        }
      }

      let context = await readContext()
      let contextStale = false

      const refreshContext = async () => {
        currentStage = 'context'
        context = await readContext()
        contextStale = false

        return context
      }

      currentStage = 'registry'
      const actions = this.registry.list()
      let preparationSequence = 0

      const observePreparation = async <T>(
        purpose: string,
        work: () => T | Promise<T>
      ): Promise<T> => {
        const end = recording?.span({
          callId: `preparation-${++preparationSequence}`,
          owner: 'app',
          purpose
        })

        try {
          return await work()
        } finally {
          end?.()
        }
      }

      const executePrepared = async (actionBatch: AiActionBatch) => {
        failedAction = undefined
        failedActionId = null
        actionStartedAt = undefined
        if (contextStale) {
          await refreshContext()
        }

        currentStage = 'resolution'
        emitProgress({
          attempt,
          phase: 'resolution',
          summary: 'Resolving app actions'
        })
        const resolved = await observePreparation('Resolve action batch', () =>
          this.resolveAiActionBatch(actionBatch, { signal })
        )

        if (batchIds.has(resolved.batchId)) {
          throw new AiActionBatchResolutionError(
            'AI_ACTION_BATCH_DUPLICATE_ACTION_ID',
            'A prepared batch cannot execute twice in one invocation.'
          )
        }

        batchIds.add(resolved.batchId)
        evidence = {
          ...evidence,
          batch: resolved,
          retryCount: attempt - 1
        }
        currentStage = 'permission'
        emitProgress({
          actionCount: resolved.actions.length,
          attempt,
          batchId: resolved.batchId,
          phase: 'permission',
          summary: 'Checking action permissions'
        })
        const permissionReady = await observePreparation(
          'Evaluate action permissions',
          () =>
            evaluateAiActionBatchPermissions(
              resolved,
              context,
              this.permissionPolicy
            )
        )

        currentStage = 'confirmation'
        if (permissionReady.confirmationRequired) {
          emitProgress({
            actionCount: permissionReady.actions.length,
            attempt,
            batchId: permissionReady.batchId,
            phase: 'confirmation',
            summary: 'Waiting for confirmation'
          })
        }

        let confirmed: ConfirmedAiActionBatch

        try {
          confirmed = await observePreparation(
            'Resolve action confirmation',
            () =>
              confirmAiActionBatch(
                permissionReady,
                this.confirmationHandler,
                signal,
                this.redactionOptions
              )
          )
        } catch (error) {
          evidence = {
            ...evidence,
            preview: createAiActionBatchPreview(
              permissionReady,
              this.redactionOptions
            )
          }
          throw error
        }

        evidence = {
          ...evidence,
          preview: confirmed.preview
        }

        currentStage = 'execution'
        evidence = { ...evidence, executionStarted: true }

        const execute = async (action: AiPermissionReadyAction) => {
          const actionCallId = globalThis.crypto.randomUUID()
          const description = action.summary
          const authored =
            description &&
            typeof description === 'object' &&
            !Array.isArray(description) &&
            'kind' in description &&
            description.kind === 'work' &&
            'text' in description &&
            typeof description.text === 'string'
              ? description.text
              : undefined

          emitProgress({
            ...(authored
              ? {
                  toolStatus: 'running' as const,
                  activity: {
                    kind: 'work' as const,
                    callId: actionCallId,
                    sequence: 0
                  }
                }
              : {}),
            actionCount: 1,
            attempt,
            batchId: confirmed.batchId,
            phase: 'execution',
            tool: action.name,
            summary:
              authored ??
              (typeof action.summary === 'string'
                ? action.summary
                : 'Preparing the drawing')
          })
          failedAction = action.name
          failedActionId = action.id
          actionStartedAt = performance.now()
          recording?.trace('action_started', {
            actionId: action.id,
            batchId: confirmed.batchId,
            callId: actionCallId,
            actionName: action.name,
            actor: 'app',
            purpose: action.summary,
            arguments: action.arguments
          })
          let childSequence = 0
          const actionMutation: AiMutationExecutor | undefined = runMutation
            ? async (mutate, settled) => {
                const executor = runMutation

                if (!executor) {
                  throw new AiExecutionError()
                }

                const callId = `${actionCallId}:mutation-${++childSequence}`
                const endAdmission = recording?.span({
                  callId: `${callId}:admission`,
                  parentCallId: actionCallId,
                  owner: 'app',
                  purpose: 'Await mutation admission'
                })
                let admitted = false

                try {
                  return await executor(() => {
                    admitted = true
                    endAdmission?.()
                    const endMutation = recording?.span({
                      callId,
                      parentCallId: actionCallId,
                      owner: 'app',
                      purpose: 'Apply canonical mutation'
                    })

                    try {
                      return mutate()
                    } finally {
                      endMutation?.()
                    }
                  }, settled)
                } finally {
                  if (!admitted) {
                    endAdmission?.()
                  }
                }
              }
            : undefined
          let completed: AiActionExecutionResult

          try {
            const context: AiExecutionContext = {
              signal,
              ...(actionMutation ? { runMutation: actionMutation } : {}),

              reportProgress: (update) =>
                emitProgress({ ...update, attempt, tool: action.name }),

              observe: async (stage, purpose, work) => {
                const end = recording?.span({
                  callId: `${actionCallId}:${stage}-${++childSequence}`,
                  parentCallId: actionCallId,
                  owner: 'app',
                  purpose
                })

                try {
                  return await work()
                } finally {
                  end?.()
                }
              }
            }

            completed = await executeAiAction(
              action,
              Object.freeze(context),
              this.redactionOptions
            )
            recording?.trace('action_completed', {
              actionId: action.id,
              batchId: confirmed.batchId,
              callId: actionCallId,
              actionName: action.name,
              result: completed.result
            })
          } catch (error) {
            const receipt =
              error instanceof AiActionExecutionError ||
              error instanceof AiExecutionError
                ? error.receipt
                : undefined

            if (receipt) {
              allResults.push(
                Object.freeze({
                  actionId: action.id,
                  actionName: action.name,
                  result: redactAiValue(receipt.result, this.redactionOptions)
                })
              )
            }

            recording?.trace('action_failed', {
              ...(receipt
                ? { result: allResults[allResults.length - 1]?.result }
                : {}),
              actionId: action.id,
              batchId: confirmed.batchId,
              callId: actionCallId,
              actionName: action.name
            })
            throw error
          } finally {
            if (authored) {
              emitProgress({
                attempt,
                batchId: confirmed.batchId,
                phase: 'execution',
                tool: action.name,
                toolStatus: 'completed',
                summary: 'Action execution ended',
                activity: {
                  kind: 'system',
                  callId: actionCallId,
                  sequence: 0
                }
              })
            }
          }

          allResults.push(completed)
          failedAction = undefined

          return completed
        }

        const actionResults = await runConfirmedActions(
          confirmed.actions,
          execute,
          signal,
          this.batchRunner
        )
        const execution = Object.freeze({ actionResults })

        return { confirmed, execution }
      }

      currentStage = 'transaction'
      const executed = await runAiActionBatchTransaction(
        {
          run: async (label, execute, options) => {
            let callbackFailed = false
            let callbackError: unknown
            let endHistory: (() => void) | undefined

            try {
              return await this.transactionRunner.run(
                label,
                async (scope) => {
                  try {
                    return await execute(scope)
                  } catch (error) {
                    callbackFailed = true
                    callbackError = error
                    throw error
                  } finally {
                    endHistory = recording?.span({
                      callId: 'history-settlement',
                      owner: 'app',
                      purpose: 'Settle request history group'
                    })
                  }
                },
                options
              )
            } catch (error) {
              if (error instanceof AiTransactionSettlementError) {
                evidence = { ...evidence, transactionStatus: error.status }
                if (error.status === 'unknown') {
                  currentStage = 'transaction'
                  providerFailure = undefined
                }

                throw error.cause
              }

              // A conforming runner preserves the callback error only after rollback.
              // A different rejection belongs to the transaction owner itself.
              if (callbackFailed && error === callbackError) {
                evidence = { ...evidence, transactionStatus: 'rolled-back' }
              } else {
                evidence = { ...evidence, transactionStatus: 'unknown' }
                currentStage = 'transaction'
                providerFailure = undefined
              }

              throw error
            } finally {
              endHistory?.()
            }
          }
        },
        signal,
        async (scope) => {
          runMutation = scope
          try {
            let finalBatch: AiActionBatch

            while (true) {
              currentStage = 'provider'
              emitProgress({
                attempt,
                phase: 'provider',
                summary: 'Requesting an action batch'
              })
              acceptingBatches = true
              const finishProvider = recording?.span({
                callId: `provider-${attempt}`,
                owner: 'provider',
                purpose: 'Await provider action batches'
              })
              const providerAttempt = attempt
              let lastProgressSequence = 0

              try {
                finalBatch = await runAbortable(signal, () =>
                  this.provider.requestActionBatch(
                    Object.freeze({
                      actions,
                      attempt,
                      context,
                      intent,
                      ...(request.metadata === undefined
                        ? {}
                        : { metadata: request.metadata })
                    }),
                    {
                      signal,

                      executeBatch: async (batch) => {
                        if (
                          !acceptingBatches ||
                          batchPending ||
                          signal.aborted
                        ) {
                          callbackFailure = new AiExecutionError()
                          throw callbackFailure
                        }

                        batchPending = true
                        let settle!: () => void

                        batchSettlement = new Promise<void>((resolve) => {
                          settle = resolve
                        })
                        const resultOffset = allResults.length

                        try {
                          const { execution } = await executePrepared(batch)

                          contextStale = true
                          const updatedContext = await refreshContext()

                          currentStage = 'provider'

                          return Object.freeze({
                            actionResults: execution.actionResults,
                            context: updatedContext
                          })
                        } catch (error) {
                          if (signal.aborted || error === INVOCATION_ABORTED) {
                            throw INVOCATION_ABORTED
                          }

                          const stage = currentStage
                          const actionExecutionMs =
                            stage === 'execution' &&
                            actionStartedAt !== undefined
                              ? Math.max(0, performance.now() - actionStartedAt)
                              : null
                          const actionName = failedAction ?? null
                          const ownerError =
                            error instanceof AiTransactionSettlementError
                              ? error.cause
                              : error
                          const failure = stableFailure(ownerError, {
                            code: 'AI_EXECUTION_FAILED',
                            message: 'The batch could not complete.',
                            stage
                          })

                          contextStale = true
                          try {
                            await refreshContext()
                          } catch {
                            if (signal.aborted) {
                              throw INVOCATION_ABORTED
                            }
                          }

                          let settlement:
                            | 'unknown'
                            | 'not-started'
                            | 'completed'
                            | 'partial' =
                            stage === 'execution' || stage === 'context'
                              ? 'unknown'
                              : 'not-started'

                          if (error instanceof AiTransactionSettlementError) {
                            if (error.status === 'rolled-back') {
                              settlement = 'not-started'
                            } else if (error.status === 'committed') {
                              settlement = 'completed'
                            }
                          }

                          if (
                            error instanceof AiActionExecutionError &&
                            error.receipt
                          ) {
                            settlement = error.receipt.settlement
                          }

                          if (error instanceof AiToolContractError) {
                            settlement =
                              error.inspection?.settlement ?? 'not-started'
                          }

                          currentStage = 'provider'

                          return Object.freeze({
                            actionResults: allResults.slice(resultOffset),
                            context,
                            failure: {
                              code: failure.code,
                              message: failure.message,
                              ...(ownerError instanceof AiActionInputError
                                ? {
                                    inputIssue: redactAiValue(
                                      ownerError.issue,
                                      this.redactionOptions
                                    )
                                  }
                                : {}),
                              stage,
                              actionName,
                              actionId:
                                stage === 'execution' ? failedActionId : null,
                              actionExecutionMs,
                              settlement,
                              ...(error instanceof AiToolContractError
                                ? {
                                    contractStage: error.stage,
                                    ...(error.inspection
                                      ? {
                                          observedResult: redactAiValue(
                                            error.inspection.value,
                                            this.redactionOptions
                                          )
                                        }
                                      : {})
                                  }
                                : {}),
                              contextFresh: !contextStale
                            }
                          })
                        } finally {
                          batchPending = false
                          settle()
                        }
                      },

                      onProgress: (event) => {
                        if (
                          !acceptingBatches ||
                          attempt !== providerAttempt ||
                          signal.aborted ||
                          !event ||
                          typeof event.tool !== 'string' ||
                          !/^[a-zA-Z0-9_-]{1,64}$/.test(event.tool) ||
                          !['running', 'completed'].includes(event.status)
                        ) {
                          return
                        }

                        if (event.activity) {
                          const activity = event.activity

                          if (
                            !isExecutionActivity(activity) ||
                            activity.sequence <= lastProgressSequence
                          ) {
                            return
                          }

                          lastProgressSequence = activity.sequence
                        }

                        emitProgress({
                          attempt,
                          phase: 'provider',
                          tool: event.tool,
                          toolStatus: event.status,
                          ...(event.activity
                            ? { activity: event.activity }
                            : {}),
                          ...(typeof event.message === 'string' &&
                          Array.from(event.message).length <= 1000
                            ? { message: event.message }
                            : {}),
                          summary:
                            event.status === 'running'
                              ? 'Running a tool'
                              : 'Tool completed'
                        })
                      }
                    }
                  )
                )
                if (callbackFailure) {
                  throw callbackFailure
                }

                if (batchPending) {
                  throw new AiExecutionError()
                }

                break
              } catch (error) {
                if (signal.aborted || error === INVOCATION_ABORTED) {
                  throw INVOCATION_ABORTED
                }

                if (callbackFailure) {
                  throw callbackFailure
                }

                const failure = toAiProviderRequestFailure(error, attempt)

                if (
                  batchIds.size > 0 ||
                  !shouldRetryAiProviderFailure(failure, this.retryPolicy)
                ) {
                  providerFailure = failure
                  throw error
                }

                attempt += 1
                evidence = { retryCount: attempt - 1 }
              } finally {
                acceptingBatches = false
                finishProvider?.()
                await batchSettlement
              }
            }

            const { confirmed } = await executePrepared(finalBatch)

            currentStage = 'audit'
            const audit = createAiRuntimeAudit(
              {
                actionResults: allResults,
                ...(confirmed.explanation === undefined
                  ? {}
                  : { explanation: confirmed.explanation }),
                outcome: 'executed',
                batchId: confirmed.batchId,
                retryCount: evidence.retryCount
              },
              this.redactionOptions
            )

            currentStage = 'transaction'

            return Object.freeze({
              actionResults: Object.freeze([...allResults]),
              audit,
              batchId: confirmed.batchId,
              preview: confirmed.preview,
              status: 'executed' as const,
              transaction: Object.freeze({ status: 'committed' as const })
            })
          } catch (error) {
            if (
              runMutation ||
              !this.preserveProgress ||
              !evidence.executionStarted ||
              signal.aborted ||
              error === INVOCATION_ABORTED ||
              (error instanceof AiConfirmationError &&
                error.code === 'AI_CONFIRMATION_CANCELLED')
            ) {
              throw error
            }

            const failed = createFailedResult(
              providerFailure ??
                stableFailure(error, STAGE_FAILURES[currentStage]),
              evidence,
              this.redactionOptions
            )

            // Returning normally asks the canonical transaction owner to commit.
            // A settlement error still escapes and must never claim retained progress.
            return Object.freeze({
              ...failed,
              actionResults: Object.freeze([...allResults]),
              ...(failedAction ? { failedAction } : {}),
              audit: createAiRuntimeAudit(
                {
                  actionResults: allResults,
                  outcome: 'failed',
                  retryCount: evidence.retryCount,
                  ...(evidence.batch ? { batchId: evidence.batch.batchId } : {})
                },
                this.redactionOptions
              ),
              transaction: Object.freeze({ status: 'committed' as const })
            })
          }
        }
      )

      emitProgress({
        actionCount: allResults.length,
        attempt,
        batchId: executed.batchId,
        outcome: executed.status === 'executed' ? 'executed' : 'failed',
        phase: 'settled',
        summary: executed.status === 'executed' ? 'Completed' : 'Failed'
      })

      return executed
    } catch (error) {
      if (signal.aborted || error === INVOCATION_ABORTED) {
        return Object.freeze({
          ...createCancelledResult('aborted', evidence, this.redactionOptions),
          ...(allResults.length && evidence.transactionStatus !== 'rolled-back'
            ? { actionResults: Object.freeze([...allResults]) }
            : {})
        })
      }

      if (
        error instanceof AiConfirmationError &&
        error.code === 'AI_CONFIRMATION_CANCELLED'
      ) {
        emitProgress({
          attempt,
          outcome: 'cancelled',
          phase: 'settled',
          summary: 'Cancelled'
        })

        return createCancelledResult(
          'confirmation-cancelled',
          evidence,
          this.redactionOptions
        )
      }

      const failed = createFailedResult(
        providerFailure ?? stableFailure(error, STAGE_FAILURES[currentStage]),
        evidence,
        this.redactionOptions
      )

      emitProgress({
        attempt: evidence.retryCount + 1,
        outcome: 'failed',
        phase: 'settled',
        ...(evidence.batch?.batchId === undefined
          ? {}
          : {
              batchId: evidence.batch.batchId
            }),
        summary: 'Failed'
      })

      return evidence.transactionStatus === 'committed'
        ? Object.freeze({
            ...failed,
            actionResults: Object.freeze([...allResults]),
            ...(failedAction ? { failedAction } : {})
          })
        : failed
    }
  }
}

export const createAiAgentRuntime = (
  input: CreateAiAgentRuntimeInput
): AiAgentRuntime => new DefaultAiAgentRuntime(input)

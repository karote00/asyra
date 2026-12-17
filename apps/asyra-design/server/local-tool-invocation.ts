import { invokeAiToolOwner } from '@asyra/ai-agent-runtime/schema'
import { AiToolInputError } from '@asyra/ai-agent-runtime'
import type { AiBatchReceipt } from '@asyra/ai-agent-runtime'
import { AiToolFailureCodes } from '../src/constants/ai-design'
import {
  AiActionExecutionError,
  AiToolContractError,
  embedAiToolSchema,
  AiExecutionError,
  createAiInvoker,
  createAiToolContract,
  type AiJsonValue,
  type AiToolContractInput,
  type AiToolOutcome,
  type AiToolContract,
  type AiInvocationMiddleware
} from '@asyra/ai-agent-runtime'
import { serializeToolPayload } from '@asyra/ai-agent-runtime/node'
import { BrowserBatchExecutionError } from '@asyra/ai-agent-runtime/node'
import { designCheckSummarySchema } from './design-check-results'
import {
  operationContractIssue,
  operationInputIssues,
  type OperationInputIssue
} from '@asyra/ai-agent-runtime/schema'
import { modelToolResultSchemas } from '@asyra/ai-agent-runtime/schema'
import {
  designActionOutcome,
  toolInternalResult,
  toolResultObject,
  toolResultString
} from '../src/ai/tool-contract'

export interface LocalToolDefinition extends AiToolContractInput {
  /** Public fields an owner can publish on static input rejection. */
  readonly admissionRecoveryProperties?: Record<string, unknown>
  /** Canonical output subtrees needed to bind downstream operations. */
  readonly resultPaths?: readonly string[]
  /** Registry-only operations remain available to typed recipes without native function expansion. */
  readonly providerExposure?: 'registry'
}

export type LocalToolAcknowledgement = AiToolOutcome & {
  issues?: { actionName?: string; code: string; message: string }[]
}

export interface LocalToolReply {
  success: boolean
  text: string
  /** Invocation acknowledgement, separate from every owner value. */
  outcome: LocalToolAcknowledgement
  /** Model contract selected before this invocation executes; never a generic replacement. */
  modelContract?: Pick<
    LocalToolDefinition,
    'outputSchema' | 'partialOutputSchema' | 'recoveryOutputSchema'
  > & { inputSchema?: unknown }
}

export const localToolReplyOutcome = (
  reply: LocalToolReply
): LocalToolAcknowledgement => {
  if (!reply.outcome) {
    throw new Error('Tool result has no acknowledgement')
  }

  return reply.outcome
}

const validatedOutputSchemas = new WeakMap<
  object,
  {
    schema: AiJsonValue
    text: string
    outcome: string
    definition: LocalToolDefinition
    invocation: object | undefined
  }
>()

/** Validation evidence belongs to exactly one producer invocation and contract. */
export const localToolResultSchema = (
  reply: LocalToolReply,
  definition: LocalToolDefinition,
  invocation: object
): AiJsonValue | undefined => {
  const validated = validatedOutputSchemas.get(reply)

  return validated?.definition === definition &&
    validated.invocation === invocation &&
    validated.text === reply.text &&
    validated.outcome === JSON.stringify(reply.outcome)
    ? validated.schema
    : undefined
}

/** Delivery can make acknowledgement incomplete, never change execution settlement. */
export const localToolDeliveryResult = (
  original: Record<string, unknown>,
  projected: Record<string, unknown>
): Record<string, unknown> => {
  const previous = localToolOutcome(original)
  const execution = record(original.toolOutcome)
    ? original.toolOutcome
    : previous
  const delivered = localToolOutcome(projected)

  // Owner-specific successful page/finding semantics remain valid when projection
  // did not introduce a new incomplete child acknowledgement.
  if (
    execution.status !== 'success' ||
    delivered.status === 'success' ||
    (delivered.status === previous.status &&
      JSON.stringify(delivered.issues) === JSON.stringify(previous.issues))
  ) {
    return projected
  }

  return {
    ...projected,
    toolOutcome: { ...execution, status: 'partial', issues: delivered.issues }
  }
}

/** All owners share the same invocation and failure policy. */
export interface LocalToolOwner {
  call(name: string, args: unknown, signal: AbortSignal): Promise<string>
  /** Internal recipes and validation consume canonical complete values. */
  callInternal?(
    name: string,
    args: unknown,
    signal: AbortSignal
  ): Promise<string>
  /** Pure external view after validity and ownership handoff. Never executes. */
  projectModelResult?(name: string, args: unknown, value: unknown): unknown

  /** Child-owner views that must not be selected again; full schema validation still applies. */
  projectedResultPaths?: readonly string[]

  /** Control wrappers project the pinned selected contract for reference ownership. */
  invocationSchemas?(
    name: string,
    args: unknown,
    stage?: 'owner' | 'model'
  ):
    | Pick<
        LocalToolDefinition,
        | 'inputSchema'
        | 'outputSchema'
        | 'partialOutputSchema'
        | 'recoveryOutputSchema'
      >
    | undefined
  /** Bounded diagnostics only; called after rejection, never executes a tool. */
  rejectInput?(
    name: string,
    args: unknown,
    issues?: readonly OperationInputIssue[]
  ): Record<string, unknown> | undefined
  /** Validate successful domain output, including required retained identities. */
  resultIssue?(name: string, value: unknown, args?: unknown): string | undefined
  resultOutcome?(
    name: string,
    value: unknown
  ): ReturnType<typeof localToolOutcome>
  /** Pure rejection explanation only; no execution, mutation or admission bypass. */
  explainInputIssue?(
    name: string,
    args: unknown
  ): { code: string; message: string } | undefined
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const unavailable = (value: Record<string, unknown>) =>
  value.available === false ||
  value.applicable === false ||
  value.status === 'failed' ||
  value.status === 'unknown' ||
  record(value.failure)

const incomplete = (value: Record<string, unknown>) =>
  value.status === 'partial' || value.complete === false

/** Assess execution evidence, not visual quality or the truth of model judgments. */
export const localToolOutcome = (
  value: unknown
): {
  status: AiToolOutcome['status']
  settlement: AiToolOutcome['settlement']
  issues: { actionName?: string; code: string; message: string }[]
} => {
  if (!record(value)) {
    throw new Error('App tool returned a non-object result')
  }

  const results = Array.isArray(value.actionResults) ? value.actionResults : []
  const receipts: Record<string, unknown>[] = results.flatMap((entry) =>
    record(entry) && record(entry.result)
      ? [{ ...entry.result, actionName: entry.actionName }]
      : []
  )
  const receiptOutcomes = receipts.map((receipt) =>
    designActionOutcome(
      record(receipt.toolOutcome) ? receipt.toolOutcome : receipt
    )
  )
  const parts = Array.isArray(value.parts)
    ? value.parts.filter(
        (part): part is Record<string, unknown> =>
          record(part) && Array.isArray(part.completedSteps)
      )
    : []
  const partOutcomes = parts.map(localToolOutcome)
  const batches = Array.isArray(value.batches)
    ? value.batches.filter(record)
    : []
  const batchOutcomes = batches.map(localToolOutcome)
  const childOutcomes = [...receiptOutcomes, ...partOutcomes, ...batchOutcomes]
  const followupIssues = ['executionIssues', 'inspectionIssues'].flatMap(
    (key) =>
      Array.isArray(value[key])
        ? value[key].filter(record).map((issue) => ({
            status: 'partial',
            code: 'FOLLOWUP_UNAVAILABLE',
            message:
              typeof issue.message === 'string'
                ? issue.message
                : 'Required follow-up delivery is unavailable; recover checks without replaying writes.'
          }))
        : []
  )
  const observations: Record<string, unknown>[] = [
    value,
    ...receipts.map((receipt, index) => ({
      ...receipt,
      ...receiptOutcomes[index]
    })),
    ...parts.map((part, index) => ({ ...part, ...partOutcomes[index] })),
    ...batches.map((batch, index) => ({ ...batch, ...batchOutcomes[index] })),
    ...followupIssues
  ]
  const issues = observations
    .filter((item) => unavailable(item) || incomplete(item))
    .map((issue) => {
      const failed = unavailable(issue)
      const defaultCode = failed ? 'RESULT_UNAVAILABLE' : 'RESULT_PARTIAL'
      const defaultMessage = failed
        ? 'The requested result is unavailable.'
        : 'The result reports incomplete work or coverage; inspect its receipt.'

      return {
        ...(typeof issue.actionName === 'string'
          ? { actionName: issue.actionName }
          : {}),
        code: typeof issue.code === 'string' ? issue.code : defaultCode,
        message:
          typeof issue.message === 'string' ? issue.message : defaultMessage
      }
    })
  let status: AiToolOutcome['status'] =
    value.status === 'unknown' ? 'unknown' : 'success'

  if (issues.length) {
    status =
      observations.some(incomplete) ||
      hasAcknowledgedActions(value.executionResult) ||
      childOutcomes.some((outcome) => outcome.status === 'success')
        ? 'partial'
        : 'failed'
  }

  if (
    value.status === 'unknown' ||
    childOutcomes.some((outcome) => outcome.status === 'unknown')
  ) {
    status = 'unknown'
  }

  let settlement: AiToolOutcome['settlement'] = 'unknown'

  if (status === 'success') {
    settlement = 'completed'
  } else if (status === 'partial') {
    settlement = 'partial'
  }

  if (childOutcomes.length) {
    const settlements = new Set(
      childOutcomes.map((outcome) => outcome.settlement)
    )

    if (settlements.has('unknown')) {
      settlement = 'unknown'
    } else if (!unavailable(value) && !incomplete(value)) {
      if (settlements.has('partial') || settlements.size > 1) {
        settlement = 'partial'
      } else {
        settlement = childOutcomes[0].settlement
      }
    }
  }

  if (
    ['not-started', 'completed', 'partial', 'unknown'].includes(
      String(value.settlement)
    )
  ) {
    settlement = value.settlement as AiToolOutcome['settlement']
  }

  if (record(value.failure)) {
    const failedSettlement = value.failure.settlement

    if (
      failedSettlement === 'unknown' ||
      childOutcomes.some((outcome) => outcome.settlement === 'unknown')
    ) {
      settlement = 'unknown'
    } else if (failedSettlement === 'completed') {
      settlement = 'completed'
    } else if (failedSettlement === 'partial') {
      settlement = 'partial'
    } else if (failedSettlement === 'not-started') {
      settlement = childOutcomes.some(
        (outcome) => outcome.settlement !== 'not-started'
      )
        ? 'partial'
        : 'not-started'
    }
  }

  return { status, settlement, issues }
}

const hasAcknowledgedActions = (value: unknown): boolean => {
  if (!record(value)) {
    return false
  }

  if (Array.isArray(value.actionResults) && value.actionResults.length > 0) {
    return true
  }

  return (
    Array.isArray(value.batches) &&
    value.batches.some(
      (batch) =>
        record(batch) &&
        Array.isArray(batch.actionResults) &&
        batch.actionResults.length > 0
    )
  )
}

/** Browser transport and execution receipts keep decisions separate from profiling. */
export const localBatchFailureSchema = toolResultObject(
  {
    batchId: toolResultString,
    actionName: { type: ['string', 'null'] },
    code: toolResultString,
    message: toolResultString,
    handlerMs: toolInternalResult({ type: ['number', 'null'] }),
    executionMs: toolInternalResult({ type: 'number' })
  },
  ['batchId', 'actionName', 'code', 'message']
)
export const localReceiptFailureSchema = toolResultObject(
  {
    code: toolResultString,
    message: toolResultString,
    stage: toolResultString,
    actionName: { type: ['string', 'null'] },
    actionId: { type: ['string', 'null'] },
    actionExecutionMs: toolInternalResult({ type: ['number', 'null'] }),
    settlement: { enum: ['not-started', 'completed', 'partial', 'unknown'] },
    contractStage: { enum: ['registration', 'input', 'output'] },
    inputIssue: true,
    observedResult: true,
    contextFresh: toolInternalResult({ type: 'boolean' })
  },
  ['code', 'message', 'stage', 'actionName', 'actionId', 'settlement']
)
export const localExecutionReceiptSchema: Record<string, unknown> = {
  anyOf: [
    {
      $ref: '#/$defs/receipt',
      anyOf: [{ required: ['actionResults'] }, { required: ['batches'] }]
    },
    {
      type: 'object',
      not: {
        anyOf: [{ required: ['actionResults'] }, { required: ['batches'] }]
      }
    }
  ],
  $defs: {
    receipt: toolResultObject(
      {
        actionResults: {
          type: 'array',
          items: toolResultObject({
            actionId: toolResultString,
            actionName: toolResultString,
            result: true
          })
        },
        batches: { type: 'array', items: { $ref: '#/$defs/receipt' } },
        context: toolInternalResult({}),
        failure: localReceiptFailureSchema,
        checks: designCheckSummarySchema,
        inspectionDeferred: { type: 'boolean' },
        inspectionIssues: { type: 'array' },
        executionIssues: { type: 'array' },
        toolOutcome: { type: 'object' }
      },
      []
    )
  }
}

const failureAcknowledgement = toolResultObject({
  status: { enum: ['failed', 'partial'] },
  settlement: { enum: ['not-started', 'completed', 'partial', 'unknown'] },
  issues: {
    type: 'array',
    items: toolResultObject({
      code: toolResultString,
      message: toolResultString
    })
  }
})

/** Boundary failures can precede execution; no synthetic receipt is required. */
export const localToolFailureSchema = toolResultObject(
  {
    available: { const: false },
    code: toolResultString,
    message: toolResultString,
    stage: toolResultString,
    inputIssues: { type: 'array' },
    settlement: { enum: ['not-started', 'completed', 'partial', 'unknown'] },
    executionOutcome: toolResultObject({
      status: { enum: ['success', 'partial', 'failed', 'unknown'] },
      settlement: { enum: ['not-started', 'completed', 'partial', 'unknown'] }
    }),
    executionResult: {
      anyOf: [
        { type: ['null', 'array', 'string', 'number', 'boolean'] },
        embedAiToolSchema(
          localExecutionReceiptSchema as AiJsonValue,
          '#/properties/executionResult/anyOf/1'
        )
      ]
    },
    batchFailure: localBatchFailureSchema,
    toolOutcome: failureAcknowledgement
  },
  ['available', 'code', 'message', 'toolOutcome']
)

/** The native transport elides a single issue identical to the required
 * envelope code and message. The host still validates the complete reply. */
export const nativeToolFailureSchema = {
  ...localToolFailureSchema,
  properties: {
    ...localToolFailureSchema.properties,
    toolOutcome: {
      ...failureAcknowledgement,
      required: failureAcknowledgement.required.filter(
        (key) => key !== 'issues'
      )
    }
  }
}

/** Public projection keeps the same contract except declared internal fields. */
export const localToolFailureModelSchema = modelToolResultSchemas({
  outputSchema: localToolFailureSchema
}).outputSchema

/** Validate a boundary-owned diagnostic and its separate acknowledgement together. */
export const localToolFailureIssue = (
  value: unknown,
  outcome: LocalToolAcknowledgement,
  stage: 'owner' | 'model' = 'owner',
  schema = stage === 'model'
    ? localToolFailureModelSchema
    : localToolFailureSchema
): string | undefined => {
  const issue = operationContractIssue(value, schema, {
    stage: 'output'
  })

  if (issue) {
    return issue
  }

  if (
    !record(value) ||
    !record(value.toolOutcome) ||
    value.toolOutcome.status !== outcome?.status ||
    value.toolOutcome.settlement !== outcome?.settlement ||
    (value.settlement !== undefined && value.settlement !== outcome?.settlement)
  ) {
    return 'Boundary failure data and acknowledgement disagree'
  }

  return undefined
}

/** Recovery entries carry the selected child's model view, not its raw fields. */
export const localToolRecoveryModelContract = (
  contract: AiToolContract
): AiToolContract => {
  const schemas = modelToolResultSchemas(contract)

  return createAiToolContract({
    ...contract,
    ...schemas,
    recoveryOutputSchema: invocationRecoverySchema(
      schemas.recoveryOutputSchema,
      localToolFailureModelSchema
    )
  } as AiToolContract)
}

/** Recovery policy consumes the canonical rejection and independent settlement.
 * A rollback or generic recoverable flag alone never identifies authored input. */
export const batchInputFailure = (receipt?: AiBatchReceipt) => {
  const failure = receipt?.failure

  if (
    failure?.code === 'AI_ACTION_INPUT_INVALID' &&
    failure.inputIssue !== undefined &&
    failure.contextFresh === true &&
    failure.settlement === 'not-started'
  ) {
    return AiToolFailureCodes.INPUT_INVALID
  }
}

export const localToolFailureReply = (
  message: string,
  code: string,
  details: Record<string, unknown> = {}
): LocalToolReply => {
  const outcome: LocalToolAcknowledgement = {
    status: hasAcknowledgedActions(details.executionResult)
      ? 'partial'
      : 'failed',
    settlement: ['not-started', 'completed', 'partial', 'unknown'].includes(
      String(details.settlement)
    )
      ? (details.settlement as AiToolOutcome['settlement'])
      : 'unknown',
    issues: [{ code, message }]
  }

  const value = {
    available: false,
    code,
    ...details,
    message,
    toolOutcome: outcome
  }
  const issue = localToolFailureIssue(value, outcome)

  if (issue) {
    throw new AiToolContractError('output', issue)
  }

  return { success: false, outcome, text: JSON.stringify(value) }
}

/** Retain actionable diagnostics without forwarding URLs, credentials or stacks. */
export const localToolErrorMessage = (error: unknown) =>
  (error instanceof Error ? error.message : 'Tool execution failed')
    .replace(/https?:\/\/\S+|Bearer\s+\S+|data:[^\s]+/gi, '[redacted]')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 1000)

/** One native admission/result boundary, using the owner's exact advertised schema. */
export const invokeLocalTool = async (
  owner: LocalToolOwner,
  definition: LocalToolDefinition,
  args: unknown,
  signal: AbortSignal,
  executionEvidence?: () => unknown,
  onPhase?: (phase: 'admission' | 'execution' | 'decoding') => void,
  invocation?: object
): Promise<LocalToolReply> => {
  signal.throwIfAborted()
  const phaseState: { value: 'admission' | 'execution' | 'decoding' } = {
    value: 'admission'
  }
  let decodedResult: unknown

  const reportPhase = () => {
    try {
      onPhase?.(phaseState.value)
    } catch {
      /* Observation does not alter tool execution. */
    }
  }

  try {
    const executed = await invokeAiToolOwner({
      definition,
      input: args,
      signal,

      onPhase: (value) => {
        phaseState.value = value
        reportPhase()
      },

      execute: () =>
        (owner.callInternal ?? owner.call)(definition.name, args, signal),

      inspectOwner: (text) => {
        let value = JSON.parse(text)

        decodedResult = value
        const resultIssue = owner.resultIssue?.(definition.name, value, args)

        if (resultIssue) {
          throw new Error(resultIssue)
        }

        let toolOutcome =
          owner.resultOutcome?.(definition.name, value) ??
          (record(value)
            ? localToolOutcome(value)
            : {
                status: 'success' as const,
                settlement: 'completed' as const,
                issues: []
              })

        if (
          record(value) &&
          toolOutcome.status !== 'success' &&
          toolOutcome.settlement === 'unknown' &&
          !hasAcknowledgedActions(value.executionResult)
        ) {
          let observed: unknown

          try {
            observed = executionEvidence?.()
          } catch {
            // Unavailable diagnostics cannot replace the owner's failure.
          }

          if (hasAcknowledgedActions(observed)) {
            value = { ...value, executionResult: observed }
            decodedResult = value
            toolOutcome =
              owner.resultOutcome?.(definition.name, value) ??
              localToolOutcome(value)
          }
        }

        return { value, outcome: toolOutcome }
      }
    })
    const { value, outcome: toolOutcome, outputSchema } = executed

    const reply = {
      success: toolOutcome.status === 'success',
      text: JSON.stringify(value),
      outcome: toolOutcome
    }

    if (outputSchema !== undefined) {
      validatedOutputSchemas.set(reply, {
        schema: outputSchema,
        definition,
        invocation,
        text: reply.text,
        outcome: JSON.stringify(reply.outcome)
      })
    }

    return reply
  } catch (error) {
    const inputFailure = error instanceof AiToolInputError
    const registrationFailure =
      error instanceof AiToolContractError && error.stage === 'registration'
    const batchError =
      error instanceof BrowserBatchExecutionError ? error : undefined
    let observedEvidence: unknown

    try {
      observedEvidence = executionEvidence?.()
    } catch {
      /* Optional diagnostics must not prevent delivery of the owner's failure. */
    }

    const evidence = [observedEvidence, batchError?.receipt, decodedResult]
    // An empty observer snapshot must not hide an acknowledged owner result.
    const executionResult =
      evidence.find(hasAcknowledgedActions) ??
      evidence.find((value) => value != null) ??
      null

    if (signal.aborted) {
      if (
        (error instanceof AiActionExecutionError ||
          error instanceof AiExecutionError) &&
        error.receipt
      ) {
        throw error
      }

      if (hasAcknowledgedActions(executionResult)) {
        throw new AiExecutionError({
          result: JSON.parse(serializeToolPayload(executionResult).serialized),
          settlement: localToolOutcome(executionResult).settlement
        })
      }

      signal.throwIfAborted()
    }

    const hasPriorExecution =
      record(executionResult) &&
      ((Array.isArray(executionResult.batches) &&
        executionResult.batches.length > 0) ||
        (Array.isArray(executionResult.actionResults) &&
          executionResult.actionResults.length > 0))
    const reportedSettlement =
      record(decodedResult) &&
      ['not-started', 'completed', 'partial', 'unknown'].includes(
        String(decodedResult.settlement)
      )
        ? (decodedResult.settlement as AiToolOutcome['settlement'])
        : undefined

    let failureCode: string | undefined = batchInputFailure(batchError?.receipt)

    if (!failureCode) {
      if (inputFailure) {
        failureCode = error.code
      } else if (registrationFailure) {
        failureCode = 'TOOL_CONTRACT_INVALID'
      } else {
        failureCode =
          batchError?.receipt?.failure?.code ??
          batchError?.failure.code ??
          (phaseState.value === 'decoding'
            ? 'TOOL_RESULT_INVALID'
            : 'TOOL_EXECUTION_FAILED')
      }
    }

    const issues = inputFailure
      ? operationInputIssues(args, definition.inputSchema)
      : undefined
    let explanation: { message: string; code?: string } | undefined
    let rejected: Record<string, unknown> | undefined

    try {
      if (inputFailure) {
        explanation = owner.explainInputIssue?.(definition.name, args)
        rejected = owner.rejectInput?.(definition.name, args, issues)
      }
    } catch {
      // Optional rejection guidance cannot hide the original admission failure.
    }

    return localToolFailureReply(
      explanation?.message ?? localToolErrorMessage(error),
      explanation?.code ?? failureCode,
      {
        ...rejected,
        stage:
          inputFailure || registrationFailure
            ? 'admission'
            : (batchError?.receipt?.failure?.stage ?? phaseState.value),
        settlement:
          (inputFailure ||
            registrationFailure ||
            phaseState.value === 'admission') &&
          !hasPriorExecution
            ? 'not-started'
            : (batchError?.receipt?.failure?.settlement ??
              reportedSettlement ??
              'unknown'),
        ...(inputFailure && error.inputIssues
          ? { inputIssues: error.inputIssues }
          : {}),
        ...(batchError ? { batchFailure: batchError.failure } : {}),
        ...(executionResult == null
          ? {}
          : {
              executionResult: JSON.parse(
                serializeToolPayload(executionResult).serialized
              )
            })
      }
    )
  }
}

export interface LocalToolObservation {
  progress?: (event: {
    tool: string
    callId: string
    parentCallId?: string
    status: 'running' | 'completed'
  }) => void
  parentCallId?: () => string | undefined
  trace?: (
    stage: 'action_started' | 'action_completed' | 'action_failed',
    evidence: Record<string, unknown>
  ) => void
}

/** Internal domain handoffs use the same payload recorder as browser actions.
 * Observation never changes execution, retries it, or certifies visual quality. */
export const observeLocalToolExecution = async (
  tool: string,
  args: unknown,
  execute: () => Promise<string>,
  observation: LocalToolObservation = {},
  expectedResult = 'A structured owner receipt with usable output or an explicit failure',
  middleware: readonly AiInvocationMiddleware<string>[] = []
): Promise<string> => {
  const invoker = createAiInvoker({
    execute: async () => execute(),

    middleware,

    observe: (event) => {
      const evidence = {
        callId: event.call.callId,
        tool,
        parentCallId: event.call.parentCallId ?? null,
        actor: 'app-server',
        executor: 'app-server',
        timingScope: 'owner-handoff'
      }

      observation.progress?.({
        tool,
        callId: event.call.callId,
        parentCallId: event.call.parentCallId,
        status: event.phase === 'started' ? 'running' : 'completed'
      })
      if (event.phase === 'started') {
        observation.trace?.('action_started', {
          ...evidence,
          purpose: null,
          purposeSource: 'unavailable',
          expectedResult,
          expectationSource: 'registered-contract',
          arguments: args
        })
      } else if (event.phase === 'completed') {
        let result: unknown
        let outcome: ReturnType<typeof localToolOutcome>

        try {
          result = JSON.parse(event.output as string)
          outcome = localToolOutcome(result)
        } catch {
          observation.trace?.('action_completed', {
            ...evidence,
            result: event.output,
            code: 'RESULT_DECODING_FAILED',
            executionMs: event.durationMs
          })

          return
        }

        observation.trace?.(
          outcome.status === 'failed' ? 'action_failed' : 'action_completed',
          {
            ...evidence,
            result,
            executionMs: event.durationMs
          }
        )
      } else {
        observation.trace?.('action_failed', {
          ...evidence,
          reason: localToolErrorMessage(event.error),
          ...((event.error instanceof AiActionExecutionError ||
            event.error instanceof AiExecutionError) &&
          event.error.receipt
            ? {
                result: event.error.receipt.result,
                settlement: event.error.receipt.settlement
              }
            : {}),
          executionMs: event.durationMs
        })
      }
    }
  })
  let parentCallId: string | undefined

  try {
    parentCallId = observation.parentCallId?.()
  } catch {
    /* Context observation cannot reject execution. */
  }

  return invoker.invoke({
    name: tool,
    input: args,
    parentCallId
  })
}

/** Keep Runtime admission and model recovery projection on the same failure contract. */
export const invocationRecoverySchema = (
  schema: unknown,
  failure: unknown
): AiJsonValue => ({
  anyOf: [schema, failure]
    .filter((value) => value !== undefined)
    .map((value, index) =>
      embedAiToolSchema(value as AiJsonValue, `#/anyOf/${index}`)
    )
})

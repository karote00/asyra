import { executeBatchActions } from '@asyra/preset/batch-actions'
import { publishBulkMutationReceipt } from './bulk-mutation-receipt'
import { createPrescribedPositionAction } from './prescribed-position-action'
import { createDocumentExport } from './document-export'
import {
  createAiToolContract,
  createAiToolMiddleware,
  createAiInvoker,
  AiProviderError
} from '@asyra/ai-agent-runtime'
import {
  operationContractIssue,
  requireSupportedToolSchemas
} from '@asyra/ai-agent-runtime/schema'
import { designActionOutcome } from './tool-contract'
import core from '../contexts'
import { createRetainedDesignContext } from '../common-apis/retained-design-context'
import {
  createDesignReviewer,
  observeDesignChanges
} from '../common-apis/design-review'
import { createRetainedFillAction } from './retained-fill-action'
import { getActiveCollaborationHandle } from '../collaboration/session-observation'
import { recordActionFailure } from './action-failure'
import { createBasicApiActions } from './basic-api-actions'
import type {
  AiActionDefinition,
  AiProvider,
  AiRuntimeOptions,
  AiRuntimeOwnedResource,
  AiTransactionRunner,
  CreateAiAgentRuntimeInput
} from '@asyra/ai-agent-runtime'
import { createDesignReviewAction } from './review-action'
import { createArrangementAction } from './arrangement-action'
import { createOrganizationAction } from './organization-action'
import { createDesignEditAction } from './design-edit-action'
import {
  createDocumentContextAction,
  createRegionTargetsAction,
  createDocumentContextReleaseAction
} from './context-action'
import {
  createAiInspectionAction,
  createDesignAttachmentAction,
  createInspectionValidationAction
} from './inspection'
import { createInspectionEvidence } from '../common-apis/inspection-evidence'
import { createAiActions } from './actions'
import { createPreparedDesignAction } from './design-actions'
import { createPreparedMaterialApplication } from './prepared-material-action'
import {
  createAiConfirmationHandler,
  type AiConfirmationRequest
} from './confirmation'
import { createAiContextProvider } from './context'
import { createAiPermissionPolicy, type AiPermissionRules } from './permission'
import { createAiTransactionRunner } from './transaction'

export interface CreateAiRuntimeInputOptions {
  readonly createRecordingSink?: CreateAiAgentRuntimeInput['createRecordingSink']
  readonly provider: AiProvider
  readonly permissionRules: AiPermissionRules
  readonly requestConfirmation?: AiConfirmationRequest
  readonly runtimeOptions?: AiRuntimeOptions
  readonly ownedResources?: readonly AiRuntimeOwnedResource[]
  readonly transactionRunner?: AiTransactionRunner
}

/** Handler elapsed time is observed in the browser, not inferred from transport. */
export const observeAiAction = (
  definition: AiActionDefinition,
  now: () => number = () => performance.now()
): AiActionDefinition => {
  const contract = createAiToolContract(definition)

  requireSupportedToolSchemas(contract)
  const middleware = createAiToolMiddleware({
    resolve: (name) => (name === contract.name ? contract : undefined),

    validate: operationContractIssue,
    classify: designActionOutcome
  })

  return {
    ...contract,

    execute: async (input, context) => {
      const started = now()
      let result

      try {
        result = await createAiInvoker({
          execute: () => definition.execute(input, context),

          middleware: [middleware]
        }).invoke({ name: contract.name, input, signal: context.signal })
      } catch (error) {
        recordActionFailure(
          error,
          definition.name,
          Math.max(0, now() - started)
        )
        throw error
      }

      if (!result || typeof result !== 'object' || Array.isArray(result)) {
        return result
      }

      return {
        ...result,
        toolOutcome: designActionOutcome(result),
        actionObservation: {
          handlerMs: Math.max(0, now() - started),
          executor: 'app-browser'
        }
      }
    }
  }
}

export const createAiRuntimeInput = (
  options: CreateAiRuntimeInputOptions
): CreateAiAgentRuntimeInput => {
  const evidence = createInspectionEvidence()
  const reviewer = createDesignReviewer(undefined, undefined, true)
  const queries = createRetainedDesignContext(core, observeDesignChanges)
  const documentExports = createDocumentExport()
  const materials = createPreparedMaterialApplication()
  const transactionRunner =
    options.transactionRunner ?? createAiTransactionRunner()
  const actionDefinitions = [
    ...documentExports.actions,
    ...createBasicApiActions(undefined, undefined, queries),
    ...createAiActions(undefined, {
      retainReceipt: queries.retainReceipt,

      confirmPersistence: async (signal) => {
        const session = getActiveCollaborationHandle()

        if (!session) {
          return { status: 'local-only' }
        }

        return {
          status: 'durable',
          ...(await session.confirmPersistence(signal))
        }
      }
    }),
    createPreparedDesignAction(
      undefined,
      undefined,
      undefined,
      evidence,
      materials
    ),
    publishBulkMutationReceipt(materials.action, queries.retainReceipt),
    createDocumentContextAction(queries.read),
    createRegionTargetsAction(queries.read),
    createDocumentContextReleaseAction(queries.read),
    createRetainedFillAction(queries),
    createDesignEditAction(),
    createOrganizationAction(),
    publishBulkMutationReceipt(
      createArrangementAction(),
      queries.retainReceipt
    ),
    createDesignReviewAction(reviewer.capture, reviewer.isCurrent),
    publishBulkMutationReceipt(
      createPrescribedPositionAction(reviewer, evidence),
      queries.retainReceipt
    ),
    createAiInspectionAction(undefined, evidence),
    createDesignAttachmentAction(evidence),
    createInspectionValidationAction(evidence, reviewer)
  ].map((definition) => observeAiAction(definition))
  const contracts = new Map(
    actionDefinitions.map((definition) => [
      definition.name,
      createAiToolContract(definition)
    ])
  )

  return {
    batchRunner: executeBatchActions,
    createRecordingSink: options.createRecordingSink,
    actionDefinitions,
    confirmationHandler: createAiConfirmationHandler(
      options.requestConfirmation
    ),
    contextProvider: createAiContextProvider(),
    options: { ...options.runtimeOptions, failurePolicy: 'preserve-progress' },
    ownedResources: [
      ...(options.ownedResources ?? []),
      evidence,
      queries,
      reviewer,
      materials,
      documentExports
    ],
    permissionPolicy: createAiPermissionPolicy(options.permissionRules),
    provider: {
      async requestActionBatch(input, requestOptions) {
        const actions = input.actions.map((description) => {
          const contract = contracts.get(description.name)

          if (!contract) {
            throw new AiProviderError({
              code: 'AI_PROVIDER_INVALID_INPUT',
              message: 'An admitted action has no canonical App contract.'
            })
          }

          return contract
        })

        return options.provider.requestActionBatch(
          { ...input, actions },
          requestOptions
        )
      },

      dispose: () => options.provider.dispose?.()
    },
    transactionRunner: {
      run: async (label, execute, request) => {
        try {
          return await transactionRunner.run(label, execute, request)
        } finally {
          if (request?.signal) {
            queries.releaseFor(request.signal)
            materials.releaseFor(request.signal)
          }
        }
      }
    }
  }
}

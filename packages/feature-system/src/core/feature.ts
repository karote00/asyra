import {
  SessionCancelPolicies,
  measureBrowserDragAsyncPhase,
  type RawInputEvent,
  type SystemContextSnapshot
} from '@asyra/utils'
import type {
  FeatureDefinition,
  FeatureAPI,
  FeatureKeyMap
} from '../types/feature.js'
import type { CorePackages } from '../types/core-packages.js'
import type { InputSystemLike } from '../types/core-packages.js'
import { FeatureRegistry, InteractionEligibility } from './feature-registry.js'
import { captureInput, captureRenderInput } from './input-snapshot.js'
import { runInputCommand, SessionInputs } from './session-inputs.js'
import {
  subscribeToEventBatches,
  type TransactionOwner
} from '@asyra/reactive-events'
import {
  SessionManager,
  SessionRuntime,
  sharedSessions
} from './session-manager.js'
import sharedExecution, {
  ExecutionRegistryClass,
  resolveExecutionMode
} from './execution-registry.js'
import {
  FeatureRuntimeClosedError,
  InteractionQueue
} from './interaction-queue.js'
import {
  featureTaskRegistry as sharedTasks,
  FeatureTaskRegistry
} from './feature-task-registry.js'
import type {
  FeatureTaskHandler,
  InvokeFeatureTaskOptions
} from '../types/task.js'

export class FeatureUnregisterError extends Error {
  readonly code = 'FEATURE_IN_USE'

  readonly featureName: string

  constructor(featureName: string) {
    super(`Feature "${featureName}" cannot be unregistered while active`)
    this.name = 'FeatureUnregisterError'
    this.featureName = featureName
  }
}

export function createFeatureSystem(owner: () => TransactionOwner) {
  return composeFeatureSystem(
    new SessionRuntime(new InteractionQueue(), owner),
    new ExecutionRegistryClass(owner),
    new FeatureTaskRegistry()
  )
}

function composeFeatureSystem(
  sessions: SessionRuntime,
  executionRegistry: ExecutionRegistryClass,
  featureTaskRegistry: FeatureTaskRegistry
) {
  const interactionQueue = sessions.queue
  const eligibility = new InteractionEligibility()
  const featureRegistry = new FeatureRegistry((name, interaction) => {
    assertRuntimeOpen()
    executionRegistry.updateInteraction(name, interaction)
    sessionHandlers.update(name, interaction)
  }, eligibility)

  const createSessionInputs = () =>
    new SessionInputs(
      executionRegistry,
      eligibility,
      (name) => eventBindings.get(`${name}.start`)?.stream?.name === name
    )

  let sessionHandlers = createSessionInputs()
  let sessionManager = new SessionManager(sessions, sessionHandlers)
  let runtimeState: 'open' | 'closing' | 'closed' | 'failed' = 'open'
  let disposal: Promise<void> | null = null

  const assertRuntimeOpen = (): void => {
    if (runtimeState !== 'open') {
      throw new FeatureRuntimeClosedError()
    }
  }

  let corePackages: CorePackages = {}
  let isPackagesSet = false

  type InputCallback = (raw: RawInputEvent) => void | Promise<void>

  interface EventBinding {
    stream?: { name: string; events: readonly string[] }
    inputSystem?: InputSystemLike
    inputCallback?: InputCallback
    subscription?: { unsubscribe(): void }
    cleanupRequested: boolean
  }

  const eventBindings = new Map<string, EventBinding>()

  const pendingRegistrations: {
    featureName: string
    keyConfig: FeatureKeyMap
    definition: FeatureDefinition<
      Record<string, unknown>,
      Record<string, unknown>
    >
  }[] = []

  const removeEventBinding = (eventName: string): void => {
    const binding = eventBindings.get(eventName)

    if (!binding) {
      return
    }

    eventBindings.delete(eventName)
    binding.cleanupRequested = true
    if (binding.inputSystem && binding.inputCallback) {
      binding.inputSystem.off(eventName, binding.inputCallback)
    }

    binding.subscription?.unsubscribe()
  }

  const cleanupUnusedEventBindings = (): void => {
    for (const [eventName, { stream }] of eventBindings) {
      if (!stream) {
        if (!executionRegistry.hasHandlers(eventName)) {
          removeEventBinding(eventName)
        }

        continue
      }

      // Check each stream once. Its registered handlers already own membership.
      if (
        eventName === stream.events[0] &&
        !sessionManager.hasSessionHandlers(stream.name) &&
        !stream.events.some((event) => executionRegistry.hasHandlers(event))
      ) {
        sessionHandlers.starts.delete(stream.name)
        stream.events.forEach(removeEventBinding)
      }
    }
  }

  const registerEventBinding = (
    eventName: string,
    inputSystem: InputSystemLike,
    systemContext: NonNullable<CorePackages['systemContext']>
  ): EventBinding => {
    const existing = eventBindings.get(eventName)

    if (existing) {
      return existing
    }

    if (eventName.startsWith('render.')) {
      const binding: EventBinding = { cleanupRequested: false }

      eventBindings.set(eventName, binding)

      binding.subscription = subscribeToEventBatches(
        (events) => {
          for (const raw of events) {
            if (binding.cleanupRequested) {
              continue
            }

            const owner =
              'interactionOwner' in raw ? raw.interactionOwner : undefined

            if (owner !== corePackages.render?.interactionOwner) {
              continue
            }

            const commands = executionRegistry.capture(
              eventName,
              eligibility.capture()
            )

            if (!commands?.hasEligible()) {
              continue
            }

            const getSnapshot = captureRenderInput(
              systemContext,
              'payload' in raw ? raw.payload : undefined,
              'detail' in raw ? raw.detail : undefined
            )

            void interactionQueue
              .run(() => {
                if (!binding.cleanupRequested && commands.hasEligible()) {
                  return executionRegistry.execute(
                    eventName,
                    getSnapshot(),
                    commands
                  )
                }
              })
              .catch(console.error)
          }
        },
        { type: eventName }
      )

      return binding
    }

    const manager = sessionManager
    const binding: EventBinding = {
      inputSystem,
      cleanupRequested: false
    }

    const assertBound = () => {
      if (binding.cleanupRequested) {
        throw new FeatureRuntimeClosedError()
      }
    }

    let phase: 'start' | 'update' | 'end' = 'end'

    if (eventName.endsWith('.start')) {
      phase = 'start'
    } else if (eventName.endsWith('.update')) {
      phase = 'update'
    }

    const inputCallback: InputCallback = async (raw) => {
      assertBound()

      const source = {
        onCancel: raw.onPointerCancel,

        capture: () => {
          const resolve = captureInput(systemContext, raw)

          return () => {
            assertBound()

            return resolve()
          }
        }
      }

      const session = binding.stream?.name

      if (session) {
        await measureBrowserDragAsyncPhase(`feature:event:${eventName}`, () =>
          manager.handleSessionInput(
            session,
            phase,
            source,
            eventName,
            assertBound
          )
        )

        return
      }

      await runInputCommand(
        manager,
        eventName,
        source,
        sessionHandlers.command(eventName)
      )
    }

    binding.inputCallback = inputCallback
    eventBindings.set(eventName, binding)
    inputSystem.on(eventName, inputCallback)

    return binding
  }

  function inputEvents(key: string, hasSession: boolean) {
    return hasSession ? [`${key}.start`, `${key}.update`, `${key}.end`] : [key]
  }

  function registerFeatureHandlers(
    name: string,
    keyConfig: FeatureKeyMap,
    definition: FeatureDefinition
  ) {
    const hasSession = !!definition.session
    const hasExecution = !!definition.execution
    const interaction = featureRegistry.getInteraction(name)

    if (!keyConfig || !interaction) {
      return
    }

    const { priority, exclusive } = interaction
    const { cancelPolicy = SessionCancelPolicies.COMMIT_CURRENT } = definition
    const eventsToRegister = inputEvents(keyConfig, hasSession)

    if (hasSession && definition.session) {
      sessionManager.registerSession(
        keyConfig,
        name,
        priority,
        exclusive,
        cancelPolicy,
        definition.session
      )
    }

    if (hasExecution && definition.execution) {
      const execute = definition.execution

      for (const eventName of eventsToRegister) {
        executionRegistry.register(
          eventName,
          name,
          { priority, exclusive, executionMode: definition.executionMode },
          execute
        )
      }
    }

    const { inputSystem, systemContext } = corePackages

    if (
      !inputSystem ||
      !systemContext ||
      (hasSession && keyConfig.startsWith('render.'))
    ) {
      return
    }

    const bindings = eventsToRegister.map((event) =>
      registerEventBinding(event, inputSystem, systemContext)
    )

    // A failed attach must leave existing standalone commands unchanged.
    if (hasSession) {
      const stream = { name: keyConfig, events: eventsToRegister }

      for (const binding of bindings) {
        binding.stream = stream
      }
    }
  }

  function defineFeature<
    API extends Record<string, unknown> = Record<string, unknown>,
    State extends Record<string, unknown> = Record<string, unknown>,
    TaskInput = unknown,
    TaskResult = unknown
  >(
    name: string,
    keyConfig: FeatureKeyMap | undefined,
    definition: FeatureDefinition<API, State, TaskInput, TaskResult>
  ): { api: FeatureAPI<API>; dispose: () => boolean } {
    assertRuntimeOpen()

    if (
      definition.session &&
      definition.cancelPolicy === SessionCancelPolicies.FEATURE_DEFINED &&
      !definition.session.onCancel
    ) {
      throw new Error(
        `Feature ${name} uses feature-defined cancelPolicy without onCancel`
      )
    }

    if (
      definition.executionMode === 'immediate' &&
      (!definition.execution ||
        definition.session ||
        !keyConfig ||
        keyConfig.startsWith('render.'))
    ) {
      throw new Error('Immediate execution requires a one-shot input Feature')
    }

    if (!isPackagesSet && definition.execution && keyConfig) {
      for (const event of inputEvents(keyConfig, !!definition.session)) {
        const peer = pendingRegistrations.find(
          ({ keyConfig: key, definition: other }) =>
            key &&
            other.execution &&
            inputEvents(key, !!other.session).includes(event)
        )

        resolveExecutionMode(event, definition, peer?.definition)
      }
    }

    const api = featureRegistry.register(
      name,
      definition as FeatureDefinition<Record<string, unknown>>,
      keyConfig
    )

    const entry = featureRegistry.getRegistration(name)

    try {
      if (definition.task) {
        featureTaskRegistry.register(name, {
          priority: definition.priority ?? 0,
          exclusive: definition.exclusive ?? true,
          handler: definition.task as FeatureTaskHandler
        })
      }

      const hasSession = !!definition.session
      const hasExecution = !!definition.execution

      if ((hasSession || hasExecution) && keyConfig !== undefined) {
        if (isPackagesSet) {
          registerFeatureHandlers(
            name,
            keyConfig,
            definition as FeatureDefinition<Record<string, unknown>>
          )
        } else {
          pendingRegistrations.push({
            featureName: name,
            keyConfig,
            definition: definition as FeatureDefinition<
              Record<string, unknown>,
              Record<string, unknown>
            >
          })
        }
      }
    } catch (error) {
      unregisterFeature(name)
      throw error
    }

    return {
      api,

      dispose: () =>
        featureRegistry.getRegistration(name) === entry &&
        unregisterFeature(name)
    } as { api: FeatureAPI<API>; dispose: () => boolean }
  }

  function setCorePackages(
    packages: CorePackages,
    onBindingFailure?: (featureName: string) => void
  ) {
    assertRuntimeOpen()
    corePackages = packages
    isPackagesSet = true

    const failures: unknown[] = []

    for (const registration of pendingRegistrations.splice(0)) {
      try {
        registerFeatureHandlers(
          registration.featureName,
          registration.keyConfig,
          registration.definition
        )
      } catch (error) {
        failures.push(error)
        try {
          unregisterFeature(registration.featureName)
          onBindingFailure?.(registration.featureName)
        } catch (cleanupError) {
          failures.push(cleanupError)
        }
      }
    }

    if (failures.length === 1) {
      throw failures[0]
    }

    if (failures.length > 1) {
      throw Object.assign(new Error('Pending feature registration failed'), {
        errors: failures
      })
    }
  }

  function getFeature(featureName: string): FeatureAPI {
    if (!featureRegistry.has(featureName)) {
      throw new Error(`Feature "${featureName}" not found`)
    }

    return featureRegistry.getAPI(featureName)
  }

  function assertFeatureRemovable(featureName: string): void {
    if (
      executionRegistry.isFeatureActive(featureName) ||
      sessionManager.isFeatureActive(featureName) ||
      featureTaskRegistry.isActive(featureName)
    ) {
      throw new FeatureUnregisterError(featureName)
    }
  }

  function unregisterFeature(featureName: string): boolean {
    if (!featureRegistry.has(featureName)) {
      return false
    }

    assertFeatureRemovable(featureName)
    for (let index = pendingRegistrations.length - 1; index >= 0; index -= 1) {
      if (pendingRegistrations[index].featureName === featureName) {
        pendingRegistrations.splice(index, 1)
      }
    }

    executionRegistry.unregisterFeature(featureName)
    sessionManager.unregisterFeature(featureName)
    featureTaskRegistry.unregister(featureName)
    const removed = featureRegistry.unregister(featureName)

    cleanupUnusedEventBindings()

    return removed
  }

  function getFeatureRegistry(): FeatureRegistry {
    return featureRegistry
  }

  function getSessionManager(): SessionManager {
    return sessionManager
  }

  function invokeFeatureTask<Input, Result>(
    featureName: string,
    input: Input,
    options?: InvokeFeatureTaskOptions
  ): Promise<Result> {
    if (runtimeState !== 'open') {
      return Promise.reject(new FeatureRuntimeClosedError())
    }

    return featureTaskRegistry.invoke<Input, Result>(
      featureName,
      input,
      options
    )
  }

  function cancelFeatureTask(featureName: string, reason?: unknown): boolean {
    return featureTaskRegistry.cancel(featureName, reason)
  }

  /** Core lifecycle boundary, not a user-command or ordinary cancel path. */
  function disposeFeatureSystem(
    getSnapshot: () => SystemContextSnapshot
  ): Promise<void> {
    if (disposal) {
      return disposal
    }

    let complete!: () => void
    let fail!: (error: unknown) => void

    disposal = new Promise<void>((resolve, reject) => {
      complete = resolve
      fail = reject
    })
    runtimeState = 'closing'
    const draining = interactionQueue.close()

    sessionManager.abortRuntime()
    const tasks = featureTaskRegistry.dispose()

    // The shared completion is installed before abort/off can reenter disposal.
    void (async () => {
      const errors: unknown[] = []

      for (const eventName of [...eventBindings.keys()]) {
        try {
          removeEventBinding(eventName)
        } catch (error) {
          errors.push(error)
        }
      }

      await draining
      try {
        await sessionManager.disposeRuntime(getSnapshot)
      } catch (error) {
        errors.push(error)
      }

      await tasks
      for (const name of featureRegistry.getFeatureNames()) {
        try {
          unregisterFeature(name)
        } catch (error) {
          errors.push(error)
        }
      }

      pendingRegistrations.length = 0
      corePackages = {}
      isPackagesSet = false
      if (errors.length > 0) {
        throw errors[0]
      }

      runtimeState = 'closed'
    })().then(complete, (error) => {
      runtimeState = 'failed'
      fail(error)
    })

    return disposal
  }

  /** Core calls this only after every old runtime owner has completed cleanup. */
  function beginFeatureSystemRuntime(): void {
    if (runtimeState !== 'closed') {
      throw new FeatureRuntimeClosedError()
    }

    interactionQueue.beginRuntime()
    featureTaskRegistry.beginRuntime()
    sessionHandlers = createSessionInputs()
    sessionManager = new SessionManager(sessions, sessionHandlers)
    disposal = null
    runtimeState = 'open'
  }

  return {
    defineFeature,
    setCorePackages,
    getFeature,
    assertFeatureRemovable,
    unregisterFeature,
    getFeatureRegistry,
    getSessionManager,
    invokeFeatureTask,
    cancelFeatureTask,
    disposeFeatureSystem,
    beginFeatureSystemRuntime
  }
}

export type FeatureSystem = ReturnType<typeof createFeatureSystem>
export const {
  defineFeature,
  setCorePackages,
  getFeature,
  assertFeatureRemovable,
  unregisterFeature,
  getFeatureRegistry,
  getSessionManager,
  invokeFeatureTask,
  cancelFeatureTask,
  disposeFeatureSystem,
  beginFeatureSystemRuntime
} = composeFeatureSystem(sharedSessions, sharedExecution, sharedTasks)

export { FeatureRegistry } from './feature-registry.js'
export { SessionManager } from './session-manager.js'

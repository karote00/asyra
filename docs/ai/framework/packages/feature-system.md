# Package: @asyra/feature-system

## Responsibility

Feature registration, execution ordering, exclusivity, session lifecycle, and
programmatic non-transactional task lifecycle.

## Current Position

Owns execution and session sequencing, programmatic task admission and
cancellation for the owning runtime.

## Rules

- Feature handlers should mutate state through defined API boundaries, not deep package internals.
- Session updates should remain deterministic and cancellable.
- Priority and exclusivity are explicit per feature.
- Active feature execution should run one-by-one with deterministic ordering.
- Before running next action, current active session must be cancelable.
- Async feature handlers are allowed, but runtime must guard against stuck sessions.
- One interaction runtime serializes ordinary commands, session start/update/end,
  and cancellation without event coalescing. A one-shot input Feature may declare
  `executionMode: 'immediate'`: it never enters the queue and begins synchronously
  when idle. If a handler is already running, settle that handler, finalize the
  existing session using its cancel policy, then execute. Pending ordinary work
  cannot interleave. Overlapping immediate invocations are ignored, not retained.
  This execution boundary does not replace Factory history state or session logic.
- Execution participants sharing an event must agree on mode. Immediate mode is
  not valid for session or renderer-event Features. Failure or runtime closure
  during finalization stops the immediate command; disposal drains active work.
- A programmatic task is a targeted, non-mutating async Feature boundary. It
  owns one Feature-created `AbortSignal`, rejects overlap for the same Feature,
  and never opens a canonical transaction around external wait time.
- Each `createFeatureSystem(() => factory.getTransactionOwner())` owns its
  Feature registry, session manager, task admission and reset lifecycle.
  Use the owning Core for session access, task invocation and cancellation.
  Independent interactions require independent Factory transaction owners.
- Default `SessionManager` lifecycle entry points and one-shot commands share the
  default transaction owner's interaction runtime. Multiple `SessionManager`
  instances may own separate registrations, but they participate in one active
  session runtime: starting a registered session first cancels the current
  active session, including one owned by another manager instance.

## Runtime Contracts

1. Execution

- resolve candidates by trigger/event
- sort by priority deterministically
- apply exclusivity policy before running handlers

2. Session lifecycle

- `start` opens active session context
- A pointer start may include a contact signal. Its interruption enters
  the same interaction queue and applies the admitted session's cancellation
  policy. An old signal cannot cancel a replacement session.
- `update` runs while session remains active
- `end` finalizes session
- `cancel` settles the active session under its cancellation policy before
  the next conflicting action. Interrupting a session does not imply rollback.
- Import `SessionCancelPolicies`, `SessionCancelPolicy` and `SessionCancelOutcome`
  directly from `@asyra/utils`. Utils owns their pure shared definitions; Feature
  System owns execution. Neither Feature System nor Core re-exports this contract.
  The policy type derives from all three values; the outcome type derives only
  from `ROLLBACK` and `COMMIT_CURRENT`, never `FEATURE_DEFINED`.
- Every Feature starts with commit-current. Discuss any exception and get
  explicit product approval before introducing user-driven rollback, including
  a feature-defined outcome. Document the scenario and prove its effects on
  all participants, existing previews and History. ACID failure recovery remains
  mandatory regardless of this decision.
- `cancelPolicy` defaults to `SessionCancelPolicies.COMMIT_CURRENT`; explicit
  alternatives are `SessionCancelPolicies.ROLLBACK` and
  `SessionCancelPolicies.FEATURE_DEFINED`. Values remain `commit-current`,
  `rollback` and `feature-defined`; transaction/history semantics are unchanged.
- the public `SessionManager.registerSession(...)` boundary preserves its legacy
  five-argument `(name, feature, priority, exclusive, handler)` form with the
  default commit-current policy; the additive six-argument form accepts an
  explicit policy before the handler
- `feature-defined` requires `onCancel` and must return `rollback` or
  `commit-current`
- a user-driven commit-current interruption receives `onEnd` with
  `detail.cancelled = true`, allowing the normal finalization path to convert
  the current preview into one undoable commit
- explicit rollback, feature-defined cancellation, and forced failure cleanup
  use `onCancel`; definitions without `onCancel` receive `onEnd` as the legacy
  cleanup fallback
- if any participant requests rollback, the complete transaction rolls back

3. Programmatic task lifecycle

- `definition.task(input, { signal })` declares non-transactional async Feature
  work such as provider planning.
- `invokeFeatureTask(name, input, { signal? })` creates a distinct
  Feature-owned signal and forwards optional caller abort into it.
- only one task per Feature may be active; overlapping invocation rejects with
  `FeatureTaskActiveError` and stable `FEATURE_TASK_ACTIVE` code rather than
  creating another queue.
- `cancelFeatureTask(name, reason?)` cooperatively aborts the active signal and
  returns `false` when no task is active.
- settlement removes the caller abort listener and active ownership on success
  or failure.
- programmatic tasks must not mutate canonical state. They prepare detached
  work that a later app-owned transaction boundary may accept and execute.

4. Error behavior

- one feature failure should not corrupt runtime state
- handler errors and `FeatureHandlerTimeoutError` always request rollback,
  independently of cancel policy
- timeout aborts the active session `detail.signal` before rollback; async
  handlers must check that signal after awaited work and before any mutation
- abort is cooperative: JavaScript cannot forcibly stop an already-running
  Promise, so a handler that ignores the signal may continue its own code even
  though its transaction has already failed
- every started participant receives cleanup opportunity, then the first actual
  error is rethrown
- one-shot executions use `runTransaction(..., { failureKind: 'handler-error' })`
  and stop lower-priority handlers after the first failure
- the exported `withTransaction(...)` utility commits only after synchronous or
  asynchronous success; throw or rejection requests rollback and rethrows the
  original failure

5. Registration lifecycle

- `defineFeature(...)` returns its existing `api` plus a `dispose()` handle that
  delegates to `unregisterFeature(name)`.
- `unregisterFeature(name)` returns `false` when the feature is missing and does
  not touch unrelated registrations.
- active one-shot execution, a pending async session start, an active session,
  or an active programmatic task rejects unregister with
  `FeatureUnregisterError` and stable `FEATURE_IN_USE` code before partial
  cleanup.
- successful unregister removes the feature registry entry, pending
  registration, execution handlers, session handlers, input listeners, and
  reactive renderer-event subscription owned by that feature.
- features sharing one trigger keep one transport listener/subscription until
  the final participant is removed.
- when a shared execution/session sequence is already iterating, a participant
  successfully unregistered before its own handler starts is skipped and cannot
  emit a stale side effect from the captured sequence.
- `FeatureDefinition.registration` may declare stable owner metadata and opaque
  graph dependencies. A hard dependency uses `unregister-source`; ordinary app
  features may omit this metadata.
- registration metadata does not change feature priority, exclusivity, session,
  cancel, or execution semantics.

## Explicit Runtime Disposal

- `disposeFeatureSystem(getSnapshot): Promise<void>` is a lifecycle-owner
  boundary, not a Feature command or ordinary cancel. It synchronously closes
  queue/task admission, aborts owned signals, detaches input/render bindings,
  rejects waiting queue operations, and awaits already-started commands, tasks,
  session handlers, and cleanup. Reentrant or repeated calls share completion.
- Active sessions use forced rollback through the ordinary transaction owner,
  even when their user-interruption policy is commit-current. Task rejection
  alone is settlement, not a cleanup failure. Canonical state and history are
  not cleared by Feature System.
- Real handler promises remain tracked after a timeout race rejects. Disposal
  cannot complete until those promises settle. There is no forced Promise
  termination or timeout-success fallback; cleanup failure keeps admission
  closed and rejects disposal. A never-settling handler blocks reconstruction.
- Successful disposal removes definitions, pending registrations and transport
  bindings. `beginFeatureSystemRuntime(): void` starts a clean Feature generation
  only after successful disposal; the Core lifecycle must finish other owner
  cleanup before calling it. The initial generation is already open for
  compatibility. This is not a complete App reset API by itself.
- Queue runners and SessionManagers capture their generation. Retained old
  managers/callbacks reject with `FeatureRuntimeClosedError` and code
  `FEATURE_RUNTIME_CLOSED`; old definition disposal handles cannot unregister
  a same-named successor Feature. Old arbitrary Feature API functions still
  require their App/Core lifetime guard; this boundary is not a code sandbox.
- Ordinary load, destroy, cancellation and unregister do not implicitly invoke
  disposal. Direct App/Core reconstruction integration remains a separate step.

## App-Level Rules

- Keep feature handlers focused on interaction logic.
- Put data mutations in app/common APIs called by feature handlers.
- Avoid direct context singletons in features when API wrapper exists.
- For common app flows, use `defineFeature` / `getFeature` from the `@asyra/core` facade.

## Validation Checklist

- Priority/exclusive behavior is deterministic and explicit for every
  execution, session, and task Feature.
- Switching tools or conflicting actions handles active session correctly.
- Long-running async feature logic does not lock future execution.
- Programmatic task tests prove no canonical transaction, overlap rejection,
  cooperative abort, listener cleanup, and active-unregister protection.
- Tests must distinguish normal end, cancel, rollback, commit-current, handler
  error, and timeout.
- Feature unregister tests must prove pending, execution, session, input, and
  renderer-event resources leave no stale behavior after unregister/redefine.

## Authoring a Feature

Start with the product intent, the owning Core's Feature registry and the
existing common API. Keep orchestration in the Feature and canonical mutations
in the owning API. Choose the lifecycle that matches the work.

- Use one-shot execution for a discrete command.
- Use a session for a start, updates and an end. Specify how interruption
  settles the current preview under the approved cancellation policy.
- Use a non-transactional `task` for asynchronous preparation. Call
  `invokeFeatureTask` on the owning Core and use `cancelFeatureTask` to
  request cooperative cancellation. Let the task settle before admitting
  another invocation of that Feature. Return detached data. A later accepted
  edit owns its own transaction.

Declare priority and exclusivity. Exercise competing Features, cancellation,
cleanup and the intended [history boundary](../rules/data-flow-and-transactions.md#audit-an-action)
through the public path. For tasks, prove that no canonical write or transaction
occurs, including after abort. Apply the [validation checklist](#validation-checklist).

## Gesture input

Recognized gesture phases capture their input snapshot at admission so a tap
can deliver distinct start and end states in one turn. An interrupted contact
cancels only its own session through the existing cancellation policy. A late
abort cannot cancel a replacement session. Immediate execution keeps its
existing overlap policy.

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
- Execution participants sharing an event must agree on mode, defaulting to
  `queued`. Validate the actual event names both before and after binding.
  A definition with both execution and session handlers binds its execution
  to the three phase events. Only a one-shot input Feature can declare
  immediate mode. A separate session can share the same start event.
  Failure or runtime closure during finalization stops the immediate command.
  Disposal drains active work.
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
  session runtime. An admitted start cancels the current active session,
  including one owned by another manager instance.
- Input commands and new session starts require at least one enabled participant
  at receipt and again before interrupting a session. A fully disabled binding
  stays registered and consumes no queue or immediate slot. An admission
  check can return `undefined` when the input loses eligibility while waiting.
  The manager then skips both cancellation and execution. An enabled handler
  returning `null` still runs after the previous session has settled.
- Disabling a participant after admission to a running session leaves its
  update, end and cancellation callbacks intact.

## Input snapshots

- At receipt, the input callback has already mapped the event into System
  Context. Capture only the mapped mouse and modifier fields using
  `getManagedProperty`. Keep the normalized event in `snapshot.inputEvent`
  and its command data in `snapshot.detail`. Copy plain records and arrays.
  Opaque handles such as an event target retain their identity.
- Recheck eligibility before interrupting a session. Settle the previous
  transaction and check again before reading live context. Pass the captured
  keys to `getSystemContextSnapshot(exclude)` so System Context skips their
  reads and copies. Combine the remaining fields with the sample once per
  dispatch. All participants share that snapshot, including mixed starts.
  Tool, selection, permissions and viewport state reflect preceding work.
  Input data cannot override those fields.
- A renderer event retains its hit payload, detail and mapped input at
  receipt. Resolve the remaining context when its queued command runs.
  Renderer events keep their existing ownership filter and queue policy.
- A session keeps its start input until a complete update succeeds. Normal
  release uses the release input. On interruption or update failure, cleanup
  gets the last successful input with cancellation metadata and the session
  signal. An incoming command's coordinates and detail stay with that command.
  Explicit lifecycle calls use caller-provided snapshots. Direct cancellation
  may supply context and cancellation metadata while the session owns its input.
- A pointer-bound start subscribes at receipt. A matching `pointercancel`
  follows prior work through the interaction queue, including a pending start
  or update. Only that start's session can be interrupted. Cleanup uses the
  last successful sample, `detail.cancelledBy === 'pointercancel'` and the
  existing cancellation policies. It never dispatches a release command or
  opens a transaction. The subscription stays outside the snapshot.

## Runtime Contracts

1. Execution

- resolve candidates by trigger/event
- sort by priority deterministically
- read a frozen priority and exclusive pair with `getInteraction(name)` on the
  receiving Feature Registry. An absent or unbound Feature returns `undefined`.
  Runtime settings stay separate from the entry returned by `getRegistration`
  and `getAll`. Registering a name again starts with the new definition's values.
- `updateInteraction(name, patch)` replaces the pair only after validating a
  finite priority and boolean exclusive flag. A missing binding rejects the
  update. A pending input binding uses the latest pair when attached.
- At receipt, retain the ordered registrations and their exclusivity for this
  input. Later additions and configuration changes apply to subsequent inputs.
  Removal or disablement before invocation disqualifies a candidate, even if
  the name is reused or enabled again. Check eligibility before cancellation
  and again when it settles.
- An execution on a session start shares the listener, dispatch and snapshot
  with that start. An eligible immediate execution at receipt schedules the
  shared start through the immediate runner. Otherwise use the ordinary
  queue. Merge the two ordered lists by descending priority
  and then by registration order across both kinds. An exclusive handler stops
  later candidates only when its result is neither `null` nor `undefined`.
- Start opens one transaction. Close it after dispatch if no session starts.
  Otherwise the session owns that transaction through completion or
  cancellation, including changes made by executions at start.
- Updates and finalizers run only the admitted session participants in start
  order. Use the active session directly without looking up command candidates.
  Direct Session Manager lifecycle calls only drive session handlers.
- A phase received while start is pending follows that start's result.
  A phase with no matching operation, or one whose start declined, may run
  an independent command in its declared mode. A declined start releases
  an eligible immediate command as soon as its transaction settles.
  Phases belonging to a failed, interrupted or completed operation cannot
  start a command or advance a successor. This includes a failed input sample
  at start. Removing the last session handler preserves that rule while a
  command still uses the stream. Detaching the stream releases its claim.
  A fresh start releases the previous operation's claim on future inputs
  even if all start handlers are disabled. It cannot displace a pending
  or active session in that case.

2. Session lifecycle

- `start` opens active session context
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
  explicit policy before the handler. A feature name can occur only once per
  session registration group because it identifies the participant's state.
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
- if reading an update or end sample or its live context fails, settle
  the owning session in queue order. Use its last successful sample for
  cleanup, request rollback and propagate the original failure
- timeout aborts the active session `detail.signal` before rollback; async
  handlers must check that signal after awaited work and before any mutation
- abort is cooperative: JavaScript cannot forcibly stop an already-running
  Promise, so a handler that ignores the signal may continue its own code even
  though its transaction has already failed
- every started participant receives cleanup opportunity, then the first actual
  error is rethrown
- standalone one-shot executions use `runTransaction(..., { failureKind: 'handler-error' })`
  and stop lower-priority handlers after the first failure
- A shared start or update failure forces session cleanup and rollback. An
  end failure skips later commands, runs all remaining finalizers and rolls
  back once. The first failure is rethrown after cleanup.
- the exported `withTransaction(...)` utility commits only after synchronous or
  asynchronous success; throw or rejection requests rollback and rethrows the
  original failure

5. Registration lifecycle

- `defineFeature(...)` returns its existing `api` plus a `dispose()` handle that
  removes only the original registry entry, even if the same definition is reused.
- `assertFeatureRemovable(name)` checks the same execution, session and task
  owners as unregister. Core uses it during graph preflight and reports
  `REGISTRATION_IN_USE` before any dependent resource is detached.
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
  the final participant is removed. A successfully bound session keeps its
  start, update and end listeners together until the last session or phase
  command unregisters. A standalone command alone creates no extra listeners.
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
  even when their user-interruption policy is commit-current. If the disposal
  snapshot fails, cleanup uses the session's last successful input, rolls back
  the transaction and reports the original snapshot failure. Task rejection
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
- Use `core.defineFeature` and `core.getFeature` on the same Core instance.
- Binding failure releases the failed Feature and any partial listeners.
  Deferred failures propagate to startup. Other registrations keep their bindings.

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

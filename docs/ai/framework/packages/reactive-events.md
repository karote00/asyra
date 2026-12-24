# Package: @asyra/reactive-events

## Instance ownership

Use `createEventRegistry()` for an independent custom event namespace.
Each scoped registration has a unique delivery identity, including after
reset, so replay cannot cross generations. The default registry retains
name-based delivery. Transaction completion follows the originating owner
even when asynchronous work in another editor finishes first.

## Responsibility

Provide typed cross-package event communication.

## Owns

- event type definitions
- publish/subscribe APIs
- typed payload contracts for shared events
- render pointer event contracts (`render.pointer.*`, `render.pointer.capture.*`)
- public transaction boundary depth and nested rollback-only state
- synchronous transaction-owner bridge used by the default Factory
- batch-only transaction owner handoff and ordered observer batch delivery
- synchronous state-owner apply acknowledgement and transaction replay context

## Must Not Own

- domain policy decisions
- package-internal state machines
- app UI state

## Rules

- Cross-package communication should use typed events or core request APIs.
- Progressive replay gives each slice a rendering opportunity. The default
  paint adapter waits for an animation frame, then resumes in a host task after
  rendering. It waits for another refresh only when animation frames are the
  only available host scheduler. Atomic replay bypasses this boundary.
- Event names and payloads are framework contracts.
- Avoid ad-hoc untyped payloads for core event channels.
- Event registration storage should use shared `@asyra/utils` registry primitives (`MapRegistry`) instead of duplicating registry infrastructure.
- Framework-level event modules must not encode preset/app-specific system-context key mappings.
- Preset/app may register their own domain events through event registration APIs when opinionated behavior is needed.

## Extension Points

- add event module namespaces for new domains
- add typed publish/subscribe helpers for new event families
- register app/preset custom events via `eventRegistry.register(event)` where `event` can be a name string or an `EventDefinition`
- keep `eventRegistry.register(event)` as the reactive-events owned registration API; `@asyra/utils` provides storage primitives, not a separate event-level `register(...)` API
- duplicate event registrations are rejected (event names must be unique)
- Each registration owns its publications. Reusing a name isolates both live
  and buffered deliveries from the previous registration. The shared registry
  also accepts live Framework events without a registration identity. Those
  events cannot be replayed safely to a new registration.

## Transaction Boundary Contract

- `startTransaction()` opens or nests a transaction for the currently resolved
  `TransactionOwner`; only that owner's outer boundary is forwarded.
- `endTransaction(options?)` defaults to commit.
- `rollbackTransaction(failure?)` requests rollback; any nested rollback latches
  the complete outer transaction for that same owner as rollback-only.
- `runTransaction(callback, options?)` supports synchronous and asynchronous
  callbacks, commits success, rolls back thrown/rejected work, and rethrows the
  original failure when rollback succeeds.
- `options.failureKind` classifies callback failure; the default is `explicit`.
- End/rollback at depth zero is a no-op and emits no phantom boundary.
- Owner finalization is synchronous so validation and rollback failures reach
  the caller instead of being swallowed by observer delivery.
- `TransactionOwner` exposes only `updateTransactionBatch(...)`.
  `updateTransaction(...)` is a batch-of-one convenience, not a second owner
  implementation. Owner-issued change batches retain their values through
  Reactive Events and Factory. Ordinary field delivery does not clone, freeze,
  detach or snapshot event data. App consumers neither prepare a second batch
  nor declare frozen data trustworthy; they use the existing Core intent and
  observation APIs. Structural admission and external transport are separate
  owners, not preprocessing for every editor change.
- Canonical replay/apply owners use `subscribeToSynchronousEvent(...)`; an apply
  exception reaches Factory synchronously and can become `rollback-failed`.
  Ordinary RxJS subscribers remain observation/diagnostic consumers and are not
  canonical mutation acknowledgements.
- computed data events are ordinary local, observer-only Render projection.
  Scalar computed publishers delegate to the same observer batch-of-one route;
  neither scalar nor batch computed output enters a synchronous canonical owner
  or shared transaction. Canonical raw element data uses its separate
  `UPDATE_ELEMENT_DATA` event.
- A synchronous owner is acknowledged as applied when it returns `void`/`true`;
  it returns `false` when the requested write is a semantic no-op. If it mutates
  canonical state and then must throw, it calls
  `acknowledgeTransactionReplayApplied()` before throwing; a throw before that
  acknowledgement is treated as pre-apply failure and receives no restoration
  plan.
- Replay failure acknowledgement is scoped by `runInTransactionReplayMode(...)`;
  `isTransactionReplayApplied()` exposes the current replay context to the
  Factory replay engine, while
  `wasTransactionReplayApplied(error)` lets Factory distinguish pre-apply from
  applied-then-failed without replacing the original thrown error.
- `runWithTransactionOwner(...)` temporarily scopes replay boundary calls to a
  consumer-owned Factory. It does not replace the registered default owner or
  share the default owner's active depth/rollback latch.
- `TransactionEventTypes.TRANSACTION_STATUS_CHANGED` is the centralized status
  event contract; event observers are diagnostics, not the transaction owner.
- A `ReplaceLatestHistoryCandidate` may include owner-issued `eventKeys` aligned
  with its ordered events. The keys identify owner evidence across sparse
  gesture frames without requiring Factory to inspect payload identity.

## Validation Checklist

- Publisher and subscriber payload types stay aligned.
- Event contracts are versioned/deprecated deliberately.
- Removing an event has migration notes in docs.

## Canonical Scene Tree projection

`publishLocalSceneTreeChanges` publishes the owner's completed change batch
under the existing `SCENE_TREE_CHANGED` event identity, with an instance-local
`projectionOwner` symbol for consumer isolation. Every applied, typed and ordinary
projection listener consumes current changes synchronously. Computed batches
expire on dispatch, including during a long gesture. A new subscriber reads
current state from Scene Tree and receives subsequent changes only. There is
no transaction queue for presentation and no replay of the last preview.

Canonical submissions use `updateTransactionBatch`. The active transaction
owner holds reversible occurrences and returns accepted batches at successful
outer settlement. The event bus then notifies committed observers in original
order. An owner closing an inner boundary or rolling back returns undefined.
Without an owner the caller has no journal and events are delivered directly.
Local property projection uses the originating manager as dispatch context.
That object never enters saved data or the transport payload.

During synchronous replay, a canonical owner can pass a complete owner-issued
restoration batch to `acknowledgeTransactionReplayApplied`. The batch describes
its actual pre-apply values; repeated acknowledgements without a batch preserve
that evidence. Factory consumes it for failed Undo/Redo restoration. Ordinary
handlers without this optional acknowledgement retain the prevalidated static
inverse contract. Applied-then-failed nested calls preserve evidence only within
the same replay lifetime; later calls cannot inherit it from a reused error.

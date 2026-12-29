# Rule: Data Flow and Transactions

Read the [required lifecycle and mode diagrams](../ARCHITECTURE.md#required-edit-and-presentation-lifecycle) before changing any of these paths. They take precedence over older delivery examples during the refactor.

## Data Flow

- Intent path: Any Input / UI Action / Command -> Feature -> API -> State ->
  Render/UI.
- Intent sources include humans, machines, UI actions, automation, AI, devices,
  and external commands.
- State-application path: Load / Replay / Remote Update -> Validate / Resolve ->
  Apply API -> State Owner -> Projections.
- Transactions are mutation boundaries between API orchestration and state
  owners, not independent product-intent stages.
- Feature System owns execution, sessions, programmatic tasks and cancellation.
- Features must mutate or query framework state through app/common APIs or core facade APIs.
- Choose the [Feature lifecycle](../packages/feature-system.md#authoring-a-feature)
  for the trigger, priority and exclusivity policy. A programmatic task only
  prepares detached data. It must not mutate canonical state or hold a
  transaction across an external wait.
- Load, undo/redo replay, and remote synchronization are not new product
  intents; they must use their owning migration/validation/apply pipeline rather
  than introduce another feature-decision runtime.

## Ownership controls

These seven principles govern the complete operation, regardless of the
package, caller or implementation technique.

1. Packages communicate through contracts. A package root receives events
   and passes them inward without exposing another package's implementation.
2. Layers depend only on the capability they use. A component can report an
   edit through an injected callback without knowing its manager or root.
3. Give each responsibility one entrance and exit. Submission and lifetime
   changes must reach those same boundaries in a batch.
4. Use one method for the same action. Preserve the owner's decisions,
   including identity, placement and the order of repeated field writes.
5. Reuse the flow for individual and composed calls, history and remote
   application. Allow nested transactions to settle at the outer boundary.
6. Express differences in policy through options. Discuss any need for a
   genuinely separate flow before adding one.
7. Trust the result of the responsible owner. Validate external input once
   at its boundary. A later check needs a specific invalidating event,
   such as a listener replacing the component between two writes.

## Event Ownership Rule

- Framework event contracts must stay domain-agnostic and must not assume app/preset-specific system-context keys.
- System-context key updates should use managed-property APIs (`core.setSystemProperty` / `core.getSystemProperty`) unless an app/preset explicitly defines its own event contract.

## Transaction Rule

- APIs that mutate model data should be transaction-bounded.
- Group logically-related mutations in one transaction.
- One intended user action should create one intended undo commit.
- A bulk action uses the same transaction journal and undo stack as any other
  action. State-owner before/after or add/remove events are the reversible
  evidence; do not create an AI-specific, bulk-specific, or parallel
  forward/inverse history artifact for the same action.
- Successful state-owner apply must not trigger a second full-document
  save/equality/finalize/evidence-clone pass merely to reconstruct action
  History. Required mutation-time detachment and inverse registration remain
  owned by the ordinary state-owner and transaction contracts.
- Use `runTransaction(...)` for finite synchronous or asynchronous work so
  success commits and thrown/rejected work rolls back automatically.
- Use manual `startTransaction()` / `endTransaction(...)` boundaries only when
  an interaction intentionally spans multiple input events.
- Session updates that are part of the intended user action may remain undoable;
  the outer session boundary still groups them into one undo commit. A feature
  may use non-undoable interim writes only when those writes are genuinely not
  part of the action history.
- `undoable: false` excludes a mutation from ordinary undo history but does not
  exclude it from failure rollback.
- `rollbackable: false` opts out of failure rollback, but an event that remains
  undoable still requires an inverse contract. A documented intentionally
  irreversible commit-safe effect must set both `rollbackable: false` and
  `undoable: false`.
- Local computed data goes directly to Render, UI Context and local observers.
  Each batch expires during dispatch. The transaction holds canonical changes only.
- `sharedDelivery` selects timing on the local shared channel. Its default is
  `transaction-end`. Explicit `immediate` allows structural dependencies such
  as a newly created layer to appear during an open action. Both modes wait
  for successful history settlement before any document publication.
- A source slice preserves local ordering. Sealing a synchronous handoff or
  reaching a progressive rendering boundary grants no permission to send.
- Publication batching defaults on. A dependent interaction may explicitly
  configure `batchPublications: false` before its first mutation so each
  immediate or transaction-end source boundary settles separately. Factory
  retains that source-delivery order for Undo/Redo without splitting the
  action's one History entry.
- Factory preserves every app-authored semantic change in order. It does not
  collapse or deduplicate sequences such as A -> B -> C -> B by default.
- A continuous gesture may explicitly opt into local `replace-latest` History
  staging with one gesture key. The canonical state owner must provide a
  complete owner-issued History candidate bundle for each staged sample.
  Factory trusts that owner-issued data rather than revalidating its payload
  shape, identity fields, or owner semantics. Owner-issued event keys correlate
  evidence across sparse samples, so Factory retains the first `before` and
  latest observed `after` for each key even when a later frame omits unchanged
  fields. Factory then materializes one ordinary state-owner-backed History
  action when the outer transaction commits. If the owner supplies the option
  without a candidate, History remains ordinary and append-only instead of
  Factory rejecting the handoff.
- Replace-latest staging metadata is local transaction control. It must not
  enter canonical payloads, shared publications, collaboration wire data,
  persistence, or replay payloads. Mutations without the explicit option keep
  append-only History semantics.
- Commit-current interruption finalizes the latest complete staged bundle.
  Rollback discards staged History and restores canonical state through the
  rollback contract.
- State-owner batching must preserve effective `rollbackable`, `shared`, and
  `sharedDelivery` semantics and partition changes whose options differ.
- An exclusive synchronous owner can opt into the `atomic` scope of
  `subscribeToSynchronousEventBatch` for a complete, delivered transaction-end
  batch of reversible numeric property fields. Factory runs Undo in reverse
  occurrence order and Redo in forward order. After all owner writes finish,
  event observers receive the original individual events in that order.
  Reading another affected field from the first event sees its settled value.
  Individual setters and validation still run in sequence. Restoration uses
  actual writes, including writes reported before an exception. Shared delivery
  keeps every recorded occurrence, even for an already satisfied local value.
  The default `window` scope, extra synchronous owners, custom replay handlers,
  custom inverses, layered changes and explicit group or progressive boundaries
  keep their existing dispatch rules.
- Cross-store mutations must be coordinated through API boundaries that preserve scene-tree, props-manager, selection, and render consistency.

## Current Local ACID Guarantee Boundary

- Atomicity: failed, explicitly rollback-cancelled, or validation-rejected
  transactions replay all recorded rollbackable inverses in reverse journal
  order. Rollback creates no undo/redo entry and emits no normal user-action
  completion. User-driven interruption defaults to commit-current instead.
- Consistency: synchronous validators registered on the owning Factory run in
  registration order before a requested non-empty commit. Invalid results,
  thrown validators, and asynchronous validators cause rollback; rejected async
  results are observed rather than leaking an unhandled rejection. Canonical
  selection is applied before this phase, while its shared projection may still
  be pending.
- Isolation: Feature session/command operations use one interaction queue so
  mutations do not interleave. Active preview may still be visible to Render/UI.
- Durability: local runtime commit ends at Factory settlement and does not
  automatically capture or save a complete document through Core. An app may
  compose a separate persistence or publication-acknowledgement owner.
  `committed`, transport-retained, socket-accepted, and backend-durable remain
  separate states; none may redefine the local transaction or private History
  boundary.
- Transaction status payloads retain the transaction id and counts captured for
  their own outcome even when publication/completion observers commit another
  action reentrantly.
- Nested rollback marks the complete outer transaction rollback-only; unmatched
  end/rollback calls at depth zero are no-ops.
- Nested undo/redo validates and records an inverse restoration plan per replay
  output, independently from the mutation journal. Plans are retained after a
  confirmed semantic apply or explicit applied-then-failed acknowledgement and
  execute in reverse apply order; successful no-op and pre-apply failure retain
  no plan.
- Canonical selection replay is Factory-instance-local and targets the
  SelectionManager injected into the owning Core. Preset subscriptions own
  projections, not canonical rollback correctness.
- If one inverse fails, Factory attempts the remaining inverses, reports
  `rollback-failed`, closes the transaction, forbids persistence, and throws the
  rollback error to the caller.
- A custom inverter output must be a non-null event object with a string event
  type. Invalid output is one aggregated inverse failure, not permission to
  abort replay of the remaining journal.
- Canonical state owners acknowledge replay synchronously; a state owner that
  mutates and then throws must acknowledge after the mutation, while a normal
  mutation return is acknowledged automatically and a semantic no-op returns
  `false`. Deleted scene-tree
  and property instances are restored from owner-managed deleted maps. Scene
  hierarchy replay also restores the recorded parent and child index; an apply
  exception is a rollback failure, not an observer-only error.
- Scene-tree replay resolves the key owner before apply: Element-owned metadata
  and flags use `Element.set`, while computed-only values use the computed/property
  owner path.
- Scene-tree add/remove collapses internal initialization, parentId, children,
  and computed setter changes before publishing the transaction journal. The
  explicit ADD/REMOVE event is the one graph-restoration owner, preventing
  hierarchy replay from inserting or removing a child twice.
- Transaction journal snapshots preserve declared `DataTypes`, including
  symbol and nested `undefined` values; custom output inverters must produce at
  least one reversible event before their primary replay output is applied.
- Canonical journal events and local shared-delivery payloads are deeply
  detached at mutation time, so caller-owned mutation cannot rewrite a pending
  flush or the inverse used to compensate an immediate projection.
- Feature timeout aborts the session signal before rollback. Async handlers must
  cooperatively reject post-abort writes after each await boundary.
- This is local application-layer ACID-inspired behavior, not database
  serializable isolation. It does not lock external processes or remote clients.

## Required Terminology

- `rollback`: reverse an uncommitted failed or explicitly discarded
  transaction; it must not create a normal undo/redo history entry.
- `undo`: reverse a successfully committed user-action history entry.
- The reusable framework cooperative render policy defaults to `progressive`;
  a caller may explicitly select `atomic` when the complete canonical mutation
  and projection must settle before a dependent mutation begins.
- Progressive Undo/Redo reuses the same canonical replay and one outer
  transaction. DataTransact uses the source History entry's recorded progressive
  slice boundaries or already-delivered immediate owner-batch boundaries.
  Compatible consecutive single-element Scene events inside one source boundary
  return to the plural Scene owner apply in batches of at most 32. Recorded
  progressive boundaries remain exact render boundaries; immediate source
  boundaries remain ordered while shared evidence is grouped into publication
  windows of at most 512 distinct work items and the default render slice
  coalesces completed projection up to 1,024 distinct work items. Ordered ids
  are the work identity when present and delivery identity is the fallback.
  `maxItemsPerSlice` may override that positive render budget. This does not
  create per-slice History.
  Browser scheduling belongs to the reusable
  `@asyra/reactive-events` adapter, not DataTransact or an app-local duplicate.
- `cancel`: stop an active session; user-driven interruption defaults to
  commit-current, while its policy may choose rollback or feature-defined
  behavior for a true discard.
- `committed`: accepted by the runtime transaction owner.
- `persisted`/`durable`: acknowledged by the explicit external persistence
  owner; runtime commit or local transport retention alone does not imply
  persistence durability.

## Shared and Network Boundary

- Rolled-back transaction-end shared changes are discarded before delivery.
- A registered transaction-end append failure before application requests
  rollback, restores the provisional history transition, leaves no final
  undo/history or normal completion effect, and propagates the delivery error
  after restoration. Any already-delivered prefix from that flush is
  compensated once in reverse order.
- A failed action or replay restores local deliveries in reverse order. Discard
  every prepared document publication, including completed progressive windows.
  Peers see neither the rejected edit nor local compensation.
- Optional collaboration consumes ordered publications after successful
  settlement. Preserve channel payload identity, slice boundaries and bounded
  transport windows. A transport failure cannot undo the committed local edit.
  The collaboration owner handles retries after accepting the handoff.
- Transport publication identity is correlation metadata, not a pointer to a
  second local History artifact. Local reversible evidence remains in the
  existing transaction journal and is omitted from the wire payload.
- Observer exceptions do not redefine an already-delivered local publication
  as undelivered; delivery accounting still permits exactly one compensation.
- The Factory guarantee ends at registered local shared channels and the
  shared-publication boundary. Optional Provider transport, room/auth,
  awareness/presence, remote apply, recovery, and collaborative conflict policy
  follow the ownership boundaries in
  `../plans/completed/network-collaboration-transport-plan.md`.

See `../plans/completed/transaction-atomicity-and-rollback-plan.md` for the
product cases.

## Validation Rule

- Runtime mutation invalid data must not be committed.
- At load time, recover invalid scalar values through the owning default or
  initialized safe value. Handle malformed structure through the package
  validator, never through scalar fallback. Follow [load validation](load-validation-and-migration.md#validation-semantics).

## Audit an action

Trace the writes of one intended action through its Feature and API. Mark the
transaction start, end and cancellation. Check writes before or after that
interval, accidental nested splits and session updates that create extra history.
Check the actual outcome against the [session contract](../packages/feature-system.md#runtime-contracts).

- For an undoable edit, verify one intended commit. User interruption defaults
  to `commit-current`. Finish the active update and finalize the current
  preview. An interruption alone is no reason to add or remove a History entry.
- Explicit `rollback` discards the transaction. For `feature-defined`, inspect
  each participant's `onCancel` result. Any rollback request wins. A new
  user-discard policy requires explicit product approval.
- Handler failure, timeout or validation rejection forces rollback regardless
  of policy. Verify cleanup, no late writes and no new History entry for
  rollback. Check the next action independently.

Verify full Undo and Redo for committed changes and confirm unrelated state
is unaffected. In a report-only audit, identify the first misplaced write or
boundary and its evidence. Fix it only within an authorized repair.

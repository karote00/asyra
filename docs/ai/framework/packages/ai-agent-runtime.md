# AI Agent Runtime Package

`@asyra/ai-agent-runtime` is an optional, provider-replaceable orchestration
runtime for turning natural-language intent into registered app actions. It is
not a model vendor SDK, Feature System replacement, canonical state owner,
transaction engine, permission authority, or collaboration transport.

## Activation and Ownership

Importing the package is inert. An app opts in by creating one runtime with:

- one `AiProvider`;
- app-owned context, action definitions, permission, confirmation, and
  transaction adapters;
- optional bounded retry and redaction options;
- only the resources that this runtime composition explicitly owns.

The app invokes `runtime.run(...)` from its Feature System lifecycle and passes
the Feature-owned abort signal. One invocation may also pass an optional
`progressObserver`; Feature System retains trigger, exclusivity, cancel, and
completion ownership, and the runtime creates no second session queue.

Injected providers and app adapters are borrowed by default. `dispose()` aborts
and awaits active invocations, disposes the instance-local registry, and
disposes only resources listed in `ownedResources`.

### Host-selected batch dispatch

`CreateAiAgentRuntimeInput.batchRunner` optionally accepts an `AiActionBatchRunner`.
After resolution, permission and confirmation, Runtime passes a frozen list of
single-use steps and the invocation signal. The runner awaits each step in order
and returns its original receipt. Runtime rejects skipped, overlapping, repeated
or expired calls and substituted receipts. It waits for admitted work before
leaving the execution scope. Each step retains progress, redaction, failure
evidence and the host mutation executor. Direct sequential dispatch remains
available without installing Preset. Design injects `executeBatchActions` from
`@asyra/preset/batch-actions`, avoiding a second registry lookup.

### Synchronous mutation settlement observation

`runAiMutation(context, mutate, settled?)` delegates to the existing
`AiMutationExecutor`. When an observer is supplied, that owner calls it exactly
once with the result after successful canonical publication, before yielding to
another task. The direct execution path calls it synchronously after `mutate`.
Failed mutation execution has no successful settlement callback. The observer is
for capturing receipts and revision-bound artifacts, never another transaction or
a retry. Domain artifact capture must report its own failures without discarding
an acknowledged mutation. Cancellation is checked before delegation and again
when the executor enters the writer, so cancellation during asynchronous admission
prevents mutation. Later
cancellation cannot turn an acknowledged write into a not-started operation.

## Invocation Flow

```text
app Feature intent + AbortSignal
-> app context provider
-> deterministic provider-safe action catalog
-> one app transaction runner
-> provider.requestActionBatch()
-> server-prepared AiActionBatch
-> Runtime.resolveAiActionBatch()
   -> preflight the small control envelope
   -> bind ordered actions to registered executors
-> app permission for every action
-> optional complete-batch confirmation through AiActionBatchPreview
-> registered app executors in order
-> app common/public APIs and canonical owners
-> optional detached operational progress observations
-> detached redacted terminal result
```

The invocation runner encloses provider work and every sequential batch. A host
may supply an invocation-local `AiMutationExecutor` to its callback; Runtime
passes it to registered actions, whose `runAiMutation` calls admit finite
synchronous writes. Atomic hosts omit it and retain their outer transaction.
Grouped hosts delegate finite members and one final Undo entry to Factory,
without a physical transaction around model/network waits. Provider retries are allowed only before any batch is admitted.
`AiProvider.requestActionBatch()` is the only provider request contract. It
may await `options.executeBatch(batch)` to receive actual redacted action results and refreshed context before continuing.
A callback batch rejection resolves a receipt with `failure` instead of poisoning
the invocation. It includes code, safe message, stage, exact failed action ID/name,
measured action execution time, `settlement` and `contextFresh`. Completed actions
remain in `actionResults`; remaining actions are not executed. The provider must
inspect `failure`, retain completed work, and choose corrected inputs or another
operation without replaying the failed batch. The runtime never automatically
retries these actions. A failed context refresh is marked stale and retried before
any subsequent permission evaluation. Stop and invalid concurrent callback use
still reject. A final returned batch has no provider continuation; its rejection
continues to use the ordinary terminal result contract. Every batch uses the same resolution/permission/execution owners and invocation scope. The final return is one server-prepared `AiActionBatch` with one `batchId`, optional
explanation, and ordered actions containing execution arguments plus a bounded
redaction-ready summary. A live backend provider and a test transport return
that same contract; the response source cannot select a different resolution,
permission, confirmation, execution, or canonical mutation path.

`runtime.resolveAiActionBatch()` checks only the small control envelope:
required data properties, a non-empty `batchId`, the non-empty actions rule,
duplicate action ids, and registered action names. It does not traverse,
validate, normalize, clone, or freeze nested arguments. The resulting
`ResolvedAiActionBatch`, permission policy, and executor preserve the exact
server-prepared arguments identity. `PermissionReadyAiActionBatch` adds only
permission decisions; `AiActionBatchPreview` redacts and retains only bounded
summaries. Invalid control envelopes, permission denial and declined confirmation apply no
prefix from that batch. Callback failures return receipts as described above;
terminal final-batch or provider failures still propagate through the one App
transaction runner, whose rollback/failure policy owns settlement. Once execution
begins, automatic provider-request retry is forbidden. An app may instead
resolve an executor with detached recoverable partial-item evidence, allowing
successful sibling mutations to commit in the same intended undo unit.

An explicit `AiTransactionSettlementError` reports the original callback cause
and the host-known committed, rolled-back or unknown outcome. Otherwise, the
transaction runner rejects with the original callback error only after
successful rollback. A distinct settlement error reports transaction failure and
an unknown canvas state; consumers must not claim successful rollback or offer
blind replay. Under the default rollback policy, a normal callback rejection after earlier execution reports
`transaction.status: rolled-back`.

## Public Surface

Composition and execution:

- `createAiAgentRuntime(input)`
- `AiAgentRuntime`
- `CreateAiAgentRuntimeInput`
- `AiRunRequest`
- `AiRuntimeOptions`
- `AiRuntimeResult`
- executed, cancelled, failed, stage, and failure-code result types
- `AiRuntimeProgressObserver`, `AiRuntimeProgressUpdate`,
  `AiRuntimeProgressPhase`, and `AiRuntimeProgressOutcome`

Actions and action batches:

- `createAiActionRegistry()`
- `AiActionDefinition` extends `AiToolContractInput`: name, description, positive
  revision, input/output schemas, effect, resource names and lifecycle are required;
  `execute` remains the app-owned executor.
- `createAiToolContract()` detaches and freezes the descriptor;
  `describeAiTool()` projects only name, description and input schema for providers.
- `createAiToolMiddleware()` uses the host's resolver, schema validator and outcome
  classifier at `createAiInvoker().invoke()`. Registry declaration alone does not
  validate domain input/output. The host installs middleware at its secured
  invocation boundary; native adapters may use `inspectAiToolResult()` directly.
  The existing validator callback receives stage context (`input` or `output`)
  from middleware and result inspection. Hosts use it for accurate diagnostics;
  schema authority, outcome classification and no-retry semantics stay unchanged.
  Recipe invocation forwards the same callback; admission remains input validation.
- `AiToolOutcome` separates success/partial/failed/unknown from settlement.
  `AiToolContractError` retains invalid output and settlement evidence. Batch
  failure receipts expose `contractStage` and redacted `observedResult`; validation
  does not retry a write or discard an acknowledged result.
- `AiActionDescription`
- `AiActionBatch`, `AiActionBatchAction`, `ResolvedAiActionBatch`,
  `PermissionReadyAiActionBatch`, and `AiActionBatchPreview`
- action-batch resolution failures and retry policy types

Provider boundary:

- `AiProvider` and `AiProviderInput`
- `AiProvider.requestActionBatch(input, { signal })`
- `createGenericHttpAiProvider(options)`
- generic HTTP fetch, response, and configuration types
- `AiProviderError`

Policy and evidence:

- context, permission, confirmation, and transaction adapter types
- `redactAiValue(...)`
- `createAiRuntimeAudit(...)`
- detached preview, execution summary, and audit types

Permission evaluation, confirmation, action execution, and transaction
wrapping remain focused orchestration surfaces. The runtime instance exposes
`resolveAiActionBatch(batch, { signal })`; there is no top-level resolution
helper, client payload preparation API, compatibility wrapper, or alternate
payload mode. Apps use `runtime.run()` for the complete ordering contract.

## Terminal Results

- `executed`: batch id, bounded summary-only preview, ordered detached action
  results, committed transaction outcome, and audit.
- `cancelled`: stable `aborted` or `confirmation-cancelled` reason plus a
  detached audit and preview when available.
- `failed`: stable code, owner stage, retry count, stable message, and detached
  audit.

No result grants mutation authority or contains canonical scene state.
`AiActionBatchPreview` contains only redacted server-prepared summaries. It
never retains complete item, path, point, geometry, or other action-argument
graphs. The runtime does not require an app to render its low-level actions or
provide a visual preview to the user.

Provider progress message character limits count Unicode code points, not UTF-16
storage units. The existing 1,000-character limit is unchanged; over-limit text
is omitted without stopping the provider operation.

An invocation-local progress observer receives ordered frozen updates for
context, provider attempts, resolution, permission, confirmation wait when
required, execution, and non-abort settlement. Updates contain only stable
operational summaries plus safe attempt, batch id, action count, and terminal
outcome fields. They never contain provider bodies, action arguments, app
context, canonical state, secrets, or model chain-of-thought. Observer
exceptions are contained. Caller abort or runtime disposal prevents later
progress delivery and releases the invocation-owned reference.

## Provider and Secret Boundary

The generic HTTP adapter posts detached JSON to an app-selected HTTPS or
same-origin endpoint. The endpoint may be a backend proxy that owns vendor
selection, authentication, API keys, rate limits, and provider-specific
repair.

The runtime and adapter never read `OPENAI_API_KEY`, environment files,
browser storage, or another implicit credential source. Authorization, token,
key, password, cookie, configured secret keys, and authorization-like values
are recursively redacted from context sent by the runtime, metadata, preview,
executor summaries, audit, and stable failures.

Raw provider bodies and third-party error messages are never terminal output.
See `../SECURITY.md`.

## Asyra Design Integration

Asyra Design composes its provider and registered actions through the App startup
and action-catalog owners. The current catalog includes Common-API wrappers and
App design, inspection, export and conversation actions; it is not a fixed six-action
subset. The App's permission map is explicit and default-deny. Current context is
refreshed for permission decisions before each subsequent batch.

Backend preparation supplies transferable geometry and summaries without moving
canonical execution to the server. Registered App executors call common APIs/Core
through the Feature-owned invocation and mutation executor. The current grouped
host commits finite mutation members and combines them into one intended Undo entry
at request settlement; it does not hold a physical transaction across model waits.
Factory, canonical state, Render and optional Collaboration retain their ordinary
owners. Failed tools return truthful receipts to a continuing native model turn;
final-batch HTTP rejection has no automatic model continuation.

## Validation

```bash
yarn workspace @asyra/ai-agent-runtime test:local
yarn workspace @asyra/ai-agent-runtime build:ai-agent-runtime
yarn workspace @asyra/ai-agent-runtime example:ai-agent-runtime
```

Advanced implementation guide: `docs/public/build/ai-actions.md`.

Golden Path: `../golden-paths/compose-ai-agent-runtime.md`.

The [current ownership Flow](../plans/ai-agent-runtime-ownership-transfer/ownership-transfer.flow.json)
tracks host composition and delivery. The
[retained runtime architecture](../../../../tools/flow-inspector/workspace/workspace.html#inspector=ai-agent-runtime)
accompanies the [completed runtime plan](../plans/completed/ai-agent-runtime-plan.md).

### Provider tool activity

Providers may use the optional request-options `onProgress` callback with a bounded
registered tool name and `running` or `completed` status. Runtime forwards it as
provider-phase progress with `tool` and `toolStatus`; invalid names/statuses, aborted
work and callbacks after request settlement are ignored. Activity is observational:
consumer exceptions cannot alter execution. It must not contain raw tool arguments,
model reasoning, credentials or account data. Both provider callback batches and the final returned batch use the same action
resolution and permission owners; progress events never execute actions.

### Optional failure retention

`AiRuntimeOptions.failurePolicy` defaults to `rollback`. Asyra Design selects
`preserve-progress`: after execution starts, an ordinary failure returns a failed
result normally from the transaction callback so the canonical owner commits the
applied writes once. Failed results then carry `transaction.status: committed`,
redacted completed `actionResults`/audit, and optional `failedAction`. These are
partial outcomes, not successful completion. There is no per-action savepoint;
writes inside a throwing executor may also remain. Cancellation and confirmation
cancellation still reject the callback. A transaction settlement rejection remains
unknown and cannot report committed progress. No retry occurs after a batch starts.

Execution progress is emitted per action at execution start, with the registered
action name in `tool` and the bounded redacted action summary in `summary`.
Consumers may map absent/non-text summaries to their own activity labels.

### HTTP provider deadline

`GenericHttpAiProviderOptions.timeoutMs` accepts a positive finite integer or
`null`. Omission keeps the existing default deadline; `null` explicitly disables
only the elapsed-time deadline. Caller abort and provider disposal still abort
the transport and release request resources, including during body parsing.

### Safe execution failure explanations

Recipe invocation and call receipts retain an optional `failure` containing the
owning stage and message independently of execution settlement. Cleanup failure
cannot be replaced by an earlier input rejection; acknowledged descendant results
remain available without replay. Tool store results with `status: unsaved` include
`code: input-invalid | storage-failed`, distinguishing rejected selections from
actual persistence failures. Saving failure never reruns completed execution.

Registered executors can throw `AiActionExecutionError` with a static, bounded
public explanation and recovery guidance. The 1,000-character bound counts Unicode
code points, including on the browser failure receipt boundary. Error construction
replaces blank or over-limit explanations with the generic failure message; it does
not truncate them. Browser receipts with empty or over-limit messages are rejected,
not rewritten. Runtime preserves an admitted message with
`AI_EXECUTION_FAILED` and stage `execution`; ordinary errors still receive the
generic execution-failure message. Never wrap raw provider/transport/canonical
exception text in this class. An executor may attach an owner-issued receipt
(result and settlement) to this existing error when acknowledged work precedes failure. Runtime detaches/redacts it
into the existing actionResults and failed-action observation; it is not a successful
action or a retry instruction. Callback failure settlement preserves this evidence.
Cancelled terminal results may retain actionResults when the transaction committed
or its settlement is unknown; rolled-back results cannot claim retained mutations.
Failure policy, failed-action identity and transaction settlement remain authoritative
and unchanged. Receipt production belongs to the action owner, not diagnostics.

An aborted action that already returned a result retains that result on the existing
`AiExecutionError.receipt`; its `AI_EXECUTION_ABORTED` code and class remain unchanged.
The same detached receipt shape is used by `AiActionExecutionError`. Neither carrier
converts cancellation into success or overrides final transaction rollback.

## Shared Invocation and Execution Profiler

The package owns portable invocation middleware, records, timing, evaluation and
Trace Event JSON export. `createAiInvoker({ execute, middleware, observe })`
returns an object with `invoke({ name, input, callId?, parentCallId?, retryOf?,
signal?, actor?, purpose?, purposeSource?, expectedResult? })`. The host injects
its existing canonical executor, including admission and any required permissions
and transaction boundaries. This dispatcher grants no mutation authority and does
not replace `runtime.run()` for complete user requests.

Middleware receives `(call, next)`. Each `next()` can execute at most once while
its middleware is active. Settlement waits for any downstream work already
started, even if middleware forgot to await it. Observer failures do not change
results/errors or trigger retries. Concurrent calls keep separate identities;
explicit `parentCallId` and `retryOf` provide causality without ambient global
state. The host owns queueing, lifecycle and cleanup.

`createAiExecutionProfiler(input, model, options)` creates one request recorder.
Options supply provider, effort, purpose, clock, optional log callback and sink;
none are inferred from a vendor or application. Use `trace` for actual public
boundaries, `span` for explicit internal phases, `recordTransport` for chunk
receipt/send time and byte count, `update` for cumulative usage snapshots, and
`finish` once for settlement. Finish precedes flushing the host-owned sink.
Callbacks never authorize execution or upload evidence. Importing the package
starts no I/O; recording requires an explicitly composed sink/log callback.

`parseExecutionRecord`, `evaluateExecution`, `createExecutionPeriodReport` and
`exportExecutionTrace` are offline projections. Domain report selectors are
provided through `ExecutionReportPolicy`; a non-drawing host requires no Design
imports. `assessExecution` only calls an explicitly supplied provider when a host
requests an assessment. Its opinion is distinct from recorded execution facts.

The `/node` entry exports `createExecutionRecordSink`, sanitized payload
serialization, batch observation and `runExecutionReportCli`. File creation is
exclusive, writes are ordered, payloads are stored separately with hashes and
redaction metadata, and `flush()` reports storage failure. The root/browser entry
imports no Node APIs. Full permitted tool inputs/outputs stay local; credentials,
provider prompts, private reasoning and binary images are omitted. Recorded data
is not automatically sent to the model, Asyra or any telemetry service. An explicit
assessment transmits its documented bounded diagnostic summary to the host's
chosen provider; this is not an automatic background upload.

Host-selected public native result diagnostics use the existing
`provider_item_completed`, `orchestration_completed`, or `provider_notification`
trace with `nativeOutput`. Public progress, plan and reasoning-summary fields may
use the notification path; private reasoning content must never enter it. Each
delta is retained once, without accumulating and resaving prefixes. Completed
public items remain distinct authoritative values.
The recorder writes that structured value through the same sanitized payload sink,
not the bounded trace summary. A throwing payload sink leaves a failed receipt
where record storage remains available. Hosts must select public results and decode
structured text before redaction; raw provider context is not permitted. Native
completion is not proof of model visibility, and absent output stays unavailable.

Trace export uses `runExecutionReportCli(['--request', id, '--trace'], ...)` or
`exportExecutionTrace(parsed)`. Transport chunks expose timing, direction, stream
and byte count, never raw content. Timeline durations reflect observed boundaries,
not hidden inference work. Report visibility is separate from ownership coverage:
a provider-owned wait is accounted for but its internal activity remains
unavailable. Old records retain that limitation. Missing sequence, duplicated
boundaries, open calls and recording failures cannot produce a complete report.

### Source identity for execution records

The inert Node entry exports `captureAiSourceIdentity({ directory, paths })`.
The host explicitly selects repository-relative source paths and calls it once
at invocation entry. It returns a Git revision and a SHA-256 source fingerprint
that includes dirty and untracked source bytes; staging identical bytes does not
change it. Symlink text is hashed without following its destination. Missing Git
or inaccessible source returns `sourceIdentityStatus: unavailable` without
blocking execution. This is an observed source snapshot, not an assertion that
every loaded module is an immutable build of those files.

Pass the returned identity into `createAiExecutionProfiler` and inherit it for
child invocations. A host-provided build revision is marked `configured` instead.
Period reports separate different source fingerprints even at the same revision.
Native research item metadata does not expose the upstream request/response:
those payload slots explicitly report `upstream-not-exposed`, while public item
metadata, boundaries and durations remain recorded. No hidden provider activity
or reasoning is inferred.

### Local diagnostic costs and original assets

The Node record sink returns payload serialization durations and opaque SHA-256
resource identities for redacted URLs. A request's `.recording.json` sidecar
records payload byte counts and serialization/queue/write durations, keyed by
call and phase. Queue and inclusive work durations overlap execution spans and
must not be summed as additional request elapsed time.

Hosts can explicitly call `writeAsset(requestId, bytes, mediaType)` for original
PNG/JPEG/WebP evidence. The sink copies bytes, writes one digest-addressed local
asset per request and reports reuse without modifying resolution. Hosts record
an `asset_retained` trace with their domain identity and returned receipt. The
sink never uploads assets; final `flush` establishes whether queued evidence was
saved. Diagnostic errors remain non-authoritative for the host operation.

### Whole-request and host recording

`createAiAgentRuntime({ createRecordingSink, ... })` optionally owns a recording
from request admission through provider delegation, final action execution and
history settlement. Its result exposes `recordingId` when enabled. Provider
children receive the root identity in object metadata. No diagnostic flush is
awaited by product completion, and sink failures cannot change product outcome.

Executors may use `context.observe(stage, purpose, work)` for domain waits and
`context.reportProgress({phase: 'settlement', summary})` for an actual final wait.
The request progress observer may return an observation receipt; Runtime records
that receipt independently of the visible status. Work progress carries explicit
`activity: {kind, callId, sequence}`; only authored work uses `kind: 'work'`.

After Runtime settlement the host can call `runtime.observe({sourceRequestId,
purpose, metadata, evidence})` to record conversation publication as a separate
correlated observation. It never appends after the request terminal marker.

`createRecordDeliverySink({ outbox, send, onIssue })` persists ordered records in
host-owned durable storage before sending bounded batches. A transient send failure
suspends delivery, not capture. `createRecordDeliveryHost()` owns live sinks,
reconnect recovery and disposal; close storage after host disposal.
`recoverRecordDelivery()` replays diagnostic records only, never product actions.
Delete a retained stream only after its matching contiguous terminal acknowledgement.
Capacity, storage/quota failure and inconsistent acknowledgements remain explicit
incomplete evidence with bounded failure reasons and sequence ranges.

The Node `createRecordCollector()` checkpoints the sink before acknowledging a batch.
`createFileRecordCollector()` restores existing JSONL streams and validates duplicate
sequences after process restart; malformed or unterminated files are rejected.
Collectors retain bounded queues and record limits and must be disposed with their
server. Recovery does not resume or replay an interrupted drawing.

## Reusable tool composition

The generic composition APIs share the existing registry, immutable tool contracts
and `createAiInvoker` boundary. Design supplies domain executors and model-facing construction
entry points through the same Runtime contracts. No provider setting changes are required.
See [Tool Specification](../../../../packages/ai-agent-runtime/TOOL_SPECIFICATION.md)
for the current declarative format and lifecycle.

- `admitAiRecipe(proposal, options)` returns a frozen typed recipe/derived contract
  or bounded repair issues, without execution. The `value` issue code identifies
  a canonical authored-value rejection (literal validation, forbidden/unknown or
  missing object fields, key validation, or array length). It is separate from
  dependency/schema defects and unclassified binding failures. The `reference`
  issue identifies an authored source selector that is malformed, names no earlier
  step, or cannot be established by the registered source schema. Its message
  includes the requested pointer. It does not make that selector valid or relax
  projection; source/target type incompatibility and schema parsing failures
  remain distinct. Hosts may classify an input rejection only from complete known
  issue sets; mixed or omitted issues must not be inferred safe from error prose.
  This classification is not permission for the model to continue: every valid
  failed receipt can be delivered without replay or weakened validation. Validator exceptions remain
  unclassified failures. This category does not authorize replay or automatic
  value correction. Limits bound bytes and bindings. Registered graphs also have a step budget.
  Pass mode `inline` to admit an authored single-invocation sequence without that count ceiling. For a host-created one-call sequence, current invocation values are admitted against the destination, secured leaves pin request references, and the host derives the result schema from a guaranteed step output. Saved recipes continue to reject captured runtime references. The deliberately conservative schema subset proves field/type handoffs;
  the host's full validator remains authoritative for actual inputs and outputs.
  In `sequence` mode, numeric values in a prior step output may bind same-type
  numeric inputs (or integer to number), whether selected individually or inside
  compatible objects, arrays, tuples and declared alternatives. Numeric value
  restrictions are checked at invocation; container structure stays statically
  checked. Equivalent whole-value and fieldwise bindings use the same comparator.
  Lifetimes must match, provably disjoint contracts reject, and the unchanged full
  destination schema validates the resolved value before the dependent executor.
  This permits coordinate conversion into bounded geometry without a model
  readback. Invalid values preserve completed predecessors and stop successors.
  It does not admit unknown fields, opaque bindings, numeric-to-integer coercion,
  or weaker range guarantees in registered/inline reusable recipes.
  Necessary root property constraints may prove an opaque sibling disjoint from a
  guaranteed binding. This never admits an opaque selected branch or guesses an
  optional discriminator; overlaps remain explicit admission failures.
- Primitive tools opt into composition with `composition: 'allowed'` on their
  canonical descriptor. `composition: 'request'` admits only host request sequences.
  Control-plane tools use `composition: 'control-plane'`.
  An omitted declaration remains unavailable for composition, while ordinary
  primitive invocation is unchanged. Annotate reference/credential schema values
  with `x-runtime-value` so they can be forwarded but never persisted as literals.
- `createAiActionRegistry()` returns a versioned registry. Registering a successor
  needs an exact `expectedRevision`. `get` and `list` accept request/revision scope;
  candidates are private, immutable older definitions can be pinned, and suspended
  revisions do not silently reactivate older defaults. Host lifecycle methods
  are not exposed as composition-eligible tools.
- `createAiToolLibrary({ registry, validate, limits, capacity, createExecutor })`
  owns retry-safe submissions and admitted implementation payloads. Its executor
  constructor is trusted host code, never a model-supplied callback. Configure the
  host's registered-operation dispatcher to route primitive and composed entries
  through the composition-aware invoker before advertising submission. Do not
  route a coordinator through a legacy host queue that holds resources for children.
- A host can pass an admitted inline root as the second argument of
  `invoker.invoke(request, admitted)`. Its name and revision must match the
  invocation. The invoker verifies admission identity, pins every registered
  dependency and applies ordinary validation, leases,
  settlement and finite repair loop. The inline root has invocation lifetime.
  Its optional step-result observer receives successful ordinary steps and the
  passing check of each completed mechanical iteration, with resolved input and
  validated output and the exact completed invocation receipt as its fourth
  argument. Hosts use its call identity to retain the input and pinned model
  contract through delivery, including repeated iteration checks. Intermediate repairable checks and repairs are not published
  as stable selections. Failed iterations do not produce a final check selection.
- `createAiRecipeInvoker({ registry, recipe, validate, execute, leases, maxSteps })`
  pins the admitted graph before dispatch. Only `execute` for primitive leaves
  reaches the existing host scheduler/security/transaction boundary; every node
  emits ordinary invocation events. Validate live permissions and references there.
  A parent never holds a scheduling barrier while waiting for a child.
  An optional Host `resolveContract(call, definition)` supplies the current leaf
  input/output/partial/recovery schemas before admission and resource acquisition.
  The same selected schemas validate output and govern resource transfer before
  dependent execution. Selection cannot change the pinned identity, effect,
  lifecycle or admitted recipe; it never mutates registration. Static owners
  continue using their registered schemas. Hosts reuse the selected invocation
  evidence through model delivery rather than choosing a different contract later.
- A recipe may declare one bounded `iteration` with typed state, a registered
  verification check, declared repairs, next-state binding and `maxIterations`.
  Initial steps run once. Only the check's `pass` completes mechanical iteration;
  unknown/decision-required findings, repeated progress, budget exhaustion,
  cancellation or uncertain settlement stop without replay. Admission and invocation
  both check safe-integer expansion; registered graphs also enforce the configured step budget. No callback, arbitrary expression or
  secondary model is involved. See the specification for exact fields and bindings.
- Verification belongs to the registered domain descriptor: `statusPath` and
  `progressPath` refer to required output values. Transport adapters must relocate
  these pointers when wrapping a result. A checker certifies supported mechanical
  rules only; task-specific visual judgment remains with the primary agent.
  Keep execution success, current task obligations, visual acceptance and durable
  saved availability separate. Changed dependencies reopen only affected checks.

- `leases.open`, `retain` and `release` are host-owned resource operations.
  Retain child outputs for the caller before releasing call-local leases. The host
  identifies references in values, preserves borrowed/sibling ownership and bounds
  storage; request termination releases exported request leases and calls
  `library.releaseRequest`. No Runtime import installs IO or a global resource pool.
- `createAiToolPersistence({ registry, library, store, capacity, check })` separates
  save from execution. The host's store atomically compares opaque versions and
  acknowledges exact durable records. `save` requires a genuine completed receipt
  and scoped host checks for eligibility; without a receipt it saves a candidate.
  Failed persistence retries only persistence. `load` validates dependencies and
  admission without executing anything. `setState` suspends or retires future use.

Generic adapters do not establish distributed locking across independent host
instances. Hosts sharing durable storage must supply atomic compare-and-swap and
propagate revocation to their own live permission/availability boundary. Storage
bytes and applicability checks are trusted host inputs; they are not model-authored
claims. Saved records exclude execution arguments/results and request identities.
A successful scalar-host test is not a claim of Design geometry, grouped Undo or
visual equivalence; those integration contracts belong to the App acceptance cases.

Hosts can expose `aiRecipeInputSchema` for model-authored proposals, then call
`library.submit` for semantic admission. The transport schema does not replace
current dependency, runtime-value or finite-budget checks. Persistence `resume`
re-admits a saved candidate for an explicitly supplied request without execution.
`registry.availability` is host lifecycle metadata, independent of request-scoped
discovery. Retire a durable definition before `library.remove` if it must stay
unavailable after restart. Removal affects future lookup; already pinned calls
retain their immutable graph. Lease `release` must tolerate partially initialized
scopes so failed `open` never leaves owned artifacts behind.

## Optional knowledge access

Knowledge failures preserve an owned `stage` (`input` or `execution`) alongside
their existing `code`. Invalid queries and missing/inapplicable requested roots
are input failures. Missing registered dependencies, unavailable content,
authorization, lifecycle and catalog defects remain execution failures. Hosts may
translate the input stage to their canonical rejected-input receipt; they must
not classify every Knowledge exception as a model-authored mistake.

`createAiKnowledgeAccess({ tenantId, scopeId, authorize, read })` is an inert,
independently composed passive-content controller. It does not create tools,
load files, execute advice or persist knowledge. Shared content is independently
owned by [Knowledge](../../knowledge/README.md), not Framework.

Trusted host code uses `register(metadata, principal)`,
`update(metadata, expectedRevision, principal)` and
`unregister(id, expectedRevision, principal)`. Registration rejects duplicate IDs;
revisions are positive monotonic integers, including after removal. Authorization
is mandatory and default-deny on exceptions. Updates require an existing entry,
a positive safe-integer expected revision matching that entry, and a newer revision.
The policy must authorize both the existing and proposed metadata; changing labels
cannot grant ownership of the original entry. Failed updates leave registrations
and delivery reuse unchanged. The controller binds one tenant and
scope. A host creates `openSession(principal, taskId)` from trusted request context;
never obtain these identities from model tool arguments.

Sessions expose `discover(contexts?, ids?)`, `retrieve({ ids, contexts, rehydrate?, reuseFrom?, fromResult? }, signal)`,
`invalidateContext()` and `dispose()`. Context invalidation only clears delivery
receipts; it never updates knowledge or permissions. Discovery returns metadata, not bodies. Optional `children` lists navigation IDs,
filtered to entries discoverable in the same contexts; missing children are omitted
and visible navigation cycles reject. Optional `ids` select roots plus their transitively visible children using the
registered navigation relations, not name prefixes. Overlapping roots deduplicate;
results retain deterministic ordering. Omitted ids preserves the full visible catalog;
explicit empty ids rejects rather than broadening. Missing, unauthorized or
inapplicable roots/children are omitted. Only cycles in the selected visible graph
reject scoped discovery; unrelated graphs are not traversed. No content is read or
cached. Registration and permission changes take effect on each call; session
disposal still rejects. Read dependencies outside the selection remain mandatory.
Navigation never participates in retrieval,
permission to read, or implicit parent loading. Descriptions/revisions remain on
those same catalog entries; no parallel index exists. Retrieval traverses sorted
references/extends/explicit override targets, deduplicates dependencies, rejects
cycles/missing/inapplicable dependencies and returns source revisions/provenance.
Extends adds advice. Provider `AiKnowledgeContent.text` is the module's own guidance.
Its optional `overrides: [{ target, text }]` must match every declared override
exactly, with no duplicates or undeclared targets. Content stays outside metadata.
Higher numeric priority replaces only the named target's own guidance; equal
priorities reject. The overriding module's own guidance remains. Overriding a
module never redirects that module's contributions to other targets. Each resolved
document identifies the original target, selected source and replaced source;
`sources` retains every dependency. Sources remain unchanged. Specialized entries require a matching context label. The App owns
selection/relevance policy; Runtime neither infers intent nor ranks search results.

Results are marked `trust: 'untrusted-advice'`. Content is never instructions or
authority. Repeating an identical query within the same session returns
`alreadyDelivered: true` and empty documents with source receipts; the caller must
retain the earlier result in its conversation. A new conversation must use a new
session. A host must call `invalidateContext()` when earlier results are removed
or reconstructed. `rehydrate: true` clears receipts and reads content again when
the Agent notices missing advice. Both advance a session context epoch, rejecting
in-flight results from the previous epoch without clearing App content caches.
Changed registrations invalidate delivery reuse and in-flight results.
Authorization is checked again even on reuse and after provider completion.
Provider/App owns revision-correct content and any content cache; Runtime retains
only bounded delivery signatures. Disposal rejects late results.

Limits: 128 distinct registered identities per controller lifetime, 32 live
sessions, 8 concurrent retrievals per session, 32 query IDs/context labels/relations per field, graph depth 16 and at
most 64 visited nodes, 64 retained query signatures per session, 65,536 text
characters per body/contribution and 262,144 UTF-8 bytes for both provider payloads
and resolved text per retrieval. Signature capacity
resets reuse rather than dropping required content. Providers must honor the
supplied abort signal and their own I/O deadlines. Runtime rejects oversized or
wrong-revision results rather than truncating advice. No Agent update, extraction,
poisoning persistence or approval/evolution workflow is provided.

A trusted host may open a Knowledge session with `{ retainResults: true }` for a
paged informational consumer. The existing session delivery map then retains the
immutable composed result (at most 64 query results) instead of a reference-only
marker. Repeated retrieval returns that content after permission, cancellation,
generation and context checks; it does not assert that a model read it. Context
invalidation, revision change and disposal clear the same owner state. Ordinary
sessions retain their reference-only duplicate behavior. No App tool names or
provider limits enter the Knowledge content contract.

### Cross-query retained Knowledge references

A retained-result session accepts `reuseFrom`, up to 32 unique opaque result
contextKeys explicitly asserted still held by its caller. Keys identify results in
that session, not predictable query signatures. The existing bounded session map
retains full compositions and immutable wire responses; no additional registry exists.
Without opt-in, existing full-content and ordinary reference-only repeat semantics
remain. Non-retaining sessions reject reuse requests because no full result is held.

Ordered documents may replace text with retainedFrom pointing to the same target in
a supplied result only when resolved text and target/source/replacedSource match.
Sources remain complete. Different overrides are not equivalent merely because they
share a target. Callers retain referenced advice; Runtime does not assert model receipt.
Missing/foreign/evicted references reject with KNOWLEDGE_REUSE_UNAVAILABLE. Recover
with an ordinary read without reuseFrom. Rehydrate clears prior receipts and returns
full advice, ignoring otherwise well-formed old reuse references. Permissions,
revisions, epoch, cancellation and disposal are rechecked. Stable retries reuse the
same response; invalidation retires both full and wire content. No raw provider cache
or change to content limits, dependency traversal or mutation authority is introduced.

### Selected retained Knowledge redisplay

fromResult selects a live contextKey in the same retaining session. With exact ids,
return full retained text plus necessary target/effective-source dependencies in
original order and with original resolved overrides. Inherit original contexts;
explicit mismatch, rehydrate or reuseFrom is invalid. Never call the content
provider for this selection. Recheck permissions/generation/epoch/cancellation;
foreign, evicted or invalidated results fail with KNOWLEDGE_REUSE_UNAVAILABLE and
ordinary selected-read recovery. A selected result gets its own contextKey and
complete source metadata. No new store, filesystem reader or semantic summarizer.

Recipe binding can read a required common field on an object intersection when
its alternatives omit that field, allow it without constraints, or repeat exactly
the same field schema.
Differing declarations, runtime lifetimes and unsupported boundary constraints
remain unprovable; no App-specific field names are recognized. Fixed
object bindings can exclude negated schemas requiring an omitted key. Literal
values of registered homogeneous maps retain full validator and capture checks.

### Iteration checkpoints and preparation overlap

Recipes may declare `checkpoints: [{after: stepId, iteration}]`. Each checkpoint
runs after its named ordinary step and before the next step; all checkpoint IDs,
check/repair IDs and ordinary IDs must be unique. The existing top-level iteration
runs after the final ordinary step. Admission proves the ordered bindings and
aggregate iteration budget; future or iteration-private outputs cannot escape their
scope. The shared invoker pins the full dependency inventory before execution.

Host option `canOverlapPreparation(definition, input)` is an owner capability,
not model-authored permission. A following preparation with resolved inputs may
start alongside a mutation only when the owner allows it and no checkpoint lies
between them. Other work remains ordered. Both started branches settle before
failure delivery, with separate receipts and lease ownership. Existing cancellation,
verification progress, remaining-only recovery and registered recipe budgets apply.

### Request-only sequence dependencies

Tool composition eligibility `request` admits a dependency only in an authored
request sequence. Registered and reusable inline recipes reject it. The existing
registry, invocation, schema validation, scheduler and lease owners remain
authoritative; no automatic persistence or lease extension is implied.

Request-sequence input bindings can use declared optional output paths with
execution-time presence checks before dependent dispatch. This includes a named
member of a dictionary with a typed additionalProperties value and unrestricted
key names. The actual member must exist and meet the consumer contract.
A nullable object may
also supply a declared field: admission projects the non-null branches, while an
actual null result fails the binding before dependent dispatch. Other union
branches must still declare the selected field. Durable recipes still require guaranteed paths. Request-sequence delivery may
select a declared optional result and checks its actual presence at execution. Structural assignability
ignores forbidden optional properties because they cannot carry a value; it does
not allow a value into a forbidden field or erase runtime-value lifetimes.

Selected result projection uses the selected union alternatives as its validation
schema; it must not validate a nested result against the original result envelope.
`registeredRecipeOutputAt(schema, path, requireAtExecution)` admits declared
optional paths only when the request sequence checks their actual presence before
the dependent operation. Saved recipes retain guaranteed-presence admission.
The public `RecipeReferenceError` identifies authored path-selection failures;
unsupported or malformed owner schemas remain owner-contract errors. Discovery
annotations are removed by the host boundary, while resource-lifetime constraints
remain in the shared Runtime schema.

### Authored input diagnostics

AiActionInputError carries an executor-recognized authored-input diagnostic. Prepared batch failure receipts expose AI_ACTION_INPUT_INVALID and detached/redacted inputIssue while preserving independently reported transaction settlement. Runtime never infers no writes or retry permission from this classification. Apps translate their canonical owner errors; arbitrary exceptions and output-contract failures retain their original failure category. Providers consume successful-prefix receipts without replay.

Selected registered result schemas preserve local reference context with a
self-contained reachable definition graph. Downstream validation, retention and
delivery consume that projected root; they must not substitute the original
owner root. Projection preserves sibling constraints, recursive identity and
runtime lifetimes without copying unrelated schema branches or interpreting
literal examples as schemas.

Tool delivery declarations use standard JSON Pointers: `delivery.path: ""` selects
the whole result, while `/field` selects a child. A declared view does not change
the raw output schema or execution outcome. Hosts validate raw data with its
execution state, then validate the selected view with its delivery state.

### Optional schema adapter

`@asyra/ai-agent-runtime/schema` provides `operationContractIssue`, the supported
JSON Schema validator, `nativeToolInputSchema` for native provider conversion,
and the `projectToolDelivery`/`modelToolResultSchemas` external-view boundary.
The entry requires the optional Lodash peer (`^4.18.1`); consumers selecting this
adapter declare that dependency. Root imports do not load the adapter or Lodash.

At registration, call `requireSupportedToolSchemas` and then
`requireProjectableToolResults` to check vocabulary and model visibility before
publishing tools. The second check visits every result that can reach delivery,
including failure evidence for a child view. A whole-result view replaces those
alternatives. Build the external schemas with `modelToolResultSchemas` when
discovery or an invocation needs them.

The runtime can reuse its own detached, deeply frozen schema roots and their
successful vocabulary checks within the same reference scope. Caller-owned
objects remain subject to admission on every registration. Every input and
result value still requires validation.

Complete result validation precedes projection. Recipes consume the validated
complete value, independently of model delivery and named retention. Projection
failure preserves execution settlement and cannot authorize replay. Unsupported
schema vocabulary remains an explicit error. Design owns action-specific outcome
classification, target validity and transaction policy.

### Optional host and transport ownership

The portable root owns normalized named-result resolution, selected delivery,
App-scoped retained context, explicit media metadata, metadata-based capability
search and request-scoped tool scheduling. It does not interpret Design stages,
apply syntax, element IDs, coordinates or screenshot action names.

The Node entry composes the existing registry/invoker/recipe/store owners in
`createAiToolHostLibrary`. SQLite storage, lazy Knowledge file installation,
revision-bound information pages, batch receipt exchange and native RPC transport
are optional adapters. App composition supplies resource paths, budgets, failure
mapping, catalogs, transaction policy and cleanup ownership. The portable
`createExchangeAiProvider` reuses the generic HTTP provider and delegates endpoint,
headers, App-owned result storage and evaluation metadata to App callbacks.
The exchange adapter awaits storage acknowledgement and never clears a borrowed
store; the App supplies an explicit release callback for owned storage. Native packet/UTF-8/RPC pending
state is shared; Design prompts, native model configuration choices and report
continuation policy remain with its provider composition.

Canonical complete results feed subsequent steps independently of retention and
model delivery. `x-model-visibility` affects presentation only; recipe implication
preserves the field's actual type, constraints and lifetime. Failed input is
returned to the same usable provider invocation; no adapter invents successful
execution, rollback or retry permission.

### Optional native conversation adapter

The Node entry exports `createNativeAiProvider`, `createNativeSession` and
`createNativeConversations`. The provider implements the ordinary `AiProvider`
interface; `prepare` supplies fresh request tools, input projection, result decoding
and owned cleanup. Specialized App providers can compose the same session protocol
directly, retaining their own diagnostics and report policy.

Conversation identity, native thread, current turn and App Feature session are
separate lifetimes. A service-scoped registry binds an App conversation ID to the
native thread and canonical contract digest. Same-conversation overlap and changed
native contracts are rejected before model work. With Codex 0.160.0, tool schemas
cannot be replaced on resume. Missing history is an explicit failure, never a new
thread or replay of mutations. Request cancellation releases request resources
without erasing the identity. Each later request starts a fresh process and resumes
the persisted native thread with fresh executors and current App data.

The default identity registry is in memory. An injected `NativeConversationStorage`
may retain descriptors across provider instances, but its storage is App-owned.
It does not store messages, tool values, credentials or browser history. Named
results still use the existing App result store, scoped by document/conversation.
Provider disposal cancels active requests, waits for owned cleanup and does not
clear a borrowed registry. The App remains responsible for native data retention,
credential policy, project instruction admission and its transaction decisions.

## Replaceable tool-calling sources

The Node entry exports `PrepareToolProvider`, `ToolProviderBinding`,
`ProviderContentItem`, `createProviderConversations`, `createResponsesConversations`
and `createResponsesAiProvider`. Bindings provide instructions, qualified tool
schemas, fresh turn input, canonical invocation and App-owned final decoding.
Adapters translate the provider protocol and never implement App actions.

```ts
import {
  createResponsesAiProvider,
  createResponsesConversations
} from '@asyra/ai-agent-runtime/node'

const conversations = createResponsesConversations() // service lifetime
const provider = createResponsesAiProvider({
  apiKey: serverKey,
  model: configuredModel,
  conversations,
  prepare: prepareCurrentAppTurn
})
// Use provider through the existing AiProvider/Runtime composition.
// Dispose the provider after owned requests, and conversations at service shutdown.
```

`prepareCurrentAppTurn` returns the App's current `ToolProviderBinding`. Another
source can consume the same binding through its own `AiProvider` implementation;
tool execution, named result storage and transactions remain unchanged. The optional
`observe` callback receives credential-free protocol bodies and normalized cumulative
usage. Observers cannot change execution or replace a settled answer.

Responses preserves namespace names, schema semantics and correlated text/image
outputs. It uses explicit `strict: false` plus the existing strict Host validation,
and client-executed tool search for deferred declarations. The App lists the available
qualified names in its instructions. A native search call accepts an array of names.
The adapter returns only the selected definitions in tool_search_output. The stored
response chain keeps them available on later turns. Use `store: true` and
`previous_response_id` with incremental inputs. Stable instructions appear in the
initial developer message. The adapter needs no Conversations API access.
No SDK dependency, automatic mutation retry or fallback source is installed.
An unresolved invocation invalidates continuation; an acknowledged output survives
a later HTTP failure. The adapter rejects incomplete responses as final answers.
Service restart requires a durable App checkpoint. External credential, durable
storage, transaction and evaluation policies belong to the composing App.

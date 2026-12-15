# Framework plan for shared schemas and optional Canvas

**Status** — Planned, unscheduled. No implementation or support claim.
The Framework maintainers own the cross-package decisions and closeout.
The [Quake plan](../../apps/asyra-quake/plans/preparedness-composition-plan.md)
owns the first product case and its acceptance.

## Decision

A human or an AI agent can select approved tools. Once composed, those
tools keep working with the same document even after the agent disconnects.
A display is optional. Within the same document, **sharing a schema means
sharing its data**. A composer never has to connect two copies of that data.

This plan applies the
<a href="https://github.com/karote00/asyra/pull/443" target="_blank" rel="noopener noreferrer">PR #443</a>
[execution roadmap](headless-core-and-core-kernel-future-plan.md#proposed-flow-from-intent-to-execution)
and [Composer study](composer-future-plan.md). It selects a small experiment
from each. The roadmap's [activation prerequisites](headless-core-and-core-kernel-future-plan.md#activation-prerequisites)
still govern future Core work. No compiler, new language, remote catalog or
general migration engine is needed for this experiment.

## What the same schema guarantees

H declares A and B. Y declares A and C. A has one registered meaning, one
authoritative data source and one revision history in this document. H and Y
resolve A through the same owner, whichever joins first. Declaring A again
cannot create another writable A, override its defaults or change its meaning.
App tools, SDK consumers and registered AI actions follow the same rule.

```mermaid
flowchart LR
  human[Human intent] --> selection[Approved composition]
  agent[AI agent] --> selection
  selection --> H["H uses A and B"]
  selection --> Y["Y uses A and C"]
  H --> A[(A)]
  Y --> A
  H --> B[(B)]
  Y --> C[(C)]
```

- Identity comes from the registered domain schema. Equal field names or
  shapes alone cannot establish identity. Different meanings require distinct
  schemas even when both store strings. Reject conflicting definitions.
- A schema can describe a collection. All consumers share that collection.
  Existing record identities distinguish its members. A filter or selection
  cannot fork the collection. The same record resolves to the same Property
  wherever it is used. Separate documents keep independent data.
- Sharing does not grant access. Resolve permissions against the current
  document and principal. A denied write cannot turn into a private copy.
  Y gains no access to B through A.
- A Component processes the schemas it declares and remains the result other
  consumers can use. Reuse its identity and relations. Keep serialization and
  action result validation at transport boundaries. Never maintain another
  mutable output schema or a second wiring table for H and Y.
- A missing value may leave a useful subset of work. Only operations whose
  declared requirements fail are unavailable. Invalid writes still fail
  validation. Never fabricate data to satisfy a missing input.

### Reusing a tool through an SDK

Treat reusable functionality as an SDK contract. A host can select a tool,
invoke its permitted commands, query its current result and subscribe to
changes without adopting the original App's screens. The App owns the
operation once. A registered AI action can expose a permitted subset of
that same operation. Neither caller needs a second implementation.

Follow the [existing App delivery model](../../sdk/README.md#delivering-an-app).
[Design](../../../../sdk/design/app.definition.mjs) and
[Whiteboard](../../../../sdk/whiteboard/app.definition.mjs) explicitly list
commands, queries and subscriptions. Apply that selection principle to
reusable tools. Keep unlisted operations private. The SDK can offer an
optional preset that selects several tools and supplies default settings.
A host can use H alone, select H and Y itself or choose a preset containing
both. Each route resolves the same A in the active document.

Prove the contract at the App boundary first. The existing
[`@asyra/preset`](../packages/preset.md) package retains its startup role.
This plan adds no SDK package, generator or publication task and makes no
headless claim for existing SDKs.

### Compose individual fields

A host can use a single named field without mounting the tool's default
panel. Follow the [SDK control composition model](../../sdk/plans/canvas-embedding-plan.md#compose-and-place-workspace-controls)
and [field subscription lifetime](../../sdk/plans/canvas-embedding-plan.md#configure-the-workspace-directly).
Expose approved field definitions through the App boundary. A React adapter
can offer both the complete tool and its individual fields through one export.
Rendering the root alone selects the official layout, field order and defaults.
It composes the same named fields a host can arrange independently. Both
forms use the current session, permissions and Feature operations. Neither
requires document paths, manual binding or missing-value checks.

Each field declares its own data dependencies and default presentation for
an absent value. A preset may supply a different choice for that field.
Keep these choices in the field's presentation code. Core and the domain
schema remain independent of labels, layout and placeholder text.

| Field state            | Expected behavior                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Omitted by the host    | Do no reads, subscriptions or computation on behalf of this field.                                                                     |
| Selected and empty     | Apply the field's policy. Hide the entire row, retain a labeled blank or show a placeholder. Stay subscribed so a later value appears. |
| Selected and populated | Show the authorized value. Preserve valid zero and false values. Reapply the empty policy if the value is cleared.                     |
| Access denied          | Respect the access decision before projecting values. An empty-state policy cannot disclose a protected value or its existence.        |

Reordering or unmounting a field changes only presentation and subscription
lifetime. It never removes a tool or redefines the running composition.
Two views of one field may present absence differently while sharing one
canonical value. A non-visual query returns the permitted data and its
actual availability. Display text cannot satisfy a required action input.

Use PascalCase for both the root component and its named field components.
This convention applies to JSX exports only. Keep the underlying schema
keys and persisted identities unchanged. Verify that consumers can type-check
and render the root and its fields together from the same export.

### Ownership

| Owner                              | Responsibility                                                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| App                                | Define domain meanings, valid changes, access, evidence and storage. App-authored tools participate directly.                                       |
| SDK                                | Expose the approved App operations to other hosts. Resolve the current session and release subscriptions when the consumer detaches.                |
| Preset                             | Select tools and supply optional defaults. App or server settings may choose prompts and presentation. Defaults never create facts or grant access. |
| Core, Props Manager and Scene Tree | Coordinate lifecycle, validate definitions and values, resolve canonical Properties and maintain their relations.                                   |
| Feature System and Factory         | Enter through the same Feature from every caller. Journal related local edits once and replay through the owning Factory.                           |
| AI Agent Runtime                   | Discover permitted actions, validate calls and Recipe dependencies, and report outcomes. An AI proposal grants no authority.                        |

The host may supply server-backed data. Sharing a tool conveys its approved
definition, exact dependencies, schema declarations, behavior and public
configuration only. Resolve those declarations against the recipient's data
and grants. Exclude values, record identifiers, captured arguments, credentials,
sessions, subscriptions and history. A recipient needs no manual A binding.

## Current evidence and limits

- [Shared Property tests](../../../../packages/core/src/__tests__/hierarchy-transaction.test.ts)
  reuse an explicit Property ID, serialize it once and preserve the original
  relation on Undo. [Lookup tests](../../../../packages/core/src/__tests__/element-property-api.test.ts)
  cover indexed owners. Automatic resolution from a shared declaration still
  needs proof. Preserve existing independent records of the same type.
- [Core startup](../../../../packages/core/src/core.ts) closes registration
  and accepts a DOM container. A missing renderer or a passing
  [Node import test](../../../../packages/core/src/__tests__/node-import.test.ts)
  does not establish a working non-visible lifecycle.
- [Core redefinition](../../../../packages/core/src/__tests__/property-type-redefinition.test.ts)
  and [Props Manager guards](../../../../packages/props-manager/src/__tests__/property-type-redefinition.test.ts)
  protect closed composition, active values and replay-retained values.
  Preserve these protections and the supported pre-start authoring path.

## Delivery sequence

F1 and F2 can proceed independently. F1 supplies the identity and ownership
proof for F3 and for Quake's first shared edit. F3 supplies the membership
rules for Quake's runtime cases. F2 supplies the non-visual lifecycle for
Quake's Q5. F4 reviews those results together before wider adoption in Q6.
Keep the TypeScript baseline from PR #443. Trace actual reads and writes
before considering a derived computation graph.

## Task F1 - Prove shared data through public composition

**Entry.** Review the [registration contract](../ARCHITECTURE.md#startup-registration-composition)
and [composability questions](../rules/composability-review.md) against the
current public APIs. Use the H and Y case above with an injected Factory.
This work can start in an existing browser host independently of F2.

**Work.** Trace declaration, resolution, edit, publication, serialization,
reload and replay. Start with the existing schema registry, Property identity
and relation indexes. Let the App define what A means. Demonstrate the
smallest missing owner behavior before proposing any new Framework surface.
If public composition already suffices, deliver the tested usage pattern.
Compare actual callers before generalizing a Quake-specific choice.

**Acceptance.** Exercise H alone, Y alone, both orders, a second document
and a conflicting declaration. Prove a single A by identity, saved record
count, revision and history. A single edit to A updates both consumers.
For the fixture where each consumer reads all declared fields, count one
affected computation per consumer per committed change. B changes only H,
C changes only Y and an unchanged value triggers neither. Reject a conflict
before mutation. A failed edit leaves no partial publication or history entry.
One Undo and Redo restore the exact values and relations without rerunning AI.

## Task F2 - Run one Core without a Canvas

**Entry.** Target [capability level B](../research/headless-core-and-core-kernel-architecture-research.md#capability-levels)
for one process-scoped runtime in clean Node. Record the public entry point,
owner resolution, supported environments, compatibility and package decisions
at activation. Browser startup must remain available. Levels C and D are
independent research questions.

**Work.** Trace construction, registration, start, readiness, Feature calls,
transactions, cancellation and disposal. Keep deterministic initialization
independent of optional browser adapters. Reuse the same validation, event,
registry and transaction owners for visible and non-visible calls.

**Acceptance.** In a clean consumer without DOM globals, start and stop
without a container, fake Canvas, renderer initialization, browser input,
visual UI or frame loop. Exercise read, write, rollback, save, load, Undo and
Redo. Compare results with the browser path. Cover failed startup, teardown
during pending work and cleanup of listeners. No late publication may reach
a later session. Verify activation separately from import or bundle size.

## Task F3 - Add and remove tools at runtime

**Entry.** Use F1's tested ownership rules. Start with an approved set of
definitions registered before startup. Membership in a running composition
may change without reopening the global type registry. Test in the browser
first if F2 is pending.

| Request                      | Required behavior                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add H or Y                   | Resolve the pinned definition, dependencies, schema identity and grants before activation. Attach to existing data. A repeated add cannot duplicate listeners or history. |
| Remove H                     | Stop new calls, settle or cancel H-owned work, detach its subscriptions and ignore late results. Keep A, B, Y, its pending work and document history.                     |
| Remove the last consumer     | Release consumer resources. Deleting a record requires a separate authorized data operation. Re-adding the same revision reads the current data.                          |
| Remove a required dependency | Reject before detaching anything if a surviving tool would become invalid. An optional missing input affects only dependent operations.                                   |
| Update or redefine           | Reject before mutation, including same-shape behavior changes, revision swaps and remove-then-add attempts to replace a pinned definition.                                |

Pin the approved revisions for the life of the running composition, including
removed members. Data edits and selection among already approved presentation
options remain ordinary operations. A newly authored revision may start in a
fresh composition with compatible data. No implicit upgrade on reopen.

**Acceptance.** Exercise both removal orders, a conflicting add, cancellation,
a late result after re-add, dependency refusal and every forbidden replacement.
Check live identities, listener counts, grants, history and saved data before
and after each failure. A rejected change leaves the original tools usable.
Do not turn membership changes into document edits or erase issued effects.

## Task F4 - Verify human, AI and saved-tool parity

**Entry.** Combine F1 through F3 with the [AI Agent Runtime](../packages/ai-agent-runtime.md)
and [Quake's Q5 results](../../apps/asyra-quake/plans/preparedness-composition-plan.md#task-q5---verify-operation-without-a-user-interface).
Review the [acceptance cases](../../apps/asyra-quake/plans/preparedness-composition-plan.md#acceptance-cases)
for the first two tools before Q6 begins.
Use registered actions and existing [Recipes](../../../../packages/ai-agent-runtime/src/recipe-types.ts)
where ordered calls are needed. Compare with [Preset batch actions](../../../../packages/preset/src/batch-actions.ts)
before adding shared machinery.

**Acceptance.** Apply the same permitted and denied intents through direct
Feature calls, a host using only the exposed App operations, a UI and a
registered action. Compare explicit tool selection with the equivalent
preset. Check validation, committed fields, rollback, history and effects.
Use the [Quake field example](../../apps/asyra-quake/plans/preparedness-composition-plan.md#compose-a-custom-family-card)
to verify the official and custom views side by side, selected reads,
empty-state transitions and per-field cleanup.
Detaching one host must release only its subscriptions. Verify that private
operations stay unavailable. Preserve Recipe admission checks for
optional results feeding required arguments. Disconnect the agent and edit A
again. Restore a shared definition against a second document and inspect the
actual exported payload for captured data. Recheck grants, revoked dependencies
and pinned revisions before action execution. Test all paths on the same source.

Switch documents and revoke access while a field is visible and a read is
pending. Retire the old subscription and discard its late result. Verify
that no previous value remains in the current view or a new agent response.
Readers that retain access to the original document must keep working.

Stop if a second writable model, domain-specific Core policy, a new implicit
grant or unsupported runtime isolation is required. Resolve the owner before
expanding scope. Report Framework and App evidence separately.

## Future research - Runtime migration

Revisit only after both plans have completed their selected work. No task
above may implement update, redefine, live version conversion or a migration
API. Keep the prior composition usable when a replacement is refused.

Study H v2 requiring A v2 while Y still uses A v1. Identify every consumer,
saved definition, active draft, in-flight call, collaborating client and
retained history entry affected by that change. Evaluate semantic changes
even when field shapes match. Define how to validate a candidate in isolation,
coordinate one switch, preserve replay and recover from failure without
forking A or repeating external effects. Require a separate decision and plan
before changing the running composition contract.

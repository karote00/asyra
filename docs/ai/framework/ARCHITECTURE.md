# Architecture (Framework-First)

Asyra architecture is designed around deterministic execution over declarative information models.

## Architecture baseline and product completeness

Asyra Design is Asyra's best practice: it implements the original architecture
as a complete product and is the accepted App architecture baseline. The
Framework supplies mechanisms; a complete App also supplies domain meaning,
interaction policy, projections, UI, durability and lifecycle composition.
Read the [Design implementation walkthrough](../apps/asyra-design/ARCHITECTURE.md#complete-app-architecture-walkthrough)
together with the [portable composition guide](../../public/start/custom-composition.md).
They explain why these owners exist and how their handoffs form a complete App.

Starter is an accessible starting point for users choosing the complete,
maximally flexible Framework. It is not an alternative best practice or proof
that all App concerns are covered. Sim, FieldScope and BIM are applications to
compare against Design, not authorities that can redefine the architecture.
Their existence or passing scoped tests does not establish architectural parity.
Use Design's ownership and behavior, not a copy of its product features or folders.
Best practice guides decisions; it is not a requirement to reproduce the entire
product. Select capabilities from the user's needs, explain the relevant problem
and tradeoff, and preserve each selected capability's complete handoff. A small
App may legitimately have fewer owners and simpler delivery than Design. Optional
collaboration, AI, desktop editing and large-document workloads remain optional.

## Complete data-driven contract

```mermaid
flowchart LR
  input[Input or command] --> feature[Feature and session]
  feature --> api[Common API]
  api --> state[Canonical state and transaction]
  restore[Validated load, replay or remote apply] --> state
  state --> resolve[Scene-owned property resolution]
  resolve --> computed[Local computed presentation values]
  module[Optional animation or presentation module] --> computed
  computed --> detail[Computed field and record changes]
  detail --> projection[Presentation-dependent read projections]
  state --> structure[Raw metadata and structural changes]
  structure --> projection
  projection --> render[Render stores and registered layers]
  projection --> ui[UI properties and consuming views]
  render --> scheduler[Render-owned frame scheduling]
  scheduler --> engine[Engine-neutral commands and concrete engine]
  state --> publication[Completed document publication]
  publication --> durability[App delivery and acknowledgement]
  transient[Selection, hover, viewport and tool state] --> projection
```

The arrows are ownership handoffs, not instructions for one orchestrator to call
every subsystem. Commands change authoritative state. Observers consume the
actual state changes; Render knows what presentation changed, not which user
operation happened or what product action should run next. Load, Undo/Redo and
remote apply converge on the same projections without replaying product intent.

Changes are the data carried by this flow. The App submits intended fields and
uses the Framework; it must not create another data pipeline that snapshots,
copies, freezes or diffs the model for an ordinary edit. Canonical owners apply
exact fields and retain before/after changes. Factory records those changes for
Undo/cancel, Scene Tree derives affected computed fields, and Render consumes
computed detail. These internal handoffs do not detach payloads or enforce
ownership by deep-freezing them. Consumers do not mutate values already handed
off; subsequent writes replace values through the appropriate owner.

Authored/computed separation is enforced by separate write authorities, not by
cloning model data. Stable/read-only results are owner contracts, not instructions
to add `Object.freeze`, defensive copies or whole-element snapshots. Explicit
serialization and external transport encoding remain boundary operations and
must not be introduced into the interactive change path.

### Required edit and presentation lifecycle

Use both diagrams when designing or reviewing a Feature, Preset, App or SDK
integration. These are the required contracts for the
[transaction and presentation refactor](plans/presentation-lifecycle.md).
They supersede earlier examples of pre-commit shared delivery. The plan tracks
implementation and verification separately.

```mermaid
flowchart TD
    A[Feature or API] --> B{Operation}
    B -->|Ordinary edit| C[Property Component]
    B -->|Drag preview| D[Local Computed Data]
    B -->|Animation playback| D
    C -->|Resolve changed fields| D
    D -->|Effective value changed| E[Local computed change]
    E --> F[Render]
    E --> G[UI Context]
    E --> H[Other local observers]
    I[Edit mode input] --> Q{Distinct sample beyond click threshold or ongoing drag?}
    Q -->|Yes| T[Apply constraints once and retain net authored fields]
    T --> D
    T --> R[End on release]
    Q -->|Repeated release| R
    R -->|Submit retained fields once| C
    C --> K[Factory transaction journal]
    K --> L[Successful outer commit]
    L --> M[History transition if applicable]
    M --> N[Shared publication]
    L --> O[Persistence]
```

The arrows describe ownership. The transaction surrounds the action. It may
span a session without recording its presentation samples. Undo and Redo
settle their own history transition before publishing. A non-undoable change
still needs a successful commit. Render and UI consume a local difference
once and release it. Neither a peer joining nor a render slice authorizes a
document write. Reverting a preview is another local difference.

### Edit mode and animation mode

```mermaid
flowchart LR
    A{Mode} -->|edit_mode| B[Edit changes]
    B --> C[Property Component]
    A -->|animation_mode| D[Evaluate local timeline]
    D --> E[Computed Data]
    A -->|Edit during playback| F[Pause animation]
    F --> G[Keyframe edited fields at current time]
    G --> D
    C --> E
    E --> H[Render and UI Context]
```

The modes are mutually exclusive. Playback, seeking and pausing are local
to each client. A resize in animation mode pauses playback and creates
keyframes for changed values without writing element base properties.
Authored tracks have their own owner. No frame, playhead or playback state
enters document publication. This diagram constrains integrations without
requiring a timeline implementation.

### Authored state and computed presentation are separate boundaries

Canonical Props preserve the editor's authored values. Local computed data
contains the effective values presented now. Scene Tree normally resolves Props
and their relations into computed values; optional animation or other local
presentation modules can change computed values without changing those Props.
An authored edit may change the base through its normal Feature/Core route;
"base" does not mean an immutable copy of the file's initial values.

This separation lets the same editor operate with or without an animation
module. Presentation consumers cannot depend on a Props event accompanying each
computed change. Render, displayed geometry, displayed bounds, picking and
selection feedback consume relevant computed detail through the supported
projection route. Raw names, hierarchy and other non-computed state retain their
own owners. An Inspector editing authored values may intentionally show the
base; distinguish it from controls reporting the currently presented value.
Authored animation tracks or module settings may have their own canonical
owners; evaluating a frame does not edit the tool's authored base.

Module removal retires its callbacks and reprojects the current authored base
through the existing owner. It must not write the last presented frame into
Props or restore a stale startup snapshot. Multiple modules need an explicit
composition and retirement policy; this boundary does not claim a released
animation scheduler or a generic modifier stack already exists.

Canonical property changes and local computed changes both preserve detail,
but their sources are not interchangeable. Scene Tree owns property ancestry,
relations and effective-value projection. App presentation code must not repeat
that resolution from the global property change stream or infer presentation
updates from the active tool. Computed-only changes produce no canonical Props
write, document history entry, shared document publication or durable snapshot.
These ownership rules apply equally to 2D and 3D.

#### Component reads and applied batches

Resolve `const reader = core.getElementComputedReader(id)` once per
operation. Read individual presented values with `reader?.get(key)`.
Scene Tree resolves one active element and calls its component getter on
every read. The captured type and parent identify the element at acquisition.
Acquire a new reader after hierarchy changes. Removal, replacement and Core
retirement prevent the old reader from exposing a different element.
Inside the component owner, use `element.computed.get(key)`. Only the
component manages its storage. Treat returned object values as read-only.
Use `core.getElementComputedData(id, fields)` for a record containing
the requested fields. Sample authored numeric origins from a named
property slot with `core.readElementPropertyValues(ids, slot, keys)`.
A computed preview may differ from its authored origin.

`core.updateLocalComputedData` accepts ordinary update rows or a
`ComputedUpdateBatch` of ordered unique active element IDs and distinct
fields. Each field supplies a key and a finite `Float64Array` of absolute
samples in the same order. Scene Tree validates the request before writing.
Uniform effective fields can share one delivery at any width. Sparse and
heterogeneous inputs preserve the ordered component path. Custom getters,
setters, listeners and options stay authoritative. Each field still passes
the owning component's rules. Scene Tree may retain a live membership and
both verified traversal orders independently of the field layout. Re-check
each input order. Membership changes invalidate the binding. A write outside
the last applied sample, a custom reader or re-entry invalidates value reuse.
Only use caller buffers during synchronous admission.

The input owner handles a distinct last pointer position through the same
update path, even if no earlier move arrived. Resolve constraints there and
keep net authored intent separate from the change since the last preview.
Returning an axis to its origin restores its initial presentation and removes
that axis from the edit. End submits the retained edit once. It does not
resample unchanged input, restore the whole selection or run new constraints.

```mermaid
flowchart LR
  G[Gesture] --> C[Core local computed updates]
  C --> T[Scene Tree admission]
  T --> F[Element and Component field operations]
  F --> E[Applied changes]
  E --> U[Preset UI Context]
  E --> R[Preset RenderSceneTree]
  E --> A[App derived geometry]
  R --> B[Renderer strategy and target bindings]
  B --> H[Render engine handles and coordinates]
  H --> N[Engine adapter]
  D[Authored edit or replay] --> P[Validated property components]
  P --> T
  P --> J[Undo commit]
  J --> S[Shared publication and persistence]
```

Use `core.subscribeToAppliedChanges` for synchronous scene-derived work in
an App. A callback belongs to its Core. Consume its read-only events and
optional order, keys and translation summary during the callback only.
Release the subscription on teardown. Never retain scratch data or treat
an order token as a selection version. Ordinary event subscribers receive
durable events in source order. Local samples never fill a replay slot.
Atomic history replay projects the complete property batch before ordered
observer delivery. A cooperative replay may reuse the same owner for one
unsliced transaction-end publication, with the same settlement and yield
boundary. Preserve the recorded sequence for progressive windows, immediate
delivery, custom inverters and additional synchronous owners. Restore actual
applied writes on failure or cancellation. A skipped write can still have a
recorded shared occurrence.

RenderSceneTree maintains retained render state. It checks the supplied
changes against that state and hands verified rows to a registered strategy.
An order only identifies bindings. A mirror can reuse prior value checks
only when it accepted the preceding sample for each affected field. Ordinary
writes, entry replacement, missed samples and rejection require revalidation.
Install scene projection before UI consumers of scene-derived extents.
The renderer owns handle order, lifetime and updates to retained coordinates.
An engine may accept a whole submission or decline without partial writes.
Native partitioning and mesh slots remain engine details. Engine adapters
have no access to event delivery internals. The App must not create a
parallel scene hierarchy for rendering or selection.

For an App that consumes computed presentation, verify a supported local computed
update with unchanged Props: rendered output and relevant bounds/picking/feedback
change, unrelated work stays absent, and saved authored values and Undo/Redo
state remain unchanged. Reproject the current base and verify restoration. A
Props-only subscriber must fail this oracle. A real animation module is not
required for this test, and a canonical-edit-only test cannot prove this boundary.
See [the consumer proof](../../public/start/custom-composition.md#prove-computed-only-presentation).

| Concern | Authoritative owner | What the boundary preserves |
| --- | --- | --- |
| IDs, parentage and order | Scene Tree | Canonical identity and hierarchy across edit, replay and load. |
| Editable values and relations | Props Manager and registered schemas | Domain admission and changed property ownership. |
| Action execution | Input System, Feature System and App APIs | Priority, sessions, cancellation and one intended transaction. |
| Change recording | Factory and state owners | Ordered applied changes, replay/inversion and publication identity. |
| Local derived values | Registered computation/projection owner | Affected IDs/fields, dependency invalidation and owner-result reuse. |
| Render projection | Preset bindings and Render stores/layers | Retained objects, direct-property updates, dirty geometry and hierarchy. |
| Frame scheduling | Render | Coalesced demand, ordered layer updates and engine handoff. |
| Transient interaction | Selection/System Context and App interaction policy | Selected IDs, hover target, tool and viewport state; no document write. |
| UI | UI Context and consuming providers/views | Narrow subscriptions, stable selected values, drafts and focus. |
| Durability | App document session using Framework publication/load contracts | Ordered writes, exact acknowledgement, failures and restart recovery. |
| Lifetime | Core orchestration and each registered owner | Ready ordering, cancellation, release and retired-callback rejection. |

### Preserve detail across every handoff

A property change must retain its owner, affected identity and field/record detail
through local computation and projection. Semantic dependency expansion is valid;
throwing away that detail and submitting every object is not. Full load/replacement
is a different operation with its own admission and complete projection boundary.
A notification that says only "something changed" can schedule a dirty frame,
but must not replace the detailed invalidation already owned upstream.

Design's Preset subscriptions distinguish applied local scene/computed events
from document publications. Render consumes applied projection changes; document
delivery consumes committed publications. Do not use storage completion as a
render barrier or make presentation depend on transport success. UI projections
may observe the same state with different field dependencies and notification
boundaries; they do not own another editable document.

Render stores classify changes according to the existing semantic capability:
transform/material-only changes update retained presentation; geometry-affecting
changes dirty the relevant geometry; membership/order changes update hierarchy.
Render schedules pending work and the engine implements it. A camera/viewport
change does not recreate canonical geometry or save a document. The same boundary
applies to 2D and 3D; dimensions change the projection math, not ownership.

### State-driven interaction and feedback

A Feature interprets pointer/modifier/tool intent and updates the owning state.
Selection channels own IDs; hover policy resolves a target from render queries,
visibility, locks and hierarchy. Feedback layers derive from those states and
geometry. Render may publish geometry-aware pointer information or generic frame
completion evidence; it does not decide selection policy or invoke App commands.
Dependent interaction reevaluation belongs to its controller/Feature owner and
must use the supported state/query handoff, not a second App render loop.

Do not invent a frame/revision property whose only purpose is to wake Render.
A real document revision, viewport value or source version has semantic meaning;
a redraw counter does not. Where a custom composition lacks a supported binding,
record the exact missing owner capability and resolve it before implementation.
Do not present a proposed subscription API as an installed Framework contract.

### Work, durability and lifecycle are separate boundaries

Coalescing presentation does not merge user actions, discard required deltas or
acknowledge persistence. An interactive session uses the declared transaction and
cancellation policy. Undo/Redo changes canonical state through replay, and its
projections and required document delivery follow normally. Storage acknowledgements
refer to the exact completed work, not the newest revision when an older write ends.

Retained geometry, indexes, bounds and GPU resources need explicit semantic inputs,
validity, memory ownership and release. Sharing a helper or using one transaction
does not establish shared computation. Verify normal callers, unchanged work,
real invalidation and disposal together. Startup owns registration, provider/load
admission and ready publication; teardown settles owned work before replacement.

### Architectural acceptance

For the capabilities and workflows the product actually adopts, use the same
operation through ordinary UI, direct supported APIs, replay and load where applicable. Prove the canonical effect and downstream work: affected reads,
notifications, geometry builds, buffer uploads, draw calls and stored bytes. Verify
selection/modifier/focus/cancel behavior, responsive UI, history and reopen. Separate
cold setup from steady interaction and record actual workload and environment.
Design's accepted performance is a reference to reproduce under declared conditions,
not a portable FPS guarantee or permission to weaken fidelity.

Current documented deviations are tracked in the
[Design walkthrough](../apps/asyra-design/ARCHITECTURE.md#observed-reference-deviations).
Do not use those deviations as examples for a new App. Existing package contracts
remain the authority for available APIs; this architecture does not introduce one.

## Layer Model

1. Framework Core Layer

- `@asyra/core`
- orchestration, lifecycle, registrations, persistence hooks

2. Domain Runtime Layer

- `@asyra/scene-tree`
- `@asyra/props-manager`
- `@asyra/system-context`
- `@asyra/selection`

3. Interaction and Input Layer

- `@asyra/feature-system`
- `@asyra/input-system`
- `@asyra/reactive-events`

4. Output Layer

- `@asyra/render`
- `@asyra/render-engine`
- `@asyra/render-engine-pixi`
- `@asyra/ui-context` (optional convenience)

5. Transaction, Shared-Change, and Persistence Infrastructure

- `@asyra/factory`
- `@asyra/persistence`

6. Shared Infrastructure

- `@asyra/utils`

## Render Package Architecture

```mermaid
flowchart TD
  state["Framework state<br/>SceneTree / Props / Selection"]
  preset["@asyra/preset<br/>resolves profile and installs official defaults"]
  core["@asyra/core<br/>provider facade + renderer lifecycle"]
  render["@asyra/render<br/>adapter + orchestration"]
  contract["@asyra/render-engine<br/>abstract contract"]
  pixi["@asyra/render-engine-pixi<br/>Pixi concrete implementation"]
  custom["User render engine<br/>custom concrete implementation"]
  surface["Render surface"]

  state -->|authoritative state changes| render
  preset -->|selects 2D provider| pixi
  preset -->|binds through Core provider facade| core
  core -->|stores abstract provider| render
  render -->|consumes| contract
  pixi -->|implements| contract
  custom -->|implements| contract
  pixi -->|renders through Pixi| surface
  custom -->|renders through custom runtime| surface
```

Dependency direction is strict:

- `@asyra/render` depends on `@asyra/render-engine`, never on a concrete engine;
- `@asyra/render-engine-pixi` depends on `@asyra/render-engine`, never on
  `@asyra/render`;
- `@asyra/preset` installs the selected official default dependency closure and
  binds Pixi for `2D` or the deferred spatial provider for `3D`; custom providers
  bind through Core when profile is `CUSTOM`;
- Core owns the default `RenderAdapter`, provider facade, exact missing-provider
  no-canvas compatibility normalization, startup, and renderer teardown. This
  internal compatibility branch is not a public Headless Core/Core Kernel;
- Render, Core, and apps remain concrete-engine-neutral.

## Canonical Intent Flow

1. An intent arrives from a human, machine, UI action, automation, AI, device,
   or external command source.
2. Feature-system executes the matching bounded behavior/session.
3. Feature calls app/common APIs or the core facade.
4. APIs update authoritative framework state inside a transaction boundary.
5. State owners enforce package-local invariants and record changes.
6. Render/UI and other projections react to the resulting state.

Canonical shorthand:

`Any Input / UI Action / Command -> Feature -> API -> State -> Render/UI`

The transaction is the mutation boundary between API orchestration and state
owners; it is not a separate source of product intent.

## Canonical State-Application Flow

Load, undo/redo replay, and remote collaboration updates are not new
product intents and do not create parallel feature decisions.

1. Persisted, replayed, or remote state/change input arrives.
2. The owning pipeline performs migration, validation, conflict policy, or
   origin checks as applicable.
3. Apply APIs update the authoritative state owner.
4. Render/UI and other projections recompute from authoritative state.

Canonical shorthand:

`Load / Replay / Remote Update -> Validate / Resolve -> Apply API -> State Owner -> Projections`

## Explicit Runtime Disposal

Explicit runtime disposal is distinct from canonical load. Feature System's
disposal boundary closes admission, aborts and drains owned work, and releases
Feature transport/registration resources. Real handler settlement, not a timeout
race, is the quiescence condition. Core lifecycle orchestration must finish the
remaining owners before starting a successor Feature generation. This Feature
boundary alone does not reset an App, canonical model, renderer, or History.

## Architecture Invariants

- Single runtime owner for user-action execution/session/programmatic-task/cancel:
  `feature-system`.
- State ownership stays split by package boundaries (scene-tree, props-manager, system-context, selection).
- Render and UI are downstream consumers of state.
- State replay/synchronization must not create a second product-decision runtime.

## Ownership Rules

- Feature-system owns execute/session/programmatic-task/cancel runtime
  decisions. Programmatic tasks perform detached non-mutating async work and do
  not open canonical transactions.
- Reactive-events owns public transaction depth and the nested rollback-only
  latch; Factory owns the ordered reversible journal, validation, finalization,
  undo/redo history, and local shared-channel settlement.
- Feature-system owns cancel/error/timeout outcome decisions and serializes
  interaction operations.
- Core owns load orchestration and explicit detached serialization. It does not
  observe committed action/undo/redo outcomes to schedule automatic document
  persistence.
- Scene-tree owns entity graph and is the canonical owner for parent membership,
  child order, cycle prevention, and group/reparent/subtree invariants. Preset
  owns the optional official Group defaults and basic operation adapters, while
  apps own Group interaction, remote policy, and UI behavior.
- Props-manager owns property component values and schema validation.
- System-context owns app/system mode flags.
- Render owns state-to-engine adaptation, layer/strategy orchestration, handle
  mapping, and normalized interaction bridging.
- Render-engine owns engine-neutral lifecycle, commands, queries, handles,
  resources, capabilities, events, errors, and contract-test types.
- Render-engine-pixi owns Pixi runtime objects, SDK calls, surface execution,
  event normalization, and concrete resource cleanup.
- UI-context owns derived UI state only.
- Hosts can use the independent Preset batch runner for ordered actions.
  A batch schedules work inside the host's existing execution scope. It creates
  no Feature session, transaction boundary or extra history entry.

## Instance Composition

- Each package may expose a default module-level instance for the common shared
  runtime path.
- Exported classes allow consumers to create additional instances only for the
  subsystems they need to isolate.
- Consumers are not required to create an all-package runtime container when
  only one or a few package instances need separate ownership.
- Default imports intentionally share their registered state and subscriptions.
- Custom instances must use dependencies and subscription wiring bound to those
  intended instances; importing a class does not imply that default singleton
  wiring is automatically isolated.
- Each `Render` instance owns exactly the engine instance selected directly or
  created by its injected provider; custom instances never fall back to the
  module-level Pixi composition.
- Reactive transaction depth and rollback-only state are keyed by the resolved
  TransactionOwner, so a consumer-owned Factory replay remains independent from
  an active default-runtime boundary.
- Factory local shared projection channels are delivery-only. The optional
  collaboration package transports completed publications only when an app
  explicitly composes a collaboration instance.
- A future runtime factory may be offered as optional composition convenience,
  but it is not the required ownership model.

### Optional network collaboration composition

`@asyra/collaboration` is an optional sibling composition, not a Core or Preset
package dependency. Construction is inert. An app may start it explicitly, or
register an app-owned neutral collaboration-session lifecycle with Core when it
must participate in startup/load/ready ordering. Core never imports or
interprets Collaboration, Provider, wire, recovery, or policy types.

```text
Local canonical state-owner mutation
-> Factory sharedDelivery boundary
-> local channel application according to source dependencies
-> successful outer commit and history transition
-> ordered document publications
-> Collaboration FIFO publication handoff
-> optional Provider send and acknowledgement
-> no retained collaboration history

Live Provider publication
-> Collaboration inbound callback once
-> app route/payload/permission/domain-policy validation
-> app submits canonical slices through Core
-> Core-owned Factory remote transaction/replay and canonical apply
-> state owner -> Render/UI projection
```

Provider state, Awareness, Render, and UI remain non-authoritative.
Collaboration preserves repeated publications and delivery order but owns no
dedupe, schema, permission, conflict, or app ordering policy. The app callback
uses Factory's remote transaction boundary so accepted remote changes stay out
of ordinary local undo and cannot emit another shared publication. Local
undo/redo and rollback compensation publish through the same ordinary Factory
publication path.

Provider transport, connection authentication, room access, snapshots,
recovery, durable persistence, and domain ordering remain replaceable
app/server boundaries. Reconnect restores live transport only. Awareness is a
separate ephemeral observational route and never enters document persistence,
authorization, or canonical apply.

## Registration Surfaces

- Component registration (`defineComponent` / core path).
- Property definition registration.
- Property schema registration.
- Feature registration.
- Render layer registration through core entrypoint.

### Startup registration composition

The normal app route is:

```text
applyPreset(core, { profile?, defaults? })
-> strict profile/default resolution
-> selected official defaults in catalog order
-> profile-owned provider when profile is 2D or 3D
-> frozen preset apply result
-> remove old relation(s)
-> define new relation(s) or registrations
-> optionally unregister a complete capability
-> optionally bind an app provider when profile is CUSTOM
-> register app migration
-> core.start()
```

- Core owns one `RegistrationGraph` and the admission state for its runtime.
- Preset owns deterministic pre-start composition and rollback coordination,
  but does not execute app customization or declare Core ready.
- Profile selects engine policy only; defaults select official modules only.
- Core owns an engine-neutral `RenderAdapter` by default. Core alone may
  normalize an exact missing-provider result to its existing no-canvas
  compatibility path; direct Render and real engine failures remain strict.
  The path still uses `core.start(container, options)` and does not establish a
  public Headless Core/Core Kernel contract.
- An optional app-owned collaboration session registers through Core's neutral
  lifecycle contract. Core owns prepare -> renderer -> observers -> checkpoint
  load -> Feature initialization -> activation -> ready and disposes the
  session before the renderer. The session retains all transport and product
  policy.
- Package registries remain definition source-of-truth; the graph stores only
  stable `{ kind, key }` identities, owner metadata, declared relations, and
  package-local cleanup handlers.
- Component property slots and config-mode property children create structural
  `detach` relations. Feature, render strategy, UI property, and constructor-mode
  dependencies are opaque and must be declared on their local definition.
- `remove` deletes one relation and preserves both nodes. `unregister` deletes a
  capability and invokes only the owners selected by `detach` or
  `unregister-source` policy.
- There is no semantic-equivalence or replace operation. A full implementation
  change is `unregister default -> define custom`; a non-equivalent structural
  change is `remove old relation -> define new relation`.
- The bounded declarative property-type redefinition API defined in
  `plans/completed/property-type-redefinition-plan.md` atomically rebuilds one
  config-mode schema/runtime definition without inferring semantic equivalence
  or adding a general registry replace operation. Constructor-mode types keep
  the existing unregister-then-define contract.
- `core.start()` suspends graph mutations before validation. It admits ordinary
  registrations again when the runtime is ready, before publishing readiness.
  A failed start leaves registration closed. Retirement closes the old instance.
  Renderer and provider selection and Preset installation require an unstarted Core.
- Live registration uses the same identities, graph and owner checks. Changes
  to registrations leave document state and Undo history intact.

## Persistence and Loading

- Core orchestrates load, load hooks, and explicit detached serialization.
- The first instance-local app load hook receives the raw document before Core
  normalization. Direct `core.load(...)`, provider load results, and hook input
  remain `unknown` until app eligibility logic narrows them; synchronous hooks
  run in registration order and each result must satisfy
  `VersionedLoadDocument`. Package fields remain raw until owner validation.
- Core snapshots the instance-local hook registry at load start; registration
  during a hook cannot extend the in-flight chain.
- App-level migrations and version eligibility run before package-level
  validation. App code owns its connected linear migration chain, domain
  transforms, and one conditional dispatcher. The dispatcher repeatedly follows
  only the current document version; when no matching version exists, the
  document continues unchanged to Core normalization and package validation.
  One app helper module installs at most one non-empty dispatcher per Core
  instance; its app-owned installation guard is instance-isolated and is not a
  Core schema-history registry.
  Core owns ordered hook invocation and stable invalid/Promise-result failures
  only, never app target-version policy. Core contains an eventual rejected hook
  Promise after reporting the one synchronous unsupported-async failure.
- Props Manager, Scene Tree, and System Context each own their validation and
  fallback result. Core obtains all three results before changing the document
  version or applying any package state. Each result is an owner-issued,
  instance-bound, one-shot apply artifact; package apply consumes the complete
  artifact without validator replay. A validation failure applies no canonical
  prefix.
- Optional diagnostics are emitted only after successful canonical apply. Each
  hook receives detached validation/apply-input evidence plus applied
  managed-system serialization. The evidence is not a canonical state artifact
  or state owner. Evidence is assembled only when diagnostics and an observer
  exist; assembly, mutation, or hook failure cannot change migration,
  validation, apply, load success, or later current diagnostic hooks.
- Committed action, undo, and redo outcomes perform no automatic full-document
  capture or provider I/O. Apps compose transport acceptance and durable
  persistence as separate observations that never redefine runtime commit.

### Active socket-authoritative App composition

The active Asyra Design plan changes the pre-release Core persistence boundary
without changing canonical state ownership:

```text
App socket bootstrap checkpoint
-> Core migration / validation / canonical load
-> App applies exact socket pending tail
-> Factory SharedPublication
-> App durable unaccepted-publication outbox
-> App reconnect reconciliation when required
-> App socket sequence / live fan-out
-> fixed three-second App-server persistence batch
-> App backend materialization and durable watermark
```

- Core retains load orchestration and explicit serialization, but no longer
  observes committed transactions to capture, detach, queue, or save complete
  document snapshots.
- Factory's existing owner-issued `SharedPublication` remains the local canonical
  change output. It does not expose Undo History or gain persistence policy.
- Generic Collaboration remains provider-neutral live transport. App/server
  composition owns handshake, sequence, recovery, persistence batching, retry,
  backend materialization, and durability.
- Asyra Design recovery is App composition: native IndexedDB retains only
  owner-issued local publications until socket acceptance. It is neither Core
  document persistence nor generic Collaboration history.
- Connection loss does not disable the local canonical path. The App owns fixed
  30-second reconnect scheduling, transition-only notifications, and
  checkpoint/tail plus pending-publication reconciliation.
- Selection and other non-document state may remain transaction-bounded or
  undoable but do not enter the document publication/persistence stream.
- This App composition is implemented. Core, Factory, and generic
  Collaboration retain the package boundaries above; file-scoped recovery,
  sequencing, persistence batching, and durability remain App/server policy.

Authority:
`../apps/asyra-design/specs/socket-authoritative-document-session.md`.

## Local Transaction ACID Boundary

- Atomicity: rollbackable journal entries reverse in last-in-first-out order on
  explicit rollback cancellation, handler failure, timeout, or validation
  failure. User-driven interruption defaults to commit-current and finalizes
  one undoable action before the next interaction. Immediate history input
  uses this same finalizer before replay, without entering the ordinary queue.
  The journal retains the owner's before/after changes, preserving declared
  `DataTypes` without snapshotting them. Nested replay restoration records only
  confirmed semantic mutations, not successful no-ops.
- Consistency: synchronous validators registered on the owning Factory run in
  registration order before a non-empty commit.
- Isolation: the Feature interaction runtime serializes transaction execution.
  Immediate history commands settle the running handler/session before replay;
  queued ordinary operations cannot interleave with that settlement or replay.
  Preview state may remain visible before the outer transaction closes.
- Durability: `committed` means accepted runtime state, while `persisted` means
  the configured provider acknowledged storage.
- These guarantees are local application semantics. They do not lock external
  processes or remote clients and do not provide database serializability.
- Optional publication Provider/room composition, acknowledgement, inbound app
  callback delivery, and Awareness belong to `@asyra/collaboration`. Runtime
  activation remains explicit and optional. App/server code owns remote
  validation, canonical apply, permission, persistence, recovery, ordering,
  and non-commutative domain conflict semantics.

## Framework Release Sequence

The first public framework release is gated, in order, by:

1. app-level migration pipeline formalization and closeout (completed July 19,
   2026);
2. optional-at-runtime network collaboration transport foundation;
3. canonical Group hierarchy behaviors plus Preset basic operations;
4. optional AI agent runtime with replaceable provider and app-owned actions
   (completed July 25, 2026);
5. framework release-readiness audit and closeout.

Auto-layout, its unit/UI aggregation family, and `HYBRID` remain Roadmap
capabilities. Official `3D` supports explicit empty/INPUT defaults and neutral
lighting; generic editing/assets remain separately scoped. Detailed scope and status are owned by
`PLANS.md`.

## Package Deep Dives

See:

- `packages/core.md`
- `packages/factory.md`
- `packages/collaboration.md`
- `packages/ai-agent-runtime.md`
- `packages/scene-tree.md`
- `packages/system-context.md`
- `packages/preset.md`
- `packages/selection.md`
- `packages/input-system.md`
- `packages/reactive-events.md`
- `packages/utils.md`
- `packages/props-manager.md`
- `packages/ui-context.md`
- `packages/render.md`
- `packages/render-engine.md`
- `packages/render-engine-pixi.md`
- `packages/feature-system.md`

## Optional shared spatial foundation

Preset also owns intentionally shared App defaults/foundations through the
side-effect-free `@asyra/preset/spatial` entry: the concrete Three.js adapter,
spatial descriptor admission, graphics/resource lifecycle and common instancing
mechanisms extracted from Sim and Asyra FieldScope. CUSTOM composition selects this
provider explicitly; default 2D composition remains unchanged. Apps own scene
contents, lighting choices, domain validation, movement and interaction policy.
This shared warehouse boundary does not transfer canonical runtime ownership
from Core or introduce Office domain semantics into Framework.

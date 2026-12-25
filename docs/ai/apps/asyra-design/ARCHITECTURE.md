# App Architecture

## Best practice, not a mandatory product template

Asyra Design is the best-practice implementation of Asyra's original architecture.
Use it to understand both what a complete App must coordinate and why the Framework
has these boundaries. Framework APIs alone do not supply a complete product; App
policy and Framework mechanics must form one working flow.

Adapt this reference to the user's product. A small editor may need local storage
without a server; a simulation adds analysis lifetimes; a BIM app supplies accurate
solids and spatial interaction. These differences do not require Design's tools,
backend or folder tree. For each chosen capability, retain its state authority,
change propagation, failure handling and lifetime. Starter is an accessible starting
point for users seeking the complete, flexible Framework, not another architecture
standard or an exhaustive guide to App completeness.

## Complete App architecture walkthrough

This walkthrough explains the current Design implementation. The
[Framework architecture](../../framework/ARCHITECTURE.md#complete-data-driven-contract)
owns shared boundaries; the [composition guide](../../../public/start/custom-composition.md)
translates them into consumer decisions. Paths beginning with `src/` or `e2e/` below are relative to
`apps/asyra-design/`; other source paths are repository-relative. Follow the actual caller chain and its formal tests rather than
inferring behavior from folder names.

### 1. Compose capabilities and own startup

`apps/asyra-design/src/init/init-design.ts` calls `applyPreset(core)` and installs
capabilities, derived-state continuation and input registration. The Preset default
closure provides the supported 2D projection/selection/viewport wiring.
`src/init/init-app.ts` composes Design's Features and other product controllers.
`src/render-app/index.tsx` owns the mounted document session and Core startup.
Registration, runtime startup and product ready are distinct boundaries.

For another App, select the needed defaults and App capabilities before startup.
Disabling defaults also removes their subscriptions and derived wiring: replacing
an engine or painting an object does not recreate them. Verify that load and
renderer admission finish before reporting ready; unmount during startup must
retire the pending work rather than activate a successor accidentally.

### 2. Interpret intent, then write authoritative state

Input normalization and Feature resolution own priority, exclusivity and sessions.
App common APIs express domain operations using Core. Scene Tree owns identities,
parentage and order; Props owns values/relations and their schemas; Factory owns
the transaction, inversion and replay. UI, rendering and saved output are readers.

`src/features/move-elements/feature.ts` illustrates the distinction: the session
retains initial and latest positions to interpret a drag, and uses the intended
history/delivery policy. It does not rewrite vector topology to emulate a transform.
Keep genuine unfinished drafts local and preserve rejected input; accepted document
values return to canonical owners. Cancellation is an explicit session outcome,
not a persistence timer or a UI inference from a message string.

A new product may use different commands and simpler interactions. It still needs
to identify which operation is one intended edit and which state is merely preview,
selection, camera or progress. The transaction contract is not a requirement that
every intermediate presentation frame create a saved document action.

### 3. Separate local projection from durable publication

`packages/preset/src/subscriptions/data-channel.ts` contains two distinct routes:

- property-channel changes resolve owning elements and project local computed data;
- applied scene/computed event batches feed the Render scene store, preserving
  element identities and raw/computed field or record-patch detail.

UI projection separately matches relevant properties and batches its notifications.
It is not an independent editable document. The code checks the projection owner
for owner-scoped scene changes and distinguishes local computed events from ordinary
scene events to avoid applying the same projection twice.

Document `SharedPublication` delivery has a different purpose: committed changes
for persistence or transport. Do not make local geometry/UI depend on a write ACK,
and do not assume a save completion means the renderer has applied its frame.
Load/replay/remote apply reach the same state-derived readers without rerunning
product commands. `src/init/__tests__/local-computed-derived-state.test.ts` and
`vector-selection-projection.integration.test.ts` cover relevant integration seams.

### 4. Preserve detail in retained Render state

`packages/render/src/stores/scene-tree.ts` consumes per-element changes and patches.
Its computed-data mirror applies the meaningful field changes; direct render
properties update retained presentation, while geometry-dependent changes mark the
relevant element for recomputation. Pending work coalesces at the owning flush.
A full load has an explicit reload path; it is not the routine answer to one edit.

`packages/render/src/layers/scene/render-layer.ts` retains render objects and their
hierarchy. `packages/render/src/types/render-object.ts` sends targeted engine-neutral
object commands and batches dirty graphics. `packages/render/src/render.ts` owns
demand-driven scheduling, ordered layer updates, draw flush and engine handoff.
The engine implements those commands; it does not decide product behavior.

Thus "data-driven" does not mean blindly rebuilding all output after any event.
It means the Render side observes the state it presents and retains change detail
until the responsible owner decides what work is required. The state-observer
binding may request a frame; click/drag/Undo handlers do not orchestrate a second
render pipeline or increment an unrelated property solely to force a frame.
`packages/render/src/__tests__/scene-tree-store.test.ts` and
`selection-invalidation.test.ts` are examples of owner-level work/correctness gates.

### 5. Treat viewport and geometry as different dependencies

`src/common-apis/viewport.ts` changes actual zoom/position state.
`packages/preset/src/subscriptions/render-system.ts` observes those properties and
updates the Render viewport. Camera movement changes presentation; it does not
rebuild the document, local shape or persistence payload.

`packages/render-engine-pixi/src/pixi-batch-partitions.ts` bounds retained batch
invalidation while preserving logical object identity. This is a useful ownership
and work-boundary example for spatial rendering, not permission to copy Pixi types
into a 3D App. Different engines may require different batching algorithms. The
same requirement remains: prove work at the actual update/upload boundary, preserve
identity and precision, and release resources at their real lifetime.

### 6. Keep interaction policy outside Render

`src/features/selection/feature.ts` owns selection intent and session behavior.
`src/contents/layer-selection.ts` handles the tree's range policy.
`src/controllers/hover-target.ts` shares hover target resolution across pointer
input and post-mutation reevaluation, including hierarchy, lock and visibility.
`src/features/hover-element/index.ts` consumes pointer/render feedback through
Features and suppresses inappropriate hover work during dragging.

The Selection owner holds IDs. System Context holds relevant transient interaction
state. Render selection state is a read projection in
`packages/render/src/stores/selection.ts`. The selection overlay derives its shape
from selection and geometry; multi-selection uses aggregate bounds. Render supplies
hit information and paints feedback, while App policy decides what that information
means. A new editor must explicitly choose its modifier, range, empty-space, area,
focus and cancellation behavior; a non-editor need not implement this tool set.

### 7. Subscribe UI at the consuming boundary

`src/providers/properties.ts`, `src/providers/element-selection.ts` and
`src/hooks/useProperty.ts` demonstrate semantic property consumption. Inspect their
actual notification/lifetime assumptions before adapting them. Design's module-level
signal adapter is not a reason to introduce a process-global subscription registry
into an independently mountable consumer. Use the supported facade and lifetime
appropriate to that product; preserve narrow updates and stable snapshots.

`src/contents/contents-panel.tsx` keeps filtered/hierarchical identity order separate
from visible DOM rows and uses virtualization with stable keys. Selection/range
meaning survives scrolling. Inspector fields subscribe to the values they consume;
a broad document subscription hidden behind memoized components is not equivalent.
Central UI/theme/action conventions and responsive focus/overflow behavior are
product integration work, not automatically supplied by using Framework APIs.

### 8. Preserve history and durability without second owners

`src/common-apis/history.ts` invokes the supported Undo/Redo route. Factory owns
history; views do not mirror depths or derive success from display text.

For configured collaboration, `packages/collaboration/src/document/document-publication.ts` and
`publication-processor.ts` validate/translate accepted publications and apply them
through Core's canonical state-application boundary. The document-session lifecycle
owns ordered delivery and acknowledgement; its recovery outbox retains unaccepted
publications. It is not another editable/materialized document. Local-only products
can use an appropriate storage adapter without adopting this server topology, but
must still prove ordering, failed writes, acknowledgement and reopen at their
supported scale. Full checkpoints and incremental delivery have different costs.

### 9. Prove the whole flow and retire it correctly

The normal user operation is the integration test entry, not a helper that bypasses
expensive setup or another consumer. Prove unchanged work and real invalidation,
replay/load equivalence, rejected changes, startup failure, pending-write behavior,
and teardown/replacement. Do not let one independently passing owner test stand in
for a connected product flow.

`e2e/large-document-navigation.spec.ts` and `e2e/navigation-work-probe.ts` measure
normal navigation and downstream work; `transaction-history-groups.spec.ts`,
`hierarchy-projection-updates.spec.ts` and `selection.spec.ts` cover other seams.
Record dataset, browser/GPU, viewport/DPR, frame samples, canonical reads, geometry
work, uploads and persistence work for a performance claim. The user identifies
Design's large-scene behavior as accepted; this document does not manufacture a
new 40,000-element or 80-FPS measurement. Scale tests to the requested product.

## Observed reference deviations

These findings explain misleading guidance; they are not new implementation
examples or completed migrations.

| Finding | Evidence | Consequence for guidance |
| --- | --- | --- |
| Starter was called the complete App standard and Design only its lineage. | Starter architecture introduction, public composition's Starter section and Skill routing. | Restore Design as best practice; explain Starter's entry-point role and capability-dependent adaptation. |
| Examples use artificial render counters. | `apps/starter-app/src/render-layers/items.ts`, Sim `src/init/custom-renderer.ts`, FieldScope `src/runtime/bootstrap.ts`, BIM `src/init/runtime.ts`. | Their presence does not establish the Design state-observer pattern; do not teach them as a standard rendering contract. Runtime reconciliation remains open. |
| An App subscribed to committed publications but manually rebuilt/submitted all meshes. | BIM model listener and Task 10 failing work-count regressions. | Trace applied detail through actual consumers; naming an observer is not proof of bounded work. |
| Sparse helper/UI tests were treated as product completeness. | BIM lacked feedback/modifier/stationary-pointer cases and had an unbounded Scene Tree. | Choose complete interaction/scale cases for the product and verify normal caller work, not just API usage. |
| New composition guidance existed but was not followed. | Existing custom-composition ownership, publication and work-count requirements predate the BIM fixes. | Correct execution as well as routing; do not attribute every failure to missing documentation. |

The original architecture review identified a missing custom-layer state binding.
Task 10 subsequently implements that binding at Render registration and an
instance-scoped applied Scene Tree observation facade at Core. Their package
contracts and formal tests own availability; installed consumers must check their
version before using them. Other Apps and Starter have not been declared compliant
by this documentation change. Independent model-behavior improvement also remains
unmeasured; document/link tests only prove delivery consistency.

## Runtime Layers

1. App UI Layer

- React components (`src/app`, `src/contents`, `src/properties`, `src/toolbar`)
- Providers/hooks (`src/providers`, `src/hooks`)

2. App Interaction Layer

- Feature registrations and handlers (`src/features/*`)
- Input event mapping (`src/config/key-combinations.ts`)

3. App Orchestration Layer

- App initialization (`src/init/*`)
- App controllers (`src/controllers/*`)
- App common APIs (`src/common-apis/*`)

4. Framework Layer

- `@asyra/core` and dependent runtime packages

## Configuration Ownership

- `app-environment.mjs` owns parsing and validation of the app origin and the
  reference WebSocket server's host and port.
- `APP_URL` is the canonical app-origin input consumed by Vite,
  Playwright, visual review, and reference-server Origin validation.
- `VITE_COLLABORATION_WS_URL` identifies the browser's WebSocket
  service endpoint. It is independent from the app origin because the app and
  WebSocket server are separate services.
- the App server owns `AI_PROVIDER_BACKEND` and `AI_PROVIDER_MODEL`. The
  default HTTP backend also requires `AI_PROVIDER_ENDPOINT` and
  `AI_PROVIDER_API_KEY`. The explicit `local-codex` backend uses the user's
  installed native executable and subscription login, with loopback/origin
  admission and App-native tool delivery in an isolated provider thread. Credentials stay
  with Codex; no account identity or server configuration enters the browser.
  See [Local AI provider](specs/local-ai-provider.md) for lifecycle, failure,
  and capability contracts. Neither backend changes canonical runtime owners.
- the exact `crdt-7076` backend sample bypasses AI provider configuration and
  model execution, returning its checked-in ordered `AiActionBatch` directly.
- RenderApp does not parse build-tool or test-runner configuration.

## Startup Flow

1. `src/index.tsx`

- calls `initApp()` before React render
- mounts `DataContexts` + `App`

2. `src/init/init-app.ts`

- `applyPreset(core)` selects profile `2D`, installs all eight official defaults,
  and stores the preset-owned Pixi provider without constructing the engine
- the current app chooses the default no-customization route; an app that
  customizes defaults performs ordinary Core get/redefine, relation, or
  unregister/define calls after `applyPreset(core)` and before diagnostics,
  capabilities, input-system, feature initialization, and the first
  `core.start()`
- DEV-only diagnostics dynamically import
  `@asyra/core/canvas-pipeline-debugger` and expose a disabled
  `window.__CanvasPipelineDebugger__` handle for human DevTools use; HMR disposes the prior
  handle, while production bypasses the import and runtime entirely
- diagnostics: `initLoadDiagnostics()`
- derived-state sync: `initPathEditingContinuation()`; Preset derives selected
  Vector point/segment views from canonical selection channels
- capability init: `initAreaSelection()`, `initGradientFillEditing()`, `initVectorIconData()`
- foundation: `initInputSystem()`, `initFeatures()`

3. `src/render-app/index.tsx`

- requires one non-empty `fileId`; that value always maps to the local App
  document identity
- when `VITE_COLLABORATION_WS_URL` is configured, maps `fileId` to the
  Collaboration document and room identity, generates a full UUID actor
  identity, composes one App-owned document session, and registers it with Core
- without that setting, starts Core directly in local-only mode without importing
  Collaboration or creating server communication
- Core prepares the checkpoint/tail handshake, loads the returned read-only
  checkpoint source, initializes Features, applies the pending tail, activates
  live transport, and only then publishes ready
- with a configured endpoint, every `fileId`, including `crdt-7076-sample`, receives its initial
  checkpoint from the same socket document session. The prepared 7,076-element
  sample enters only through Actor A's request-time HTTP action-batch after
  Send; the checked-in compressed document is a regression asset, not a
  RenderApp load source
- the configured socket session owns an IndexedDB recovery outbox containing
  only unaccepted `SharedPublication` values, never a materialized document,
  compatibility format, or second canonical persistence route
- starts framework via `core.start(...)` using Core's default `RenderAdapter`;
  renderer/engine initialization must
  succeed before observers, persistence load, features, or ready publication
- remains the sole runtime-start/ready owner; preset completion does not close
  registration composition or publish ready
- owns the mount-lifetime `core.destroy()` request; Core disposes the registered
  collaboration session before the renderer and owns idempotent runtime cleanup.
  Teardown does not reopen composition, and an unmount during pending startup
  cannot activate collaboration afterward
- collaboration setup is required when an endpoint is configured. Session
  failure uses provisional local state, durable publication retention, and
  continued editing without selecting a second RenderApp composition
- imports no Pixi SDK or concrete render-engine package

4. `src/contexts/data-change.tsx`

- listens to render-ready/load-complete events
- triggers zoom-fit after load completion

## Data Flow (App)

Input -> Feature -> Common API/Controller -> Core/Framework State -> Render/UI-context -> React Providers -> UI

Existing Vector data remains canonical through this flow. Whole-element
transforms never compensate by rewriting point/control records; Render derives
and retains engine-local draw geometry, then applies transform-only deltas to
the existing Render object.

## Collaboration Ownership

- RenderApp composes the file-scoped session and registers it with Core.
  The collaboration lifecycle module owns Provider/session policy and cleanup;
  Core owns the registered prepare/load/activate/ready/dispose ordering without
  importing or interpreting `@asyra/collaboration`.
- `src/collaboration/factory-adapter.ts` filters Core's neutral publication
  source to the registered Scene Tree and Props document channels.
- `packages/collaboration/src/document/operations.ts` owns app route/payload validation and turns
  one accepted remote publication into canonical slices, then submits those
  slices through Core's remote-apply facade. Core owns the Factory remote
  transaction and replay mode. Within that publication, adjacent
  non-container element removals may be coalesced into one ordered Core
  canonical request; a container removal remains a lifecycle barrier, and
  different publications are never merged. The adapter does not reconstruct
  app behavior from canonical state.
- For hierarchy deliveries, the same adapter also owns the optional
  `DecideRemotePublication` permission/domain-order/duplicate/conflict decision.
  Accepted or transformed `MOVE_ELEMENTS` and `CHANGE_SUBTREE` publications are
  revalidated before one remote transaction; Collaboration remains
  transport-only.
- `packages/collaboration/src/document/protocol.ts` is the one typed browser/server
  wire boundary. Its data contracts have no editor runtime dependency. The browser provider and reference server validate
  untrusted messages against that App protocol before their respective
  handoffs.
- The frontend collaboration adapter is the only bridge to the framework: it
  subscribes through Core, converts publications to the App wire contract, and
  submits decoded canonical slices through Core's remote-apply facade. The
  socket server and backend use pure document modules only. Neither service
  constructs a Core, Factory, or browser Collaboration session.
- Factory owns shared-publication timing and batching. A synchronous immediate
  delivery action is one ordered source boundary; default progressive delivery
  groups consecutive source boundaries into bounded publication windows of at
  most 512 distinct work items. An explicit
  `batchPublications: false` sequence preserves per-slice publication
  settlement. The document subscriber consumes the ordered slices once at
  successful outer settlement. Each local action retains its Undo grouping.
- `@asyra/collaboration` and the WebSocket Provider preserve publications and
  live connection order only. They own no app dedupe, permission, conflict,
  persistence, recovery, or reconnect-replay policy.
- Scene Tree and Props remain canonical state owners for local and remote
  changes. Awareness is ephemeral and cannot carry canonical create or move
  geometry; Render remains a downstream projection.
- Core owns load and explicit serialization only; it no longer captures or
  saves a complete document after local actions, Agent actions, Undo, or Redo.
  An accepted remote publication applies canonical state and updates
  projections without persistence, Undo, or echo publication; `peer-applied`
  therefore acknowledges remote apply rather than receiver durability.

## Socket-Authoritative Document Session

The implemented document-session contract replaces the former split
browser-database save plus optional live Collaboration composition:

```text
configured endpoint -> socket handshake
-> backend checkpoint + exact socket pending tail
-> Core canonical checkpoint load
-> App remote apply through handshake head sequence
-> Factory SharedPublication
-> App durable unaccepted-publication outbox
-> reconnect checkpoint/tail reconciliation when required
-> socket-assigned document sequence and live fan-out
-> fixed three-second dirty-window persistence batch
-> backend ordered materialization
-> contiguous durable-sequence acknowledgement
```

- One Actor and multiple Actors use this same document-session path.
- Core retains load validation/apply and explicit serialization but loses
  automatic commit-triggered persistence ownership.
- Factory's existing immutable `SharedPublication` remains the only browser
  document-change unit; private Undo History never reaches the server.
- Selection, Awareness, computed projection, Render/UI state, and diagnostics
  remain outside document persistence.
- The browser performs no direct canonical document persistence write. The
  permanent toolbar Reset is a standalone App lifecycle request through the
  active socket: the collaboration server serializes a destructive room reset,
  discards its accepted tail only after any active persistence attempt settles,
  and resets the backend to the formal sequence-zero document before
  acknowledgement. The browser then clears the file-scoped recovery outbox and
  always refreshes, including when a storage-free demo has no backend, without
  Core, Feature, transaction, History, CRDT apply, or Selection participation.
  `crdt-7076-sample` otherwise uses the same socket-authoritative document
  session and request-time HTTP action-batch as its only prepared sample source.
- The App owns a native IndexedDB transport-recovery outbox containing only
  immutable local publications that have not received socket acceptance.
- A disconnected or incomplete socket session remains locally editable.
  Connection starts at `none` and never returns to it. Only
  `none -> connected` is silent; both `none -> disconnected` and
  `connected -> disconnected` emit one disconnected transition notification,
  while `disconnected -> connected` emits one reconnected notification.
  Repeated same-state observations publish no new connection state. Retries
  occur at most once every 30 seconds and do not emit per-operation failure
  toasts.
- Reconnect reloads the authoritative checkpoint/tail, reconciles the durable
  local outbox in server sequence, and removes each entry only after matching
  source acceptance. Conflict and recovery-storage failure remain explicit
  sync states.
- Socket acceptance, peer apply, and backend durability remain separate
  observable states.
- The server's dirty window defaults to 3000 ms, supports only 1000–3000 ms,
  does not debounce continuous input, and retries backend failures without
  allowing later sequences to overtake.

Semantic authority:
`specs/socket-authoritative-document-session.md`.

Completed plan:
`plans/completed/socket-authoritative-document-persistence-plan.md`.

## Module Ownership (App)

- `features/*`: interaction behavior and session logic
- `common-apis/*`: reusable app mutation/query operations
- `controllers/*`: UI-triggered orchestration helpers
- `init/*`: app startup, capability init, and property/derived-state wiring
- `render-layers/*`: app-owned overlay projection; system-property reads use the
  Core facade contract rather than reaching through `core.deps.systemContext`
- `providers/*`: UI consumption adapters from ui-context/scene data

Preset customization ownership:

- framework registries/runtime own deterministic registration and cleanup
- `@asyra/preset` owns explicit defaults, local relation declarations, stable
  preset owner metadata, deterministic composition diagnostics, and failed-
  apply rollback; successful apply returns no lifecycle or cleanup handle
- app startup removes/defines exact relations for structural changes, or uses
  Core `getPropertyTypeDefinition -> redefinePropertyType` for a declarative
  fixed-field change and `unregister -> define/register` for a complete
  implementation change
- app code must not deep-import preset internals or derive a product mode from
  renderer/engine capabilities

## Input coordinates and state

Input mappings convert browser coordinates to container coordinates at
receipt. Features pass the supplied sample to the workspace conversion API
when handling the event. Pen uses the same sample for its threshold and
curve geometry. Pan and Zoom use the wheel event's delta and modifiers with
the current viewport. Keep the initial targets and geometry for an admitted
drag in its session state.

## Key App State Surfaces

System properties used by app:

- `zoom`
- `primaryTool`
- `pathEditingMode`
- `pathEditingVectorId`
- `pathEditingStartNewSubpath`
- `areaSelection`
- `selectedVectorPoint` (compatibility mirror derived from selection channel)
- `hoveredVectorPoint`

UI properties used by app:

- `elementSelection`
- `vectorPointSelection`
- `vectorSegmentSelection`
- `flattenedElementIds`
- aggregate props: `x`, `y`, `width`, `height`, `rotation`
- mirrored system props for UI: `zoom`, `primaryTool`, path-editing point props

## Feature Inventory

- tool switch: `switch-primary-tool`
- shape creation: `create-element`
- drag move: `move-elements`
- selection: `selection`
- hover selection target: `hover-element`
- viewport: `zoom`, `pan`, `zoom-fit`
- history: `undo-redo`
- vector path editing: `pen-tool`

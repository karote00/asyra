# Asyra Design API Surfaces

This file is the app-level API contract map.

## Socket-Authoritative Document Session

- `fileId` selects one local document identity. A configured
  `VITE_COLLABORATION_WS_URL` additionally opens one socket document session
  for both one-Actor and multi-Actor use; without it, startup is offline and
  creates no server communication.
- The socket handshake provides one backend checkpoint, durable/head
  sequences, and the exact pending publication tail before authoritative
  reconciliation begins.
- The browser sends the existing Factory `SharedPublication` document changes
  and performs no persistence `PUT`, `DELETE`, receiver-side save,
  or commit-triggered full snapshot capture.
- The App retains unaccepted local publications in its durable IndexedDB
  outbox, remains locally editable while disconnected, and retries the socket
  once every 30 seconds without per-operation toast spam.
- The socket server assigns document sequence, fans out live publications, and
  flushes one ordered backend batch on a fixed three-second dirty window.
  The interval may be configured only between one and three seconds and is not
  a sliding debounce.
- The backend owns idempotent ordered materialization and returns the highest
  contiguous durable sequence.

Semantic authority:
`specs/socket-authoritative-document-session.md`.

Completed plan:
`plans/completed/socket-authoritative-document-persistence-plan.md`.

## AI Agent Reference

- `startApp(...)` requires one non-empty `fileId` as document and Collaboration
  session identity, then initializes the App without reading, seeding, or
  preloading any Agent action payload
- the required `fileId` selects the ordinary socket document session. Core
  loads the handshake checkpoint through its load-only boundary; local actions,
  Agent actions, Undo, and Redo publish their actual canonical changes through
  Factory, while accepted remote apply creates no receiver Undo or outbound
  echo
- `createServerActionBatchProvider(...)` is the single production
  provider composition. Its only request method is
  `requestActionBatch(input, { signal })`, which performs one same-origin HTTP
  request after Actor A presses Send. Local operation mode can stream acknowledged
  intermediate batches before its final server-prepared `AiActionBatch`
- that request carries the submitted intent, exact image attachment, App
  context, registered backend-facing action descriptions, attempt number, and
  abort ownership. The browser context never contains the Asyra Design domain
  prompt, image-tool catalog, provider endpoint, model setting, or API key; no
  fileId, URL parameter, startup branch, resident batch, or IndexedDB response
  inbox selects its payload
- HTTP-provider requests require complete server-only
  `AI_PROVIDER_ENDPOINT`, `AI_PROVIDER_MODEL`, and `AI_PROVIDER_API_KEY`
  settings. Local mode uses `AI_PROVIDER_BACKEND=local-codex`, a configured model
  and the user's local subscription; see `specs/local-ai-provider.md`. The server adds the App domain prompt
  and registered image-tool catalog, then uses Node.js native `fetch` to call
  the configured action-batch endpoint. The API key is sent only as a Bearer
  authorization header and never enters the browser or upstream JSON body
- the configured endpoint must return one JSON `AiActionBatch`. Missing
  configuration fails with HTTP 503 before an upstream request; upstream
  transport, status, or malformed-response failure returns HTTP 502 before
  Runtime receives a batch
- the checked-in `samples/crdt-7076` reference contains its exact input image,
  instruction text, and one ordered versioned `AiActionBatch` instruction file
  as its only drawing authority. Its backend accepts only the exact sample
  input, reads that instruction file directly before loading the prompt,
  provider configuration, or model path, and returns its prepared Group plus
  7,075 ordered Vector children for 7,076 total canonical elements. A partial
  sample match fails without model fallback. The sample retains no SVG,
  alternate drawing source, regeneration fallback, or request-time geometry
  reconstruction
- production startup always composes that provider, the confirmation broker,
  app-root-local conversation controller, current AI history projection, and
  one isolated `@asyra/ai-agent-runtime` instance. There is no URL activation
  switch or second provider execution route
- `createAiRuntimeInput(...)` composes the app-owned context,
  bounded action catalog, permission map, confirmation adapter, and common
  transaction adapter around the formal provider
- `runtime.run()` owns one invocation and its acknowledged action batches, and
  `runtime.resolveAiActionBatch(batch, { signal })` is the only Runtime
  resolution entry
- `AiActionBatch` contains one `batchId`, optional explanation, and ordered
  actions. Each action contains one id, registered name, server-prepared
  arguments, and bounded redaction-ready summary
- Runtime resolution validates the control envelope and registered action names.
  At invocation, `observeAiAction` uses the shared Runtime middleware to validate
  arguments and outcomes against the exact registered input/output contracts.
  This admission validates data; it does not reinterpret geometry or run a model.
- resolution returns one `ResolvedAiActionBatch`; permission receives one
  `PermissionReadyAiActionBatch`; confirmation and terminal presentation
  receive one `AiActionBatchPreview`. Every stage preserves `batchId`
- Runtime does not recursively clone or freeze server-prepared arguments.
  Permission and execution receive the exact same arguments identity.
  `AiActionBatchPreview` retains and redacts only bounded summaries, never the
  complete arguments or composition geometry
- `createAiRuntimeInput` composes the current browser action definitions from
  their owners, including the canonical basic API catalog. Native tools and
  composed tools use those same scoped/versioned contracts; discovery exposure
  and batch-only restrictions belong to the existing server tool owners.
- Each definition declares its name, revision, description, input/output and
  partial-output schemas, effects, resources, lifecycle and execution function.
  The browser performs deterministic input and result admission before delivering
  the receipt; preparation remains with its existing owner. The catalog is not a
  separate manually maintained list of names.
- the production provider owns preparation of accepted/skipped roles, bounds,
  styles, paths, points, and one `PreparedDrawingArtifact` before returning the
  `AiActionBatch`. The 7,076 sample stores that already-prepared result in its
  ordered instruction file, so request handling performs no geometry
  preparation
- `insert_vector_composition` receives one server-prepared Group descriptor and
  ordered child descriptor slices with complete source creation data, exact
  loading bounds, stable ids, relationships, point counts, roles, and skipped
  evidence. The frontend passes those prepared descriptor identities directly
  to the App common API and plural Core route
- canonical topology and IDs remain owned by the ordinary App common API and
  plural Core route. The server-prepared artifact creates no canonical,
  Render, history, shared-data, or CRDT state directly
- provider-prepared compositions have no artificial item, subpath, per-path
  point, or composition point-count ceiling; acceptance is bounded only by the
  formal server contract and available machine resources
- `request_drawing_detail_choice` accepts no provider-selected labels, counts,
  warning copy, attachment data, or canonical ids. It resolves with registered
  App option ids and no canonical mutation. Balanced and Maximum express detail
  preferences without claiming fixture-specific element or point counts. The
  newest question provides clickable options for text and image requests, shows
  a waiting state, and submits the selection once with the retained attachments
  and `metadata.replyTo` containing the original intent and turn id. Stale reply
  targets are rejected before provider work; past questions are inactive.
- `metadata.conversationContext` contains `turns` and current-message
  `attachmentIndexes`. Each chronological turn has `turnId`, exact `intent`,
  public `message`, `outcome`, original `attachmentIndexes`, optional
  `replyToTurnId` / `retryOfTurnId` and optional `question: {message, choices}`.
  Indexes address the deduplicated `metadata.imageAttachments` array; they do
  not claim source suitability. Links refer to earlier turns in the same context.
  The App controller computes this once per submission; the server rejects
  extra fields, invalid indexes/links, duplicate turn IDs and exceeded bounds.
  Limits and no-write failure are specified in `specs/ai-conversation-experience.md`.
  Current intent stays separate; raw tool results and request-owned handles are
  never conversation context. New conversations omit the field.
- follow-up updates consume only canonical ids projected from the preceding
  action result; each target is revalidated immediately before its common-API
  mutation
- Receipts distinguish successful changes, successful no-change, failure,
  partial completion and unknown settlement according to the exact owner contract.
  `set_element_visibility` consumes the canonical plural flag receipt and reports
  unavailable targets as failed with
  not-started settlement. Operation success never implies visual acceptance or
  durable persistence.
- Design uses the Runtime `preserve-progress` failure policy. Each admitted
  synchronous mutation is a member of one Factory history group. Failure or
  cancellation stops future work and closes that group while preserving
  acknowledged completed members for Undo. Failed member compensation remains
  Factory-owned; unknown settlement is reported explicitly and never replayed.
- permission rules are explicit and default-deny; confirmation defaults to
  cancellation
- Action executors call `src/common-apis/*` through the existing mutation
  executor with undoable writes. Finite synchronous members publish through
  ordinary Factory/shared-delivery ownership; no transaction stays open while
  awaiting the model or a child tool. Runtime checks cancellation before
  delegation and at actual writer entry. Cancellation after a completed write
  preserves its receipt and settlement. Canonical owners, Render and Collaboration
  retain their ordinary ownership.
- after the provider returns server-prepared loading bounds, the App sets one
  runtime-only `aiDrawingProgress` System Context value and
  commits an exact-bounds DOM compositor overlay, then crosses a browser paint
  opportunity before its first canonical mutation. CSS loading activity changes
  only transform and opacity; it has no JavaScript per-frame loop. The state is
  not canonical, persistent, shared, Render-owned, or an AI-only renderer and
  clears on success, failure, cancellation, or teardown
- composition insertion consumes one server-prepared Group descriptor followed
  by deterministic ordered server-prepared descriptor slices through the same
  plural `Core.createElementsInParent(...)` route. The App does not rebuild,
  validate, normalize, clone, or freeze a second geometry graph. Each successful
  slice completes ordinary projection and actual progress, then the single
  serialized action loop crosses a browser paint before the next slice. Vector
  topology remains in the server-issued coordinate space; no post-hoc
  full-composition move or geometry rewrite is part of the AI action
- in this progressive mode, each prepared slice uses a point count limit of
  2,048 and an element count limit of 32. One indivisible element may exceed
  only the point-count limit. No range is independently scheduled with a timer,
  and a pure microtask is not a cooperative host yield. Every slice uses the
  same plural Core surface; Core, Props Manager, and Scene Tree receive no AI
  mode, loading, progress, slice-size, or host-yield parameter
- the Group and every child batch remain inside one outer App transaction and
  create one intended Undo action. A fatal failure or Feature-owned
  cancellation rejects the action so ordinary transaction rollback removes the
  complete composition; already-visible immediate evidence uses Factory's
  ordinary compensation path
- the registered bulk action reuses the existing Factory transaction journal
  and Undo stack. Props and Scene owners emit their ordinary reversible
  before/after or add/remove changes once; no AI/bulk-specific forward/inverse
  history artifact or parallel applied-result mirror is created
- after successful canonical owner apply, the production action path performs
  no `save`, `isEqual`, finalize-save, full-document comparison, or evidence
  clone. Render/UI observes the ordinary canonical owner batch, while
  Collaboration receives only the minimal `SharedPublication`; its
  `artifactId` is wire correlation rather than a History reference
- Scene Tree and Props perform the one semantic data admission for the original
  local mutation. Factory creates `SharedPublication` only from accepted
  canonical evidence; after that handoff its payload is trusted product data.
  Transport validates security and wire integrity but does not recursively
  revalidate the product payload. The codec rejects unsupported or malformed
  wire values during its own encode/decode traversal rather than through a
  separate `isJsonTransportValue(payload)` pre-walk
- the live socket server sequences, deduplicates by publication identity plus
  encoded-byte digest, queues, and relays original opaque publication bytes
  without an admission document, product-payload decode, decoded deep equality,
  or re-encode. The backend decodes once for ordered atomic materialization
- the socket server and backend use only App-owned wire/document/Agent
  protocols and import no `@asyra/*` package. The frontend adapter alone
  observes Core publications/events and submits decoded remote slices through
  the Core facade
- a receiving client routes the decoded trusted publication into its recorded
  source slices. Factory keeps one progressive remote rollback journal open,
  Core receives one ordered canonical request per source slice, and the
  framework scheduler crosses a cooperative host-and-paint boundary between
  slices. The receiver creates no Undo, outbound echo, or browser save
- the App AI transaction runner acquires one document-interaction lock before
  opening that outer transaction and releases it only after commit or rollback
  plus history correlation. While locked, wheel input on the marked viewport
  continues through the ordinary pan/zoom Features and the marked Agent Cancel
  control remains available; every other DOM interaction is stopped before it
  can enter a Feature, UI mutation handler, canonical API, or History. Viewport
  navigation may cross its ordinary Feature transaction wrapper but produces no
  canonical or history evidence. The lock is a fixed App policy, not a second
  event bus, progress-state side effect, framework mode, or downstream API
  parameter
- collected App context supplies the App-owned prompt, registered action
  descriptions, and registered image-tool descriptors as provider request
  input. The server owns tool selection, model work, resource analysis, and
  construction of the returned action batch; the frontend response route does
  not execute image preparation while resolving that batch
- providers may use only App-registered tools. Intermediate image data remains
  outside canonical state, persistence, and collaboration, and the final
  server result must still enter the ordinary registered action executor
- selected host output fields preserve image provenance through aliases. The
  provider emits selected images through native image content and keeps only
  metadata in text. Status-only, non-image fields and authored input do not emit
  images. This is delivery of existing pixels, not capture or visual approval
- conversation progress contains only the runtime's stable operational
  summaries. Settled UI summaries never render raw arguments, provider bodies,
  canonical ids, secrets, or private chain-of-thought
- the transaction adapter correlates a newly completed canonical action id with
  the active AI turn. The history projection retains current-action correlation;
  ordinary toolbar and keyboard controls own Undo/Redo. Settled answers remain in
  the AI conversation without a duplicate completion toast
- the Asyra Design browser does not read, store, or send a server API
  key. Production providers should use an app/backend endpoint that owns
  vendor credentials and authorization
- Actor B never executes Actor A's resident server response. It receives the
  resulting drawing only through Actor A's canonical publications and the
  ordinary CRDT apply route

## DEV Runtime Diagnostics

- the explicit `aiPerformance=profile` diagnostic installs the human-only
  `window.__AiDrawingPerformance__`; retained counter and phase samples use
  independent 16,384-entry circular buffers, while scalar counter totals and
  release-eligibility facts remain exact after older samples are evicted.
  Profiling observes demanded frames and never schedules a frame itself
- `initCanvasPipelineDebugger()` dynamically imports the optional Core facade
  only when `import.meta.env.DEV` is true
- `window.__CanvasPipelineDebugger__` is a disabled-by-default
  `CanvasPipelineDebugger` console handle
- the console handle's `getSnapshot().fault` retains the latest observation or
  overlay projection failure message until the debugger is re-enabled or
  disposed
- `destroyCanvasPipelineDebugger()` disposes the handle and is also registered
  for HMR cleanup
- ordinary and collaboration Playwright suites use imported test access and a
  fixed document-event diagnostic operation whitelist. `window.__Core__`,
  `window.__Collaboration__`, `window.__CanvasPipelineDebugger__`, and
  `window.__AiDrawingPerformance__` exist only for a human in DevTools; product
  code and automation never consume them
- production startup has no debugger handle, trace, layer, or optional debugger
  implementation chunk

## Public Collaboration Reference Implementation

Accepted socket-authoritative target:

- the Asyra Design collaboration lifecycle owns a native IndexedDB outbox of
  immutable local `SharedPublication` values awaiting socket acceptance; this
  is transport recovery, not Core document persistence. Its default database
  name is the brand-neutral `collaboration-publications`
- the lifecycle uses the outbox's explicit Factory-owned append boundary for
  immutable local publication evidence. The in-memory record retains that
  owner identity without a second source-side clone or recursive freeze, while
  the IndexedDB durable `put` still completes before socket send; the generic
  outbox append boundary still snapshots mutable input
- the server retains at most 256 publications and 256 MiB of accepted
  publication evidence behind one in-flight persistence request. Durable HTTP
  requests drain one contiguous prefix within an 8 MiB soft wire-byte limit,
  while one larger indivisible publication may travel alone; reaching the
  bounded admission limit pauses the source without closing its socket
- server canonical deletion materialization keeps the exact owned-property
  closure and persistence evidence, using one monotonic reference-queue cursor
  plus the existing visited set so large shared or cyclic property graphs do
  not incur repeated array-head compaction
- connection state and sync state remain distinct; disconnected local editing
  continues, fixed reconnect attempts occur at most once every 30 seconds, and
  ordinary toasts follow the connection state machine: only initial
  `none -> connected` is silent, while transitions into `disconnected` and
  `disconnected -> connected` notify once; same-state observations publish no
  new connection state
- the server's 2 MiB connected-Peer frame queue remains live backpressure only;
  it is cleared on disconnect and never substitutes for the App outbox
- reconnect performs the authoritative checkpoint/tail handshake and
  reconciles pending local publications in server sequence before removing
  acknowledged outbox records

Semantic authority:
`specs/socket-authoritative-document-session.md`.

- The Asyra Design toolbar always exposes `Reset document` before the primary
  tool controls for every `fileId`. This control is permanent unless the
  product owner explicitly requests its removal.
- `resetStoredDocument()` is a standalone stored-document utility, not an App
  controller or Feature API. It reads the required `fileId`, requests one
  destructive Reset barrier through the active App collaboration socket, and
  always calls `window.location.reload()` after the Reset attempt settles. The
  barrier serializes behind prior room admission, stops and awaits any current
  persistence attempt, discards the accepted room tail and retries, replaces
  the backend checkpoint with the formal initial document at sequence zero,
  and only then acknowledges the browser. The App subsequently disposes the
  matching session and clears that file's pending and conflicted IndexedDB
  recovery publications. A missing or unreachable collaboration/backend
  service still reports its error but cannot block refresh; a storage-free demo
  therefore returns to its local formal empty App.
- The browser bundle and ordinary Vite server expose no direct document-backend
  Reset route. Only the collaboration server uses
  `DOCUMENT_PERSISTENCE_BACKEND_URL`; `E2E_DOCUMENT_BACKEND_URL` remains a
  test-owned backend origin supplied to the collaboration server.
- Direct document-backend startup stores records under
  `.app-data/documents` by default. `DOCUMENT_BACKEND_DATA_DIR` selects an
  explicit existing or deployment-owned storage directory.
- The document backend handles that DELETE by replacing the stored record with
  the formal empty checkpoint at durable sequence zero. Reset performs no Core
  mutation, transaction, History, Undo/Redo, Factory publication, CRDT,
  or Selection operation. The collaboration server owns the room/backend
  barrier; App lifecycle participation is limited to requesting that barrier,
  quiescing the matching session, and clearing its file-scoped recovery outbox.
  Reset never replays or publishes those records.

- `APP_URL` is the one app-origin contract shared by Vite,
  ordinary Playwright, visual review, collaboration E2E, and the reference
  WebSocket server's Origin validation
- one non-empty `fileId` is required to open the App document; it selects the
  App-owned document session identity and is future server authorization input,
  but it is never a Collaboration activation flag
- RenderApp prepares Collaboration before Core only when
  `VITE_COLLABORATION_WS_URL` is configured. Without it, RenderApp starts Core
  directly and does not create Collaboration or server side effects.
- the composition maps `fileId` to both internal document and room identity and
  generates a full UUID actor identity per page
- one connected Actor is the single-Actor execution case; when another Actor
  opens the same configured document session, the same capability becomes the
  two-Actor CRDT execution case without changing App APIs or URL state
- the collaboration lifecycle supplies that actor identity to
  `idCounter.setNamespace(...)`; element/component/property IDs generated by
  concurrent pages therefore remain distinct without a transport-owned
  same-entity-ID policy
- the app supplies `{ fileId }` as opaque provider connection metadata; the
  WebSocket adapter forwards it unchanged and reports `connected` or `failed`
- `src/collaboration/protocol.ts` is the app-owned wire
  contract shared by the browser provider and reference server; it owns message
  discriminants, named request/server message variants composed into the
  public client/server unions, and runtime parsing of untrusted JSON. Binary
  publication frames encode and decode the exact minimal
  publication → slices → channel batches → deliveries hierarchy; decode does
  not reconstruct Factory records, inverse/history evidence, or removed
  top-level aliases
- remote Factory replay metadata remains transaction-control evidence only.
  Before Core canonical apply, the App reconstructs subtree-removal evidence
  from the exact canonical fields and does not forward replay mutation options
  into Scene Tree's exact-evidence comparison; there is no legacy payload
  branch or alias fallback
- the repository socket server performs no authentication or permission check
  and makes no production authorization claim; it delegates ordered
  materialization to the configured App backend
- Current startup requires `fileId`, opens the ordinary socket
  checkpoint/tail handshake, supplies its checkpoint through Core's load-only
  source, applies the bootstrap tail, and then activates live Collaboration.
  Core no longer persists local actions, Agent actions, Undo, or Redo; accepted
  remote apply also creates no receiver persistence save. Session failure
  starts from the formal provisional document, retains local publications in
  the App outbox, and reconciles them after a fresh handshake
- production builds retain the dynamically loaded collaboration path, but that
  loading boundary is an implementation split rather than an activation flag
- URL-level `document`, `room`, and `actor` parameters are not identity inputs;
  `fileId` is the one required document identity
- `window.__Collaboration__` is an intentionally retained human DevTools
  diagnostic/manual-test handle exposing immutable `identity`, `getStatus()`, `disconnect()`,
  `reconnect()`, `whenIdle()`, and `dispose()` after Collaboration startup

## Common APIs (`src/common-apis/*`)

Import boundary:

- `import { ...Apis } from 'src/common-apis'`
- `import { defineFeature, getFeature, keyMap } from '@asyra/core'` for golden-path feature/input helpers
- preset composition imports public `applyPreset` and, when needed,
  `PresetProfiles`, `PresetDefaults`, `PresetCatalog`, or the public
  option/result/error types from `@asyra/preset`; the app never deep-imports
  preset composition internals. Custom property type constants remain public
  `@asyra/utils` imports
- app startup uses ordinary Core APIs for customization:
  `getPropertyTypeDefinition` / `redefinePropertyType` for one atomic
  declarative fixed-field change,
  `removeComponentPropertyRelation` / `defineComponentPropertyRelation` for
  structural slots, or owner-specific `unregister -> define/register` for a
  complete implementation change
- property redefinition does not adapt render/UI/commands or migrate stored
  documents; those app-owned consumers remain explicit and load hooks run
  before package validation
- `unregisterPropertyRegistration(type, scope)` is low-level schema/runtime
  cleanup; `unregisterPropertyType(type)` removes a complete graph capability

`hierarchyApis` (`src/common-apis/hierarchy.ts`)

- `groupElements(elementIds: readonly string[], options?: EVENT_OPTIONS): GroupOperationResult`
- `ungroupElement(groupId: string, options?: EVENT_OPTIONS): UngroupOperationResult`
- `moveElements(request: MoveHierarchyRequest, options?: EVENT_OPTIONS): MoveHierarchyResult`
- `removeSubtree(elementId: string, options?: EVENT_OPTIONS): RemoveSubtreeResult`
- The app chooses ids and any selection/UI behavior. The common API delegates
  canonical hierarchy validation to Core/Scene Tree and official Group
  coordinate/bounds behavior to Preset.

`elementApis` (`src/common-apis/element/apis.ts`)

- `isContainerType(type: string): boolean`
- `getElementIdAtWorkspacePos(workspacePos: PositionData): string | null`
- `getElementIdAtClientPos(clientPos: PositionData): string | null`
- `getRenderElementIdAtClientPos(clientPos: PositionData): string | null`
  - returns only the identity-safe Render hit and never falls back to
    workspace geometry; canvas hierarchy target resolution uses this exact
    query
- `getElementType(elementId: string): string | undefined`
- `isElementLocked(elementId: string): boolean`
- `getElementBounds(elementId: string): Rect | null`
- `getElementIdsInBounds(bounds: Rect): string[]`
- `getElementPosition(elementId: string): { x: number; y: number } | null`
- `isPointInsideElement(elementId: string, point: PositionData, padding?: number): boolean`
- vector topology contract:
  - canonical runtime/persistence model is `points` + `segments` + `networks`
  - no runtime geometry conversion from legacy `anchorPoints` shapes
  - this transform optimization does not migrate, reformat, or rewrite
    persisted Vector values
- `getVectorAnchorPoints(elementId: string): VectorAnchorPoint[]`
- `getVectorAnchorSubpaths(elementId: string): VectorAnchorPoint[][]`
- `getVectorTopology(elementId: string): { points: Record<string, VectorPointNode>; segments: Record<string, VectorSegment>; networks: Record<string, VectorNetwork> }`

App document writers with mutation receipts return
`{ value, acceptedIds, unavailableIds, changed }`. The original domain result is
in `value`; callers must not use receipt-object truthiness as a success test.
Accepted identities include valid unchanged targets. Unavailable identities identify
rejected requests; mixed results remain partial. `changed` comes from the original
canonical application, not visual scope. Empty patches validate their targets.
Transport/settlement failures retain their existing recovery owner; never replay
acknowledged writes to reconstruct output. Reads, transient selection/viewport,
structural receipts and existing ordered-status batches keep their own contracts.

Registered AI actions for this receipt kind expose a bounded model view with
`status`, `changed`, `settlement`, `acceptedCount`, `unavailableCount`, mutation-scope
counts and a retained receipt reference. Internal consumers receive the complete
canonical receipt. Use existing paged `read_design_context` snapshot receipt
readback when the original IDs are needed. Partial/failed results retain their
meaning; retention failure is explicit and must not trigger replay of settled edits.

The same contract applies to `setElementLock`, `toggleElementLock`,
`toggleElementVisible`, `resetElementSize`, `changeElementGeometry` and
`setElementPositions`. Geometry-only void results now retain `value: null`.
Position batches retain unavailable targets separately from valid unchanged ones.
Unregistered scalar conveniences such as `setElementVisible`, `addFill`,
`removeFill` and `setVectorElementPosition` keep their independent public contracts.

- `scaleVectorElementAroundCenter(elementId: string, scale: { scaleX: number; scaleY: number }, mutationOptions?: EVENT_OPTIONS): MutationReceipt<boolean>`
  - applies the existing scale-around-center behavior through the ordinary
    canonical vector route
- `getVectorAnchorPointAtWorkspacePos(elementId: string, workspacePos: PositionData, hitRadius?: number): { point: VectorAnchorPoint; index: number } | null`
- `getVectorAnchorPointAtClientPos(elementId: string, clientPos: PositionData): { point: VectorAnchorPoint; index: number } | null`
- `getVectorEditablePointAtWorkspacePos(elementId: string, workspacePos: PositionData, hitRadius?: number): { point: VectorAnchorPoint; index: number; target: 'anchor' | 'inHandle' | 'outHandle'; position: PositionData } | null`
- `getVectorEditablePointAtClientPos(elementId: string, clientPos: PositionData): { point: VectorAnchorPoint; index: number; target: 'anchor' | 'inHandle' | 'outHandle'; position: PositionData } | null`
- `getVectorSegmentAtWorkspacePos(elementId: string, workspacePos: PositionData, hitRadius?: number): string | null`
- `getVectorSegmentAtClientPos(elementId: string, clientPos: PositionData, hitRadius?: number): string | null`
- `getVectorSegmentHitAtWorkspacePos(elementId: string, workspacePos: PositionData, hitRadius?: number): { segmentId: string; position: PositionData; t: number } | null`
- `getVectorSegmentHitAtClientPos(elementId: string, clientPos: PositionData, hitRadius?: number): { segmentId: string; position: PositionData; t: number } | null`
- `isPointNearVectorPathAtWorkspacePos(elementId: string, workspacePos: PositionData, hitRadius?: number): boolean`
- `isPointNearVectorPathAtClientPos(elementId: string, clientPos: PositionData, hitRadius?: number): boolean`
- `getVectorAnchorPointById(elementId: string, pointId: string): { point: VectorAnchorPoint; index: number } | null`
- `discardTransientVectorPreviews(elementIds: readonly string[]): void`
  - preflights the complete ordered vector batch, clears only App-owned
    transient topology/computed caches, then asks Core once to reproject the
    affected canonical Props into local computed data
  - this is forced-rollback cleanup, not a canonical mutation: it creates no
    Undo, shared publication, CRDT, or persistence evidence
- `appendVectorAnchorPoint(elementId: string, point: VectorAnchorPoint, options?: AppendVectorAnchorPointOptions): MutationReceipt<{ point: VectorAnchorPoint; index: number } | null>`
  - `AppendVectorAnchorPointOptions` combines subpath/continuation/structural
    intent inputs and the shared explicit `transientPreview` option with ordinary
    `EVENT_OPTIONS`. Preview routing still requires the active path-editing drag
    and `undoable: false`; it cannot produce canonical persistence evidence
  - structural intent validation owns the final `undoable` value while preserving
    caller-selected `sharedDelivery`, `shared`, and `rollbackable` mutation
    options
- `getVectorAnchorContinuation(elementId: string, pointId: string): { networkId: string; pointId: string; side: VectorEndpointSide } | null`
- `connectVectorAnchorEndpoints(elementId: string, sourcePointId: string, targetPointId: string): MutationReceipt<{ closed: boolean } | null>`
- `connectVectorAnchorPoints(elementId: string, sourcePointId: string, targetPointId: string): MutationReceipt<{ closed: boolean } | null>`
- `removeLastSinglePointSubpath(elementId: string): MutationReceipt<boolean>`
- `removeVectorAnchorPoint(elementId: string, pointId: string): MutationReceipt<boolean>`
- `splitVectorSegmentAtWorkspacePos(elementId: string, segmentId: string, workspacePos: PositionData): MutationReceipt<{ point: VectorAnchorPoint; index: number } | null>`
- `setVectorClosed(elementId: string, closed: boolean): MutationReceipt<null>`
- `setVectorElementPositions(updates: readonly { elementId: string; position: PositionData }[], options?: EVENT_OPTIONS): MutationReceipt<readonly string[]>`
  - retains the original processed-update IDs in `value`; accepted IDs also include
    valid unchanged targets, while unavailable targets remain explicit
- `updateVectorAnchorPointPosition(elementId: string, pointId: string, position: PositionData, options?: VectorPointMutationOptions): MutationReceipt<{ point: VectorAnchorPoint; index: number } | true | null>`
- `updateVectorAnchorPointType(elementId: string, pointId: string, type: 'smooth' | 'sharp'): MutationReceipt<{ point: VectorAnchorPoint; index: number } | null>`
- `getVectorAnchorPointHandleMode(elementId: string, pointId: string): VectorHandleMode`
- `setVectorAnchorPointHandleMode(elementId: string, pointId: string, mode: VectorHandleMode): MutationReceipt<{ point: VectorAnchorPoint; index: number } | null>`
- `updateVectorAnchorPointHandlePosition(elementId: string, pointId: string, target: 'inHandle' | 'outHandle', position: PositionData, options?: VectorPointMutationOptions): MutationReceipt<{ point: VectorAnchorPoint; index: number } | true | null>`
- `updateVectorAnchorPointHandles(elementId: string, updates: { pointId: string; target: 'inHandle' | 'outHandle'; position: PositionData | null; forceSmooth?: boolean }[], options?: VectorPointMutationOptions): MutationReceipt<null>`
  - `VectorPointMutationOptions` preserves ordinary `EVENT_OPTIONS` and accepts
    `skipResult`; active App drag callers use immediate shared delivery plus
    gesture-keyed local `replace-latest` History metadata
- `getMousePosInWorkspace(clientPos: PositionData): PositionData | null`
- `createElementsInParent(options: readonly CreateElementOptions[], parentId: string, mutationOptions?: EVENT_OPTIONS): readonly string[] | null`
  - preflights and prepares the complete mixed ordinary/Vector batch before
    calling Core exactly once
  - direct non-Vector Group children require finite workspace coordinates and
    a finite parent workspace origin; Vector topology points retain their
    existing values while computed bounds become parent-local
  - returns an isolated frozen copy of Core's ordered canonical IDs; any
    preparation failure returns `null` before Core mutation
- `createElement(options: { type: EntityType; clientPosition?: PositionData; workspacePosition?: PositionData; width?: number; height?: number; fills?: FillAttrs[]; strokes?: StrokeAttrs[]; points?: Record<string, VectorPointNode>; segments?: Record<string, VectorSegment>; networks?: Record<string, VectorNetwork>; closed?: boolean }, mutationOptions?: EVENT_OPTIONS): string | null`
  - initializes default `fills` payload by element type
  - an explicit `workspacePosition` bypasses Render/client-coordinate
    conversion and is converted only when the chosen parent requires it
  - explicit `fills` and `strokes` are forwarded unchanged for app-owned
    deterministic composition creation
  - omitted `width`/`height` remain absent from the creation payload so component/property initial data owns the initial dimensions
  - create-tool sessions use `sharedDelivery: 'immediate'` for the initial undoable ADD_ELEMENT so Contents and render projection become visible before pointer-up without splitting the undo commit
  - each applied create geometry update uses `sharedDelivery: 'immediate'`;
    pointer-up writes only a 100×100 click reset or a newer final pointer
    geometry, and the outer create session remains one undo commit
- `createVectorElementFromSinglePoint(pointId: string, position: PositionData, mutationOptions?: EVENT_OPTIONS): MutationReceipt<string | null>`
- `deleteElement(elementId: string, options?: { undoable: boolean }): boolean`
  - delegates every existing non-workspace identity to the public canonical
    `removeSubtree` boundary; deleting a Group removes its complete subtree
    rather than leaving descendants attached to a missing parent
- `changeElementGeometry(elementId: string, geometry: Partial<ElementBounds>, options?: EVENT_OPTIONS): MutationReceipt<null>`
- `resetElementSize(elementId: string, options?: EVENT_OPTIONS): MutationReceipt<null>`
- `setElementPositions(positionsById: Record<string, PositionData>, options?: EVENT_OPTIONS): MutationReceipt<null>`
  - writes one continuous-gesture `x/y` sample for ordinary and Vector elements
    without inspecting or patching Vector topology
  - child-only moves do not normalize ancestor Groups or rebase siblings at
    any pointer sample or gesture finalization
- `hasMovedBeyondThreshold(clientDragStart: PositionData, clientCurrentPos: PositionData, threshold?: number): boolean`
- `updateElementProperties(elementIds: readonly string[], values: Readonly<Record<string, DataTypes>>, options?: EVENT_OPTIONS): PropertyMutationReceipt`
  - returns accepted original caller IDs and the canonical changed flag, including
    Group normalization; empty values still validate targets and valid no-ops
    return changed=false. The patch wrapper preserves the same Core receipt.
  - submits one plural canonical Core property replacement for the explicit
    targets inside one transaction
  - child-only geometry values do not project ancestor Group or sibling
    updates; an explicit official Group target may use the Group operation
    boundary required by its own contract
  - `vectorGeometry` helper (exported from `src/common-apis/element`):
    - `validate(topology, label?)`
    - `addPoint(...)`, `movePoint(...)`, `splitSegment(...)`, `updatePoint(...)`, `removePoint(...)`, `connectEndpoints(...)`, `connectAnchors(...)`
    - `setHandleMode(...)`, `updateHandle(...)`, `buildPatch(topology, options?)`

`selectionApis` (`src/common-apis/selection.ts`)

- `getSelectedIds(): string[]`
- `getVectorPointSelectionIds(): string[]`
- `getVectorSegmentSelectionIds(): string[]`
- `getSelectedVectorPoints(): { elementId: string; pointId: string; target: 'anchor' | 'inHandle' | 'outHandle' }[]`
- `getSelectedVectorSegments(): { elementId: string; segmentId: string }[]`
- `clearSelection(options?: { undoable: boolean }): void`
- `toggleSelection(elementId: string, options?: { undoable: boolean }): void`
- `selectElements(elementIds: string[], options?: { undoable: boolean }): void`
- `selectVectorPoints(pointIds: string[], options?: { undoable: boolean }): void`
- `selectVectorPoint(point: { elementId: string; pointId: string; target: 'anchor' | 'inHandle' | 'outHandle' }, options?: { undoable: boolean }): void`
- `clearVectorPointSelection(options?: { undoable: boolean }): void`
- `selectVectorSegments(segmentIds: string[], options?: { undoable: boolean }): void`
- `selectVectorSegment(segment: { elementId: string; segmentId: string }, options?: { undoable: boolean }): void`
- `clearVectorSegmentSelection(options?: { undoable: boolean }): void`
- `encodeVectorPointSelectionId(...)` / `decodeVectorPointSelectionId(...)`
- `encodeVectorSegmentSelectionId(...)` / `decodeVectorSegmentSelectionId(...)`

`systemContextApis` (`src/common-apis/system-context.ts`)

- `switchPrimaryTool(tool: string): void`
- `getStrokeDebugDisableVisualOverlapCollapse(): boolean`
- `setStrokeDebugDisableVisualOverlapCollapse(enabled: boolean): void`
- `getSystemContextSnapshot(): SystemContextSnapshot`
- `updateHoveredElementId(elementId: string | null): void`
- `getAreaSelection(): { dragStart: PositionData; dragCurrent: PositionData; additive: boolean } | null`
- `setAreaSelection(selection: { dragStart: PositionData; dragCurrent: PositionData; additive: boolean } | null): void`
- `clearAreaSelection(): void`
- `getPathEditingVectorId(): string | null`
- `getPathEditingMode(): boolean`
- `setPathEditingMode(enabled: boolean): void`
- `setPathEditingVectorId(elementId: string | null): void`
- `getPathEditingStartNewSubpath(): boolean`
- `setPathEditingStartNewSubpath(value: boolean): void`
- Selected point/segment getters read Preset projections of canonical selection
  channels. Select identities through `selectionApis`; there are no independent
  selected-view setters. Hover state remains App-owned.
- `getSelectedVectorPoint(): SelectedVectorPointState | null`
- `getHoveredVectorPoint(): SelectedVectorPointState | null`
- `setHoveredVectorPoint(point: SelectedVectorPointState | null): void`
- `getSelectedVectorSegment(): { elementId: string; segmentId: string } | null`
- `getHoveredVectorSegment(): { elementId: string; segmentId: string } | null`
- `setHoveredVectorSegment(segment: { elementId: string; segmentId: string } | null): void`
- `getHoveredVectorSegmentInsertPoint(): { elementId: string; segmentId: string; x: number; y: number } | null`
- `setHoveredVectorSegmentInsertPoint(point: { elementId: string; segmentId: string; x: number; y: number } | null): void`
- `getActiveGradientFill(): { elementId: string; fillId: string } | null`
- `setActiveGradientFill(fill: { elementId: string; fillId: string } | null): void`
- `getHoveredGradientHandle(): { elementId: string; fillId: string; handleIndex: 0 | 1 } | null`
- `setHoveredGradientHandle(handle: { elementId: string; fillId: string; handleIndex: 0 | 1 } | null): void`
- `getSelectedGradientHandle(): { elementId: string; fillId: string; handleIndex: 0 | 1 } | null`
- `setSelectedGradientHandle(handle: { elementId: string; fillId: string; handleIndex: 0 | 1 } | null): void`
- `clearGradientFillEditingState(): void`
- `SelectedVectorPointState` target contract:
  - `target: 'anchor' | 'inHandle' | 'outHandle'`
- `clearVectorPointState(): void`
- selection ownership note:
  - `selectedVectorPoint` is a Preset-owned read-only, frame-aligned display projection of `vectorPointSelection`
  - `selectedVectorSegment` is a Preset-owned read-only display projection of `vectorSegmentSelection`
- source-of-truth for selected vector points/segments is SelectionManager channel state
- Pen continuation, connection and cancellation use `selectionApis.getSelectedVectorPoints()`
  to read current identities independently of delayed display coordinates
- `enterPathEditingMode(elementId: string): void`
- `exitPathEditingMode(): void`

`viewportApis` (`src/common-apis/viewport.ts`)

- `getScale(): number`
- `getPosition(): PositionData`
- `zoomToCenter(scale: number, centerX: number, centerY: number): void`
- `panTo(x: number, y: number): void`
- `zoomFit(): void`

`historyApis` (`src/common-apis/history.ts`)

- `undo(options?: CooperativeRenderOptions): Promise<void>`
- `redo(options?: CooperativeRenderOptions): Promise<void>`
  - `mode` defaults to `progressive`; `mode: 'atomic'` is an explicit opt-out
    from intermediate host/paint yields
  - progressive mode defaults `maxItemsPerSlice` to 1,024 distinct canonical
    ids; callers may provide another positive safe-integer render budget
- `createAiHistoryProjection()` creates one disposable,
  app-root-local observer over canonical user-action, Undo, and Redo events
  - `beginTurn(turnId)` / `endTurn(turnId)` bracket transaction correlation
  - `getCurrentActionId()` exposes only the latest canonical action identity
  - `correlateCommittedAction(actionId)` accepts only that current identity
  - `undoCurrent()` / `redoCurrent()` return `Promise<boolean>`, fail closed
    when the correlated action is stale or another replay is pending, and
    resolve only after canonical completion
  - the projection stores no history stack, inverse, canonical snapshot, or
    replay patch

`renderLayerApis` (`src/common-apis/render-layer.ts`)

- `registerRenderLayer(registration: RenderLayerRegistration, options?: RegisterRenderLayerOptions): void`
- `unregisterRenderLayer(name: string): boolean`

`cursorApis` (`src/common-apis/cursor.ts`)

- `setCanvasCursor(cursor: string): void`
- `resetCanvasCursor(): void`

`fillApis` (`src/common-apis/fills.ts`)

- `getCanvasBounds(): DOMRect | null`
- `getCanvasPositionFromClient(clientPos: PositionData, canvasBounds?: DOMRect | null): PositionData`
- `getFillById(elementId: string, fillId: string): FillAttrs | null`
- `getPrimaryFillColor(elementId: string): string | null`
- `getGradientHandleGeometry(elementId: string, fillId: string): { elementId: string; fillId: string; fill: FillAttrs; width: number; height: number; canvasHandles: [PositionData, PositionData] } | null`
- `getGradientHandleHitAtClientPos(elementId: string, fillId: string, clientPos: PositionData, hitRadius?: number): { handleIndex: 0 | 1 } | null`
- `getNextGradientForHandleAtClientPosition(elementId: string, fillId: string, handleIndex: 0 | 1, clientPos: PositionData): FillGradientData | null`
- `updateGradientHandleAtClientPosition(elementId: string, fillId: string, handleIndex: 0 | 1, clientPos: PositionData, options?: EVENT_OPTIONS): MutationReceipt<FillGradientData | null>`
- `getFillTargetsAtIndex(elementIds, index): FillTarget[]`
  - resolves each current row to its real element/Fill IDs; missing rows reject
- `addFills(elementIds, options?): MutationReceipt<string[]>`
- `removeFills(targets: FillTarget[], options?): MutationReceipt<null>`
- `updateFillsAtIndex(elementIds, index, patch: FillPatch | readonly FillPatch[], options?): MutationReceipt<null>`
  - resolves each unique element's current row once, then dispatches one canonical
    new-value batch; callers do not fetch or echo Fill IDs/current values
  - an array must align exactly with unique input element IDs; repeated mutation targets and invalid length/rows reject before writes
  - identical input patches do not create persistent shared properties
- `shareFillAtIndex(sourceElementId, elementIds, index, options?): MutationReceipt<null>`
  - explicitly links the selected row to the source's canonical Fill property;
    subsequent selected-owner edits remain local overrides; explicit shared-source
    edits propagate to unmasked consumers
  - preserves other rows; repeated sharing follows canonical binding evidence and
    may replace a binding, so it must not be guessed to be a no-op. One Undo
    restores the previous relationships
- `detachFillsAtIndex(elementIds, index, options?): MutationReceipt<null>`
  - creates independent canonical Fill children from the selected row's writable
    fields and changes only those references in one transaction
  - Undo/Redo restores/replays the relationship, not an App-owned shadow map
- `updateFillFieldsBatch(updates: FillFieldsUpdate[], options?): MutationReceipt<null>`
  - one canonical batch for multiple Fill records; each update contains
    `elementId`, `fillId` and only the requested `patch`
  - unknown patch fields reject before dispatch; gradient fields belong inside
    `patch.gradient`, never at patch root
  - an invalid batch leaves all targets and history unchanged
  - Property Panel matching Fill rows support multi-selection edits, add/remove
    and gradient controls with one Undo per action; mixed-row presentation and
    single-owner canvas gradient handles are unchanged
- `updateFillFields(elementId, fillId, patch: FillPatch, options?: EVENT_OPTIONS): MutationReceipt<null>`
- `updateFillField(elementId, fillId, key, value, options?: EVENT_OPTIONS): MutationReceipt<null>`
  - consume requested new fields only; callers do not provide current Fill data
  - existing canonical Fill records preserve all omitted fields; undefined fields
    are omitted, while explicit `gradient: null` clears the gradient
  - the registered Fill component supplies defaults on creation, not on updates
  - canonical Props preparation owns equality checks and before/after evidence;
    the existing transaction path owns Undo/Redo and publication
  - gradient/picker interaction baselines are retained only to compute new values,
    never sent back as unrelated fields in a write
- `updatePrimaryFillColor(elementId: string, color: string, options?: EVENT_OPTIONS): boolean`
  - reads and updates only the first canonical fill property and returns
    `false` when the target has no fill or already has the requested color

`strokeApis` (`src/common-apis/strokes.ts`)

- `addStroke(elementId, options?): MutationReceipt<string | null>`
- `removeStroke(elementId, strokeId, options?): MutationReceipt<boolean>`
- `updateStrokeFieldsBatch(updates, options?): MutationReceipt<null>`
  - unavailable removal is distinct from validated unchanged updates
  - empty patches still validate the requested Stroke; canonical batch rejection
    retains the original transaction and recovery guarantees

- `getPrimaryStrokeColor(elementId: string): string | null`
- `updatePrimaryStrokeColor(elementId: string, color: string, options?: EVENT_OPTIONS): boolean`
  - reads and updates only the first canonical stroke property and returns
    `false` when the target has no stroke or already has the requested color

`transactionApis` (`src/common-apis/transaction.ts`)

- `startTransaction(): void`
- `updateTransaction(eventName, payload, options?): void`
- `endTransaction(options?): void`
- `rollbackTransaction(failure?): void`
- `runTransaction(callback, options?)`: finite synchronous/asynchronous work
  commits on success and rolls back thrown/rejected work
- `configureSharedDeliverySequence(sequence): void`: delegates an
  already-decided delivery sequence to the active Factory transaction and
  fails when no transaction is active. Create, move, and Pen sessions use
  `batchPublications: false` before their first mutation; Factory retains the
  actual source-delivery order for Undo/Redo without splitting the action's
  History entry

## Controller APIs (`src/controllers/*`)

`controllers/app.ts`

- `switchPrimaryTool(primaryTool: PrimaryToolType): void`

`controllers/element-selection.ts`

- `selectElements(elementIds: string[]): void`

`controllers/canvas-hierarchy-target.ts`

- `resolveCanvasHierarchyTarget(input): string | null`
  - validates the complete canonical `flattenedElementIds` /
    `elementDataMap` projection before resolving a raw Render hit
  - without `Meta`/`Ctrl`, resolves the nearest ancestor in the workspace or
    exact selected-`parentId` scopes; numerical depth is not a scope
  - with `Meta`/`Ctrl`, accepts only the existing non-Group raw Render hit
- `resolveCurrentCanvasHierarchyTarget(hitElementId, snapshot): string | null`
- `resolveCanvasHierarchyTargetAtClientPos(snapshot): string | null`
  - hover, selection, and pointer-down move share this current-state handoff;
    malformed or unmatched input fails closed without a raw-hit fallback

`controllers/scene-tree.ts`

- `updateSelectedElementProperties(key: string, data: DataTypes, options?: EVENT_OPTIONS): void`
  - numeric keys (`x`, `y`, `width`, `height`, `rotation`) reject non-finite values
  - structured keys (for example `fills`) route through the same plural
    canonical property replacement and runtime schema validation

## Input and Feature Trigger Map

Input constants (`src/constants/*`):

- drag: `input.drag.start`, `input.drag.update`, `input.drag.end`
- pointer: `input.double.click`, `input.mouse.move`, `input.wheel.scroll`
- shortcuts: `input.shortcut.switchPrimaryTool`, `input.shortcut.enter`, `input.shortcut.cancel`, `input.shortcut.delete`, `input.shortcut.undoredo`, `input.shortcut.zoomPreset`
- feature IDs:
  - grouped source constants: `ToolFeatureNames`, `ElementFeatureNames`, `ViewportFeatureNames`, `HistoryFeatureNames`, `VectorPathFeatureNames`, `GradientFeatureNames`
  - flattened source of truth for usage: `FeatureNames.*`

Feature registry (`src/features/index.ts`):

- active drag sessions use `commit-current` for user-driven Escape, tool switch,
  pointer cancel, and conflicting new-action interruption; the current preview
  is finalized as one undoable action before the next feature executes
- handler error and timeout remain rollback outcomes

- `switch-primary-tool`
- `create-element`
- `move-elements`
- `selection`
- `delete-element`
- `delete-vector-point`
- `hover-element`
- `zoom`
- `zoom-fit`
- `pan`
- `undo-redo`
- `pen-tool`
- `gradient-fill-handles`

## Feature -> API Usage Matrix (Primary)

- `switch-primary-tool`

  - `systemContextApis.switchPrimaryTool`
  - `systemContextApis.exitPathEditingMode`

- `create-element`

  - `elementApis.createElement`
  - `elementApis.getPositionInParent`
  - `elementApis.changeElementGeometry`
  - `resolveCreateElementParentAtClientPos`
  - `selectionApis.selectElements`

- `selection`

  - `resolveCanvasHierarchyTargetAtClientPos`
  - `resolveContainerChildAtClientPos` for one-level double-click selection
  - `elementApis.isContainerType` for registered container eligibility
  - `selectionApis.toggleSelection` / `selectElements` / `clearSelection`

- `move-elements`

  - `selectionApis.getSelectedIds`
  - `systemContextApis.getPathEditingMode`
  - `resolveCanvasHierarchyTargetAtClientPos`
  - `elementApis.getMousePosInWorkspace` / `isElementLocked`
  - `elementApis.hasMovedBeyondThreshold`
  - `movementApis.targets` / `hasRemoteEditors` / `preview` / `commit`
  - no Group normalization for child-only gesture samples or finalization

- `delete-element`

  - `selectionApis.getSelectedIds` / `selectElements`
  - `systemContextApis.getPathEditingMode`
  - `elementApis.deleteElement`
  - `systemContextApis.updateHoveredElementId`

- `delete-vector-point`

  - `systemContextApis.getPathEditingVectorId` / `clearVectorPointState`
  - `selectionApis.getSelectedVectorPoints`
  - `selectionApis.clearVectorPointSelection` / `clearVectorSegmentSelection`
  - `elementApis.removeVectorAnchorPoint`
  - `selectionApis.selectElements`

- `hover-element`

  - `resolveCanvasHierarchyTargetAtClientPos` /
    `resolveCurrentCanvasHierarchyTarget`
  - `elementApis.getRenderElementIdAtClientPos` through the shared resolver
  - `systemContextApis.updateHoveredElementId`

- `zoom` / `pan` / `zoom-fit`

  - `viewportApis.zoomToCenter`
  - `viewportApis.panTo`
  - `viewportApis.zoomFit`

- `undo-redo`

  - `historyApis.undo` / `redo`

- `pen-tool`

  - `elementApis` vector APIs
  - `elementApis.discardTransientVectorPreviews` only from forced-rollback
    `onCancel`; ordinary `commit-current` interruption finalizes through
    `onEnd`
  - `selectionApis.selectVectorPoint` / `selectVectorSegment` and channel readers
  - `systemContextApis` path-editing, hover point, and compatibility point-state APIs
  - `cursorApis` for hover cursor feedback

- `gradient-fill-handles`
  - `fillApis.getGradientHandleHitAtClientPos` / `getNextGradientForHandleAtClientPosition` / `updateGradientHandleAtClientPosition`
  - each effective handle/stop frame uses immediate shared delivery and one
    gesture-keyed local `replace-latest` History stage; pointer-up does not
    restore or replay the latest frame
  - `systemContextApis` active/hovered/selected gradient-handle state
  - `selectionApis.getSelectedIds`
  - `cursorApis` for gradient-handle hover/drag cursor feedback

## Usage Rules

- Feature files should call common APIs, not deep context/package internals.
- Feature files should use `FeatureNames` constants, not ad-hoc string literals.
- UI should read via providers/hooks and write via controller/common API paths.
- If API contract changes, update this file and the matching `features/*` doc in the same change.

## Editable design Agent operations

The App's registered capabilities remain authoritative. The local provider exposes
`prepare_design` for a bounded semantic draft only when `apply_prepared_design` is
available, returning an opaque request-local artifact ID. Backend layout uses
absolute, row, column or grid constraints and native frame/rect/oval/text/vector
nodes; it does not invent content. Prepared data is admitted in full before writes.
See `specs/design-preparation.md` and `specs/editable-text.md`.
An explicit draft `linearFields` map supplies common world-space linear paint
for projected faces and surface-grid motifs, including translated pattern members,
selected with `materialField`. The
preparation owner emits independent native gradients; no renderer, live material
constraint or persistent document format is added. Ordinary native fills remain
available. Scope, conflicts and unsupported inputs follow the preparation spec.

- `read_design_context`: selection or paginated current hierarchy, bounded summaries
  and explicit truncation; no canonical mutation or geometry-payload copy.
- `update_design_element`: targeted current-ID name, geometry, typography or primary
  color edits through canonical APIs. Omitted values and unrelated objects stay unchanged.
- `organize_design`: group, ungroup or reorder admitted current objects; a Group
  does not establish a reusable component/instance system.
- `arrange_design`: parent-local alignment or equal-gap distribution for admitted
  siblings, preserving size, style and stack order.
- `review_design`: bounded current structure/content observations, including native
  text overflow. Incomplete evidence is explicit; complete is not a visual approval.

Drawing tools validate their inputs, dependencies and actual results. They do
not schedule unconditional quality measurements or require a separate approval
ledger. The AI inspects relevant current images/data and verifies the final result
against the user request, explaining any unresolved limitations.

`record_design_facts` stores `{facts:[{id, statement, scope?, sources?, verification?}]}`;
`record_design_calculations` stores `{calculations:[{id, value, unit, sources?, verification?}]}`.
Updates are atomic and an existing ID replaces its note. Omit the array to retrieve
saved notes. Neither tool calculates or independently verifies an authored value;
no prior source-fact registration is required. The ordinary host retention path
can save actual step inputs/results across conversation turns.

`select_design_references` optionally stores existing image indexes and authored
purpose/region/limitations. Captures and other image consumers take existing
source identities directly. `inspect_drawing` returns an image with its canonical
scope/stamp and inspection ID; it is composable after known construction steps.
Use native registered-tool routing for its `arguments` envelope. Capture success
is not a visual pass. Invalid targets, source changes, unavailable pixels and
cancellation retain their real failure semantics. Final settlement describes
execution/persistence and the AI's conclusion without requiring a verdict call.

Provider commentary supplies stage context, independent of invocation lifetime.
Individual call completion retires that call's execution claim. Without active
calls, retained stage prose is labeled Current task; it does not claim active
painting. New commentary, retry, saving or terminal outcome replaces/retires context.
Concurrent calls show actual operations and common live purpose, not the latest
sibling's purpose. Tool/research/review diagnostics share request IDs with usage
logs; bounded summaries exclude image bytes, geometry, credentials and reasoning.

Conversation `newConversation()` / `selectConversation(id)` retain document-session
messages, target hints and turn identities without canvas writes. Active execution
blocks navigation. `subscribeNavigation` / `getNavigationSnapshot` project only
identity, title and busy state; progress does not rebuild this navigation projection.
The panel preserves unsent drafts on switches while mounted. Reloading the document
starts a new conversation runtime.

### Basic API action catalogue

`src/ai/basic-api-catalog.ts` combines data-only contracts for public Core and App
common APIs. Names are `api_<owner>_<method>`; inputs use the actual method's named
parameters in signature order. Executors call the existing owner without copying
geometry or accepting event/history suppression flags. Results retain the owner's
return value under `value` (including null/false); null is not proof of a successful
mutation. Existing Runtime permission, confirmation and transaction boundaries apply.
Undoable App operations, including deletion, need no separate confirmation; external/security-sensitive capabilities retain their owner admission policy.

Each Core, Design and Vector API contract has its own named `const`, declared with
`defineBasicApi({ owner, method, effect, parameters, description, category?, resultKind? })`. The exported
catalogue in each file explicitly lists those constants; do not generate individual
API declarations through array spreads or `.map()`. Shared schemas keep descriptive
names and schema helpers retain their original imports rather than aliases like `id`.
`parameters` is an ordered array of `{ name, schema, optional? }`; declaration order
matches the public method signature, and omitted `optional` means required.

```ts
const getElementComputedDataApi = defineBasicApi({
  owner: 'core',
  method: 'getElementComputedData',
  effect: 'read',
  parameters: [
    { name: 'elementId', schema: apiString },
    { name: 'fields', schema: apiIds, optional: true }
  ],
  description: 'Read selected computed fields.'
})
```

The local backend publishes two discovery owners from the admitted registry.
`search_design_tools` accepts an intended capability in `query`, optional declared
`inputFields` and a category filter. Omit query/category for the category index.
Search returns paginated candidate metadata and exact read routes, never acquired
execution contracts. A unique match remains a candidate. Empty results disclose
coverage and category navigation; they do not prove a capability is unavailable.

`read_design_resources` accepts a separate `savedFields: {label: {name, path, view?}}` request when the conversation result store is available. A value read delivers its selected media. A shape read returns types and paths. Execution binds known paths directly. Contract selection and saved-field selection are exclusive.

Tool contract selection accepts exact `names` (action names, semantic operations
or qualified native identities). `view: "usage"` returns actionable parameters and
results; full view returns validation schemas. `scopes` maps each selected name
to its own `schemaPaths` or owner-published `inputScope`. Schema paths return
fragments, not full validation schemas. Different tools never inherit another
selected tool's paths. Short/semantic action identities resolve the primary action;
use a namespace-qualified identity for its wrapper. Genuine ambiguity returns
choices without substituting another tool. A short action identity selects the primary action even when an unrelated native tool shares its name; select that other owner only through its qualified identity. No retired selector aliases remain.

Saved contract reads accept names, fromResult and optional contentPage only. A new view or scope requires an ordinary exact read. Per-identity reads preserve missing-name candidates alongside successfully delivered contracts.

Purpose ranking uses owner-declared vocabulary/boundaries before input/output
metadata and identity words. Ordinary plurals normalize for search only. Open
records and output fields do not establish input-field acceptance. Values still
undergo the ordinary executor's validation. Both discovery tools and read-only
Knowledge compose as request operations in `execute_design`; durable recipes
cannot depend on these request-scoped reads. Lifecycle controls remain separate.
Use delivery.fields to select several step results, or bind a known successor
without returning intermediate values. Known operations need no discovery call.

`core.workspaceToElementLocal` declares a nullable `{x, y}` result. A request
sequence can bind its coordinate fields directly to `element.setElementPositions`
in the same `execute_design` call. Missing conversion fails before position writes;
it never substitutes zero or assumes workspace coordinates are parent-local.

`read_design_attachment` composes within the current request. It declares `bounds`
(null for workspace; otherwise parent-relative x/y and local width/height) and
`basis` (workspace positions of local origin and unit axes). Bind selected numeric
fields through the wrapper's `/actionResults/0/result` output. A missing parent,
transform or null field cannot start dependent writes. The evidence stamp remains
request-local and cannot be retained across turns. Creation IDs identify objects;
local bounds and basis identify their geometry frame, not a task's main target.

Execute basic operations through `execute_design`, including one-item edits.
Redundant scalar aliases have explicit batch replacements in dispositions; UI
methods remain at their existing owners. Single-object composite editing and
visibility are also batch items only. Collection preparation/application remains
available as native tools. Distinct canonical and App-normalized operations remain
separate, with purpose and coordinate/ownership differences at their declarations.
Native lookup and dispatch use the same admitted registry, not a second synonym map.

`basic-api-dispositions.ts` explicitly classifies registration, live host resources,
subscriptions, replay and transient-session entry points. These are not executable
model paths. Existing equivalents (parent-ID creation, rendered inspection) are named.
The permanent coverage test reads actual TypeScript public members and checks every
entry, method existence and positional parameter contract.

The browser contract exercises sequential workspace-valued node/handle reflection,
including translated containers, through both AI batches and ordinary common APIs.
Object and point identities survive, with one Undo/Redo entry for the operation.
Accepted canonical batches update local computed projections synchronously so the
next action reads current coordinates; commit observers remain transaction-buffered.

Basic action receipts preserve the owner return under `value` and interpret only
the declared return contract. Reads report `execution: complete` and
`application: read-only` with `status: no-change`. Selection/viewport execution also reports `no-change`
with `application: transient`, preserving its non-document meaning. Ordered creation results retain
IDs/nulls and item indices; mixed success is `partial`, all failed is `failed`,
and empty input is `no-change`. Structural movement/removal uses the owner's
changed-item list. Primary-color batches return ordered changed/unchanged/unavailable
statuses; unchanged valid targets are fulfilled, unavailable targets make the
result partial or failed. Scalar color helpers retain their changed boolean.
Void return is `application: not-reported`; false/null and empty untyped arrays
are `not-confirmed`. These ambiguous results have `status: unknown`, not success
or a valid no-op. Thrown errors remain failures.

Compact delivery retains unconfirmed receipts and their mutation evidence rather
than combining them into successful valueless acknowledgements. Identity-bearing,
read, failed and partial receipts remain available in order. Conversation settlement
preserves failed receipts; confirmed writes alongside failure produce a partial
outcome. Failed required measurement/capture delivery is partial independently of
completed mutation settlement and recovers through inspection without write replay.
Execution completion is never a visual-quality verdict.

### Stroke new-value batches

`strokeApis.updateStrokeFieldsBatch(updates, options?)` accepts ordered
`{ elementId, strokeId, patch }` entries, validates targets before any write and
preserves all omitted fields. Single-field and single-record wrappers consume
only new fields too; callers never supply `currentStroke`. Canonical setters
retain before/after data, and existing vector bounds repair remains inside the
App owner. Repeated targets share validation/bounds work only within that call.

### Plural visibility

`elementApis.setElementsVisible(elementIds, visible, options?)` updates all
supplied targets in one ordinary transaction. Returns ordered
`changed | unchanged | unavailable` statuses; missing/workspace targets are
unavailable. AI exposes this plural method; the scalar public UI helper remains.
A receipt with unavailable targets is partial/failed, never silent success.

### Element bounds point queries

`elementApis.isPointInsideElement(elementId, point, padding?)` consumes a
workspace-space point and converts it through Core into the projected element's
local coordinates before comparing with its computed width/height. Padding is
in element-local units. Missing projection returns false. This is a bounds query,
not detailed path geometry; renderer hit identity and vector near-path queries
retain their separate responsibilities.

### Indexed local edits

`read_design_context` additionally accepts `scope: "region"` with finite workspace
`bounds: {x,y,width,height}` and optional `filter: {type,parentId,ancestorId,locked}`.
The renderer supplies spatial candidates; current canonical metadata applies
exact filters before pagination. `result: "ids"` returns only `elementIds` plus
pagination metadata (`elements` stays empty); it accepts no computed fields.
Default `result: "elements"` preserves metadata and explicitly requested fields.
Use bounds to locate local corrections even when their parent spans a much larger
area, then pass the returned IDs to ordinary batch actions. Children queries are
for hierarchy questions and accept `parentId`, not `bounds` or `filter`.
For hierarchy filtering, retain the children result then explicitly use
`scope: "snapshot"`, its `snapshotId` and `filter`. Selection accepts neither
hierarchy nor region selectors; IDs requires `elementIds`. Invalid combinations
reject before source reads or lease allocation and preserve existing references.
Inline fill queries use the same ID/region contracts. Every reply states `limit` and `nextOffset` (explicit limits are at most 200;
known IDs without a limit remain together);
continue with the same bounds/filter, not an invented larger limit. Region
results cover visible projected bounding boxes, not exact contours or occlusion.
Metadata and child pages avoid full element/property snapshots.

`hierarchy.moveElementsRelative({elementIds,anchorId,placement})` accepts
`placement: "before" | "after"`. It resolves current parent and index internally,
then uses ordinary Group geometry normalization and canonical hierarchy checks.
The moved elements must share a source parent; the anchor must exist and cannot
be one of the moved elements. `moveElements` remains available for indexed moves.

Rejected construction drafts can return `draftId` and duplicate-key `conflicts`
with exact JSON Pointer paths. `prepare_design` and `prepare_and_apply_design`
accept either `draft` or `repair: {draftId,replacements:[{path,value}]}`. Repairs
replace existing fields of the retained immutable source, run the same admission
and compilation, and never replay prior writes. References are request-local,
FIFO bounded to four drafts / 8 MiB; an unavailable reference requires resending
source. Prepared artifact IDs and canonical element IDs are unchanged.

## Canvas text authoring

`features/text-canvas` exposes edit-selected, finish and cancel through the
registered feature API. `common-apis/text-canvas` retains a transient input draft
session and commits through Core creation/property APIs inside one transaction.
The Canvas editor subscribes only while active and derives placement through
`elementLocalToWorkspace` and `workspaceToCanvas`. See `specs/editable-text.md`
and `bdd-features/text-canvas.feature` for lifecycle and accepted behavior.

### Native discovery entry

In the Codex CLI with drawing operations enabled, `search_design_tools`, `read_design_resources` and the single
`execute_design` host entry are eagerly available native tools. Its declaration and dispatch still come from
the existing operation owner. The knowledge namespace publishes its discovery and reading functions eagerly. Other domain tools remain deferred; no-operation and
assessment requests do not add the entry. Native advertised counts/bytes reflect
the actual registration. Qualified names, selected usage, scopes and batch/native
execution envelopes retain their existing contracts.

For Responses, the five admitted entries form a short index. Client-executed tool search loads selected definitions into the stored response chain on demand. Ordinary `execute_design` accepts `operations` with name, arguments and optional step ID. For advanced submissions read the exact Host contract and send its complete value under `workflow`. Standalone registered invocations use their admitted invocation envelope. The Host validates the full value before dispatch. The read entry accepts `history:{start,count}` (one-based) for a slice of the current conversation. Current attachment indexes and actual selected targets stay on the turn; correlation identifiers stay with the Host. Detailed drawing choices use operation discovery and the final-response route. Web research is authorized per conversation and activated by requesting `web_search` for the current turn.

### Capture recovery

Compose independent captures through `execute_design`. Preserve successful
results when a later capture fails, and retry only the failed observation.
Canonical source stamps govern freshness; storing a result does not make it
current. Captures require no criterion IDs, binding step or final approval call.

### Executable usage result representation

`read_design_resources` with `view: "usage"` returns complete selected input
constraints, owner examples, result fields and settlement/recovery meaning.
`includeResultSchema: true` explicitly includes the full model-facing result
validation schema for machine consumers. It requires usage view. Refresh, paging
and invalid-scope correction retain the chosen mode. Runtime validation and
internal recipe result schemas remain complete in both modes.

### Canonical data acquisition

For exact short-name usage, an admitted batch action carries its canonical
wrapper's qualified dependency reference. Select that qualified name for wrapper
usage. Full, scoped and machine-schema selections use the same primary identity; request the qualified wrapper explicitly when needed. Names
shared across native namespaces require qualification. Output navigation exposes
root fields and branch choices.

Read selected values through the canonical `read_design_context` tool. Choose
its actual delivery mode and fields before invoking it; use host target bindings
for known artifacts or current regions. Preserve complete/truncated semantics.
No separate evidence protocol or judgment submission is required.

Use search_design_tools for complete ordinary arguments of a clearly matched action or registered tool. Other candidates supply a purpose and identity. Use read_design_resources for additional selected input, result and recovery details. Missing identities retain their successful siblings; purpose search is a separate request step. design_operations.execute_design accepts one ordered operations array.
Each operation specifies a name and ordinary arguments. Optional id identifies
an output for later arguments using {kind:"step",step:"id",path:"/field"}.
A known operation can specify an artifact or region target; selectAt:"step"
resolves membership when that step executes. Ready operations share a canvas
exchange. The host admits dependencies before dispatch, pins revisions and owns
mechanical iteration. Optional delivery.fields selects declared step fields; optional values are checked when produced. Shared
toolOutcome identifies settlement; actionResults or execution.calls identify
completed work. Keep durable authoring and saving independent.

A successful prepare_and_apply_design revision 5 returns compositionIds, the
ordered unique document roots from acknowledged application receipts. A recipe
creating one part may bind /compositionIds/0 into a later operation. For
hierarchy.moveElementsRelative, bind that ID as the one member of request.elementIds
and supply a current request.anchorId and placement. Partial and unknown results
stop dependent steps. Ordinary actionResults and per-part receipts remain available.

Discovery joins artifact-key binding and action metadata for compound purpose
queries. A matching action with a bindable owner example exposes artifactKeyExamples.
Replace its illustrative artifactId and keys with current request values and use
the displayed batch route. Other required arguments retain their actual nesting.

### Design entries for OpenAI Responses

A selected scope's `scopeRead` gives an executable `read_design_resources` selector. Read several known operations with `{names, view: "parameters"}` to get their ordinary input contracts and execution routes in one call. For a retained pre-dispatch delivery rejection, submit `{workflow: {retryDelivery, delivery}}` to the Responses execution entry. Use the handle from the rejection in the same request; a retry claims it once.

Asyra Design publishes `search_design_tools`, `read_design_resources` and `execute_design` for Design operations. The independent knowledge namespace publishes `discover_knowledge` and `read_knowledge`. Tool categories and spelling candidates use only the admitted Design catalog. Knowledge discovery matches visible metadata, supports context and topic scope, and suggests visible IDs. A known ID reads directly.
The Host retains the tool catalog. A known operation goes straight to
execute_design. A standalone native or revision-pinned registered route uses
execute_design with only `{invocation:{namespace,tool,arguments}}` and returns
the selected owner's ordinary receipt. Composition, resource ownership and
admission rules remain with their existing owners.

Public reference imports retain the admitted raster for source-space operations.
For Responses, the longest edge of a selected reference overview is at most
1280 pixels. Smaller images keep their bytes. The reference metadata reports
source dimensions, digest and index, while the delivered image reports its own
dimensions. This policy applies to the public reference importer. Canvas
captures and user attachments have independent delivery contracts.

### Recovering captured images

`read_design_inspections` displays request-owned captures without rendering again.
Select `inspectionIds`, or `elementId` plus `view` (`overview` or `detail`) to
recover the latest matching capture even when its ID was not delivered. Optional
`limit` selects the most recent matching captures. The result contains
`captureState: "saved-snapshot"`, `captures` with target/view/region and original
inspection IDs, and canonical `actionResults` carrying the original pixels.
It composes through `execute_design`; ordinary selected image delivery applies.
These are historical observations. Use `inspect_drawing` for current pixels;
explicit mechanical comparison still validates currency. Unknown captures reject
without reconstruction. Request disposal ends access; no image handle is made
portable through conversation storage.

### Conversation result delivery

Use ordinary step bindings when the successor is decided. To save public values
in the current App conversation, add `retain: {alias: {step, path}}` to
execute_design. Retention adds saved descriptors: name, origin (operation,
optional step, input/result source and selected path), value type and bounded
field paths/array lengths. These descriptors never duplicate saved values.
Delivery independently selects returned work data: omitted delivery preserves
the final public result and images; explicit status suppresses work data/images.
The same descriptors accompany the next App turn; binding a known path requires
no read or registration. Saving without later use is valid.
A later operation uses `{kind:"named", name:"alias", path:""}` in its arguments
without model retrieval. Same-call aliases with a producer step compile to step
bindings. For a decision use `delivery: {fields: {label: {step, path}}}`.
Omitting step selects the final projected result (the existing receipt on the
ready canvas route). Read a saved snapshot through
`read_design_resources({savedFields:{label:{name:"alias",path:"/field"}}})`.
If the path is unknown, add `view:"shape"` to that selector to return a bounded
subtree description (paths, types and array lengths), without values. This is
optional navigation; known paths bind directly without a preliminary read.

Names survive subsequent requests in the same open App document and
conversation. The browser owns bounded immutable JSON snapshots; bounded names and shape descriptions
accompany the next model turn. Browser context exchanges do not execute canvas
actions. Request-only handles cannot become cross-turn references. Named
document targets remain subject to current validation before writes. A stale
document, failed selection or storage error reports actual settlement; never
replay completed work to recover delivery. App runtime disposal releases storage.

A dependent canvas action can bind a previous output to one argument and a
request-owned artifact selection to a distinct element slot in the same step.
The host resolves the artifact's exact membership at admission and type-checks
the remaining bindings against the registered action. The secured action
validates current document targets when it runs. Use one concrete expanded key
for a singleton anchor. Missing keys identify their argument and offer up to
three matching keys; ambiguous anchors report the match count. Live region
membership retains its step-time resolution.

Before preparing stage inputs, the agent considers ready actions, common parameters
and potentially reusable outputs. Known independent drafts and dependent operations
share execute_design; a selected draft guide supplies the same per-operation
arguments without a parts lookup. Visual decisions remain actual return boundaries.
Optional named public outputs may be saved before their later use is certain.
To save selected authored parameters after a successful operation, use
`retain: {alias: {step, source: "input", path: "/draft"}}`. Paths address the
ordinary operation arguments for native tools and canvas actions; internal
registered action wrappers are not exposed as selection roots.
Omitting `step` selects the final successful producer using the same validated
public input, producer identity and lifetime exclusions as an explicit step.
Input selection never reconstructs arguments from output or re-executes work.

Same-call consumers bind those authored values without a dummy tool; later turns
read the App snapshot. Request-scoped references still cannot cross turns.

### Reusable drawing definitions

The preparation tool `read_design_templates({ artifactId })` returns public
`motifTemplates`, `fillTemplates`, `linearFields` and `sharedFills` maps from an owned prepared
source. Bind it after preparation in `execute_design`, retain its result under a
name, and use named field bindings in later drafts, including subsequent turns.
This exports immutable values, not request handles or live SceneTree instances.

Surface-grid `motifs` accepts an inline array or `{ template, overrides? }`.
Overrides are keyed by existing motif identity and replace supplied name, vertices,
offset, fill, fills or materialField. A field patch clears inherited fill/palette;
a native paint patch clears an inherited field. Conflicting modes in one patch reject. Arrays replace completely; fill clears an inherited palette
unless fills is explicitly supplied. Effective definitions drive validation and
budgets. Intentional native shared Fill references preserve Core source edits,
local overrides and reset; template substitution alone creates no linkage.

### Staged host execution

`execute_design` accepts either `operations` or `stages`. A stage declares a unique
`id`, preparation `operations`, optional `iteration`, and `apply` operations. Step
IDs are global across the request. Omitted step IDs become `<stage>-prepare-N` or
`<stage>-apply-N`; bind explicit IDs when consuming an output. All input contracts
and dependencies are admitted before the first write. The iteration checks and
repairs that stage before its application. Application uses ordinary registered
actions, including composition-eligible `apply_prepared_design`; it never guesses
how arbitrary results should be drawn. The original flat final iteration remains
available for a single sequence.

Stage requests preserve the final public result and images unless delivery is
explicitly selected. They also return stage states `pending`, `prepared`,
`applied` or `failed`, plus save receipts when requested.
An applied stage is an execution acknowledgement, not visual acceptance or durable
storage. Optional save rejection identifies the alias and exact transient paths;
acknowledged writes and already-bound successors survive that delivery failure.

The runtime may overlap the next immutable preparation with a pending application
only when the preparation owner permits it and every bound input exists. The
current preparation owner permits fresh draft compilation without repair or a
material-source dependency. Document reads, artifact edits/releases and writes
retain their barriers. Started work settles before failure returns; each branch
owns its receipts and request leases. No new background queue or model round trip
is introduced.

### Direct stage continuation and selected reference ownership

`record_design_facts` and `record_design_calculations` are composable under their
existing source/dependency validation. Ordered facts then calculations require no
model handoff. Visual capture/judgment retains its native boundary.

The direct `prepare_and_apply_design` entry also accepts optional `retain` and
`delivery`, with the same selectors as execute_design but no step field. For
example, `retain: {draft: {source: "input", path: "/draft"}, root: {path:
"/compositionIds/0"}}` saves useful stage context even without a known later
consumer. Select these optional inputs in scoped usage. The host lowers the
direct request into the existing sequence/result owner; there is no second store.
Inside an execute_design sequence, use its enclosing retain/delivery controls.
Unselected native calls preserve their existing full decision/recovery receipts.
Unavailable context rejects before drawing; optional storage failure retains the
acknowledged write and reports partial delivery without replay.

Selected model-visible result fields preserve their registered request-reference
lifetimes through runtime output export and host delivery. Runtime sequences may
assemble multiple prior step fields into a typed output object; no inferred IDs,
private lookup or lifetime extension is substituted. Owner model projection and
internal execution schema remain distinct. Named App snapshots still reject
request-only handles. Status-only delivery does not export discarded artifacts.

Canonical `read_design_context` supports existing ID, subtree and region
selectors. For artifact-backed targets use the host's `target` binding into
`elementIds`; choose `delivery: "page"` and explicit fields when values are needed.
Reference-only receipts preserve membership for later operations without returning
all rows. A data read does not register a judgment or trigger a completion reread.

Explicit evaluation work windows allow up to thirty minutes. The Taipei 101
runner accepts `--minutes=30`, retaining its fifteen-minute default and unchanged
prompt checksum. Report duration remains independent; null means no report limit.

The native host catalog publishes the registered owner input contract. Runtime
leaf schemas are separate: their removal of direct-only delivery fields must not
remove those fields from native discovery while retaining the original scope
declaration. Invalid scopes still fail; nested direct delivery options still fail
before writes.

Position mapping through `map_retained_fills` accepts optional `kind: solid` per
mapping. It sets the selected rows' solid kind, null gradient and mapped color in
one plural Fill write. Omitting `kind` preserves paint mode and gradient. Changes
remain local overrides on selected owners; shared sources and unselected users
are unchanged. This operation changes tool inputs, not shared component semantics.

Recorder-armed strict evaluation reports survive `request closed` transport loss
only after the work phase has settled and reporting has started. Their original
native thread remains tool-free until the complete report is retained. Explicit
cancellation and ordinary requests keep existing cancellation behavior. A failed
browser collector waits on the original provider request evidence before
owned-service cleanup. Other App lifecycle settlements cannot end that wait;
same-request failure and provider-service loss remain explicit failures.

Known literal authored-input paths are validated before any sequence writes.
A whole named result whose registered schema contains request/secret references
is rejected before writes; selected portable fields and runtime checks remain.
Usage discovery publishes retention input roots, possible result fields, guaranteed
result fields, and portable/request-scoped selections derived from the registered
output and lifetime contracts. Selected delivery rejects unavailable paths with
the exact alias, step and path before execution. Known request-scoped named
selections are rejected before writes, including individually selected handles. No fields are silently removed from saved values.

Selected usage makes named retention actionable: retention.scope is conversation,
wholeResultAllowed states whether an entire output can be saved,
guaranteedResultFields lists guaranteed portable selections, and
forbiddenResultFields identifies request/secret-bearing selections. Result
guaranteedFields and conditionalFields are disjoint; conditional presence is not
a binding guarantee. Explicit machine-result schemas remain authoritative; the same retention
permissions accompany both concise and machine-schema usage. App/host/workflow guidance distinguishes portable
continuation data from request handles; retaining an alias never extends a lease.

Result navigation is route-specific. `usageGuide.resultScope=invocation` and
`results` describe the actual outer reply. `stepResults` describes a named action
or registered leaf when that differs from its invocation wrapper.
`retention.resultRoot=named-step` and all retention guarantees derive from the
canonical named-step model schema. A ready-batch summary is not a named action
result; an invoke_tool execution envelope is not its leaf output. Native direct
owners reuse their existing projection. Derive both routes from authoritative
wrapper constructors and registered schemas, without field-name substitutions.
Before dispatch, pure authored output/delivery/retain selection errors return
`TOOL_INPUT_INVALID` with not-started settlement. Missing dependencies, saved values, unsupported
owner schemas, omitted admission issues and post-execution delivery failures do
not gain that recovery. Corrected input must execute only after a new valid
admission; no rejected call writes or automatically replays work.
Failure-specific recovery projection applies only to failure receipts. Successful
selected ready-batch values have already passed owner projection; dynamic rows
are not reinterpreted as statically guaranteed named-step bindings at egress.

Recorder-armed evaluation stops on typed App/native execution failures, including
partial/unknown settlement, and externally confirmed missing or incorrect App data
that prevents execution. Preserve the first concrete failure across native calls
and nested host operations before same-thread unlimited reporting. Normal visual correction, incomplete artwork and arbitrary nested user data do not
stop drawing. Validated not-started `TOOL_INPUT_INVALID` failures may continue. Unknown
writes, actual tool contract failures and missing required App data remain stopping
errors; ordinary requests retain normal recovery.

Selected preparation examples are validated against the selected schema first.
After the existing selected-optional-input priority, rank valid owner-authored
examples by distinct requested node-kind coverage. Compute coverage once per
example, using only the owner-declared selection. Widening a face/grid scope to
permit vector siblings therefore preserves composition coverage; vector-only and
unscoped discovery retain their existing examples. No inferred style, new material
behavior or mandatory workflow is introduced. Example selection is guidance, not
proof of visual acceptance.

Native inspection uses one App-owned maxEdge for schema region bounds, output
image bounds, capture execution and failure recovery. Selected capture usage
preserves the view contract: detail without region captures the entire target at
native resolution only if both dimensions fit the 1024-pixel bound. Larger targets
need a smaller child or an explicit target-local region. Overview fits the whole
target into a preview; detail does not silently crop or downscale. Existing partial
capture receipts and valid-image retention remain unchanged.

Strict evaluation diagnostics inspect only the known actionResults/result receipt
structure for a concrete child failure before using an aggregate partial message.
This preserves the native capture constraint in the same-thread report without
claiming that a captured image was displayed to the AI. Parent call identity,
bounded message size, first-stop latching and normal-request recovery remain.

### Correctable input and failure delivery

`execute_design` revision 6 preserves a `failure` field when status-only or
selected-field delivery cannot complete. It contains the existing projected owner
receipt or sequence execution/recovery, using that invocation's failure schemas.
Draft references keep their request lifetime; they are not named conversation
snapshots. Successful delivery remains compact. Missing selected success fields
do not replace the actual failure or require the model to anticipate its shape.

Complete region target reads enforce expectedCount at the host after reading.
Empty or wrong-count matches return `TOOL_INPUT_INVALID` with not-started settlement,
without dispatching mutations. Incomplete, unavailable or unknown reads remain
blocking failures. Literal selectors stay literal; no fuzzy target substitution.

Strict evaluation uses the canonical input failure reason with known safe
settlement, including multipart successes followed by a rejected input and the
inline root's aggregate receipt. It preserves the failed receipt for the same AI
to repair; it neither retries automatically nor replays successful parts.
Independent result-delivery errors, unknown settlement, unavailable App data and
abnormal interruption still stop. Ordinary visual corrections remain allowed.

Canonical input-schema rejection and a control-plane-only operation placed in a sequence
return `TOOL_INPUT_INVALID` before dispatch. The control remains native; its
receipt identifies the registered direct route without automatically invoking it.
The host preserves the typed owner recovery through admission wrappers. Missing
or ambiguous capabilities, unavailable App context and errors with acknowledged
prior execution do not receive this safe-input classification.

Correlated native dynamicToolCall completion summarizes the existing App reply;
it is not a second execution outcome. Evaluation and protocol admission reuse
the registered binding, issued call identity and terminal status check. Actual
App receipts and delivery still own blocking failures; unmatched or invalid native
events retain their existing failure handling. No result cache or automatic retry
is introduced.

Discovery identity recovery preserves `partial`/`failed` coverage and completed read
settlement. `IDENTITY_UNRESOLVED` permits selecting
current exact identities while retaining delivered siblings. Known unavailable
contracts retain `DEFINITION_UNAVAILABLE`; completed transport does not make them
usable. Content pages and retained refresh preserve the same typed recovery.

Selected execute_design failures retain complete canonical prefix/suffix results
until invocation validation and resource handoff finish. Model delivery uses the
matching App owner/revision schema to omit internal fields without requiring them
in public recovery. Completed IDs, saved names and exact repair remain available;
Runtime-normalized schemas are not a substitute for App model-delivery schemas.

## Execution recovery and evaluation

Rejected authored inputs return `TOOL_INPUT_INVALID` and actual settlement
before affected writes. The AI may correct the input and continue in the same
work turn. Completed prefixes remain acknowledged; recovery never replays them.
Real tool failures, unavailable required data, unknown settlement, failed media
or persistence delivery remain visible to the recorder. Visual design corrections
and the absence of a formal judgment are not execution failures.

### Shared contract delivery and review handoffs

Native declarations use the same lossless schema compactor as selected usage,
after native union normalization. Shared local definitions reduce repeated input
structure without changing owner admission, exclusive alternatives or reference
meaning. Provider registration bytes and App usage reply bytes are separate
measurements; neither establishes model token consumption.

Selected canvas-action usage supplies operationParameters for operation.arguments,
its executable example when the owner has one, result roots, retention and recovery.
Generated target-binding examples preserve registered field/path pairs and all
other required arguments; they reuse the same validated examples as purpose menus.
Its hostContract selector references the already available execute_design contract;
it does not repeat the host input envelope or full host instructions. Native and
registered tools retain their own invocation parameters. Exact full definitions
remain available. Search candidates carry their owner execution route even on partial matches.
Exact reads return recipeDependency only when includeRecipeDependency is true and a canonical composable wrapper exists. Only a canonical same-owner wrapper already represented
by an admitted action route is suppressed; foreign same-name tools remain distinct.

The AI chooses the views and canonical data needed for its decision and final
verification. Captures return actual images and identities; data reads return
selected canonical values. Neither requires registering criteria or posting a
verdict. Explicit mechanical checks remain available and composable. Their
results do not certify appearance or create global completion obligations.

### Compiled preparation findings

`prepare_design` revision 4 reports blocking compiled findings as
`available=false`, `applicable=false`, `settlement=not-started` and
`TOOL_INPUT_INVALID`. The retained artifact and findings remain inspectable;
no canvas apply has run. The combined workflow preserves that failure contract,
including acknowledged earlier parts. Corrected source must pass ordinary admission.
This changes neither geometry checks nor artifact ownership or strict evaluation.
An unavailable handle, execution uncertainty or independent delivery failure remains
blocking; successful compilation alone never authorizes applying failed findings.

### Target admission recovery

Pure registered target field/path/conflict and action-input validation preserve
`TOOL_INPUT_INVALID` and `not-started` through both direct batch
admission and scheduled host planning. `field` names one identity argument;
`path` locates its nested slot. Dotted field aliases are not accepted. These
rejections precede target reads and canvas writes. Missing owners, artifact
handles/readers, incomplete target data and uncertain execution are not classified
as correctable input. Existing target cardinality, identity and canonical mutation
checks remain authoritative; the runner stop policy is unchanged.

### Multiple canonical observations

Use `execute_design` to combine known data reads and captures. Each result keeps
its own scope, identity and completeness. Bind known next consumers in the same
call; retain portable inputs or outputs for later stages. The AI interprets the
observations without a second approval registration or source reread on completion.

### Host request operations

Grouping usage exposes `/actionResults/0/result/value/groupId` under
`usageGuide.stepResults.structures`, with its canonical document-ID schema and
conditional presence. Bind this selector to a following context query in the same
host submission; optional sources are checked against the actual step result.
Context ID inputs use the same document-reference contract as mutation outputs.
Select only required geometry fields and the group ID for model decisions.
`inspection: "defer"` on the host suppresses automatic capture; explicit capture
steps still run. Select both capture steps in `delivery.fields` when both images
are needed. A preparation's own defer does not suppress another action's capture.

Routed host action discovery uses the registered wrapper input and output schemas
for short and qualified identities, usage, full definitions and field selection.
The usage parameters are the complete `operations[].arguments` shape. Owner
examples are wrapped at registration and executed unchanged by the host. There is
no second `argumentField` transformation for host-operation callers; native-only
routes retain their own explicitly declared invocation envelope.

Discovery execution.kind=host-operation supplies execute_design and the exact
qualified operation name. Pass usageGuide.parameters as that operation's ordinary
arguments. Native direct invocation remains supported. Request-only composition
is admitted only for the current host sequence, never a reusable saved recipe.
Reference import, explicit reference selection and drawing capture preserve their
existing owner validation and result/media contracts through this route.

Creation workflows return acknowledged `createdTargets` to the Host as an ordered
array of {compositionId,keyToId} records. The App conversation saves that array.
The default provider value contains createdElementCount, compositionIds and
createdTargetsName. Bind /createdTargets/0/keyToId/panel in the same submission
or bind /0/keyToId/panel under the saved name in a later submission. To inspect
an ID, use read_design_resources.savedFields. Explicit delivery may select the
whole array. If saving cannot be acknowledged, keep the full receipt available.
These IDs identify created elements; subsequent operations validate current state.

A named selector may consume a retain alias declared in the same submission.
Authored-input aliases resolve the producer's declared ordinary input; result
aliases compile to existing step dependencies. No preliminary saved-value read
or model round trip is required. Only successful selected values are committed
to conversation storage. Missing/cyclic inputs reject before effects.

App request metadata includes conversationResults with name, type and bounded
JSON Pointer/type navigation alongside conversationResultNames. Metadata is
derived on save and contains no stored values. Read or bind exact saved fields
through execute_design; document/conversation isolation is unchanged.

Request sequences may bind a declared optional output field or array item to a
later operation. Admission proves the value type; execution requires the path to
exist and validates the actual input before invoking the dependent operation.
Empty or missing results stop that successor without replaying earlier work.
Unknown paths, incompatible types and impossible array indices still reject.
Saved recipes retain the stronger guaranteed-presence admission contract.
Action wrapper step results retain their declared actionResults/0/result envelope.
Generated pattern names are patternName - oneBasedInstanceIndex - memberName;
exact/prefix matching uses that full name, while suffix matches an authored member
name. A candidate list never implies visual approval of every candidate.

Purpose search normalizes ordinary English query connectors after exact identity
resolution. It does not modify catalog metadata, discard negative terms or turn a
connector-only query into an empty query. The strict evaluator distinguishes correctable authored inputs from actual owner,
execution and delivery failures. It has no review-rebinding exception.

### Host result selection

`execute_design` revision 12 exposes one explicit result selection, `delivery`,
independent of `retain`. Select an earlier operation through `delivery.fields`
when its values or images are needed. Omitted delivery returns the final public
result and its images; retain only adds save receipts and never changes that
default. Staged execution and direct drawing follow the same rule. Explicit
status suppresses work values/images; explicit fields deliver only their selections.
Anonymous ready batches preserve their ordinary batch receipt. When direct
drawing delegates retain/delivery options to the host, selectors still address
the drawing owner result; omitted delivery exposes that result at
`execution.value` in the host receipt, with separate save metadata.
Public `output` and `response` reject before execution. Runtime recipe output
and private operation receipt formatting remain internal contracts.

Reference import revision 3 returns `{references, actionResults, available,
status, settlement, sourceCode}` for either input form. Select `/references` for
metadata or the whole result/`/actionResults` for native images. Acquisition is
cached independently; explicit redisplay needs no `refresh` argument. Attachment
indexes and media are request-owned and cannot be saved as portable context.
`tool_completed.imageCount` measures prepared content; `provider_transport_event` with method `tool-result-submitted`
records submission to native transport, not model perception or acknowledgement.

Reference selection optionally stores existing attachment indexes and authored
`references: [{referenceId, purpose?, region?, limitations?}]`. It returns those
indexes and notes. Explicit pixel crops require valid decoded bounds. No signed
reference-use receipt or suitability approval is issued. Image consumers receive
the source identity/crop directly. Attachment indexes remain request-owned;
authored notes are portable but never make old image access or geometry current.

Purpose discovery ranks the number of matched purpose/input terms before weighted metadata relevance. Only a unique, complete top match can deliver selected usage automatically.
A full term match in incidental output text does not outrank a stronger purpose
match solely by matching every word. Match explanations retain missing terms.
Candidate menus provide operation/type/optional-input choices and exact usage
routes without repeating the full representation-selection prose for each owner.
Exact navigation and selected executable contracts preserve that guidance,
canonical parameter constraints and explicit material-revision preconditions.
Requested scopes remain complete; smaller scopes are a caller choice, not silent
server omission. Existing field navigation and bounded pagination remain valid.

### Provider-visible host handoffs

`execute_design` revision 11 publishes one valid primary example in the native
provider schema. Selected usage chooses the same owner example. The example
retains authored input and uses its alias in another operation of that submission.
All host step forms expose the canonical target schema, including admitted region
bounds and filters, rather than an unconstrained target object.

Outer `inspection` defaults to `immediate` for automatic capture of ready canvas
operations with an available settled target. `defer` suppresses that automatic
capture; explicit `inspect_drawing` still executes. Registered operations retain
their own inspection arguments, and `delivery` only controls returned fields/images.
Deletion selected usage exposes `/actionResults/0/result/value/count` and
`/actionResults/0/result/status`. Select these for a narrow deletion receipt instead
of all `actionResults`. A named or dependent target-bound operation retains its registered action
execution and model result contracts. Its wrapper admits ordinary canonical
arguments or a target-bearing envelope, resolves targets through the existing
resolver at dispatch, then validates complete arguments before any mutation.
Artifact scalar fan-out retains ordered receipts of the same action; region
selection preserves its all/one cardinality rules. Step-time selection after
writes can bind groupId directly into later captures. Anonymous independent
operations retain batching. Missing or failed results never supply a successor. Model delivery is observed separately from
Runtime execution bindings; neither selected fields nor existing mutations are
replayed to produce a reply.

### Canonical property input recovery

core.updateElementProperties accepts registered component properties and aliases. Element metadata name/visible/lock uses core.updateElementData. The canonical owner rejects unsupported property keys before apply. The App action adapter forwards the owner diagnostic through Runtime; TOOL_INPUT_INVALID preserves the canonical AI_ACTION_INPUT_INVALID cause, inputIssue, confirmed not-started settlement and fresh context. Generic rollback, recoverable flags and prose are insufficient. Successful-prefix IDs and receipts reach the provider; the agent may correct only unfinished work. Strict evaluation defers terminal tool interruption until the active host result is delivered, but rejects new calls while stopping; deadlines remain immediate.

### Executable tool schema support

AI tool declarations use the App validator's explicit supported schema vocabulary.
Registration rejects unsupported or malformed constraints before publication; input
and output use the same rules, including dependent required fields. Selected result
schemas are self-contained and preserve reachable references and runtime lifetimes.
Native discovery and registered invocation validate the same selected owner result
contracts. Common boundary failures require matching outer/inner unknown or
not-started settlement and cannot claim successful execution. Acknowledged prefixes
retain owner validation, and successful work with unsaved storage stays valid.
Instrumented native replies revalidate the host envelope, not the pre-acknowledgement
owner payload. Empty batch capabilities reject operation names with a valid false
schema without disabling other native tools. See
[AI execution flow](specs/ai-execution-flow.md#tool-schema-support-boundary).

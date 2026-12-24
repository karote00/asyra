# Framework API Surfaces

This file is the fast API map for framework-level implementation requests.

## Core Facade (`@asyra/core`)

Core has no commit-triggered snapshot persistence ownership. It retains
canonical load migration/validation/apply and explicit detached document
serialization; transaction commit calls neither serialization nor provider
save.

Authority:
`../apps/asyra-design/specs/socket-authoritative-document-session.md`.

Primary import:

- `import core from '@asyra/core'`
- Use `core.defineFeature`, `core.getFeature` and `core.unregisterFeature`.
- Import `keyMap` from `@asyra/input-system`.

Core API tier types (explicit ownership contract):

- `CoreBasicAPIs`: always-concrete lifecycle/persistence facade methods on `core` (no registration prerequisite)
- `CoreExtensionAPIs`: registration/bridge APIs exposed by `core` for framework extension
- `CoreConcreteAPIs`: `CoreBasicAPIs + CoreExtensionAPIs`
- `CorePresetInstallAPIs`: strict subset required by `applyPreset(...)` (no optional `core?.api` checks)
- `CorePresetDependencies`: concrete dependency object returned by `core.getPresetDependencies()`

Identity reservation:

- `core.allocateIds(types: readonly string[]): readonly string[]` delegates to
  the existing `idCounter` owner. Registered types receive one frozen ordered ID
  each; use `el` for general element identities. Empty input is valid. Unknown
  types, ambiguous prefixes and exhausted counters reject the entire allocation
  without advancing any counter. Namespace and loaded counter positions remain
  authoritative. This reserves identities, not document objects: no document
  publication, Undo entry or geometry is created. Keep issued IDs; retries reserve
  new values. Never infer persistent IDs from draft keys or reset a live counter.

Lifecycle and integration:

- `suspendElementPresentation(elementId)`: temporary render-only suppression,
  returning an idempotent release function or null for an unavailable target.
  Canonical data, geometry, visibility and history remain unchanged.
- `measureText(layout)`: capability-checked native text metrics for a detached
  draft, with optional wrapping width; returns width, height and wrapped lines
  without a scene flush or canonical object.
- `measureElementContentBounds(elementIds)`: actual local rendered content bounds
  for 1..200 unique current IDs; one projection flush then one query per present
  object. Missing targets return null bounds. Requires the optional renderer
  `local-content-bounds` capability. This is read-only content evidence, not
  canonical layout geometry or a screenshot; results are detached.

- `isStartupOpen(): boolean` reports whether startup configuration is still available.
- `isCompositionOpen(): boolean` reports whether ordinary registrations are admitted.
  Individual owners still enforce duplicate, relation and active-use checks.
- `setRenderer(renderer: IRenderer): void` requires an unstarted Core.
- `resizeRenderer(width: number, height: number): void`
  - validates finite positive CSS dimensions and forwards to the active
    `IRenderer`; does not change canonical data, camera policy, or composition
  - invalid dimensions throw `RangeError` before forwarding; renderer lifecycle
    and execution errors remain errors from the active renderer
- `setLoadSource(source: DocumentLoadSource): void`
  - `DocumentLoadSource.load(): Promise<unknown | null>` returns raw input; a
    resolved `null` or `undefined` means no persisted document
- `setPersistence(provider: IPersistenceProvider): void` is a deprecated
  load-only compatibility surface; Core uses only `provider.load()` and never
  calls `save()` or `clear()`. It warns once at runtime, remains available
  through the `0.2.x` migration window, and is planned for removal in the next
  major release.
- `definePropertyComponent(definition: PropertyComponentDefinition): PropertyComponentConstructor`
- `PropertyComponentDefinition` supports:
  - constructor mode: `{ type, constructor, options? }`
  - config mode: `{ type, defaults?, persistKeys?, valueKeys?, unitKeys?, allowDynamicKeys?, dynamicReservedKeys?, children?, options? }`
  - config defaults:
    - `persistKeys` defaults to `defaults` keys (plus `children.key` when provided)
    - `unitKeys` defaults to `persistKeys` keys ending with `Unit`
    - `valueKeys` defaults to `persistKeys - unitKeys`
  - design contract: property components should remain data-focused; app-level business behavior (auto-layout, unit-conversion workflows) belongs in app APIs/features.
- `unregisterPropertyComponent(type: string): boolean`
- `unregisterPropertyRegistration(type: string, scope?: 'all' | 'schema' | 'runtime'): PropertyRegistrationUnregisterResult`
  - removes the property schema and runtime constructor as one registration only
    when no live or replay-retained property instance still uses the type
  - returns `{ ok: false, code: 'PROPERTY_REGISTRATION_NOT_FOUND', ... }` for a
    missing type and throws `PropertyRegistrationError` with
    `PROPERTY_TYPE_IN_USE` before changing either registry when cleanup is unsafe
- `unregisterPropertyType(type: string): UnregisterRegistrationSuccess`
  - graph-aware full-capability removal; detaches structural dependents,
    recursively unregisters declared hard dependents, and cleans schema/runtime
    resources
- `getPropertyTypeDefinition<TFields>(type): Readonly<PropertyTypeDefinition<TFields>> | undefined`
  - returns a deeply detached, complete, normalized config-mode definition
    during open composition; a missing type returns `undefined`
- `redefinePropertyType<TFields>(type, updater): Readonly<PropertyTypeDefinition<TFields>>`
  - runs the updater synchronously with the complete detached definition,
    requires unchanged type identity, and returns the detached committed result
  - atomically rebuilds schema, runtime constructor/config, defaults,
    persistence keys, value projection, and unit projection through Props
    Manager, then transfers only graph owner metadata to the app
  - rejects constructor mode, active/replay-retained instances, pending cleanup,
    closed composition, schema/runtime drift, and invalid definitions without
    changing the prior definition, owner, or relations
  - startup and live changes reject stale fixed aliases and property-child keys.
    Explicitly allowed dynamic aliases retain their dynamic-key policy
  - this is not a general registry replace path and does not rewrite relations,
    render strategies, UI properties, commands, or migrations
  - authority: `plans/completed/property-type-redefinition-plan.md`
- component relation APIs:
  - `defineComponent(definition: ComponentDefinition): void`
  - `unregisterComponent(type, options?): boolean | UnregisterComponentResult`
  - `defineComponentPropertyRelation(componentType, property): RelationOperationSuccess`
  - `removeComponentPropertyRelation(componentType, propertyName): RelationOperationSuccess`
  - `getComponentPropertyRelations(componentType): readonly ComponentPropertyRelationMetadata[]`
- property-child relation APIs:
  - `definePropertyChildRelation(parentType, relation): RelationOperationSuccess`
  - `removePropertyChildRelation(parentType, key): RelationOperationSuccess`
  - `getPropertyChildRelations(parentType): readonly PropertyChildRelationMetadata[]`
- opaque registration lifecycle:
  - `registerRenderStrategy(type, strategy, registration?): void`
  - `unregisterRenderStrategy(type): boolean`
  - `unregisterUIProperty(key): boolean`
  - an inline component `renderStrategy` receives its own render-strategy node
    and an `unregister-source` ownership relation to that component; a strategy
    registered separately remains independent
- graph metadata queries:
  - `getRegistration({ kind, key })`
  - `getRegistrations()`
  - `getRegistrationRelations()`
  - package definitions may declare optional `registration.owner` and
    `registration.relations`; ordinary app definitions may omit both and use
    `{ packageName: 'app', name: registrationKey }`
- Relation changes and `unregisterPropertyType` are available before startup
  and after successful initialization. Startup, failed startup and retirement
  block registration changes. Use `isStartupOpen()` for startup configuration.
- relation definition rejects pending source or target cleanup before mutating
  a package runtime owner. Relation removal rejects a pending source but remains
  available to detach from a pending target for deterministic cleanup retry.
- `defineFeature(name, keyConfig, definition): { api: FeatureAPI; dispose: () => boolean }`
- `getFeature(name: string): FeatureAPI`
- `getFeatureInteraction(name: string): FeatureInteraction | undefined` reads
  the current priority and exclusivity of one input-bound Feature.
- `updateFeatureInteraction(name: string, patch: Partial<FeatureInteraction>): FeatureInteraction`
  updates those fields together for subsequent dispatches and session starts.
  Import `FeatureInteraction` from `@asyra/feature-system`.
- `setFeatureInteractionEnabled(name: string, enabled: boolean): void` delegates
  to the receiving Feature Registry's interaction gate. Disabling a Feature
  prevents new participation and preserves the callbacks of an admitted
  session. Programmatic task cancellation remains explicit.
- `subscribeToRegistrationChanges(listener: () => void): () => void` coalesces
  graph updates into a microtask. Read current metadata through `getRegistrations()`
  and `getRegistrationRelations()`. Unsubscribe to stop notifications.
- `unregisterFeature(name: string): boolean`
  - graph removal rejects an active Feature with `REGISTRATION_IN_USE` and
    otherwise removes its pending execution/session handlers plus owned input or
    reactive-event subscriptions
- `registerSaveHook(hook: SaveHook): void`
- `registerLoadHook(hook: LoadHook): void`
  - `LoadHook = (data: unknown) => VersionedLoadDocument`; app code narrows raw
    input and returns an object with a string `version`
  - hooks are instance-local and run synchronously in registration order
  - Core snapshots the registration chain at load start; hooks registered while
    it runs become eligible on the next load
  - the first hook receives the unnormalized raw document; later hooks receive
    only the previous successful result
  - each result must be a non-array `VersionedLoadDocument`; package fields
    remain subject to later package-owner validation
  - Promise results throw `LoadHookExecutionError` with
    `ASYNC_UNSUPPORTED` while Core contains an eventual rejection; other invalid
    results use `INVALID_RESULT`
  - app migration composition validates one connected linear migration chain
    and exposes it as one conditional dispatcher hook; the dispatcher follows
    the current version until no matching version remains, then passes that
    document through
  - one app helper module installs at most one non-empty dispatcher per Core
    instance; its app-owned installation guard remains isolated across Core
    instances and empty batches do not claim the slot
  - Core does not infer app version history, enforce an app target version, or
    invoke every registered transform as a fixed queue
- `registerLoadDiagnosticsHook(hook: LoadDiagnosticsHook): () => void` (returns disposer/unsubscribe)
  - runs only after successful canonical apply and only when diagnostics exist
  - every hook receives its own detached diagnostics and detached post-apply
    load evidence assembled from the normalized version, validated package
    apply inputs, and applied managed-system serialization; it is not a
    canonical state artifact or state owner
  - Core assembles evidence only when diagnostics and an observer exist;
    assembly failure skips emission without changing successful load outcome
  - mutation, disposal, or throw from one hook cannot change canonical state,
    the successful load outcome, or later hooks in the current emission
- `start(container: HTMLElement, renderOptions: RenderOptions): Promise<void>`
- `load(data: unknown): void`
  - treats every non-nullish input as raw document evidence for the app hook
    chain; direct `null` or `undefined` is the no-document bypass
  - runs the same synchronous hook/validation/apply path as provider-backed load
  - obtains Props Manager, Scene Tree, and System Context validation/fallback
    results before updating `core.version` or applying any package state
  - returns each complete owner-issued, instance-bound, one-shot artifact to its
    package apply facade; apply never accepts plain data or reruns validators
  - a thrown migration hook or package validator applies no canonical prefix
- `save(): Promise<CoreRawData>`
- `CoreRawData.systemContext?: Record<string, unknown>` (optional managed-property snapshot)

Feature/runtime wiring:

- `core.start(...)` supplies the Core instance's Input System, System Context
  and Render to its Feature System after loading data and before readiness.
- `getSessionManager()` resolves the owning Feature System.
- `invokeFeatureTask<Input, Result>(featureName: string, input: Input, options?: InvokeFeatureTaskOptions): Promise<Result>`
- `cancelFeatureTask(featureName: string, reason?: unknown): boolean`
- `setupInputSystem(watchedElement?: HTMLElement, keyboardTarget?: HTMLElement): void`
- `registerEvent(event: string | EventDefinition<TPayload, TOptions>): EventRegistration<TPayload, TOptions>` (register custom event channels in `@asyra/reactive-events` and get publish/subscribe handles)
- `unregisterEvent(event: string | EventDefinition): boolean`
- `defineSelection(type: string, selection: Selection): void` (primary declaration API for selection channel registration)
- `registerSelection(type: string, selection: Selection): void` (compatibility alias of `defineSelection`)
- `unregisterSelection(type: string): boolean` (disposes and removes the owned selection runtime)
- `getSelection(type: string): Selection | undefined`

Render bridge:

- `registerRenderLayer(registration: RenderLayerRegistration, options?: RegisterRenderLayerOptions): void`
- `unregisterRenderLayer(name: string): boolean`
- `setRenderLayerOrder(name: string, zIndex: number): void` changes the finite
  stacking order of a registered visual layer on the receiving Render instance.
- `createRenderGradientFillStyle(options: CreateRenderGradientFillOptions): RenderFillStyle`
- `registerRenderInteractionTargets(targets: RenderInteractionTarget | RenderInteractionTarget[], options?: { override?: boolean }): void`
- `updateRenderInteractionTarget(targetId: string, patch: Partial<RenderInteractionTarget> | ((current: RenderInteractionTarget) => Partial<RenderInteractionTarget>)): void`
- `unregisterRenderInteractionTarget(targetId: string): boolean`
- `clearRenderInteractionTargets(): void`
- `registerRenderInteractionHandler(targetId: string | RegExp, registration: RenderInteractionHandlerRegistration): void`
- `unregisterRenderInteractionHandler(targetId: string, eventType?: RenderInteractionEventType): void`
- `registerDataChannelObserver(registration: DataChannelObserverRegistration): void`
  - registration has exactly one delivery shape:
    `{ name; channel; onChange(change) }` or
    `{ name; channel; onBatch(readonlyChanges) }`
  - `onBatch` receives each injected Factory batch once and in original order;
    Core does not expand that route into single-change callbacks
- `unregisterDataChannelObserver(name: string): boolean`
- `registerSharedDataChannel(name, channel): void`
- `unregisterSharedDataChannel(name): boolean`
- `hasSharedDataChannel(name): boolean`
- `createLocalSharedDataChannel(): LocalSharedDataChannel`
  - these methods and data-channel observers route through the Factory injected
    into that Core instance; standalone observer helpers share the default
    Core's explicitly injected registry while custom Core registries remain
    isolated
  - local channels are delivery-only and retain no collaboration history;
    explicit `@asyra/collaboration` composition may transport their completed
    publications
- `renderIsReady(): void`

Compatibility render names remain available through the `0.2.x` migration
window and are planned for removal in the next major release:

- `PixiJSRenderer` warns once and is replaced by `RenderAdapter`.
- `RenderStrategyGraphic` is replaced by `RenderGraphics`.
- `RenderStrategy` is replaced by `EngineNeutralRenderStrategy`.

See [`RELEASE_SUPPORT.md`](RELEASE_SUPPORT.md) for the complete supported
environment and migration table.

Scene/model bridge:

- `sceneTreeInit(): void`
- `sceneTreeLoadData(data: SceneTreeRawData): void`
- `sceneTreeSaveData(): SceneTreeRawData`
- `createElement(data: CreateElementData, parent?: GroupInstanceTypes, index?: number, options?: EVENT_OPTIONS): string`
- `createElementInParent(data: CreateElementData, parentId: string, index?: number, options?: EVENT_OPTIONS): string`
- `createElementsInParent(data: readonly CreateElementData[], parentId: string, index?: number, options?: EVENT_OPTIONS): readonly string[]`
  - this is the only plural ordinary creation API; scalar creation is its
    batch-of-one convenience
  - Core obtains the complete prepared Props property-graph batch and prepared
    Scene insertion before it asks either owner to apply, then returns only an
    isolated frozen ordered-ID result; an empty input is inert
  - Core normalizes ordinary inputs directly to ordered descriptors without an
    unused envelope or second projection; preserve default/override ordering,
    supplied/generated IDs and caller-input isolation before Scene Tree admission
  - Scene Tree owns that result; ordinary Core request/facade and App adapters
    forward it without copying. The result remains separate from mutable input
    and membership, and later batches/history/reload cannot modify old lists
- `createElementsInParentFromCanonicalData(elements: readonly ElementRawData[], properties: readonly PropertyComponentRawData[], parentId: string, index?: number, options?: EVENT_OPTIONS): readonly string[]`
  - Scene validates the detached canonical elements and issues the exact
    element-slot-to-property relations; Core passes those relations unchanged
    to the prepared Props exact property-graph batch before either owner
    applies
- `applyCanonicalChanges(changes: readonly CanonicalChange[]): void`
  - coordinates one already validated ordered canonical request through the
    existing origin-neutral Props and Scene Tree facades
  - `CanonicalChange` is a closed union of `property-components`,
    `element-data`, `hierarchy-moves`, `subtree-removal`, `subtree-restore`,
    `element-creation`, and `element-removal`
  - one `property-components` change may carry ordered structural record
    mutations together with value updates; Core prepares and applies them as
    one Props-owned mutation batch
  - `subtree-restore` first asks Scene Tree to preflight hierarchy and relation
    evidence with the referenced properties in `pending-restore` state, then
    preflights and restores Props before Scene Tree applies and revalidates the
    ordinary active-property contract
  - the caller owns the one enclosing Factory transaction; Core does not parse
    `SharedPublication`, start another transaction, or accept transport,
    local/remote, suppression, publication, receipt, profiling, or
    compatibility options
  - owner rejection throws through the caller-owned transaction; no partial
    observer evidence is released before Factory owner commit
- `getElementComputedData(elementId: string, fields?: readonly string[]): Record<string, unknown> | undefined`
  - omitted `fields` preserves the detached whole projection; explicit fields
    clone only requested own enumerable values, avoiding omitted geometry payloads
  - forward explicit selection to the existing computed snapshot owner before
    materialization; selected reads neither enumerate all projection keys nor
    create a complete shallow projection before filtering. Core validates first
    and detaches the owner result; no additional cache or query is introduced
  - `ComputedFieldSelectionLimits` from `@asyra/core/contracts` exposes these
    unchanged limits for input-schema consumers; the Core owner still validates them
  - accepts at most 64 nonempty flat names of at most 128 characters; duplicate
    names are read once and invalid selections fail before reading the owner
  - missing elements return `undefined`; empty selection for an existing element
    returns `{}`; subsequent calls read fresh projection state without a cache
  - reads the current local projection only; the returned data is not canonical
    property, history, collaboration, or persistence evidence
- `getCanonicalElementCount(): number`
  - returns the exact canonical element-registry size excluding workspace roots
    in O(1), without saving or cloning the document or element records
- `moveElements(request: MoveHierarchyRequest, options?: EVENT_OPTIONS): MoveHierarchyResult`
- `removeSubtree(elementId: string, options?: EVENT_OPTIONS): RemoveSubtreeResult`
- `removeElementsFromCanonicalData(removals: readonly CanonicalElementRemoval[], options?: EVENT_OPTIONS): readonly string[]`
  - this is the origin-neutral exact flat-removal API; Core obtains the
    prepared Scene removal and any prepared Props orphan-graph batch before
    applying Scene then Props in the caller-owned transaction
- `updateLocalComputedData(updates: readonly LocalComputedDataUpdate[], options?: EVENT_OPTIONS): void`
- `patchLocalComputedData(updates: readonly LocalComputedDataPatchUpdate[], options?: EVENT_OPTIONS): void`
- `projectLocalComputedDataFromPropertyIds(propertyIds: readonly string[], options?: EVENT_OPTIONS): void`
- `projectLocalComputedDataForElements(elementIds: readonly string[], options?: EVENT_OPTIONS): void`
  - the element facade resolves canonical root property IDs and forwards the same options
  - these are mission-specific Core facades over the matching Scene Tree
    batch APIs; a one-element request uses the same batch-of-one shape and an
    empty batch is inert
  - property-ID projection reads current canonical Props values through the
    Scene-owned property-relation index; it is used when a local-only preview
    must be replaced with the current canonical projection
  - optional `EVENT_OPTIONS` travel with local computed callbacks and events.
    None of these APIs mutates a property component,
    enters a Factory transaction, or creates history, shared-channel,
    Collaboration/CRDT, or persistence evidence
  - successful semantic changes are delivered as ordinary local
    `UPDATE_COMPUTED_DATA` or `UPDATE_COMPUTED_DATA_PATCH` event batches
- `getAllElementsBounds(): Bounds | null`
- `isContainerType(type: string): boolean`
- `selectByChannel(channel: string, ids: string[], options?: EVENT_OPTIONS): void`
- `selectElements(elementIds: string[], options?: EVENT_OPTIONS): void`
- `selectVectorPoints(pointIds: string[], options?: EVENT_OPTIONS): void`
- `selectVectorSegments(segmentIds: string[], options?: EVENT_OPTIONS): void`
  - wrapper contract: channel must be resolvable from registered selection metadata (`action`/`eventName`); no built-in fallback channel defaults

`EVENT_OPTIONS` supports `undoable`, `rollbackable`, `shared`, and
`sharedDelivery`; `SharedDeliveryMode` is the canonical
`'transaction-end' | 'immediate'` timing type used by both mutation options and
Factory delivery metadata. `undoable: false` skips ordinary history but remains
rollbackable by default. `rollbackable: false` explicitly opts out of failure
reversal, but does not opt an undoable event out of the inverse-contract
requirement; intentionally irreversible effects must also set
`undoable: false`. The Factory remote-apply wrapper is the exception: it forces
remote-origin changes to remain rollbackable and ignores a remote handler's
`rollbackable: false`. `sharedDelivery: 'immediate'` completes local
shared-channel delivery during an active transaction while retaining the
change in the current undo commit; the default is `'transaction-end'`. All
shared changes made by one synchronous immediate delivery action remain one
ordered source boundary. Default progressive delivery groups consecutive
source boundaries from the same transaction into publication windows of at
most 512 distinct work items, using delivery identity when ordered ids are
absent. `FactoryMutationDeliverySequence.batchPublications: false` preserves
per-source publication settlement for a dependent interaction without changing
local projection or undo granularity. Factory retains the action's actual
immediate and transaction-end delivery order in the same History entry so Undo
reverses and Redo restores that settlement policy. A committed local undo emits
ordered inverse publication windows and redo emits forward windows for channels
delivered by the original action. Remote-origin replay remains excluded.

`core.runTransaction(callback, options?)` uses the transaction owner of the
receiving Factory. For low-level event and transaction operations, declare
`@asyra/reactive-events` as a direct dependency. Its exports include

- `startTransaction(): void`
- `updateTransaction(eventName: string, payload: unknown, options?: EVENT_OPTIONS): void`
- `endTransaction(options?: EndTransactionOptions): void`
- `rollbackTransaction(failure?: TransactionFailure): void`
- `runTransaction(callback, options?: RunTransactionOptions)`; supports sync
  and async callbacks
- `subscribeToSynchronousEvent(type, subscriber)`; canonical state-owner replay
  acknowledgement only, not a replacement for ordinary event observation;
  return `false` to report a semantic no-op
- `acknowledgeTransactionReplayApplied()`; call after canonical mutation when a
  synchronous replay owner can still throw before returning
- `isTransactionReplayApplied()`; Factory-facing query for whether the active
  replay context has applied a semantic mutation
- `wasTransactionReplayApplied(error)`; Factory-facing replay failure metadata
  query that preserves the original thrown value
- transaction types: `TransactionOutcome`, `TransactionOrigin`,
  `TransactionFailureKind`, `TransactionFailure`, `EndTransactionOptions`,
  `RunTransactionOptions`, `TransactionStatus`, `TransactionStatusPayload`

Managed property bridges:

- `defineUIProperty<T>(key: string, config: PropertyRegistration<T>): void` (primary declaration API)
- `registerUIProperty<T>(key: string, config: PropertyRegistration<T>): void` (compatibility alias of `defineUIProperty`)
- `getUIProperty<T>(key: string): T | undefined`
- `setUIProperty<T>(key: string, value: T): void`
- `getUIPropertySubject<T>(key: string): BehaviorSubject<T> | undefined`
- `onUIPropertyChange<T>(key: string, callback: (value: T) => void): () => void`
- `syncComputedToProperty(elementIds: readonly string[], keys: readonly string[], options?: EVENT_OPTIONS): PropertyMutationReceipt`
  - reads the named live inputs for each selected element during target resolution
    and submits them through the same validation and write path as
    `updateElementProperties`. Supply unique active IDs and unique registered
    input keys. Empty selections or key lists produce an empty receipt.
- `updateElementProperties(updates: readonly ElementPropertyValuesUpdate[], options?: EVENT_OPTIONS): PropertyMutationReceipt`
  - replaces complete canonical property field values for one or many elements
    after one resolved Scene target set and one prepared Props mutation batch
- `patchElementProperties(patches: readonly ElementPropertyPatchUpdate[], options?: EVENT_OPTIONS): PropertyMutationReceipt`
  - applies typed ordered record set/remove deltas through the same prepared
    owner boundary. These plural APIs return immutable `{ acceptedIds, changed }`.
    IDs are accepted targets, not necessarily modified targets; changed is derived
    from canonical apply evidence, including bindings and retired property graphs.
    The same receipt applies to updatePropertyComponents, owner property intents
    (update/reset/detach/share) and updateSharedPropertySources, with property/source
    IDs for source operations and element IDs for owner operations. Empty input and
    accepted operations with no canonical evidence return changed=false.
- `defineSystemProperty<T>(key: string, defaultValue: T, options?: { runtime?: boolean; validate?: (value: unknown) => value is T }): BehaviorSubject<T>`
- `registerSystemProperty` is an alias of `defineSystemProperty`. Both throw
  when the injected System Context already owns the key.
- `getSystemProperty<T>(key: string): T | undefined`
- `setSystemProperty<T>(key: string, value: T): void`
  - after a successful managed-state update, requests one ordinary frame from
    the Core-bound Render instance; Render coalesces repeated requests
- `getSystemPropertyObservable<T>(key: string): BehaviorSubject<T> | undefined`

## Package Export Map

`@asyra/ai-agent-runtime` (optional runtime)

- composition: `createAiAgentRuntime(...)`, `AiAgentRuntime`,
  `CreateAiAgentRuntimeInput`, `AiRunRequest`, and `AiRuntimeOptions`
  - `failurePolicy` defaults to `rollback`; `preserve-progress` commits applied
    writes on ordinary failure while keeping cancellation rollback.
    Retained failures expose committed transaction status, completed redacted
    `actionResults`, and optional `failedAction`; they remain failed results.
- optional `CreateAiAgentRuntimeInput.batchRunner` accepts an `AiActionBatchRunner`
  for confirmed steps. The host must await each step once in order and return
  the original receipts. Runtime has no dependency on Preset.
- terminal output: `AiRuntimeResult`, `AiRuntimeExecutedResult`,
  `AiRuntimeCancelledResult`, `AiRuntimeFailedResult`, `AiRuntimeStage`, and
  `AiRuntimeFailureCode`
- registry/actions: `createAiActionRegistry()`, `AiActionRegistry`,
  `AiActionDefinition`, and `AiActionDescription`
  - every definition has one JSON-compatible backend-facing `inputSchema` and
    one app-owned `execute(args, { signal })`
- provider: `AiProvider`, `AiProviderInput`, `AiActionBatch`,
  `AiActionBatchAction`, `AiProviderError`, and
  `createGenericHttpAiProvider(...)`
  - `AiProvider.requestActionBatch(input, { signal })` is the only provider
    request and returns one server-prepared action batch identified by
    `batchId`
- action-batch resolution: the runtime instance exposes
  `resolveAiActionBatch(batch, { signal })` and returns
  `ResolvedAiActionBatch`; permission produces
  `PermissionReadyAiActionBatch`
  - Runtime checks only the small control envelope and registered action names
  - Runtime never traverses, validates, normalizes, clones, or freezes action
    arguments; permission and execution receive the exact server-prepared
    arguments identity
  - there is no top-level resolution helper, client model-preparation API,
    compatibility wrapper, or alternate payload mode
- evidence: `redactAiValue(...)`, `createAiRuntimeAudit(...)`, summary-only
  `AiActionBatchPreview`, execution-summary, audit, and redaction types;
  confirmation and terminal preview redact only bounded summaries and never
  retain complete action arguments or geometry
- importing the package is inert; apps explicitly compose the provider,
  context, actions, permission, confirmation, transaction, and owned resources
- the generic HTTP adapter uses an app-selected HTTPS or same-origin endpoint;
  it reads no API key or implicit browser credential source
- one runtime invocation completes its provider request before one accepted
  transaction; provider retry never repeats a transaction or executor

`@asyra/collaboration` (optional runtime)

- composition: `createCollaboration(...)`, `Collaboration`,
  `CreateCollaborationInput`, `CollaborationFactory`,
  `ProcessRemotePublication`, `CollaborationResourceOwnershipMap`,
  `CollaborationPublicationOutcome`, `DisposalError`;
  `ProcessRemotePublication` returns `void | Promise<void>`, and inbound FIFO
  advancement/outcome reporting wait for its settlement
- lifecycle: `start`, `disconnect`, `reconnect`, `whenIdle`, `dispose`
- provider contract: `Provider`, `ProviderIdentity`, `ProviderStatus`,
  `ProviderFailure`, `PROVIDER_FAILURE_CODES`,
  `isProviderFailureCode(...)`, `createProviderIdentitySnapshot(...)`,
  `MemoryHub`, and `MemoryProvider`
  - Provider exposes exactly one required ordered publication send path and one
    required exclusive async receive path
  - wire framing, grouping, encode/decode, queue capacity, and backpressure are
    concrete Provider internals; they do not add framework publication modes
- Awareness: `Awareness`, `AwarenessOptions`, validation/observation/state
  types, and collaboration `updateAwareness`, `leaveAwareness`,
  `expireAwareness`; `AwarenessStateInput` accepts app-selected JSON-safe
  fields and reserves `heartbeatAt` for runtime liveness
- publication outcomes: immutable local sent/skipped/send-failed and remote
  processed/process-failed observations
- importing this root entry creates no collaboration, provider, room,
  Awareness state, or network connection; Core and
  Preset do not re-export it

See `packages/collaboration.md` and
`../../examples/network-collaboration-transport.mjs`.

`@asyra/core`

- default `core` singleton, `Core` class
- Core-owned declarations and runtime errors, including `ComponentDefinition`,
  `PropertyComponentDefinition`, `CoreRuntimeClosedError` and `CoreRuntimeResetError`
- vector types including `VectorAnchorPoint` and `VectorPathStyle`
- `RegisterRenderLayerOptions` and `defineDataChannelObserver`
- Use instance methods for registration, lookup and removal. Import additional
  types and utilities directly from their owners. For example, use
  `@asyra/input-system` for `keyMap`, `@asyra/render` for `RenderLayerRegistration`
  and `@asyra/utils` for `RegistrationRef` and `RegistrationRelationError`.
- load validation types: `LoadValidationDiagnostic`, `LoadValidationScope`, `LoadDiagnosticsHook`
- load-hook failure contract: `LoadHookExecutionError`,
  `LoadHookExecutionErrorCode`, and `LOAD_HOOK_EXECUTION_ERROR_CODES`
- core API tier types:
  - `CoreBasicAPIs`
  - `CoreExtensionAPIs`
  - `CoreConcreteAPIs`
  - `CorePresetInstallAPIs`
  - `CorePresetDependencies`
- `getElementLifetimeToken(id)` returns an opaque per-instance key for local
  host state, or `undefined` when the element is absent.
- render lifecycle facade:
  - `setRenderEngineProvider(provider)`
  - `hasRenderEngineProvider()`
  - `setRenderer(renderer)` for advanced full-renderer replacement
  - `resizeRenderer(width, height)` for a validated engine-neutral surface size
  - `destroyRenderer()`
- managed-property lifecycle queries used by fixed preset installers:
  - `hasSystemProperty(key)`
  - `unregisterSystemProperty(key)`

`@asyra/core/canvas-pipeline-debugger` (optional DEV runtime surface)

- `createCanvasPipelineDebugger(core, options?)`
- options: `enabled` defaults to `false`, `traceCapacity` defaults to `256`,
  and `overlay` accepts `visible` plus `focusedElementIds`
- handle methods: `enable`, `disable`, `isEnabled`, `setOverlayVisible`,
  `setFocusedElementIds`, `getSnapshot`, `getTrace`, `clearTrace`, `dispose`
- `getSnapshot().fault` is `null` before failure and otherwise retains the latest
  observation, normalization, subscriber, or overlay projection failure message;
  re-enabling clears it
- exported trace/snapshot/focused projection types and stable disposed/duplicate
  session errors
- the root Core entry does not import or re-export this subpath

`@asyra/feature-system`

- `defineFeature(name, keyConfig, definition)`
- `getFeature(featureName)`
- `unregisterFeature(featureName)`
- `getFeatureRegistry()`
- `getSessionManager()`
- `setCorePackages(packages)`
- runtime classes: `FeatureRegistry`, `SessionManager`, `InteractionQueue`
- default interaction queue: `interactionQueue`
- identifiable handler error: `FeatureHandlerTimeoutError`
- public `SessionManager` start, update, end, and cancel operations are
  serialized with one-shot command execution by the default transaction
  owner's queue; all instances share one active session runtime, so a new
  registered session start finalizes the previously active session according to
  its cancel policy before opening the next boundary

`@asyra/render`

- default `render` singleton, `Render` class
- `Render({ engine?, engineProvider? })` for direct instance/provider injection;
  configuring both providers is rejected
- `setEngineProvider(provider)` stores a reversible instance-local provider
  without invoking it
- `Render.getProjectedElementCount()` returns the exact number of ordinary
  viewport RenderLayer entries as an O(1) read-only scalar; it exposes neither
  the layer map nor engine objects
- `Render.subscribeToFrameComplete(subscriber)` observes successful demanded
  frame completion without requesting another frame; subscriber failures are
  isolated and the returned disposer removes that instance-local observer
- `MissingRenderEngineProviderError` and
  `InvalidRenderEngineProviderResultError` distinguish provider absence from an
  invalid provider result
- `RenderAdapter`: engine-neutral Core-facing `IRenderer` implementation
- renderer initialization and `getInstance()` preserve the selected engine's
  opaque runtime identity without adding a concrete SDK type to this package
- `PixiJSRenderer`: deprecated compatibility alias for `RenderAdapter`; warns
  once and is scheduled for removal after the next major-release migration
  window
- `renderStrategyRegistry`
- `EngineNeutralRenderStrategy<TAppData>` receives
  `RenderElementData & TAppData`; the app strategy owns custom-field drawing
  semantics and Render adds no engine-specific type or fallback behavior
- A strategy may declare `directPropertyBatch` with `keys` and `update`.
  Render can supply one graphic and an ordered list of `key`, `before` and
  `after` values from one element update. Declare only keys also supported by
  `directPropertyKeys`. Render resolves batch membership at registration.
  To change the declared keys, unregister the strategy and register its
  replacement. Keep ordinary dispatch available for single fields,
  repeated keys, mixed groups and strategies that do not opt in. Render
  retains per-field diagnostics and schedules presentation.
- `prepareEvenOddShape(shape)` prepares the shared engine-neutral segment
  representation used by even-odd raster and hit-test consumers
- `isPointInsidePreparedEvenOddShape(point, preparedShape)` evaluates the same
  prepared even-odd geometry without reconstructing the intersection algorithm
- `createEvenOddFillStyle(options)` rasterizes that canonical even-odd geometry
  into an engine-neutral resource descriptor
- `createRenderImageFillStyle(source, width, height)` creates a normalized,
  engine-neutral raster fill and an idempotent disposal handle. The caller owns
  the decoded canvas and releases it after disposing the fill. Import the
  helper from `@asyra/render`.
- overlay helper: `createOverlayLayerRegistration(...)`
- overlay interaction helpers:
  - `createRenderInteractionPointTarget(...)`
  - `createRenderInteractionCircleTarget(...)`
  - `createRenderInteractionSegmentTarget(...)`
  - `createRenderInteractionPolylineTarget(...)`
- interaction registries:
  - `interactionTargetRegistry`
  - `renderInteractionHandlerRegistry`
- render stores (for default/preset wiring):
  - `renderSceneTreeStore`
  - `renderSelectionStore`

`@asyra/render/canvas-pipeline-debugger` (optional Core-facade support surface)

- `createCanvasPipelineDebuggerAdapter(render, options)` owns bounded trace,
  immutable snapshot/HUD data, and focused expected-geometry projection
- `CanvasPipelineDebuggerAdapter.reportFault(error)` records a Core-routed
  overlay failure in the snapshot read model without adding a trace entry
- `createCanvasPipelineDebuggerOverlay(adapter, options?)` creates one
  non-interactive graphics-only layer registration; the Core optional facade
  owns registering and unregistering it
- this subpath is not an app-facing bypass; apps use
  `@asyra/core/canvas-pipeline-debugger`
- no root Render export imports the optional implementation

`@asyra/render-engine`

- `RenderEngine`, `RenderEngineProvider`
- opaque `RenderEngineObjectHandle`, `RenderEngineResourceHandle`
- lifecycle: `initialize`, `requestFrame`, `cancelFrame`, `destroy`
  - `requestFrame` has one one-shot scheduling slot; a delivered callback is
    consumed before invocation, `cancelFrame` prevents the pending callback,
    and concrete drawing occurs only through the explicit `flush` command
- `RenderEngineInitializeResult.runtime`: opaque compatibility runtime identity
- semantic command/query contracts: `RenderEngineCommand`,
  `RenderEngineCommandResult`, `RenderEngineQuery`, `RenderEngineQueryResult`
- engine-neutral Graphics draw operations include ordered `poly` points with an
  explicit close flag for one linear path; curved paths retain the ordered
  move/line/Bézier operations
- normalized interaction contracts: `RenderEngineInteractionEvent`,
  `RenderEngineInteractionListener`
- capabilities: `RenderEngineCapabilities`,
  `assertRenderEngineCapabilities(...)`
- deterministic failure: `UnsupportedRenderEngineCapabilityError`
- engine-independent test adapter from `@asyra/render-engine/testing`:
  `RecordingRenderEngine`, `runRenderEngineContract(...)`

`@asyra/render-engine-pixi`

- `PixiRenderEngine`: concrete implementation of `RenderEngine`
- `createPixiRenderEngine(): RenderEngine`: fresh engine creator used by the
  preset-owned `2D` provider
- owns Pixi application, display objects, mesh/graphics translation, resources,
  surface events, one reusable standalone scheduling ticker, and deterministic
  concrete cleanup; it never starts `Application.ticker`, and only explicit
  `flush` invokes `Application.render()`
- does not expose framework state, render layers, or product feature behavior

`@asyra/factory`

- default `factory` singleton, `Factory` class and `FactoryOptions`
- `new Factory({ undoHistoryLimit: 50 })` sets the instance-local maximum
  number of retained undoable actions. The default is 50. The value must be
  a positive safe integer. Capacity does not affect shared delivery.
- Factory instance transaction runtime:
  - `startTransaction()`
  - `updateTransaction(event)`
  - `endTransaction(options?)`
  - `undo()`, `redo()`
  - `getUndoHistoryDepth()` (read-only exact depth of this Factory instance's
    local undo history; it does not expose mutable history entries)
  - `runRemoteTransaction(callback)` (rollbackable, non-undoable remote origin)
  - `runRemoteTransactionProgressively(mutateSlices, settleAfterSlice)`
    (one rollbackable, non-undoable remote transaction whose synchronous
    mutation slices cross asynchronous cooperative boundaries; ordinary local
    action transactions cannot join while that remote journal is open)
  - `applyRemoteEvent(event, apply)` (one detached event forwarded unchanged to
    the registered state-owner apply callback)
  - `isRemoteAsyncHandlerError(error)`
  - `getTransactionOwner()` for explicit reactive boundary wiring
  - `registerTransactionInverter(eventName, inverter)`
  - `registerTransactionValidator(name, validator)`
  - `subscribeToTransactionStatus(listener): () => void`
  - registered bulk actions use this same journal and Undo stack; Factory does
    not expose an AI/bulk-specific forward/inverse history artifact or a
    parallel applied-result payload mirror
  - successful state-owner apply does not invoke a second document
    save/equality/finalize/evidence-clone pass to reconstruct History
- default-singleton registration helpers:
  - `registerTransactionInverter(eventName, inverter)`
  - `registerTransactionValidator(name, validator)`
  - `subscribeToTransactionStatus(listener): () => void`
- shared data channel APIs:
  - `registerSharedDataChannel(name, channel)`
  - `unregisterSharedDataChannel(name)`
  - `hasSharedDataChannel(name)`
  - `observeSharedDataChannel(name, handler)`
  - `createLocalSharedDataChannel()` (fresh delivery-only local channel)
  - `getSharedDataChannelStrict(name)` (strict accessor; throws if not registered)
  - `getSharedDataChannel(name)` (safe accessor; returns `undefined` when missing)
  - `subscribeToSharedDelivery(handler)` (detached delivery metadata for
    local projection observation; observer failure cannot alter commit)
  - `subscribeToSharedPublication(handler)` (each immutable minimal
    `SharedPublication` window produced from eligible immediate or
    transaction-end source boundaries; the hierarchy is publication → ordered
    slices → channel batches → ordered payload deliveries; `artifactId` is
    opaque transport correlation and not a local History-artifact reference)
  - `subscribeToAppliedEventBatches(handler)` is the local derived-state route:
    accepted canonical batches synchronously refresh computed state before the
    next API read, even inside an open transaction. Replay/rollback refreshes it
    through the same route. It must not publish history, collaboration or persistence.
    Render consumes this applied route for current coordinate queries. Computed
    UI notifications wait for successful transaction finalization; rollback discards
    pending notifications and projects restored values through inverse replay.
    Committed observer delivery does not repeat applied projection work.
  - ordinary transaction observer evidence is buffered until transaction-owner
    finalization succeeds, then released once as one ordered batch across owner
    evidence batches; rollback or owner-finalization failure releases no prefix

`@asyra/props-manager`

- default `propsManager` singleton, `PropsManager` class
- load pipeline: `validateLoadData(raw)` returns an owner-issued artifact;
  `applyValidatedLoad(result)` consumes that artifact once without revalidation
- manager id-first helpers: `getPropertyById(propertyId)`, `updatePropertyById(propertyId, key, value, options?)`
- `resolvePropertyAncestorIds(propertyIds: readonly string[]): readonly string[]`
  - read-only, ordered, deduplicated closure containing each requested active
    property ID and every Props-owned ancestor reached through the
    property-child graph
  - invalid IDs, relationship cycles, or inconsistent relationship indexes
    reject without changing Props state
- registries: `elementPropertyRegistry`, `stateRegistry`
- schema APIs: `registerPropertySchema`, `getPropertySchema`, `propertySchemaRegistry`
- property-component APIs: `registerPropertyComponent`, `getPropertyComponent`, `propertyComponentRegistry`
- runtime primitives: `BasePropertyComponent`, `getPropertyComponentAccessor`

`@asyra/scene-tree`

- default scene tree singleton, `SceneTree` class
- load pipeline: `validateLoadData(raw)` returns an owner-issued artifact;
  `applyValidatedLoad(result)` consumes that artifact once without revalidation
- `componentRegistry`
- `createDynamicComponent`, `createDynamicPropsClass`, `createElement`
- ordinary descriptor creation:
  - `addNewElement(...)`
  - `addNewElements(...)` (`addNewElement` delegates to this same ordinary
    batch owner as a batch of one)
- lifecycle preparation:
  - `prepareElementInsertion(...)` validates ordinary Scene insertion evidence
  - `prepareCanonicalElementInsertion(...)` validates detached canonical
    insertion and issues exact `ownerRelations`
  - `prepareCanonicalElementRemoval(...)` and `prepareSubtreeRemoval(...)`
    validate exact flat or child-first removal evidence without inspecting
    active Props state
  - `applyPreparedElementMutation(...)` is the one Scene map, raw-state,
    relation, and hierarchy apply owner for those prepared mutations
  - `preflightLoadPropertyRelations(...)` validates Scene relations against
    detached validated Props data before load apply
- local computed projection:
  - `updateLocalComputedData(updates: readonly LocalComputedDataUpdate[], options?: EVENT_OPTIONS): void`
  - `patchLocalComputedData(updates: readonly LocalComputedDataPatchUpdate[], options?: EVENT_OPTIONS): void`
  - `projectLocalComputedDataFromPropertyIds(propertyIds: readonly string[], options?: EVENT_OPTIONS): void`
  - all three accept plural batches and optional local observer context. They
    emit only ordinary local
    `UPDATE_COMPUTED_DATA` or `UPDATE_COMPUTED_DATA_PATCH` event batches
  - direct value/patch mutation preflights the complete batch before mutation;
    property-ID projection resolves current canonical values through the
    complete ordered relation closure
  - property-ID projection resolves the ordered Props ancestor closure and
    replaces affected local computed values from current canonical Props; it
    does not mutate canonical data
  - canonical `UPDATE_PROPERTY` evidence is expanded through Props
    `resolvePropertyAncestorIds(...)`, then Scene's component-to-element
    reverse relation index projects the current canonical property values to
    every related element
  - computed data is local Render/UI projection only; it is excluded from
    Scene serialization, Factory history/rollback evidence, shared channels,
    Collaboration/CRDT publications, and persistence
- direct Scene removal retains Props; a complete element-plus-property
  lifecycle is coordinated by Core from the Scene-issued release/orphan
  evidence. No Scene API is selected by local/remote origin.

`@asyra/selection`

- default selection manager singleton
- `SelectionManager` class
- `BaseSelection` class (generic metadata-driven selection runtime)

`@asyra/system-context`

- default `systemContext` singleton
- `SystemContext` class
- managed property load/save helpers: `loadManagedProperties`, `saveManagedProperties`
- split Core orchestration helpers:
  `validateManagedProperties(data)` returns sanitized data plus diagnostics
  without mutation, and `applyValidatedManagedProperties(result)` consumes that
  owner-issued artifact once; fabricated/foreign/reused results are rejected
  before mutation and apply does not rerun validators
- package boundary is storage/validation only; default event-to-property subscription wiring is preset-owned
- managed-property `runtime` flag:
  - `runtime: true` (default) => runtime-only, excluded from save/load persistence
  - `runtime: false` => included in save/load persistence

`@asyra/preset/batch-actions` (independent subpath)

- `batchActions(actions, registry, signal?)` accepts `BatchAction` entries and a
  `BatchActionRegistry` of `BatchActionHandler` functions. It resolves the whole
  list before execution and returns ordered `BatchActionResult` entries.
- `executeBatchActions(steps, signal?)` awaits already bound functions in order.
  The caller owns authorization, transactions and history grouping.

`@asyra/preset`

- `PresetProfiles`: stable `2D`, `3D`, `HYBRID`, and `CUSTOM` ids; `2D`, `3D`
  and `CUSTOM` are available; `HYBRID` remains unavailable
- optional canonical text exports: `TEXT_COMPONENT_TYPE`, `TEXT_COMPONENT_DEFINITION`,
  `TEXT_PROPERTY_TYPE`, `TEXT_PROPERTY_DEFINITION`, `TEXT_PROPERTY_SCHEMA`,
  `DEFAULT_TEXT_DATA`, `TextSizing` and `TEXT_RENDER_STRATEGY`; install explicitly without changing
  default profiles. Plain editable text and typography use normal schema/history owners.
- `PresetDefaults`: eight official selectable default ids
- grouped `ViewportSystemPropertyKeys`, `InputSystemPropertyKeys`,
  `SelectionSystemPropertyKeys`, and `VectorEditingSystemPropertyKeys`, plus
  flattened `PresetSystemPropertyKeys` and `PRESET_SYSTEM_PROPERTY_KEYS`, form
  the typed contract for official Preset-managed property keys
- deeply frozen `PresetCatalog` with separate profile/default availability and
  public dependency metadata, capability groups (`provides`) and eligible
  profiles (`profiles`) for each default
- `applyPreset(core, { profile?, defaults?, spatial? })`; omitted options mean `2D` plus
  all defaults, omitted defaults mean all, and `defaults: []` means none
- `3D` accepts explicit empty defaults or a subset of Input, Selection and
  UI Context. Omitted or incompatible defaults
  reject before mutation. Optional 3D-only `spatial` lighting/shadow settings
  are validated and captured before deferred engine startup.
- explicit defaults are canonicalized as a set, expanded by public dependencies,
  and installed in catalog order independently of profile
- `PresetApplyResult` is detached and deeply frozen, with `profile`,
  `presetEngineId`, `selectedDefaults`, and `appliedDefaults`; it exposes no
  disposer or application handle
- `PresetApplyError` plus `PRESET_APPLY_ERROR_CODES` covers strict validation,
  provider conflict, default installation, and retryable cleanup failure
- shared channels and data-channel observers are installed through the supplied
  Core instance; failed apply rollback retries only pending cleanup before a
  later apply on that Core
- exports pure component definitions and separate render strategies for
  Rectangle, Oval, Vector, Frame, and Group; importing preset modules has no
  component-registration side effect
- exports official Group operation APIs:
  `prepareGroupOperation`, `prepareUngroupOperation`, `groupElements`,
  `ungroupElement`, `moveElementsWithGroupGeometry`, `deriveGroupBounds`, and
  `normalizeGroupsForElements`
  - explicit Group/Ungroup and identity-preserving reparent operations may
    normalize Group geometry; descendant-only property or position mutations
    do not walk ancestor Groups or rebase siblings
  - `deriveGroupBounds` is a pure rectangle-union helper; read-only Group
    presentation or property projection never creates canonical writes,
    History, publication, or persistence changes
- exports `PRESET_REGISTRATION_OWNER` for metadata inspection; daily app
  customization does not require owner input or preset target keys
- app customization uses ordinary Core relation/registration APIs after
  `applyPreset(core)`, including bounded declarative property redefinition;
  preset exposes no app extension object, target manifest, or replace strategy
- preset completion does not start Core or publish runtime readiness; the first
  `core.start()` owns startup validation and the transition to live registration
- default render wiring lives here:
  - register default shared-data observers for canonical scene-tree structure
    and selection
  - register one ordinary local computed-event batch consumer that projects
    each computed change to Render and flushes affected UI Context entries once
    per observer batch; no shared computed observer remains
  - register default render system subscriptions (`zoom`, `viewportPosition`)
- exports `InputSystemEvents` and `PresetEventNames` constants for preset-owned event namespaces
- exports `SelectionChannels` and `SelectionActions` for default canvas selection profile contracts
- custom engines never pass through preset: select `CUSTOM`, then call
  `core.setRenderEngineProvider(provider)` before `core.start()`

`@asyra/ui-context`

- default `uiContext` singleton
- `UIContext` class
- `UIContext.observeSelection(bind)` connects direct IDs to property updates.
  `PropertyRegistration.collect` can combine aggregates in one traversal of
  the live inputs. See [UI Context](packages/ui-context.md#direct-selection).
- `propertyRegistry` (ui-context derived UI property registry, unrelated to props-manager element property registry)
- `PropertyComputeContext<TElementData>.elements` exposes
  `ComputedAttrs & TElementData` to app callbacks
- `PropertyRegistration<TValue, TElementData>` remains assignable through the
  default Core UI-property facade; UI Context remains derived-only

`@asyra/input-system`

- default `inputSystem` singleton
- `InputSystem`, `InputSystemRegistry`, `InputEventCombo`
- During a press, `RawInputEvent.onPointerCancel?.(listener)` subscribes to
  that press and returns a disposer. The listener receives `'pointercancel'`.
  Feature System binds session starts automatically.
- `InputSystem.attachBrowserHost(host: Window, pointerTarget?: Window | HTMLElement): void`
- `InputSystem.detachBrowserHost(): void`
- `InputSystem.switchWatchedElement(element: HTMLElement): void`
- `InputSystem.reset(): void` clears transient state and preserves attachment
- `InputSystem.dispose(): void` detaches browser listeners and clears transient
  state
- import/construction is DOM-neutral; browser listeners begin only through
  explicit attachment or Core's existing watched-element event route

## `defineFeature` Contract (Authoritative)

`defineFeature(name, keyConfig, definition)`

- `name: string`
- `keyConfig: string | undefined`
- `definition.api?: API`
- `definition.execution?: (snapshot) => unknown`
- `definition.executionMode?: 'queued' | 'immediate'`
- `definition.session?: { onStart?, onUpdate?, onEnd?, onCancel? }`
- `definition.task?: (input, { signal }) => unknown | Promise<unknown>`
- `definition.priority?: number`
- `definition.exclusive?: boolean`
- `definition.cancelPolicy?: 'rollback' | 'commit-current' | 'feature-defined'`

Execution mode:

- A one-shot execution binds to `keyConfig`. A definition that also declares
  a session binds its execution to the three phase events. Execution handlers
  on each actual event must agree on mode. The default is `queued`.
- Only a one-shot input Feature can request `immediate`. An eligible immediate
  execution bound to `drag.start` schedules the shared start for a session
  bound to `drag` through the immediate runner. In either mode, enabled
  executions and session starts share priority, registration order,
  exclusivity and one transaction. A handler that declines the input
  leaves subsequent candidates eligible.
- The input retains the candidates and ordering present at receipt. Removing
  or disabling a candidate before invocation disqualifies it for that input.
  Reusing the name or enabling it again affects future inputs.
- For bound input, `SystemContextSnapshot.inputEvent?: Omit<RawInputEvent, 'detail' | 'onPointerCancel'>`
  carries the normalized event. The callback's command data remains in
  `snapshot.detail`. Mapped mouse and modifier values are captured at
  receipt through System Context's `getManagedProperty`. Other context
  values are read once at dispatch after previous session cleanup.
- A matching update or end belongs to the session's admitted participants.
  A phase received during start follows its outcome. A command may handle
  an unclaimed phase or a declined start's phase in its own mode and transaction.
  A late phase from a closed operation cannot open another transaction.

Session mode:

- uses event triplet:
  - `${keyConfig}.start`
  - `${keyConfig}.update`
  - `${keyConfig}.end`
- user-driven cancellation defaults to `commit-current` and runs the normal
  `onEnd` finalization with `detail.cancelled = true`
- explicit `rollback` cancellation and failure cleanup use `onCancel`, with
  `onEnd` as the legacy fallback when no `onCancel` exists
- `feature-defined` requires `onCancel` and a returned `rollback` or
  `commit-current` outcome
- session snapshots expose `detail.signal`; async handlers must check it after
  awaited work before performing mutations
- handler errors/timeouts override cancel policy and roll back

Programmatic task mode:

- `invokeFeatureTask(name, input, { signal? })` runs the named Feature task
  without opening a reactive-events transaction
- the Feature System creates the handler signal and forwards optional caller
  abort into it
- a second active invocation of the same Feature rejects with
  `FeatureTaskActiveError` (`FEATURE_TASK_ACTIVE`) instead of entering another
  queue
- `cancelFeatureTask(name, reason?)` aborts the active Feature-owned signal
- settlement removes external abort listeners and active ownership on success
  or failure
- active task ownership blocks `unregisterFeature(name)` with the existing
  `FeatureUnregisterError` (`FEATURE_IN_USE`)
- programmatic tasks are for detached, non-mutating async preparation;
  canonical mutation still requires the ordinary app transaction/common-API
  path

## Feature Runtime Lifecycle

Feature runtime lifecycle (`@asyra/feature-system`, not yet Core facade):

- `disposeFeatureSystem(getSnapshot: () => SystemContextSnapshot): Promise<void>`
  closes admission, detaches Feature bindings, forces active-session rollback,
  and awaits all actual handler/task work, including timed-out handlers. Repeated
  calls share one completion; cleanup failure remains closed.
- `beginFeatureSystemRuntime(): void` explicitly begins a fresh Feature
  generation only after successful disposal. Core lifecycle orchestration must
  finish other owner cleanup first; this call alone is not App reset.
- `FeatureRuntimeClosedError` exposes stable `FEATURE_RUNTIME_CLOSED` for
  closed admission and stale SessionManager/queue-runner generations.

## Factory Runtime Lifecycle

- `Factory.resetRuntime(): void` (`@asyra/factory`) clears Factory-owned runtime
  history, registrations, subscriptions and delivery evidence after quiescence.
  Active transaction/replay/settlement rejects before mutation. Canonical state,
  external channel resources and other Factory instances remain untouched.
- The default transaction-owner bridge remains installed. Channel cleanup
  attempts every owned disposer and reports failure; Core must not activate a
  successor on that failure. This is not a standalone document reset API.

## Scene Tree Runtime Lifecycle

- `SceneTree.resetRuntime(): void` (`@asyra/scene-tree`) clears live/deleted scene
  state and relations, invalidates old prepared artifacts, and attempts every
  retained computed cleanup hook without canonical replay. It leaves Props,
  component definitions and other Scene Tree instances to their own owners.
  Cleanup failure prevents successful Core/App reconstruction.

## Props Manager Runtime Lifecycle

- `PropsManager.resetRuntime(): void` (`@asyra/props-manager`) retires property
  instances, relation indexes and all prepared artifacts after quiescence.
  Active canonical batches reject before mutation. Cleanup attempts every
  component and retires state before reporting failure; type definitions and
  other owner instances remain unchanged. Apps enter the Core lifecycle instead
  of invoking this owner handoff directly.

## Selection Runtime Lifecycle

- `SelectionManager.resetRuntime(): void` (`@asyra/selection`) retires all
  channel registrations and attempts each instance's cleanup without publishing
  selection mutations. Failure is reported after cleanup attempts; other
  manager instances are unaffected. Core orchestrates runtime reconstruction.

## System Context Runtime Lifecycle

- `SystemContext.getSystemContextSnapshot()` and the Core facade return a
  complete snapshot. The direct System Context overload
  `getSystemContextSnapshot(exclude: ReadonlySet<string>): Partial<SystemContextSnapshot>`
  omits the specified keys before property reads and cloning.
- `SystemContext.resetRuntime(): void` (`@asyra/system-context`) retires managed
  registrations and validated artifacts and completes all owned observables.
  Cleanup attempts continue after failure and report it to Core. Independently
  owned state and ordinary load/set/unregister semantics remain unchanged.

## UI Context Runtime Lifecycle

- `propertyRegistry.resetRuntime(): void` (`@asyra/ui-context`) retires derived
  registrations, filters, source subscriptions and managed UI observables.
  Caller-owned sources and canonical state remain separate owners. Cleanup
  attempts continue on failure and report it to the Core lifecycle.

## Input Runtime Lifecycle

- `InputSystem.resetRuntime(): void` (`@asyra/input-system`) detaches all owned
  browser listeners, invalidates old callbacks, and clears transient state,
  timers and mappings. It attempts every listener removal and reports failure
  to Core; other instances and legacy reset/dispose semantics are unchanged.

## Render Runtime Lifecycle

- `Render.resetRuntime(): void` (`@asyra/render`) retires instance-owned engine,
  viewport, layer, callback and provider lifetimes after initialization/frame
  work is idle. It attempts all cleanup and reports failure to Core. Shared
  render registrations/stores remain separate owners; ordinary disposal is
  unchanged. Old callbacks and cleanup handles cannot affect new generations.

- `resetSharedRenderRuntime(): void` and `beginSharedRenderRuntime(): void`
  (`@asyra/render`) retire default projection/selection/interaction state and
  explicitly reinstall successor projection wiring. Reset requires released
  visual ownership and an idle projection flush. Core must finish every other
  owner before begin. Canonical data and strategy definitions are unchanged.

## Terminal Registration Lifecycle

- `RegistrationGraph.disposeRuntime(): void` (`@asyra/utils`) permanently
  retires one graph after its coordinating owner clears live data. It attempts
  remaining resource cleanup without relation rewrites, skips completed
  resources and reports terminal `UNREGISTER_FAILED` (`dispose-runtime`).
  Reentrant disposal rejects with `COMPOSITION_CLOSED`; ordinary unregister
  remains locked/retryable and another graph is unaffected.

## Core Runtime Handoff

- `core.preflightLoad(data: unknown): readonly Readonly<LoadValidationDiagnostic>[]`
  reuses ordinary synchronous load checks without applying package artifacts,
  changing version/history or emitting load/diagnostic-hook notifications. It
  checks the current trusted composition and returns detached readonly
  diagnostics, not a transferable prepared token. The successor validates again;
  trusted migration hooks must be pure and deterministic. Null remains a no-op.
- `core.resetRuntime(): Promise<Core>` coordinates terminal owner cleanup and
  returns a fresh unstarted Core, never unlocking the retired Core. The App
  stops admission and calls outside old Feature work; pending startup rejects
  before retirement. Repeated accepted calls share one result. Ordinary
  load/destroy are unchanged; resetting the default Core updates its live
  export only after success.
- `core.getRuntimeState(): CoreRuntimeState` exposes active, quiescing, retiring,
  retired or failed. `CoreRuntimeResetError` identifies the failed `phase` and
  `cause`; `CoreRuntimeClosedError` rejects retired facade/Feature execution.
- `core.registerRuntimeCleanup(key, cleanup): () => void` retains composition
  cleanup, awaited after canonical/graph retirement. It may release resources
  and inspect registrations, not write canonical state. All registered callbacks
  are attempted. The capability is optional in `CorePresetInstallAPIs` for
  existing adapters; complete replacement requires lifecycle-aware integration.
- This boundary coordinates one exclusive shared runtime, not concurrent Core
  isolation or cancellation of arbitrary JavaScript. Old cleanup handles and
  observer/event callbacks cannot operate in its successor.

Preset successful apply registers its retained cleanup with this neutral Core
lifecycle when available. It exposes no new result fields/disposer, does not
reopen composition, and leaves failed-apply rollback/retry unchanged. Runtime
cleanup reports `CLEANUP_FAILED` with completed/pending keys and the first cause.
Only a fresh Core may reapply after complete reset.

## API Usage Rules

- App-level code should prefer `core.xxx` when surface exists.
- Use Core instance methods and declare direct dependencies on other package APIs.
- Framework defaults are preset-owned; call `applyPreset(core)` explicitly when default builtins are required.
- Only `@asyra/render-engine-pixi` may import Pixi. Framework and app consumers
  use render/engine abstractions.
- Model mutation requests should be transaction-bounded by caller-side API boundaries.
- Transaction mutations are local by default; shared YJS append only happens when `options.shared` matches a registered data channel.

### AI invocation execution receipts

`AiProvider.requestActionBatch` receives an optional runtime-owned
`executeBatch(AiActionBatch): Promise<AiBatchReceipt>` callback. It executes each
complete batch through ordinary resolution, permission and confirmation, returning
redacted action results and refreshed context. Calls are sequential and valid only
while the owning provider invocation remains pending. All batches and the final
returned batch share one transaction; fatal failure or cancellation rolls back.
Provider retry is forbidden once a batch is admitted. App-specific tool catalogs
and geometry preparation remain backend-owned.

### Optional passive knowledge access

`@asyra/ai-agent-runtime` exports `createAiKnowledgeAccess`, `AiKnowledgeError`
and `AiKnowledge*` types. Trusted administration and request-bound discovery/read
sessions are separate surfaces; there is no automatic tool registration or file
I/O. See [the Runtime contract](packages/ai-agent-runtime.md#optional-knowledge-access).
The independent content owner is [Knowledge](../knowledge/README.md).

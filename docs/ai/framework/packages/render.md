# Package: @asyra/render

## Instance ownership

A new Render owns its strategies, scene and selection projections, interaction
registrations and capture identity. Register strategies on the renderer that
consumes them. The exported singleton uses the shared registries. A sibling
renderer must keep its handlers and projections when another editor resets.

## Responsibility

Framework render adapter and orchestration boundary. It synchronizes
authoritative state into engine-neutral operations and maps normalized engine
results/interactions back to framework-facing APIs.

## Rules

- Depend on `@asyra/render-engine`, never on Pixi or a concrete engine package.
- Do not expose concrete engine classes or resource types.
- Core or a direct consumer may configure the target `Render` instance through
  `setEngineProvider(...)`; direct class consumers may pass exactly one engine
  instance or provider to `new Render(...)`.
- `setEngine(...)` and `setEngineProvider(...)` return an instance-local
  pre-runtime cleanup handle. Cleanup restores the exact prior provider (or an
  empty provider state), stale handles cannot erase a later selection, and
  reverse-order cleanup unwinds nested selections deterministically without
  constructing or destroying an engine.
- A `RenderAdapter` may receive that exact `Render` instance in its constructor;
  Core constructs its default adapter with the injected Core-bound instance.
- Direct `Render` or `RenderAdapter` initialization fails with
  `MissingRenderEngineProviderError` when the receiving Render has neither an
  engine instance nor a provider. Render never chooses Core's no-canvas
  compatibility path or falls back to Pixi.
- Render extension APIs should be surfaced through `@asyra/core` when a Core
  facade exists. Normal app bootstrap relies on the Core-owned adapter.
- Render owns the engine-neutral `RenderLayerRegistration` shape. Core
  re-exports that type and owns only its facade registration options and
  callback surface.
- Render-owned semantic aliases for points, rectangles, bounds, transforms, and
  RGBA values reuse the canonical low-level contracts from `@asyra/utils`.
  Concrete engine adapters may retain boundary-local wire shapes when importing
  Utils would violate the engine package boundary.
- Render should react to state changes, not become source-of-truth.
- Render mutations should reflect state/system updates, not drive them.
- `Render.getProjectedElementCount()` is the one read-only O(1) query for the
  exact ordinary viewport RenderLayer entry count. It returns only a scalar,
  excludes custom layers, and never exposes the mutable layer map or an engine
  object.
- Default subscription wiring is not owned here; preset/core registration flow owns channel observer setup.

## Initialization resolution

`RenderAdapter.init` forwards optional finite positive `RenderOptions.resolution`
through `Render.init(width, height, backgroundColor, host, resolution?)` into
engine initialization. Omission preserves the provider default. Invalid explicit
values reject before resolving/initializing the provider. Providers retain their
own supported pixel-ratio limits; this option does not alter scene coordinates.

## Extension Points

- render strategy registry
- render layer registry
- interaction handler registry
- interaction target registry (overlay hit-test and pointer capture)
- direct custom engine instance/provider injection
- Core-facing `RenderAdapter`
- render-side update stores (`renderSceneTreeStore`, `renderSelectionStore`) for external registration wiring

Render strategies registered through Core may include local
`RegistrationDefinitionMetadata`. Declared property dependencies are opaque;
the graph never inspects strategy code. `unregisterRenderStrategy(type)` removes
the named strategy and its graph relations without inferring a product mode.

`EngineNeutralRenderStrategy<TAppData>` intersects an app-declared computed-data
shape with the required `RenderElementData`, so a strategy can consume custom
property fields without an unsafe cast. This is type ergonomics only: render
remains downstream, engine-neutral, and unaware of property meaning. The
registered strategy alone decides whether and how a custom field affects
drawing; Render adds no inferred mapping or fallback geometry.

A strategy may also declare `directPropertyKeys` and an optional
`updateProperty(graphic, key, before, after)` handler. After canonical change
admission, Render dispatches declared fields to that handler without a complete
element argument or an initial geometry strategy call. Fields without an opted-in
handler retain the existing built-in property handling. The capability is
strategy-owned and generic; Render does not
hard-code a Vector type branch. The engine-neutral object composes position,
dimension ratio, rotation, scale, and skew into the same affine transform used
by `worldTransform`, `toGlobal`, `toLocal`, and the concrete engine adapter.

For independent computed rows with the same strategy and direct key, Render
checks the entire publication against retained field identities before one
submission. The mirror retains one ordered list of resolved entries. It
discards the list on clear, deletion, seeding or snapshot replacement.
Matching IDs reuse only the lookups. Each field, prior value and strategy
still requires validation. Each graphic still receives its own ordered `updateProperty`
call. A repeated ID, mismatched prior value, unsupported graphic or active
pipeline evidence subscriber keeps ordinary ordered dispatch. Multi-field
handlers retain their existing explicit opt-in.

## Runtime Contracts

1. State-driven rendering

- consume scene/system state
- update visual layers based on state deltas
- `start()` performs the initial dirty flush, then Render remains idle until
  `requestRender()` receives a state invalidation; there is no permanent
  framework frame loop
- repeated invalidations before the next frame coalesce into one scheduled
  engine callback and at most one explicit engine `flush`; the callback is
  consumed once, while a direct `flushFrame()` cancels the redundant pending
  callback
- an invalidation raised while a layer is being evaluated belongs to that
  current frame; one raised later during the same flush schedules the next
  frame. `stop()` and teardown cancel any pending frame
- a failed frame reports the failure and retains dirty state for an explicit
  later invalidation, but it never schedules an automatic failure loop
- `subscribeToFrameComplete(subscriber)` observes only successfully completed
  demanded frames, returns an idempotent disposer, isolates subscriber
  failures, and never requests a frame by itself; successful Render teardown
  releases these subscribers
- changed element, vector-point or vector-segment selection membership requests
  a frame from the Render selection projection. Repeated membership, missing
  channels and runtime reset do not schedule redundant work. Selection-only
  updates therefore repaint registered overlays without App dummy property writes
- a settled document performs no layer evaluation or engine flush. Local
  computed changes and Core-managed system-property updates request ordinary
  Render invalidation, so viewport navigation, overlays, and future local
  animation keep using the same demand-driven route
- `prepareEvenOddShape(...)` owns the engine-neutral line/cubic preparation and
  intersection semantics shared by even-odd rasterization and downstream
  strategy hit testing; consumers may cache the prepared shape but must not
  recreate the intersection algorithm
- `createEvenOddFillStyle(...)` and
  `isPointInsidePreparedEvenOddShape(...)` consume that same prepared geometry,
  keeping visible fill and hit-test parity under one Render-owned contract.
  Gradient type and handle-derived constants are prepared once per rasterization;
  pixel sampling reuses sampler-local scratch values. This is not a cross-call
  cache: changed fill/geometry inputs create a new raster. Pixel-center coverage,
  stop interpolation, transparency, layer order and raster dimensions are unchanged
- `createRenderImageFillStyle(source, width, height)` prepares a normalized
  raster-pattern resource once per decoded image. Consumers reuse its `style`
  across draws and dispose the resource before releasing the source canvas.
  The even-odd raster adapter uses this same resource owner.
- overlays that project authored element bounds during an active interaction must
  use the current precise transform chain; a cached transform from the previous
  render pass is not authoritative after frame-aligned scene updates

2. Scene Tree delta projection

- `renderSceneTreeStore` owns retained presentation records per live
  non-workspace element, keyed only by `elementId`; Scene Tree remains the sole
  canonical state owner and the shared data channel owns no snapshot state
- add and load explicitly merge the element's complete saved and computed data
  into one snapshot; the requested id, non-empty type, and non-workspace checks
  must pass before install, and ordinary updates never seed a missing base
- load rebuilds parents before their children and siblings in canonical parent
  `children` order, independent of Scene Tree `Map` insertion order, and passes
  each exact sibling index to Render placement
- ADD/REMOVE envelopes retain canonical `parentId` and sibling `index`. An add
  places the child at that exact index, and add/remove atomically patch an
  existing non-workspace parent `children` mirror before queuing its complete
  snapshot; a parent membership precondition mismatch enters explicit resync.
  Workspace-root adds use the committed index directly because workspaces are not
  mirrored
- a missing canonical add target clears matching pending work and stale visual
  before returning `removed`; an invalid existing target clears stale output and
  returns `failed`. An unsuccessful visual add, including a caught strategy
  failure, is a rebuild failure for add, reload, and resync. Its synchronous
  result returns to the projection controller before that controller reports the
  final outcome
- scalar, ordered batch, and record patch updates validate every supplied
  `before` image and require every addressed top-level base to be an own property
  before applying any field. Scalar and ordered batch updates assign only supplied
  fields into the existing raw/computed/render containers; they neither spread
  complete records nor compose/install a replacement snapshot. Handed-off field
  values remain unmodified and preserve their references. Ordered A-to-B and
  B-to-A changes are both delivered, even when the final value is A. Existing
  writable fields use value assignments; a single-field change validates against
  retained records without allocating multi-field staging dictionaries.
  `RenderMesh.update` similarly retains its engine field container and writes
  only supplied enumerable own fields, including symbol and arbitrary string
  keys. Each accepted update is forwarded in order without reading unchanged
  geometry or material values. Its private field dictionary has no prototype,
  so native field assignment safely supports arbitrary own keys without building
  a JavaScript key array or per-key descriptor routing on each update. Complete
  engine properties are composed only for
  explicit initialization or re-attachment.
  Record patches retain their separate admission path and require an own
  existing record base and never substitute `{}`. Deep comparison is
  cycle-safe across records and arrays, compares every enumerable own string or
  symbol array property, and preserves sparse-array semantics; an array hole and
  an own `undefined` slot are not equivalent
- every scalar, batch, and patch candidate uses computed-over-raw
  precedence and must retain the requested id, a non-empty type, and a
  non-workspace type before apply; an incomplete candidate enters the explicit
  resync route and fails closed if the authoritative snapshot remains incomplete
- scalar and batch entries carry canonical `raw` or `computed` owner provenance;
  Render validates and updates only that declared slice and never infers owner
  from key presence, a hard-coded property list, or element type
- the complete merged snapshot keeps computed precedence over same-name raw
  fields; a shadowed raw update changes the raw projection without sending its
  ineffective value through the direct visual route
- a missing base or failed precondition emits no partial strategy input and
  performs one explicit authoritative resync through the existing synchronous
  add-or-update route; the structured outcome is `applied`, `resynced`,
  `removed`, or `failed`. Resync returns success only after the complete strategy
  rebuild succeeds, and a composition or strategy failure removes stale visual
  output and returns `failed`
- direct `x`, `y`, `rotation`, and `visible` updates retain the direct property
  route after projection validation. A registered strategy's
  `directPropertyKeys` extends that route for its own transform fields (for the
  official Vector strategy: dimension, scale, and skew), without a geometry
  strategy call. The Group strategy accepts derived dimensions with pose
  changes so parent and child coordinates rebase synchronously. Only the
  explicit group scale transforms descendants. Child bounds never add scale. A spatial strategy uses `updateProperty` to translate its own
  position/rotation/geometry fields into engine properties; the shared adapter
  does not interpret those values. Other mixed or computed updates coalesce per element and rerun
  the unchanged strategy signature once from the final complete snapshot. That
  complete snapshot also synchronizes generic `parentId` and `children`
  hierarchy without reordering unchanged siblings
- A scheduled scene projection flush also retires its scheduling marker when a
  complete resync or removal has already consumed all queued element updates.
  This empty evaluation performs no strategy call or canonical read, and a later
  edit requests a new frame instead of coalescing into stale scheduling state.
- Render does not retain a strategy dependency graph or hard-code vector schema
  keys; profiling permits only the existing `elementId` snapshot dimension
- initial observer registration and every re-registration invoke the explicit
  full rebuild route after the observer is installed; Render never relies on a
  later delta to recover an observer gap. Any element rebuild failure clears the
  partial projection and throws to the lifecycle caller
- remove, reload, observer teardown, and Render teardown clear pending frame work
  idempotently; observer and Render teardown also release every Scene
  Tree-projected visual node and its abstract engine handle/resources before
  discarding the matching snapshot. Projection cleanup addresses only Scene
  Tree-projected ids retained by mirror or projected-visual ownership and does
  not clear unrelated scene or custom-layer nodes. Removing a projected parent
  detaches live canonical children before destroying only the parent; undo/redo
  re-adds it from a fresh complete snapshot and restores the exact sibling index
  while synchronizing the non-workspace parent mirror.
  Mirror ownership and projected-visual ownership are tracked separately.
  Projected ownership is discarded only after visual release succeeds, and any
  valid mirror present at that boundary is retained across release failure.
  The opaque handle-to-node lookup is retained until the engine destroy command
  succeeds, so a failed destroy preserves hit-query resolution and exact retry
  ownership for that projected node.
  Resync invalidates a mismatched mirror before its authoritative read; if that
  read or seed fails and visual release also fails, the invalidated resync mirror
  remains absent and only projected visual retry ownership remains. Cleanup still
  continues across other projected ids, and a successfully seeded authoritative
  resync mirror remains valid if its later visual cleanup fails. Retry ownership
  uses only the existing `elementId` cache dimension
- a reload with no current workspace clears retained workspace metadata and
  resets workspace identity/transform; stable snapshot and Scene Tree-projected
  Render-node counts never exceed live non-workspace elements. Custom and overlay
  layer nodes remain under their respective lifecycle owners and are not included
  in this projection bound
- hierarchy parent and sibling-order bookkeeping commits only after the matching
  engine append or set-child-index handoff succeeds; a failed handoff preserves
  the pre-command local hierarchy so the same complete snapshot can retry it

### Mesh projection material

Mesh projection accepts solid paint or a complete engine-neutral mesh material.
All polygon faces share the model bounds as their material coordinate domain.
`updatePaint` does not triangulate or replace geometry. Switching to solid paint
clears the prior material descriptor. Projection disposal releases its child
mesh and its engine-owned material reference.

### Canonical hierarchy projection

- `projectHierarchy(parentId, childIds)` accepts one exact canonical final child
  list and reuses every existing Render node and opaque engine handle.
- Move projection applies the target parent first and then affected source
  parents so cross-parent handoff never recreates entity identity.
- Subtree removal projects descendants before ancestors; restoration projects
  ancestors before descendants.
- Preset's Scene Tree observer forwards committed `MOVE_ELEMENTS` and
  `CHANGE_SUBTREE` deliveries to these Render store paths. Render owns no
  fallback hierarchy, conflict policy, or second canonical state.

3. Interaction bridge

- pointer events from render are inputs, not authoritative selection/hit policy
- hit-test policies can be framework/app-defined when bounds-based behavior is needed
- overlay interaction targets publish `render.pointer.*` events with engine-agnostic payloads
- pointer capture can block underlying input-system drag when configured

4. Engine isolation

- one selected engine instance belongs to one `Render` instance
- a provider is invoked only during initialization; provider callback and
  invalid result errors remain distinct from provider absence
- render maps framework target ids to opaque engine handles
- render owns abstract resource descriptors/ref-counting while the concrete
  engine owns concrete resource objects and cleanup
- required capabilities are checked through `@asyra/render-engine`; unsupported
  requirements fail without concrete-engine introspection or fallback
- adapter API exposes engine-agnostic methods to other packages/app layers
- `elementLocalToWorkspace(elementId, point)` and
  `workspaceToElementLocal(elementId, point)` are the identity-safe affine
  projection boundary for local geometry consumers; a missing element or
  non-finite result fails closed
- a strategy whose authored coordinates have a non-zero local projection origin
  records that origin on the Render node during the successful strategy pass.
  `elementSourceToWorkspace(elementId, point)` and
  `workspaceToElementSource(elementId, point)` then compose the retained source
  origin with the node's current affine transform. Consumers must use this
  last-projected source boundary during transient canonical edits instead of
  recomputing an origin from newer source data before Render has projected it

5. Engine interaction return

- concrete engine events are normalized by `@asyra/render-engine`
- render maps the opaque target handle to a framework interaction target
- the existing interaction bridge publishes framework events; render and the
  engine do not execute product features

6. Optional pipeline diagnostics

- render-layer registration and pipeline observers belong to one `Render`
  instance; registrations and evidence never cross instance boundaries
- the canonical adapter may emit detached element, viewport, layer, frame, and
  pre-engine handoff evidence only while an observer is enabled
- command evidence is normalized before `engine.execute(...)` and contains no
  opaque handle, engine result, query, hit-test, pixel, or concrete-engine data
- debugger-owned overlay commands are excluded from product pipeline evidence
- observer failure is isolated from canonical rendering; diagnostics never
  provide fallback geometry or become render-state authority
- the snapshot fault field retains the latest observation or Core-routed overlay
  projection failure message and clears when observation is re-enabled; concrete
  engine failures remain outside this debugger field
- the optional `@asyra/render/canvas-pipeline-debugger` subpath owns bounded
  trace/snapshot projection and a graphics-only expected-geometry layer; it does
  not add engine text, DOM UI, or a concrete-engine dependency

## Complete Runtime Retirement

`Render.resetRuntime(): void` rejects active initialization/frame evaluation,
then invalidates old frame/engine/pointer callbacks, stops scheduling and
attempts all instance-owned teardown, interaction, resource-binding and engine
cleanup. It retires the viewport, layer registrations, frame subscribers and
provider selection even when cleanup reports failure. Core must not activate a
successor on failure. Old provider/cleanup handles cannot erase new-generation
registrations. Reset clears this instance's interaction targets and handlers,
preserves its strategy registry and leaves independent Render instances intact.
Ordinary `dispose`/`reset` retains its existing retry semantics.

`resetSharedRenderRuntime()` is the separate shared-runtime handoff after
successful instance retirement. It clears the default projection and selection
mirrors plus interaction target/handler registries, preserving canonical data
and strategy definitions. Projection reset rejects active flushes or unreleased
visual ownership. It invalidates old queued work and pending-layer callbacks.
Core calls `beginSharedRenderRuntime()` only after every owner has finished,
reinstalling projection frame/teardown wiring for the successor. This shared
boundary does not claim multiple concurrently active default runtimes.

## Renderer Facade Compatibility

- `RenderAdapter` is the engine-neutral Core-facing renderer and is owned by
  Core on the default path.
- `RenderResult.instance` and `RenderAdapter.getInstance()` forward the selected
  engine's opaque runtime identity. The Pixi compatibility path therefore keeps
  returning its owned Pixi `Application` without exposing that type in the
  abstract contract.
- `PixiJSRenderer` is a deprecated compatibility alias with the same lifecycle
  behavior and a warn-once message.
- Replacement: import `RenderAdapter` from `@asyra/render` only when replacing
  Core's complete renderer facade; keep engine selection in preset/Core provider
  composition or direct `Render` composition.
- The alias remains available through the next planned major-release migration
  window; it receives compatibility/security fixes only.
- `RenderStrategy` remains as a deprecated, Graphics-like callback signature so
  existing explicitly annotated strategies stay assignable. New code should use
  `EngineNeutralRenderStrategy`, whose first parameter is `RenderGraphics`.

## Glossary

- Interaction target: the hit-testable overlay descriptor (geometry + metadata) registered with the render interaction target registry.
- Interaction handler: the callback registration for a target id (or pattern) + event type that receives normalized `render.pointer.*` payloads.

## Example: Overlay Interaction Flow

```ts
import core, { createRenderInteractionPointTarget } from '@asyra/core'

const handleTarget = createRenderInteractionPointTarget({
  id: 'gradient-handle-1',
  type: 'gradient-handle',
  center: { x: 120, y: 80 },
  radius: 6,
  zIndex: 100,
  capture: 'pointer-block-input'
})

core.registerRenderInteractionTargets(handleTarget)

core.registerRenderInteractionHandler('gradient-handle-1', {
  eventType: 'pointerdown',
  handler: ({ payload }) => {
    // Begin overlay drag using payload.position + payload.modifiers
  }
})
```

## Validation Checklist

- Replacing render adapter does not require non-render package changes.
- Render output matches state after load, undo/redo, and tool interactions.
- `@asyra/render` imports no Pixi SDK or concrete engine package.
- `@asyra/render` and `@asyra/render-engine-pixi` do not depend on one another.
- A custom engine passes the shared contract adapter without framework package
  changes.

### Native-resolution inspection

`captureElementSnapshot(elementId, maxDimension, options)` forwards optional
`nativeResolution` and target-local `region` through Core and Render to the engine.
Native captures use one output pixel per local unit; fractional bounds are enclosed.
A region must be finite, positive, and inside the target. Oversized native captures
fail before extraction instead of downsampling. Existing explicitly bounded captures
without `nativeResolution` retain their scaling behavior for other consumers.
The query changes no canonical state or viewport and caches no images.

The viewport RenderContainer projects `transformGroup: true` through ordinary
engine-neutral object properties. It is an optimization hint, not authored Group
state; engines may ignore it while preserving output. Screen-space layers keep
their current registration and remain outside the camera transform domain.

## Presentation bounds

`RenderObjectRuntime` owns lazy local-content measurement for a bound object.
Selection world bounds and `measureElementContentBounds` share that measurement
through the existing engine `local-content-bounds` capability. A clean read does
not query the engine or revisit descendants. Each world read projects the cached
local rectangle with the current transform; pan, zoom and ancestor-only motion
do not invalidate descendant-local bounds.

Own draw/mesh geometry changes invalidate that object and its ancestors. Child
transform, dimension, visibility, renderability or alpha changes invalidate
ancestors; attach, remove, reparent and destruction invalidate affected parents.
Multiple changes before a read coalesce. Mesh material-only changes retain bounds.
Pending draws are delivered before a dirty measurement, without a nested Render
frame. Invalid native bounds throw and are never cached. Cache ownership is weak
and object-local; new attachment cannot reuse a previous runtime measurement.
Engines without local-content measurement use their existing world-bounds query.
The logical `getLocalBounds` used for pre-engine diagnostics remains independent
of native queries and does not trigger draw delivery.

## Workspace region lookup

`Render.getElementIdsInBounds(bounds)` settles pending projection and queries the
current workspace in document coordinates. Core exposes the same method; App
code does not inspect engine objects. Missing runtime/local-content-bounds
capability rejects explicitly. Results are visible, renderable projected
identities in child-before-parent document order. Bounds intersections are
conservative candidates, not path-level hit tests or occlusion decisions.

Render owns a lazy multilevel spatial hash with one cell per indexed node and
query purpose. It supplies ordered candidates for workspace queries. Engines
can perform precise point picking on those candidates. Viewport culling alone
does not cover queries outside the visible canvas.

Workspace coordinates include the workspace origin and exclude camera pan and
zoom. `RenderNode.getTransformRelativeTo(ancestor)` returns a detached affine
matrix and rejects an ancestor outside the parent chain. The query shares
workspace transforms across interaction and content lookups. Each purpose
retains its own measured extrema and last indexed translation.

On the next lookup, settle ancestor transforms before pending leaf translations.
Reuse unchanged linear extrema with the current absolute translation, preserving
the arithmetic of `getBoundsRelativeTo`. Returning to the last indexed position
before a lookup needs no relocation. Geometry changes still invalidate local
measurements even at the same position. Linear changes can affect descendants.
Independent changes remain pending when an ancestor keeps its workspace
transform, including during reparenting. A new membership or order invalidates
document ordering separately. Removal retires a member and replacing or
disposing of the workspace retires the query. No query state is serialized.

Permanent checks cover `region-index.test.ts`, `region-invalidation.test.ts`,
`scene-region-query.test.ts` and Design's `indexed-design-query.spec.ts`.
The `region-query:bounds-read` counter counts fresh local projections.
Relocations using retained extrema still write the spatial index. Tests count
those writes separately from measurements, order visits and candidate checks.

## Explicit projection identity

RenderObject accepts an optional immutable `projectionIdentity` with a nonempty
`visualId` and optional nonempty `elementId`. Hit/hover handoff resolves the
entity ID when supplied, otherwise the visual ID, independently of display
labels. Ordinary nodes without this metadata retain their existing label-based
interaction behavior. Invalid identity assignment leaves prior metadata intact.
Render owns the abstract handoff; Preset owns spatial record reconciliation.

## Spatial query facade

The optional spatial-query capability exposes `projectSpatialPoint`,
`getSpatialRayAtClientPoint`, `raycastSpatial`, `convertSpatialPoint`,
`getSpatialBounds` and `pickSpatialAtClientPoint`. Render resolves registered
`projectionIdentity.visualId` values and maps hits to `SpatialHit` with optional
entity/source-instance identity. Unknown, ambiguous or retired identities reject.
Core delegates the same named methods; neither facade exposes engine handles.

Only the client-point methods convert actual DOM bounds to logical surface
coordinates. Zero-sized or outside half-open surfaces yield null; unsupported
engines reject before conversion. `SpatialPick` distinguishes an eligible screen
overlay from a spatial hit, with overlay precedence. Legacy
`getElementIdAtClientPos` retains its surface-coordinate contract. Queries do not
publish document, history, selection or solver state; Apps route accepted intent
through their existing Features.

### Workspace snapshots

`captureElementSnapshot` accepts the actual current workspace identity for a bounded
overview through the existing scene container. It preserves root transforms and
order without moving canonical nodes or capturing viewport/selection overlays.
Workspace native-resolution/region capture and an empty scene are unsupported;
explicit element snapshots retain their existing detail behavior. Target resolution
is local to snapshot and does not add the workspace to ordinary element lookup.

## Strategy changes

On successful strategy registration or removal, the active scene projection
queues matching retained elements for the existing frame flush. Repeated
changes to the same element coalesce. The mirror supplies current computed
data without rereading Scene Tree or rewriting the document.

## Layer registration

`Render.setLayerOrder(name, zIndex)` updates the cached evaluation order and
the attached visual roots together. A finite order applies to a registered
`RenderContainer`. Missing names and callback-only registrations reject the
request. Equal values keep registration order. A repeated value schedules no
work. A changed value requests a frame and preserves the existing handles.
The registry takes the initial order from `registration.zIndex` and retains the
original registration as the receiver for `shouldUpdate` and `update`. The same
effective order drives updates, root attachment and frame diagnostics.

Identify the App or builtin owner and register through Core's
`registerRenderLayer`. Keep engine-specific primitives inside the render adapter.
Verify ordering, update timing, visibility transitions and cleanup through
`unregisterRenderLayer`. Test that teardown and repeat registration leave no
duplicate drawing or stale subscription. Extend the owning abstraction when a
required operation is missing.

### Trace one layer evaluation

The [public layer contract](../../../public/reference/packages/render.md#state-driven-custom-layers)
distinguishes skipping an update from reporting an unchanged result. Follow
the [Core binding](../../../../packages/core/src/apis/create-apis.ts) to the
receiving [Render instance](../../../../packages/render/src/render.ts).
The [facade test](../../../../packages/core/src/__tests__/registration-facade.test.ts)
checks that Core forwards `shouldUpdate`. The [pipeline test](../../../../packages/render/src/__tests__/canvas-pipeline-diagnostics.test.ts)
checks the `bypassed` outcome. Check the individual registration to determine
what work that saves.

- [Preset SpatialLayer](../../../../packages/preset/src/spatial/spatial-layer.ts)
  supplies the predicate. Its [camera burst test](../../../../packages/preset/src/__tests__/spatial-layer.test.ts)
  submits 60 camera changes after initial setup. It checks one invalidation,
  the last camera position and zero mesh updates. A pending model change
  still reaches the mesh.
- [Design's area selection setup](../../../../apps/asyra-design/src/init/capabilities/init-area-selection.ts)
  registers an [overlay](../../../../apps/asyra-design/src/render-layers/area-selection-render-layer.ts)
  through [createOverlayLayerRegistration](../../../../packages/render/src/layers/overlay-layer.ts).
  This registration has no `shouldUpdate`. With an active selection, `update`
  projects both endpoints before comparing the drawing signature.
  The [App tests](../../../../apps/asyra-design/src/render-layers/__tests__/area-selection-render-layer.test.ts)
  call `update` directly. They check pan, scale and clearing on selection end.
  The unchanged case proves no second clear. A claim that projection was
  skipped would require counting projection calls through layer evaluation.

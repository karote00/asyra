# Package: @asyra/preset

## Instance ownership

Bind selection subscriptions, data channel projections and overlay rendering
to the configured Core. Keep the same dependency graph across callbacks and
dispose subscriptions with that runtime. A sibling editor may use the same
element IDs and strategy names.

## Responsibility

Provide selectable official framework defaults and preset-owned render-engine
profile policy before Core startup. Preset does not own app policy or runtime
readiness.

Preset also owns official vector-editing presentation defaults shared by the
installed editing layer and an app using that preset: vector point and segment
selection-id encoding, plus synthetic handle derivation for missing control
points. These helpers do not create canonical vector data or move editing
policy into Utils.

The official Vector component accepts the existing canonical render snapshot
without requiring a new coordinate-space marker. Its render strategy derives
engine-local draw geometry on a geometry/style miss and declares the generic
transform-only property capability for position, dimension, rotation, scale,
and skew. Transform deltas retain existing path/fill/stroke/hit geometry;
selection and path-edit overlays continue to follow the same Render result.

Vector contours are projected into disjoint filled regions according to their
explicit nonzero or evenodd rule. The same retained coverage supplies mesh
triangles and hit testing. Curves remain canonical editable controls; existing
render-only adaptive subdivision uses a 0.05 local-unit flatness bound and a
16-level recursion guard. Geometry preparation is retained by immutable points,
segments, networks and fill rule. Fill-only edits replace material; transforms
do not rebuild coverage or paint. Empty/no-fill coverage is not replaced by a
bounding rectangle. The fill mesh precedes the vector's base-stroke projection.

All vector paint uses the neutral mesh paint contract. One solid layer uses
the existing constant color/alpha paint without a parameter texture. Ordered
multiple layers use the material descriptor, including solid,
linear, radial, angular and diamond modes, alpha layers and hard stops. All
faces share the actual local geometry bounds as their material coordinate domain.
No topology-dependent native/raster routing, dimension equality admission,
source snapping or CPU color image is used. Canonical data and shared references
remain unchanged. Engine-owned parameter resources are shared for their live
reference-counted lifetime; renderer internals remain behind Core APIs.

Fill and Stroke child-record adapters preserve sparse patches. They do not
expand creation defaults into updates of existing children; component defaults
supply initial values and canonical setters own change/Undo records.

## Public Contract

```ts
import {
  applyPreset,
  PresetCatalog,
  PresetDefaults,
  PresetProfiles
} from '@asyra/preset'

const result = applyPreset(core, {
  profile: PresetProfiles['2D'],
  defaults: [PresetDefaults.BASIC_SHAPES, PresetDefaults.SELECTION]
})
```

- `profile` selects only preset engine policy.
- `defaults` selects only official product modules.
- `applyPreset(core)` selects profile `2D` and all eight available defaults.
- Omitting `defaults` selects all available defaults for every profile;
  `defaults: []` installs none.
- Explicit defaults are set-like input. Duplicate, unknown, or unavailable ids
  fail before mutation. Preset expands public dependencies and installs in
  catalog order.
- The returned `PresetApplyResult` contains only `profile`, `presetEngineId`,
  `selectedDefaults`, and `appliedDefaults`. It and its arrays are detached and
  deeply frozen; it is not a lifecycle handle and exposes no disposer.

`PresetProfiles` contains `2D`, `3D`, `HYBRID`, and `CUSTOM`. `2D`, `3D` and `CUSTOM`
are available. `HYBRID` remains unavailable and fails before mutation. `2D`
registers the Pixi provider; `3D` registers the deferred spatial provider;
`CUSTOM` registers no provider. Official profiles reject an existing provider.

For `3D`, select explicit defaults from `INPUT`, `SELECTION`, and `UI_CONTEXT`,
or use `defaults: []`. UI Context expands its existing Selection dependency.
The same default installers own events, channels, System Context, Selection and
UI definitions. The spatial profile omits the 2D selection overlay and installs
the canonical scene-to-render projection in the same prerequisite lifetime.
Its UI installer binds existing computed references and hierarchy IDs to UI
Context's incremental projection. Preset forwards applied detail; UI Context owns
selected input lifetime and field dependencies. Neither the App nor Preset
rebuilds a selected-record array during movement. Both profiles receive applied
computed fields whenever UI Context is installed. A selected group retains a
single computed input and local content union. Child geometry invalidates
affected ancestors. Translating the root reuses that union. During Undo and
Redo retain dirty dependency keys until settlement and read final values once.
Interactive presentation events expire at dispatch. Ordinary hierarchy edits
batch until settlement. An explicitly immediate local structural dependency
can update the list during creation without sending anything to peers.

A 2D installation with the Input default can set `pointerMoveDuringDrag: false`
when it consumes drag samples through Input System and ignores engine hover
while dragging. System Context's `mouseDragging` observable controls Pixi move
targeting. Apps needing live drag targets keep the default. Verify ordinary
hover and explicit picking before, during and after the session.

The shared `normalizeGroupSelection` helper consumes direct parent IDs and
group sizes before selection. `groupSelectionRelations` derives ancestor and
descendant hints for visible rows without writing selection. Scene Tree already projects applied properties in this
flow, so 3D does not install a duplicate canonical PROPS observer.
Render and immediate UI share the applied batch reader for one dispatch.
The vector strategy accepts a distinct X/Y pair in either order. Render offers
eligible rows to the engine together. Refusal keeps each individual position
update. Scalar, repeated, mixed and debugger-observed edits retain ordered
dispatch. Each accepted row updates the retained graphic and spatial queries.
With the 2D UI Context default, `core.getUIProperty('selectionBounds')` reads
the current axis-aligned workspace rectangle (`x`, `y`, `width`, `height`).
An empty selection yields `null`. Geometry includes selected hidden and locked
elements. Hit testing and edit permissions are separate policies. Subscribe
through `core.onUIPropertyChange('selectionBounds', callback)` for the completed
result. The projection tracks nested transforms and group contents. One
affected computed batch produces one measurement, including drag previews.
Viewport changes only reproject that rectangle. The selection overlay consumes
the same result. With the standalone Selection default, presentation geometry
supplies the outline. Single-vector and independent hover outlines still
depend on path topology.
The applied-event adapter retains canonical detail envelopes and their order;
only public event shapes missing the scene-change envelope require adaptation.
Element-list projection admits only metadata/hierarchy dependencies, so position,
rotation and geometry updates do not read list rows. Selected inspector consumers
still receive those original changes through UI Context's dependencies.
Apps register product computations, not selection mirrors or recompute queues.
Omitted defaults still resolve to all eight and reject with `INVALID_OPTIONS`;
unsupported selected/applied defaults are identified before mutation, never filtered.
Optional `spatial: { lighting?, softwareShadowFallback?, batchMeshes? }` settings are 3D-only,
validated and detached before installation. `SpatialLighting` and
`SpatialPresentationOptions` are neutral types. Apps retain light values, Camera
angles/modes and scene policy; provider/platform callbacks remain CUSTOM-only.
The spatial SDK loads only during asynchronous engine initialization, with no
fallback after import/WebGL failure. Separate runtimes own separate engines.

`PresetDefaults` contains, in canonical order:

1. `BASIC_SHAPES`
2. `CONTAINERS`
3. `VECTOR`
4. `INPUT`
5. `SELECTION`
6. `VECTOR_EDITING`
7. `VIEWPORT`
8. `UI_CONTEXT`

`VECTOR_EDITING` publicly requires `VECTOR` and `SELECTION`; `UI_CONTEXT`
requires `SELECTION`. Property, event, channel, projection, observer, and
subscription prerequisites are private and never appear as selectable ids.

`PresetCatalog` is deeply frozen. Profile entries expose `id`, `available`, and
`presetEngineId`. Each default describes its `id`, `available` status,
`requires` dependencies, `provides` capability groups and eligible `profiles`.
The last two arrays describe the default before installation. Capability groups
summarize contributions without exposing private registrations. For example,
Input contributes input events and properties. It supplies no renderer or
document channels. The request resolver checks these same profile lists after
dependency expansion. Read `appliedDefaults` for the canonical installation order.
Catalog engine ids are diagnostics, not dynamic-import paths.

Official managed-property names have one public typed owner:
`PresetSystemPropertyKeys`. The viewport, input, selection, and vector-editing
group exports retain responsibility boundaries; `PRESET_SYSTEM_PROPERTY_KEYS`
is derived from the flattened object for cleanup and lifecycle iteration. Apps
that install these Preset defaults reuse the exported keys rather than declaring
parallel string constants. App-only properties remain app-owned.

## Native typography value contract

`TEXT_PROPERTY_VALUE_SCHEMAS` exposes immutable, standard JSON Schema constraints
for the existing native text fields. `TEXT_PROPERTY_SCHEMA` validators and public
App declarations consume the same owner constants; defaults alone do not describe
valid enum/range values. The value contract does not imply target capability or
permission and adds no state, registry, execution API or AI dependency. Existing
valid-write and invalid-load fallback behavior remains unchanged.

## Composition Order

```text
resolve and validate strict request
-> install selected default dependency closure in catalog order
-> bind the profile-owned provider when profile is 2D or 3D
-> publish frozen PresetApplyResult
-> app uses ordinary Core APIs for optional customization
-> core.start()
```

All customization and any app-owned provider binding must finish before the
first `core.start()`. A custom engine uses `profile: CUSTOM`, followed by
`core.setRenderEngineProvider(() => engine)`; custom providers never pass
through preset.

## Failure and Cleanup

`PresetApplyError` exposes one stable code from `PRESET_APPLY_ERROR_CODES`:

- `INVALID_OPTIONS`
- `UNKNOWN_PROFILE`
- `UNAVAILABLE_PROFILE`
- `UNKNOWN_DEFAULT`
- `UNAVAILABLE_DEFAULT`
- `DUPLICATE_DEFAULT`
- `COMPOSITION_CLOSED`
- `ALREADY_APPLIED`
- `ENGINE_PROVIDER_CONFLICT`
- `DEFAULT_INSTALL_FAILED`
- `CLEANUP_FAILED`

Validation failures mutate nothing. Installation or provider failure rolls back
all acquired preset-owned resources in reverse order. If cleanup fails, the
error reports frozen `completedCleanup` and `pendingCleanup` arrays plus the
original cause. The next apply on that Core retries only pending cleanup before
new validation or mutation.

A successful apply is permanent for that Core composition. A second apply
fails; apps customize successful defaults through ordinary Core APIs.

When Core exposes `registerRuntimeCleanup`, successful apply transfers its
retained cleanup entries to that lifecycle owner. Core invokes them after
canonical/graph retirement. Preset attempts every remaining resource in reverse
order, skips completed entries, and reports `CLEANUP_FAILED` with the first
cleanup cause and frozen completed/pending keys. The apply result stays a frozen
description, not a disposer. Complete reset may leave an already-retired layer
unregister as an idempotent no-op; no old resource is reactivated.

The old Core is never reopened or removed from the successful-apply guard. A
fresh successor may apply the same profile/defaults once. Failure to register the
lifecycle handoff follows ordinary failed-apply rollback. Older adapters without
this capability preserve existing apply behavior, but do not claim complete
runtime replacement support. Preset does not coordinate Core reset or own App
recovery policy.

## Ownership Boundary

- Core owns composition lock, registration graph, provider facade, startup,
  default renderer, and teardown facade.
- Render owns instance-local abstract provider storage and engine orchestration.
- The concrete engine package owns SDK runtime and resources.
- Preset owns the fixed catalog, official module installers, private
  prerequisites, profile policy, apply result, failed-apply rollback, and
  retained cleanup of successful installation resources.
- App owns which preset choices to request and any later Core customization.
- The preset-owned applied-event subscriber routes completed canonical add,
  remove, scalar, ordered batch, and record-patch envelopes to the matching
  public Render scene-tree store operation without composing or retaining a
  snapshot. Scene Tree structural batches arrive through `SCENE_TREE_CHANGED`
  once after their canonical handoff, before a dependent mutation; computed
  events use the existing local route. Shared-channel echoes do not render again.
  For default Core, applied property details already reach Scene Tree before
  shared delivery. Preset skips that field echo, preserving independent local
  values. Structural property changes still resolve by ID. Injected Core
  runtimes retain their own channel-driven projection.
  Both local structural consumers filter the Scene Tree instance-local
  `projectionOwner` symbol. UI receives that same ordered evidence at the outer
  transaction end by default; explicit immediate previews flush the same scoped
  sequence once before outer completion. Shared echoes cannot reorder hierarchy.
  ADD and REMOVE forward canonical `parentId` and sibling `index`
  unchanged so Render can maintain exact parent membership and order. Scalar and
  batch routes preserve each canonical `raw` or `computed` owner together with
  its complete before/after evidence; Preset does not infer ownership. It records
  the structured Render projection outcome for bounded diagnostics. Initial
  registration and every re-registration install the
  observer first and then invoke the public Render full-rebuild route so changes
  committed during an observer gap cannot leave stale output. Its idempotent
  disposer clears Render projection state and every Scene Tree-projected visual
  node once, including their abstract engine handles/resources. If the rebuild
  fails, registration fails and the existing cleanup rollback unregisters the
  observer and clears any partial projection. File-load completion invokes the
  Render rebuild through a synchronous lifecycle handler so a rebuild failure
  propagates to the caller; UI-context and vector-editing file-load work remains
  on their separate observer route.
- The preset-owned UI-context Scene Tree observer derives
  `flattenedElementIds` and `elementDataMap` from canonical Scene Tree state.
  Each exact Core/Factory batch projects once: structural changes update
  affected entries and hierarchy order. Retained subtree sizes allow unchanged
  flattened subtrees to be copied without another hierarchy walk; ancestry and
  membership changes invalidate affected sizes, and replacement/disposal retires
  the preparation. Array copying is counted separately from hierarchy visits.
  Display-property changes replace only
  affected entries without rebuilding flattened hierarchy, and unrelated
  geometry changes do not republish either projection. Validated file load
  remains the sole full canonical refresh; its depth-first index follows each
  canonical child list regardless of container type (including Frame and custom
  containers), preserving the same descendants and order as incremental updates.
  The same loaded rows seed retained parent/child order and subtree sizes, so the
  first structural edit after load does not perform another complete preparation.
  These values are App-facing
  projections only and never validate, repair, reorder, or become a second
  canonical hierarchy.
  The observer retains derived identity membership only while its exact published
  map and flattened-array identities remain current. Later structural batches
  update affected memberships without rereading unrelated rows. Complete ordered
  flattened identity output is still materialized once per structural publication.
  Proven fresh depth-first tail additions consume their admitted delta without
  rediscovering roots or traversing unchanged subtrees. This does not defer
  publication or mutate earlier snapshots. Interior edits revisit affected
  ancestry and copy unchanged intervals; invalidated or incomplete preparations
  require complete ordered derivation. Formal
  tests distinguish hierarchy work from necessary immutable output copying and
  preserve every intermediate result, observer isolation and replay semantics.
  Reseeding, foreign projection replacement, failure and disposal retire retained
  preparation; load replaces it with its new complete projection. Incomplete
  membership is not reused as a complete projection.

Preset must not accept app-provided installers, disposers, dependency objects,
engine ids, custom providers, extension callbacks, or replace semantics.

## App Customization Route

```ts
applyPreset(core)

core.removeComponentPropertyRelation('rect', 'fills')
core.unregisterRenderStrategy('rect')
core.registerRenderStrategy('rect', productRectangleStrategy)

await core.start(container, renderOptions)
```

Official config-mode property types can be inspected and redefined through
`core.getPropertyTypeDefinition()` and `core.redefinePropertyType()` after
`applyPreset(core)` and before the first `core.start()`. The successful property
owner transfers to the app while existing graph relations remain. Preset adds
no extension object, deep-import path, field mapping, or replace registry.
Constructor-mode types and complete capability replacement retain the explicit
unregister-then-define route.

## Release-Blocking Group Operations

`CONTAINERS` installs the single official invisible Group component and its
Render projection. Preset also exports the ID-driven Group adapters defined by
`../plans/completed/group-component-and-hierarchy-behaviors-plan.md`.

- The adapters use public Core/Scene Tree/property boundaries and never mutate
  hierarchy or computed data directly.
- `prepareGroupOperation(...)` and `prepareUngroupOperation(...)` produce
  canonical plans; `groupElements(...)` and `ungroupElement(...)` execute them
  inside one transaction. They resolve known IDs through Core local element
  reads with an invocation-local snapshot; they do not serialize the whole scene.
  Before-image ancestry for reparenting is acquired before the canonical move,
  and after-image reads use a new scope. No read cache survives the operation.
- The official invisible Group uses the engine-neutral independent transform
  domain. Official Group, Frame and Rectangle strategies project canonical
  x/y/rotation on creation and reload consistently with property updates; omitted
  rotation resets to zero. Reparenting a populated Group preserves descendant graphics and
  geometry, and hands off the existing render group rather than re-registering
  every descendant. Other Graphics and custom components keep their own policy.
  This preserves child geometry and avoids descendant transform work; it is not
  a texture cache or partial-frame renderer. Visible instructions still execute
  when a frame is requested, and render-group boundaries can split GPU batches.
- `moveElementsWithGroupGeometry(...)` delegates hierarchy validation/mutation
  to Core and performs coordinate conversion plus derived bounds-cache
  normalization when direct official Group membership is involved.
- Vector Group/ungroup/reparent updates contain only hierarchy and bounded
  element geometry values. They never include Vector point/control/segment/
  network record patches.
- `deriveGroupBounds(...)` and `normalizeGroupsForElements(...)` provide the
  one direct-child rectangle-union path. Explicit Group/Ungroup and
  identity-preserving reparent operations may apply the result deepest-first
  inside their transaction.
- Group `x` and `y` are canonical container translation. Group `width` and
  `height` are operation-produced snapshots retained for document
  compatibility; descendant-only geometry changes do not refresh those
  fields, rebase siblings, or walk ancestor Groups.
- A consumer that needs the current Group content bounds derives them
  read-only from current descendants or the current engine-neutral
  presentation projection. That projection does not write canonical data,
  create History, publish changes, or participate in persistence.
- The official drawable components and Group register positive local scale axes on their position property. Frame leaves these axes unregistered. A Group scale is inherited through the Render hierarchy without rewriting descendant geometry. Explicit Group width or height changes derive proportional descendant boxes in the same property transaction.
- Direct geometry updates normalize only when the explicit mutation target is
  an official Group and that operation's contract requires normalization.
  Selecting or hovering a Group remains read-only.
- `projectGroupGeometryPropertyUpdates(core, updates,
explicitGroupElementIds)` receives the caller-resolved official Group target
  ids explicitly. An empty Group-id list returns the updates unchanged without
  reading Scene Tree or computed data.
- Preset owns 2D coordinate normalization and direct-child Group bounds for the
  registered canonical `x`/`y`/`width`/`height` contract. Rotation, scale, or
  skew may participate only after the component, persistence, and Render
  contracts register the same canonical fields.
- Preset does not choose selected ids, register shortcuts or app commands,
  define post-operation selection, or own hover/click/hit/UI behavior.
- Apps may replace the official Group capability through the ordinary
  pre-start composition route without patching Preset internals.

## Validation Checklist

- imports are side-effect free;
- profile and defaults resolve independently;
- every module is independently selectable and private prerequisites dedupe;
- unselected modules install no product registrations or state;
- unknown, unavailable, duplicate, legacy, closed, conflict, and duplicate-apply
  inputs fail before mutation;
- failed apply leaves no stale registration, property, event, selection,
  channel, observer, subscription, layer, or provider;
- the root entry and 2D composition do not import the optional spatial runtime;
  the spatial SDK is deferred until 3D engine initialization; HYBRID remains unavailable.

## Pure Group bounds entrypoint

`@asyra/preset/group-bounds` exports `deriveGroupBounds` and `GroupBounds` without
loading Core, Render, DOM or component registration. It is the same bounds owner
used by ordinary Preset Group operations and server-side design preparation.
The entry depends only on `@asyra/utils/geometry-bounds` and its pure point
transform dependency; no Utils barrel or unrelated helpers may enter this graph.
The runtime root export remains available. Empty input returns zero bounds;
nonfinite geometry values are rejected. Rectangles retain their existing union
semantics. An oval may provide its existing type and rotation (radians); the owner
unions its analytic rotated extents while callers retain the original local
origin. Other rotated shapes are not certified by this optional oval contract.
This helper does not apply transactions, normalize hierarchy or register components.

## Optional shared spatial foundation

`registerSpatialSceneProjection(core)` from `@asyra/preset/spatial` installs
the existing canonical Render Scene Tree observer without installing drawing
tools. Call it during open composition when not using the 3D UI_CONTEXT
composition, which already installs this projection. Never install it twice. The ordinary Scene
Tree applied-event owner projects property changes once; this installer does not
add a second PROPS projection. Core runtime cleanup owns channel/subscription
teardown. Apps register their component render strategies and use
`updateSpatialMesh(graphic, changedFields)` to forward only supplied fields to
the retained mesh. They do not maintain a separate main-model render layer.

`registerSpatialMesh` is an optional ordinary component registration. Its
independent property owners expose position, rotation, scale, geometry,
appearance and selectability; `visible` remains canonical Scene Tree metadata.
Both generic and domain strategies forward only changed fields through the
registered direct-property hook.

Spatial data types and `RenderEngineCapabilities.SPATIAL` belong to
`@asyra/render-engine`. `@asyra/preset/spatial-contract` exposes detached,
immutable descriptor/shape/instance/surface admission and shape equality without
loading Core, Render, DOM or Three.js. The `spatialV0` property identity is
unchanged. Only owner-issued receipts bypass repeat numeric scans.

Ordinary retained updates use `updateSpatialDescriptor(previous, fields)`, also
used by the 3D engine's existing `spatialV0.<field>` input. The shared field
validator checks supplied values and their semantic dependencies before applying
anything. Unchanged geometry, instances and material values are not readmitted.
Pose vectors retain the handed-off value; no clone or freeze is needed for an
ordinary update. Equal values retain the previous descriptor. A kind transition
requires complete admission for the new kind. Camera direction/up and near/far,
texture UVs and distant-instance dependencies remain validated together.
The validator owns a static field-to-rule index. Sparse updates dispatch only
matching rules and their declared dependencies, once per rule; they do not scan
every mesh or camera field. Full admission still runs the complete rule set.
Native pose and placement-bound detail use the same individual position,
rotation and scale assertions directly. They do not reconstruct a descriptor
record or temporary field/rule Sets merely to validate those independent fields;
all supplied values pass before retained state changes.

`@asyra/preset/spatial-engine` exposes `ThreeEngine`, `createSpatialRenderEngine`,
its explicit platform/options seam, graphics helpers and texture resource store.
This concrete entry may load Three.js. The factory returns synchronously and
initializes asynchronously; its pure internal adapter loads the concrete engine
only during initialization. Retirement during loading rejects startup after
settlement and disposes the late delegate without publishing a surface. Import,
capability and initialization failures remain explicit; no fallback is installed.

`@asyra/preset/spatial` exports `SpatialLayer`, `SpatialBoundsOwner` and neutral
projection types, without importing a concrete SDK. `SpatialLayer` atomically
admits ordered visual records, coalesces model/camera submissions, retains mesh
identity and skips unchanged descriptors. Explicit visual/entity identity is
independent of display labels. Camera-only submissions never rewrite meshes.
`SpatialBoundsOwner` retains local shape extrema only for admitted immutable
shape receipts within its lifetime. It composes the current mesh and instance
affine transforms, then evaluates center and absolute-matrix extents once per
placement; permanent tests compare the result with all eight transformed corners.
It does not transform an intermediate instance AABB, which would overestimate
rotated nonuniform-scale results. Empty input returns `null`.

`updatePlacement(id, changes)` accepts the
initial shape/position/rotation and optional scale, then only changed placement
fields. It retains local geometry and the linear affine basis, so a position
change does not reprocess rotation, scale, material or a full mesh descriptor.
All supplied fields and finite resulting extents pass before retained state
changes. `removePlacement(id)` releases one placement; `dispose()` releases all.
The existing `measure` path still supports complete mesh/instance inputs.
Both paths return conservative presentation AABBs, not collision geometry. Disposal clears retained
state and rejects later use. Apps choose visible inputs, camera policies and
canonical data; root/2D and pure contract imports do not load the spatial SDK.
CUSTOM composition explicitly selects its provider; official 3D selects the
deferred spatial provider. Apps retain scene composition, stricter validation, lighting,
camera choices and interaction policy. Generic lifecycle conformance belongs to
Preset; App tests retain their rendering and product preservation obligations.

Directional shadow receiver offset follows the orthographic shadow texel size:
normal offset is 1.5 times the frustum width divided by map width, with a small
negative depth bias (-0.0001). This prevents planar self-shadow stripes when
the light covers a large scene; the provider retains cast/received shadows and
does not change canonical geometry or install application-specific exceptions.

### Spatial synchronization and screen paint lifetime

ThreeEngine owns the validity of retained projection state. Accepted hierarchy
commands invalidate structural attachment/order; a reconciliation retains
unchanged attachments. Visibility updates propagate only through affected logical
subtrees. Pose changes invalidate the affected visual matrices, coalesced until
query or flush. Material-only updates do not recompute pose matrices. Camera and
surface changes invalidate their own projection state, not every mesh. Repeated
queries against unchanged state reuse synchronized output; no full-scene detach,
re-attach or matrix traversal is performed for each projected point.

The engine owns scene/camera matrix synchronization and disables automatic root
updates in the driver. Instance-detail selection and transmission capture consume
those completed matrices. Standalone capture retains automatic matrix updates
when its scene/camera have not opted into explicit ownership. Structural
reconciliation may traverse the composition; it is not a steady-query cache.
Invalid mutations reject before altering admitted state; multiple active cameras
continue to reject until a valid visibility/hierarchy change resolves them.
Disposal clears pending invalidation and retained camera membership.

Accepted sparse engine properties update retained field storage without rebuilding
the complete property bag. Validation precedes any assignment, including mixed
screen/spatial changes. Native material assignment follows the same changed fields: a position update
does not reset color, optics, shadows or other material values. A material update
does not rewrite unchanged transforms. Content replacement alone initializes all
required material state. Bounds and conversion queries check retained attachment
membership from hierarchy reconciliation; they do not enumerate the scene for
each logical object. Detach, reparent and destruction update that membership
before queries. This engine guarantee does not imply that a caller's ID-to-handle
resolver is bounded; that separate handoff must also be measured.

Opaque batch synchronization merges adjacent or overlapping dirty matrix ranges
without uploading untouched gaps. Its retained bounds tree reduces each affected
ancestor once before a query or flush. Native WebGPU batches retain draw commands
while their matrix contents change; mesh replacement and instance-count changes
invalidate the command layout. Bundles remain dynamic so camera and material
bindings continue to update. These are derived native-work boundaries, not event
coalescing: every accepted field change remains ordered, including A-to-B-to-A.

The screen graphics bridge consumes independent paths after paint. Immediate
opposite fill/stroke operations share the just-painted path, in either order;
new geometry starts a new path while preserving the prior pen endpoint for
continuation. Repeated identical paint operations do not repaint consumed
geometry. Clear, failed drawing and disposal release emitted resources. These
rules preserve the existing Render operations and one-device-pixel stroke limit.

### App-directed spatial camera controls

The optional spatial entry supplies pure perspective mechanisms:
`moveSpatialCamera`, `panSpatialCamera`, `orbitSpatialCamera`,
`lookSpatialCamera`, `dollySpatialCamera`, `zoomSpatialCamera`,
`projectSpatialCamera`, `fitSpatialCameraBounds` and `frameSpatialCameraPoints`.
`readSpatialCamera` reuses shared admission and `spatialCameraDistance` measures
an accepted view. Inputs and results use neutral spatial types; there is no SDK
or browser dependency in the control implementation. Invalid operations throw
before publication. Only perspective projection is supported.

Apps supply numeric deltas, polar limits, FOV/aspect policy, logical CSS viewport,
selected bounds/points, padding and clipping margins. Point framing uses an
oriented view-space prism; bounds framing uses corner constraints. Empty valid
fit input preserves the Camera. These helpers choose neither App mode nor angle.

`SpatialCameraPresentation` holds one admitted target. `retarget` replaces it;
`advance` consumes the current Camera plus explicit progress and App tolerance /
reduced-motion policy. `cancel` retires the target; `dispose` clears it and
rejects future work. Invalid retarget/advance preserves the accepted target.
Follow supplies the current target pose through this same contract. The owner
has no clock, timer, document reads/writes, history or mesh publication.

## Optional ordered batches

Import `@asyra/preset/batch-actions` directly. This entry has no dependencies
on the renderer, Core startup or AI. A host can supply a Map or its own
`get(name)` registry. `batchActions` requires a nonempty list, unique nonblank
IDs and nonblank registered names. It binds handlers and captures argument
references once per item before any handler runs. A later call observes a
changed registry. Argument validation and authorization belong to the host.

`executeBatchActions` accepts already bound steps. Both paths await one step
at a time, check cancellation before each dispatch and propagate the first
failure. The returned list is frozen. Named results also have frozen wrappers,
with payloads owned by the caller. No retry, rollback or Undo unit is implicit.
Use host transactions for writes and omit the helper to supply another policy.

## Shared agent activity contract

`@asyra/preset/agent-activity` exposes version-1 semantic activity admission and
entity-scoped read projections. A connection declares structured, local,
cooperative or synthetic evidence. The archive adapter acknowledges the whole
validated batch before projection; a rejected write publishes no state.
Source sequence deduplicates replay, attempt numbers protect newer work, and
bounded presentation flushes notify only changed agents. The module creates no
provider connection, credential, task execution, reward grant or React state.
Apps own authorized transport, durable history, retention, source permissions
and scene policy. This optional subpath does not load a rendering engine.

### Shared vector coverage preparation

The vector coverage owner accepts the declared `nonzero` or `evenodd` fill rule
independently of paint. It produces disjoint filled faces and a matching hit
predicate from line/cubic contours; holes contain no filled faces and overlapping
interiors are emitted once. The default remains `nonzero` for existing compound
callers. Preparation preserves source anchors/controls; empty contours produce
empty coverage. GPU material integration must preserve these same coverage
semantics and must not select topology from the gradient mode or opacity.

## Full-shape spatial queries

The optional concrete spatial engine implements the separate spatial-query
capability. Ray hits use admitted full geometry and source instance transforms,
independent of distant-detail geometry or compacted visible slots. Queries borrow
owned geometry/material resources and create no GPU resources. Nearest hits are
ordered by distance, then current submitted visual/source-instance order.
Hidden/nonselectable visuals are excluded; opacity alone does not exclude a hit.
Interactive screen graphics precede scene hits. Bounds reuse owned local geometry
bounds and apply source-instance/world poses; no input or solver policy is inferred.
Apps consume the named Render/Core facade and retain action, capture and cancel
policy. These mechanisms operate through the selected spatial provider.

## Optional spatial content and presentation

`registerSpatialMesh(core)` explicitly registers `SPATIAL_MESH_SCHEMAS`,
`SPATIAL_MESH_PROPERTY_DEFINITIONS`, `SPATIAL_MESH_COMPONENT_DEFINITION` and
`SPATIAL_MESH_RENDER_STRATEGY` before startup. The exported definitions remain
customizable through ordinary Core registration. They do not install a camera,
navigation or tree UI. For an editor, compose the 3D INPUT/UI_CONTEXT defaults
and use ordinary component registration, Feature sessions and common APIs.
`SpatialLayer.submit` remains an explicit external presentation input, not an
alternative canonical document or editor update path.

`SpatialMeshPropertyOwners` declares separate position, rotation, scale,
geometry, appearance and selectable properties. Geometry keeps shape, instances,
distant representation and surface together because they have joint validity
constraints. Visibility belongs to raw Scene Tree metadata. A position edit
contains only the position tuple and passes through ordinary computed detail to
the retained mesh. The adapter retains only input-dependency receipts for its
native output; it does not create a document snapshot. Geometry and appearance
updates forward only affected fields, including removals.

Runtime invalid values reject; invalid load uses schema defaults. Installation
failures reverse completed registrations. The returned cleanup is for open
composition; Core owns successful runtime retirement. There is no legacy
`spatial-mesh-data.descriptor` property or automatic migration.

Ray queries consume spatial-index candidates directly and examine the separate
unbatched mesh set only when needed. They do not walk the complete logical scene
after the index has already rejected unrelated members. Screen queries retain
their own candidate set. Instance-detail evaluation visits only meshes that
actually declare distant instances, and does no work when none exist. Attachment, visibility,
material batch transitions and destruction preserve hit identity.

Neutral instances require unique stable IDs, normalized local quaternions and
optional positive scale; mesh scale is applied once after each instance pose.
`castShadow` and `receiveShadow` default to false independently of selectability.
Apps supply explicit lighting colors, intensities, positions, shadow range and
software-renderer policy. Invalid lighting rejects before driver allocation.
The shared default lighting is neutral; each existing App supplies its own style.

Distant geometry has `maxError` and optional `pixelError` (default 2 physical
pixels). Retained detail depends on current world pose, placements, full geometry,
view/projection, height, DPR and both error values. Hidden meshes resume with
current inputs. Material/pose/instance-count changes retain unchanged geometry
and material ownership; capacity changes retire only old instance buffers.
Full-shape bounds and queries remain independent of detail selection.

`SpatialPosePresentation` interpolates one admitted position/quaternion/scale
target from caller-provided progress and tolerance/reduced-motion policy.
Retarget replaces, cancel drops and dispose retires the target. It owns no time,
canonical state, geometry or scheduling. Camera choices remain App-owned.

## Generic spatial editing and restricted assets

`@asyra/preset/spatial` exports `transformSpatialPose`, `previewSpatialEdit` and
`resolveSpatialEdit`. Commands translate in world space, rotate about an explicit
axis in local/world space, apply positive scale where permitted, or admit an
absolute pose. Translation can project onto supplied orthogonal plane axes and
snap relative to a supplied origin/positive two-axis spacing; half-grid ties use
JavaScript rounding toward positive infinity. Preview values are detached and
immutable. They contain target ID/revision, never a canonical document copy.

Apps own target authorization, revision, preview lifetime/cancel, validation and
Feature routing. Resolve immediately before the existing finite transaction:
stale/deleted targets, revoked scale capability or rejected App constraints return
neutral rejection; an equivalent pose returns `unchanged`. No helper owns a
transaction, session, clock, history or persistence. Office uses these mechanisms
for its existing half-unit placement/proposals. Sim uses absolute transforms for
original-part preview/acceptance, retaining its stricter placement validation.

`@asyra/preset/spatial-assets` exports `decodeRestrictedGlb`, `GLB_LIMITS`,
`VisualAsset` and `RestrictedGlbPreviewWorker`. This optional entry preserves the
existing `restricted-glb-v0` subset, baked complete triangles, bounds, appearance
and SHA-256 source identity. Unsupported external resources, compression,
textures, animation and skins reject; there is no network fetch or GPU startup.
Root/2D imports do not import this entry. The Worker owner requires an App-supplied
Worker factory; Sim retains its bundled worker script. It owns request IDs,
result admission, cancellation, five-second deadline and termination. Source
bytes, archive receipts, domain/solid analysis, canonical acceptance and storage
acknowledgement remain App-owned. No transaction spans decoding.


### Camera orientation and optional constraints

Spatial camera descriptors accept an optional finite nonzero `up` vector, which
admission normalizes and detaches; omission uses world Y. Direction and up must
not be parallel. Explicit orientation supports exact vertical and inverted views.
Projection, picking, local movement, pixel pan, fitting, presentation roll and
camera-only layer comparisons consume the same frame.

`orbitSpatialCamera` and `lookSpatialCamera` default to unrestricted rotation
when polar limits are omitted. World-Y yaw and local-right pitch preserve the
view frame through both poles. Callers may supply `minPolar` / `maxPolar` in the
inclusive interval `[0, Math.PI]`; `maxPolar: Math.PI / 2` provides an upright
horizontal floor for orbit. Explicit constraints select the bounded world-up
policy; they are not inferred from an App name or active tool.

### Incremental spatial fields and optional mesh batching

`presentSpatialMesh` retains one logical RenderMesh per ID and accepts optional
`changedFields`. `SpatialFieldKeys` maps admitted descriptor fields to independent
engine object properties. These use the existing shared object update path;
Three merges the supplied fields into retained spatial state. Full spatial
descriptors belong to initial admission or explicit replacement, not ordinary
field updates. Native position/rotation/scale changes retain that object's
descriptor and queue only its existing matrix/batch update. They do not recreate
the descriptor, inspect unchanged geometry/material, or mutate another object's
shared input. Position-only changes retain native local and world linear matrices,
updating world translation from current local and parent values without accumulated
offsets; mesh content has a fixed identity local transform. Pending full pose,
attachment or content updates supersede translation-only synchronization. Queries
consume synchronized matrices before picking or bounds observation; retirement
removes pending work. Actual rotation/scale changes recompose the matrix.
Placement bounds also retain their
origin-relative linear extents until shape, rotation or scale changes, applying
current translations without accumulated offsets. Custom descriptor readers
retain their admission contract.
No separate 3D adapter is required.

The 3D-only `batchMeshes` option defaults to false. When enabled, the Three
provider groups equivalent opaque geometry/material output into internal
instance draws while retaining logical handles for queries and edits. Authored
instances, distant representations and surface/optical or transparent output
retain their existing rendering paths. A placement edit updates only its slot
and dependent bounds; material/shape changes may migrate groups. Buffer growth
and first allocation are distinct from steady-state changed-slot uploads.
Retired slots are reusable and batch resources are disposed with their group.
Pose-only changes reuse the admitted placement without rereading geometry or
appearance fields. Pending geometry/appearance admission takes precedence over
pose-only updates in either delivery order. The spatial adapter enumerates only
supplied fields; it does not probe every descriptor field on each update.
It maps those keys directly to engine properties without constructing filtered
field lists or entry-pair arrays, retaining the original field values.
The retained bounds tree also narrows candidates for exact logical picking.
Each placement retains its origin-relative linear bounds. Position-only changes
add the current translation without transforming all geometry-box corners again
or accumulating translated bounds. Rotation/scale changes refresh that linear
result; shape migration and placement removal retire it with the owning batch.
After batch admission, the engine removes the redundant logical member Group
from the native draw scene. Render-pass traversal visits batch output rather than
every hidden source Mesh. The existing logical attachment index still owns
visibility, queries and edits; a transition to individual output reattaches the
Group. Native matrix updates retain their existing owner and world-space meaning.
`spatial-batch-traversal.test.ts` verifies bounded traversal with pose edits,
exact picking, material migration, ancestor visibility and detach/reattach.
The same engine retains empty screen-space graphics wrappers in the logical
composition without attaching them to the native draw scene. Drawing or clearing
screen content updates only its native ancestor branch, preserving logical
visibility, transforms and composition order. It does not readmit world batches
or scan the full logical hierarchy for each overlay redraw. Structural hierarchy
changes still rebuild the authoritative attachment/order projection. The native
traversal regression covers wrapped spatial members, nested graphics, drawing,
clearing, reordering, visibility and disposal as well as world batching.

### Spatial platform environment resources

`EnginePlatform.createEnvironment(driver)` optionally supplies the backend's
reflection render target. The spatial engine creates it lazily on the first
positive environment intensity, shares it across materials and releases it once
on destruction. Intensity, pose and camera updates do not regenerate it. Without
the factory, the existing WebGL studio environment remains the default; an
unsupported driver rejects requested reflection rather than silently omitting it.
This extension does not select another default backend or admit a candidate
coverage pipeline.

`EnginePlatform.createBatchHost()` optionally returns a unique group and an
`invalidate()` callback for one opaque instance batch. The batch owner attaches
its mesh to that group and invalidates only after that batch's slot, material or
membership changes. Camera motion does not invalidate retained commands. Removing
the last member detaches the host; capacity growth replaces its mesh within the
same host. The default path continues to attach ordinary meshes directly to the
scene. A retained backend must preserve normal opaque ordering, update camera
bindings and consume changed matrix ranges. Retained meshes disable whole-batch
frustum culling so camera movement cannot omit members absent from an earlier
command recording. Picking still uses the original per-member bounds and handles.

### Spatial backend selection

The official 3D composition accepts `spatial.backend: 'webgl' | 'webgpu'`.
Omission keeps the existing WebGL default; 2D never loads the native backend.
WebGPU is an explicit startup choice and requires a WebGPU-capable browser.
Unavailable native initialization rejects startup rather than silently switching
backends. A custom driver or WebGL bloom cannot be combined with this choice.

The deferred spatial provider owns asynchronous driver preparation, retirement
and failure cleanup, including retirement before the engine initializes. The
native platform supplies reflection targets and opaque batch hosts to the same
Three engine. Materials retain per-material tone mapping, background and overlay
output. Storage-backed instance matrices consume changed ranges; retained commands
are invalidated by affected batches only. Shared Render still schedules every
frame. Camera motion updates camera bindings; an idle App submits no frames.

Backend selection adds no document fields, App renderer, render loop, analytic
coverage resolver or temporal history. It does not resolve thin-feature aliasing
by itself. Admission, native lifecycle, handoff parity and complete-App tests are
owned by `spatial-lighting.test.ts`, `spatial-native-lifecycle.test.ts`,
`renderer-handoff.spec.ts`, `native-driver.spec.ts` and `instance-editing.spec.ts`.

## Gesture input

Use `withCanvasGestures(mappings, sessionName)` before input registration to
extend a primary pointer session with tap and drag. The default session is
`InputSystemEvents.INPUT_DRAG`. Supply left-button start, move and release
combinations. The helper preserves their App callbacks, modifiers and detail,
returns a new mapping and rejects missing phases. Gesture recognition and
thresholds remain in Input System.

Use `cameraGestureCombinations(callback)` for the seven two-contact updates.
The returned bindings cover pan, pinch and rotation alone and together in
that order. A combined update invokes the callback once. Read the center
and movement from `raw.pointer`, and the ratio and angle from `raw.gesture`.

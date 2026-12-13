# Package: @asyra/render-engine

## Responsibility

Engine-independent contract shared by `@asyra/render`, concrete engines, and
custom engine implementations.

## Owns

- engine/surface lifecycle and one-shot frame-scheduling contracts;
- semantic create, update, hierarchy, draw, resource, viewport, resize, and
  flush commands;
- engine-neutral queries for bounds, coordinate conversion, and hit testing;
- opaque object/resource handles;
- an opaque runtime identity returned from initialization for compatibility
  facades; the contract does not define or inspect its concrete SDK type;
- normalized pointer interaction events;
- capability identifiers and deterministic unsupported-capability errors;
- engine-independent contract-test utilities.

## Must Not Own

- Pixi, DOM, or another concrete engine SDK;
- framework state subscriptions, render layers, or feature decisions;
- a default engine singleton;
- speculative production modes without an implemented engine and formal use
  case.

## Public Surface

- `RenderEngine`, `RenderEngineProvider`;
- `RenderEngineCommand`, `RenderEngineCommandResult`, and the named command
  variants composed by `RenderEngineCommand`;
- `RenderEngineDrawOperation` and its named operation variants;
- `RenderEngineQuery`, `RenderEngineQueryResult`, and their named query/result
  variants;
- `RenderEngineObjectHandle`, `RenderEngineResourceHandle`;
- `RenderEngineInitializeOptions`, `RenderEngineInitializeResult`,
  `RenderEngineDestroyResult`;
- `RenderEngineInteractionEvent`, `RenderEngineInteractionListener`;
- `RenderEngineCapabilities`, `assertRenderEngineCapabilities(...)`;
- `UnsupportedRenderEngineCapabilityError`;
- `SpatialVector`, `SpatialQuaternion`, `SpatialShape`, `SpatialInstance`,
  `SpatialSurface`, `SpatialDescriptor` and `RenderEngineCapabilities.SPATIAL`.

Spatial data types are SDK-independent. Preset owns structural admission and
immutable receipts; App admission may retain a narrower product subset. The
current instance representation requires a nonempty unique `id`, local position
and normalized quaternion, with optional positive scale. Meshes also accept
positive scale and explicit independent shadow flags. App placement adapters own
conversion from narrower domain formats.

`initialize(...)` may be asynchronous. `execute(...)`, `query(...)`, and
`destroy()` are synchronous so render orchestration observes deterministic
command results and cleanup. `RenderEngineInitializeResult.runtime` is
`unknown`: adapters may forward its identity through an existing compatibility
API, but may not branch on its concrete type.

`requestFrame(callback)` owns one pending one-shot scheduling slot. A concrete
engine consumes that callback before invoking it, so it cannot become a
permanent loop; `cancelFrame()` prevents the pending callback. Scheduling never
draws by itself. Concrete output occurs only when Render submits the explicit
`flush` command.

The optional synchronous `updateObjectPositions(handles, rows)` accepts aligned
handle and field rows. Each row contains a finite X and Y, in either order.
An engine validates the whole input before writing. Returning false leaves
all targets unchanged so the registered strategy can use ordinary dispatch.
A successful call preserves order, geometry and handle identity. It neither
schedules nor draws a frame. The existing spatial `updateMeshCoordinates`
entry keeps its own axis contract.

The engine-neutral Graphics operations include a `poly` path primitive with
ordered points and an explicit close flag. It represents one linear path inside
one Graphics object; it does not merge canonical elements or introduce a
multi-object Render command. Concrete engines may translate it to their native
single-path primitive while curved topology continues to use the ordered
move/line/Bézier operations.

Stroke operations accept an optional engine-neutral `join`: `miter`, `round` or
`bevel`. Supplied values must reach the concrete renderer; omission preserves its
default. RenderGraphics rejects unsupported supplied joins before recording an
operation. This keeps pointed paths from acquiring an unintended miter extension.

## Capabilities

`RenderEngineObjectProperties.transformGroup` is an optional boolean hint for
an independent transform domain. It preserves child coordinates, painter order
and interaction identity. Engines may ignore the hint while producing identical
output; it is not a persisted document Group or a new capability requirement.
The Render adapter requests it for its camera container, not screen overlays.

The current contract exposes only capabilities backed by current formal cases:

- `objects`;
- `graphics`;
- `interaction`;
- `resources`.

Call `assertRenderEngineCapabilities(...)` before initialization. Missing
requirements throw `UnsupportedRenderEngineCapabilityError`; no adapter may
inspect a concrete engine or fall back to Pixi.

## Contract Testing

Import `RecordingRenderEngine` and `runRenderEngineContract(...)` from
`@asyra/render-engine/testing`. The adapter verifies lifecycle, semantic
commands, opaque handles, normalized events, capability failure, cleanup, and
instance isolation without depending on a concrete SDK.

## Dependency Boundary

- `@asyra/render` -> `@asyra/render-engine`;
- concrete engine -> `@asyra/render-engine`;
- no dependency between `@asyra/render` and a concrete engine;
- non-render framework packages do not depend on this package unless they own
  composition types.

### Optional retained transforms

`RenderEngineCapabilities.TRANSFORM_GROUPS` (`transform-groups`) advertises
support for the optional boolean `transformGroup` object property. Render
forwards this optimization hint only to engines advertising that capability.
Engines without it continue receiving ordinary position/scale commands; an
unsupported hint-only update sends no command. It is not a startup requirement
and does not change required-capability errors, painter order or coordinates.

## Mesh material descriptors

`RenderEngineMeshMaterial` is transient engine-neutral paint data for the mesh
`material` property. Its ordered fills are solid RGBA or gradient descriptors
(linear/radial/angular/diamond, start/end/optional side, ordered stops). RGBA
channels are straight values in [0,1]. UVs supplied with mesh geometry define
one object-local material domain across all triangles. These descriptors never
contain Pixi objects, document IDs, shape topology or editable canonical state.
The concrete engine owns GPU representation and resource lifetime. Omitting a
material retains existing solid mesh tint/alpha behavior. This is an additive
runtime property contract, not a saved-file format change.

## Detached text measurement

The optional `TEXT_MEASUREMENT` capability admits `measure-text` queries with a
`RenderEngineTextLayout`. The layout contains plain text and typography plus an
optional wrapping width. `RenderEngineTextMeasurement` returns native width,
height and wrapped lines without allocating a scene object or changing a document.
Text draw operations accept an optional `wordWrap` flag (true when omitted).
The Pixi adapter shares the typography/wrapping style between measurement and
native Text construction. Recording and spatial engines reject measurement
explicitly; consumers must check capability support through the Render/Core facade.

## Optional spatial queries

`RenderEngineCapabilities.SPATIAL_QUERIES` (`spatial-queries.v0`) is separate
from spatial descriptor rendering. `RenderEngineSpatialQuery` and
`RenderEngineSpatialResult` join the existing query/result unions. Operations are
`spatial-project`, `spatial-ray`, `spatial-convert`, `spatial-bounds`,
`spatial-raycast` and `spatial-pick`. `SpatialVector`, `SpatialRay`, `SpatialBox`
and `RenderEngineSpatialHit` remain SDK-independent. Engines return opaque
handles; Render maps them to explicit visual/entity identity.

Surface points use logical CSS coordinates. Projection returns NDC depth and
frustum visibility, with null point/depth at the eye plane. Outside half-open
surface bounds yields no ray/pick; invalid finite-vector or instance inputs
reject. Bounds are full-shape local/world AABBs; conversion applies the mesh and
optional source-instance pose once. Hits retain source index and optional ID,
never a compacted rendering slot. Recording and Pixi reject these queries with
`UnsupportedRenderEngineCapabilityError`. Existing 2D queries retain their meanings.

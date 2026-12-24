# Package: @asyra/render-engine-pixi

## Responsibility

Default Pixi implementation of the `@asyra/render-engine` contract. This is the
only package that owns Pixi SDK imports and concrete Pixi runtime objects.

## Owns

- Pixi `Application`, surface, root container, graphics, mesh, ticker, and
  event lifecycle;
- abstract command/query translation behind opaque handles;
- graphics, mesh geometry, viewport, resize, hit-test, and flush execution;
- gradient, raster-pattern, texture, and other concrete resource translation;
- normalized pointer events returned through the abstract contract;
- cleanup after complete or partial initialization.

## Must Not Own

- imports from `@asyra/render`;
- framework state subscriptions, layer ordering, or render strategies;
- framework target-id mapping;
- product feature decisions or app-domain interaction policy;
- custom-engine introspection or fallback routing.

## Public Surface

- `PixiRenderEngine implements RenderEngine`;
- `createPixiRenderEngine(): RenderEngine`.

For profile `2D`, Preset passes `createPixiRenderEngine` through
`core.setRenderEngineProvider(...)`. The Core-owned Render invokes that
provider during `core.start(...)`, creates one fresh engine, and owns its
runtime cleanup. Profile `CUSTOM` receives no provider from Preset. The
catalog's `presetEngineId` is diagnostic metadata, not a dynamic-import or
package-resolution path.

## Execution Contract

1. `initialize(...)` creates the Pixi application, canvas/input target, and
   root object handle. The result forwards that owned `Application` only as the
   contract's `unknown` runtime identity for legacy renderer-instance access.
2. `execute(...)` translates engine-neutral object, hierarchy, draw, resource,
   viewport, resize, and flush commands.
3. `query(...)` resolves bounds, coordinate conversions, and hit testing
   without exposing Pixi objects. Each hit test uses the owned application stage
   as its boundary root, including before the first pointer event and after
   Pixi's event system changes that root. Queries do not trigger a render or
   synthesize pointer events; no hit returns a null target.
4. Pixi pointer events are normalized to `RenderEngineInteractionEvent` and
   returned with an opaque target handle. Native DOM wheel input remains owned
   by InputSystem. Pixi wheel federation is disabled because wheel is not an
   engine interaction type; it must not traverse the scene for an unused target.
   The engine delivers targeted moves and never broadcasts global moves to
   every object. A consumer may bind move delivery to observable state.
   The engine releases the binding on failed initialization or disposal.
   Explicit hit tests and button events remain available even during suspension.
5. Framework frame scheduling uses one engine-owned browser animation-frame
   request. It never registers with or starts `Application.ticker`, so Pixi
   auto-render cannot bypass Render's dirty gate. It does not compare the browser
   frame timestamp with request-time `performance.now()`: input dispatched before
   a frame must not cause that frame to be skipped. The callback returns the
   delivered browser timestamp; only explicit `flush` invokes `Application.render()`.
6. `requestFrame(...)` owns one one-shot scheduling slot. It clears the active
   slot before invocation; a callback may request the next frame. Replacement,
   `cancelFrame()` and `destroy()` cancel pending requests and ignore obsolete
   callbacks even if already dispatched. No frame request remains while idle.
   Destroy releases all owned objects/resources (including engine-created mesh
   geometry while preserving shared textures), destroys the application, and
   returns deterministic cleanup counts.

When Render supplies an eligible vector batch, `updateObjectPositions` resolves
all owned handles and validates every XY pair before any native write.
The engine retains the last ordered handle resolution until object retirement
or a different submission. The partition owner separately retains one ordered
membership plan and discards it when the hierarchy changes. Neither retains
the caller's arrays or submitted positions.
A complete partition can move through one group transform when every member
has an exact common translation relative to its native position. Each target
must match independently, even when rows arrive out of order. Partial or
nonuniform blocks use individual position writes. Duplicate rows preserve
write order. Membership changes and individual position edits first restore
the affected block's logical child positions. Unknown handles still fail
ownership checks. Single-axis and mixed edits retain ordinary command handling.

Explicit stroke joins are forwarded from engine-neutral draw operations to Pixi.
An omitted join stays omitted, preserving Pixi defaults rather than assigning
`undefined` over a concrete default.

Consecutive complete, resource-free strokes made of move and line commands
can share a cloned Pixi context within one engine and flush. Matching includes
local coordinates, subpath boundaries, paint, width, join and batch mode.
Edits detach the affected graphic. The last user releases the clone. Context
fan-out is bounded to limit the cost of removing native event listeners.

For one batchable solid stroke, the adapter retains a native batch slot per
graphic. Pixi still tessellates each changed context. The adapter compares
vertex count, index count, topology, texture and every index before replacing
the packed attributes. The comparison uses a detached index copy because
Pixi reuses context storage. A mismatch rebuilds the group. All other draws
use the native graphics pipe. Keep the Pixi-specific graphics context and
batch update calls inside this adapter and rerun the Chrome raster tests
when changing the SDK.

Snapshot extraction encloses fractional local bounds in an integer frame before
Pixi rasterization, normalizing machine-precision noise at integer boundaries.
The resolution budget and returned bounds use that same frame. This prevents
fractional content from being truncated and keeps image coordinates consistent
with review metadata, without changing the target or viewport.

Unsupported capabilities and initialization failures do not emit fallback
surface output or a successful ready result.

Raster-pattern descriptors map source texels into normalized object bounds:
`scale: { x: 1 / width, y: 1 / height }` covers one complete object. The Pixi
adapter uses local texture space and converts texel scale into normalized
texture scale exactly once. Procedural gradients use the same mapping. This
preserves the vector contour's alpha and gradient across object sizes and zoom;
source texture dimensions and canonical geometry are unchanged.

## Dependency Boundary

- depends on `@asyra/render-engine` and `pixi.js`;
- does not depend on `@asyra/render` or another framework runtime package;
- non-render packages and apps do not import this package directly in the
  default composition path.

## SDK resource lifetime

The adapter uses Pixi 8.22.0 (manifest range `^8.22.0`, lockfile resolution
8.22.0). Native RenderGroup destruction destroys its InstructionSet, which
notifies the registered batch pipe to destroy and remove its per-instruction
batchers. The existing material batcher destroys its owned Shader bindings and
geometry; immutable shared programs remain usable by surviving owners.
This is the official SDK lifecycle, without a private-cache sweep or version
fallback. Ordinary reset/return to the RenderGroup pool retains reusable
instruction resources; final destruction releases them. Reparent and capture
do not destroy live owners.

SceneTree tombstones and history snapshots are separate model-owned restore
state. Deleting rendered content already destroys its native render objects;
undo reuses the canonical model and creates the necessary render objects again.
The SDK cleanup must not clear SceneTree restore data or surviving ungrouped
children. Release assertions observe owner references and destruction handoffs,
not immediate JavaScript heap, RSS or GPU-memory reductions.

## Validation

- the shared `runRenderEngineContract(...)` adapter runs against
  `PixiRenderEngine`;
- package-boundary tests reject `@asyra/render` imports;
- Pixi-specific tests cover lifecycle, commands, interactions, mesh/property
  updates, resource translation, application-ticker isolation, explicit
  single-flush rendering, and deterministic cleanup.

Ordinary Vitest commands exclude the browser probes. Start those proofs explicitly
with `HIERARCHY_PROBE_BROWSER=1 yarn workspace @asyra/render-engine-pixi vitest run --config vitest.browser.config.ts`. Supply
`HIERARCHY_HANDOFF_EVIDENCE_ROOT` as the absolute output directory from the
verified App hierarchy handoff tests. The retained-hierarchy proof validates
the recorded production source hashes before consuming those artifacts; it
does not default to a historical run. Run native GPU proofs without competing
browser/performance work and freeze source edits during measurement. Lifecycle
proofs distinguish reusable pooled owners from final disposal, and verify both
shutdown with an intervening frame and shutdown immediately after pool return.

## Retained navigation work

The optional `transformGroup` object hint creates an independent native transform
coordinate domain. Render requests it for the viewport; overlays remain outside.
Large ordinary containers use ordered transform partitions with at most 128
logical children per partition. Native render groups retain each partition's
batches, so camera motion changes transforms without vertex uploads and a local
geometry edit does not repack the whole scene. Partitions are engine-owned,
non-persisted containers; opaque handles still identify the original objects.
Reorder/reparent preserve logical painter order and world coordinates. Graphics
and Mesh child ownership stays direct, including native text children.

Supported value-identical gradient descriptors share one concrete resource per
live engine. The key includes type, texture space, ordered color stops, all
handles/centers, radii and rotation. Object-valued colors are not interned.
Closing a handle rejects further commands that reference it. A graphic keeps
its native paint until its drawing instructions and masked text have been
replaced or destroyed. The last release retires the resource. Engine teardown
releases graphics before closing any remaining handles.

Linear gradients with equal ordered color stops reuse the same live ramp
texture within an engine. Each placement keeps its own transform. Changing
stops can replace the texture without affecting other users. Radial, angular
and diamond gradients also depend on geometry when sampling pixels. Raster
patterns remain shape-specific.

In WebGL, textured graphics use Pixi's native texture batch. When an object
requests isolated drawing, the adapter breaks the batch before and after
that graphic. Clearing restores the requested mode for subsequent draws.

## Analytic mesh fill contract

A mesh material describes paint independently of tessellation. All triangles
share the supplied object-normalized material coordinates. Solid and gradient
layers compose in declared order with source-over alpha; linear, radial,
angular and diamond modes use the same stop and control-point definitions.
Equal-position stops are right-continuous, positions outside the stop interval
clamp, and degenerate handle bases use the first stop. Radial/diamond coordinates
use primary and secondary handles; an absent secondary handle is perpendicular
to the primary. Angular phase zero is the primary direction; a full turn wraps.

The concrete engine owns parameter upload, analytic pixel evaluation, batching,
reference-counted resources and cleanup. Parameter storage scales with stops
and layers, never element area. A custom shader per element that disables mesh
batching is not an accepted production route. Geometry, hit topology and
canonical state remain upstream responsibilities. Unsupported engine execution
fails explicitly; it never silently substitutes a raster or simplified fill.

Analytic batches use an engine-owned four-texture capacity instead of treating
the hardware sampler maximum as a shader-complexity budget. Overflow emits the
next ordered batch with all geometry and material data intact. The shared
material evaluator dispatches parameter reads; it is not duplicated per sampler.
Batches without analytic materials use Pixi's ordinary shader bits. Identical
ordinary shader sources and effective texture capacities reuse the SDK's program
cache, as analytic materials do. Each batcher owns its Shader bindings, not the
shared immutable program. Destroying one batcher must not destroy another's
program; native GPU programs remain owned by each renderer/context and are
recreated after context loss. Changing capacity or source selects a different
program. Switching programs within an instruction sequence must rebind the
selected program. A same-program continuation retains the current binding.
Every group start still updates uniforms and geometry through Pixi.
Sharing programs never suppresses current camera, group,
color or capture-target uniforms, changes domain membership, or defers work to
queries/extraction.

`apps/asyra-design/playwright.software-renderer.config.ts` replays the existing
material, AI transaction, collaboration and dense-vector product tests on
SwiftShader. It preserves ordinary suite watchdogs and is a correctness/regression
reproduction configuration, not a machine-specific performance threshold.

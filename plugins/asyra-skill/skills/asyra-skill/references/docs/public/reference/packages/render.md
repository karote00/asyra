<!-- Generated from docs/public/reference/packages/render.md; edit the source and regenerate. External links may describe a newer revision. -->

# `@asyra/render`

Engine-neutral projection, render layers, strategy registration, interaction
bridges, viewport orchestration, and demand-driven frames.

## Owns

- canonical-to-render projection and render strategy execution
- render layer registration, order, update, and cleanup
- engine-provider lifecycle through the Render Engine contract
- interaction target/handler registries and normalized bridges
- viewport, resource, frame-request, dirty, and explicit flush orchestration

## Does not own

Canonical document state, app Feature decisions, concrete SDK objects, Preset
provider selection, UI command policy, or hidden patch output for owner bugs.

## Compose when

Compose it when canonical information needs a visual projection or engine-backed
interaction. Core includes the current default adapter. A deliberately lower
level consumer may construct `Render` directly with a provider. Do not compose
it as a canonical geometry database.

## Public entrypoints and prerequisites

- `@asyra/render` for `Render`, renderer/projection contracts, layers,
  strategies, interactions, and errors
- `@asyra/render/canvas-pipeline-debugger` for opt-in pipeline diagnostics

A real visual initialization requires a `RenderEngineProvider`. Register
strategies/layers/targets before startup through Render or Core facades.

## Lifecycle, inputs, outputs, and failure

Initialization invokes and validates the provider, initializes the engine,
registers runtime surfaces, then projects canonical state on demanded frames.
Dirty work schedules one frame; explicit flush produces output. Missing provider
on direct `Render.init()` fails. Provider, capability, strategy, layer,
interaction, or cleanup failure remains explicit and cannot fall back to
another engine.

`Render.resetRuntime()` is the explicit instance-retirement boundary. It
requires idle initialization/frame work, invalidates old callbacks and attempts
all owned cleanup before reporting failures. Layers, viewport and provider
selection are retired; shared projection/interaction/strategy registries remain
separate owners. Core coordinates complete replacement and must remain closed
after cleanup failure. Ordinary `dispose()` keeps its existing retry behavior.

The separate `resetSharedRenderRuntime()` handoff clears shared projection,
selection and interaction state after visual retirement. Core later calls
`beginSharedRenderRuntime()` to reinstall projection wiring; these shared
functions are not an independent App reset or multi-runtime isolation API.

## Relationships

Scene Tree/Props own canonical and computed information. Selection supplies
selection state. Render Engine owns abstract commands and queries. Concrete
providers translate them. Preset registers official strategies/layers and the
2D provider. Features decide what normalized interaction means.

## Maintained use path

Follow [Build a custom render boundary](../../build/render-boundary.md). The
[information-model guide](../../learn/information-models.md) explains how
Render remains an optional projection of canonical information.

## Replacement and disabled behavior

Replace the engine provider through the public contract before startup; replace
strategies/layers only through registration lifecycle. With no visual provider,
do not claim direct Render success. Core's exact no-provider compatibility path
is not a general Render behavior or public Headless API.

## Support, migration, and deprecation

Current support covers the engine-neutral 2D contracts and current browser/Core
composition. Geometry and visual correctness must use canonical source-space
oracles before screenshot evidence. Migration must preserve layer z-order,
strategy registration, normalized events, and deterministic resource cleanup.

## Rendered subtree inspection

`render.captureElementSnapshot(elementId, maxDimension = 1024)` flushes pending
draws, resolves the projected target handle and requests the optional engine
`snapshot` capability. The result contains a PNG data URL, pixel dimensions and
local bounds. Capture is read-only and owns no cross-call image cache.

## Canonical sources and release inventory

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/render.md" target="_blank" rel="noopener noreferrer">Package contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/packages/render/package.json" target="_blank" rel="noopener noreferrer">Package manifest</a>
- [Render boundary guide](../../build/render-boundary.md)

Version plus `.` and `./canvas-pipeline-debugger` exports are generated from the
manifest and checked by the documentation gate.

## Spatial queries

With a spatial-query-capable provider, use `projectSpatialPoint`,
`getSpatialRayAtClientPoint`, `raycastSpatial`, `convertSpatialPoint`,
`getSpatialBounds` and `pickSpatialAtClientPoint`. Register explicit visual IDs
through `RenderNode.projectionIdentity`; unknown, ambiguous or retired IDs reject.
Hits expose visual/entity/source-instance identity, never SDK objects.

Client-point methods convert DOM bounds once into logical surface coordinates;
zero-sized/outside surfaces return null. `SpatialPick` distinguishes screen
overlays (which take precedence) from spatial hits. Legacy
`getElementIdAtClientPos` continues to accept surface coordinates. Apps retain
selection, capture and cancellation policy through existing Features.

### Rendering resolution

Set `resolution` in `Core.start(host, options)` to request a finite positive render
resolution. The Core-owned adapter forwards it to the selected engine; omitting
it preserves that engine's default. Direct Render consumers may pass it as the
fifth argument of `Render.init(width, height, backgroundColor, host, resolution)`.
Invalid explicit values reject before engine initialization. Resource caps remain
engine-owned: the official 3D provider caps resolution at 2. This controls raster
sampling, not canonical geometry precision or survey accuracy.

## State-driven custom layers

Register the layer with `core.registerRenderLayer`. Check the actual object
passed to that Core instance. In the 0.6.1 source, the optional
`RenderLayerRegistration.shouldUpdate` predicate controls work **during**
a frame. It does not request one. The registration has no `subscribe` hook.
Trace how relevant changes request a frame and who removes any listeners
when the layer is unregistered.

For each registration that `Render.updateLayers()` visits, distinguish the
following outcomes.

| Condition | Layer work | Result |
| --- | --- | --- |
| `shouldUpdate()` returns `false` | Only the predicate runs. | Bypassed |
| Predicate absent or true, `update()` returns `true` | The callback runs. | Changed |
| Predicate absent or true, `update()` returns `false` or `undefined` | The callback runs and may read, project and compare data. | Unchanged |
| Predicate absent or true, no `update` supplied | No update callback runs. | Unchanged |

An unchanged layer says nothing about the cost of its callback. Other layers,
pending draws or a dirty frame can still cause rendering. For example,
`SpatialLayer` from `@asyra/preset/spatial` calls its supplied invalidation
callback when work first becomes pending. Its registration checks for a
pending frame or camera before running the update.

Design's area selection rectangle uses `createOverlayLayerRegistration`.
The helper's return type permits `shouldUpdate`, but its options in this
version have no such field. Design supplies only the update callback for
this decision. With an active selection, an unchanged rectangle still costs
one selection read and two endpoint projections before `update` returns
`false`. To skip that callback when all dependencies are known unchanged,
supply the predicate on the registration passed to Core. Check your
installed version first.

Test through the registered path. Start with a visible rectangle, then
trigger a frame for an unrelated change. For a guarded layer expect the same
rectangle, zero update calls and zero projections, including inside the
predicate. Pan or zoom with fixed endpoints and check the new screen
coordinates. End the drag and check that the old rectangle clears once.
An incomplete predicate can pass the zero-work check while leaving stale
graphics. Count the work and verify the result in the same sequence.

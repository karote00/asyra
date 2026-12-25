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
level consumer may construct `Render` directly. Do not compose
it as a canonical geometry database.

## Public entrypoints and prerequisites

- `@asyra/render` for `Render`, renderer/projection contracts, layers,
  strategies, interactions, and errors
- `@asyra/render/canvas-pipeline-debugger` for opt-in pipeline diagnostics

For Core's default adapter, bind a provider before startup through Core or
Preset. For direct use, choose `new Render({ engine })` or
`new Render({ engineProvider })`. Supplying both throws. You can also select
one before initialization with `setEngine` or `setEngineProvider` on the
receiving instance. Register strategies, layers and targets before startup.

## Lifecycle, inputs, outputs, and failure

Direct `Render.init()` rejects with `MissingRenderEngineProviderError` if
neither an engine nor a provider is configured. An invalid provider result
is a separate failure. Render checks the required capabilities before
initializing the engine. Failures never select a fallback engine.

While running, `requestRender()` coalesces requests for a frame.
`flushFrame()` evaluates layers and flushes pending draws. It calls the
application's `render()` only if the frame is dirty, a layer reports a
change or flushing draws reports a change. A clean flush can still run
[layer updates](#state-driven-custom-layers).

`Render.resetRuntime()` is the explicit instance-retirement boundary. It
requires idle initialization/frame work, invalidates old callbacks and attempts
all owned cleanup before reporting failures. It clears layers, interaction
targets and handlers, frame subscribers and engine selection. It replaces
the viewport and retains the strategy registry. Core coordinates complete
replacement and must remain closed after cleanup failure. Ordinary
`dispose()` keeps its existing retry behavior.

After visual retirement, `resetSharedRenderRuntime()` resets the owner's
scene and selection projections. For the shared default it also clears
shared interaction registries. Core later calls `beginSharedRenderRuntime()`
to reinstall projection wiring. Core owns this sequence.

## Relationships

Scene Tree/Props own canonical and computed information. Selection supplies
selection state. Render Engine owns abstract commands and queries. Concrete
providers translate them. [Preset](preset.md) selects the official 2D or 3D
provider by profile and installs the requested defaults and their
dependencies. Features decide what normalized interaction means.

## Maintained use path

Follow [Build a custom render boundary](../../build/render-boundary.md). The
[information-model guide](../../learn/information-models.md) explains how
Render remains an optional projection of canonical information.

## Replacement and disabled behavior

Replace the engine provider through the public contract before startup; replace
strategies/layers only through registration lifecycle. Core's no-provider
compatibility path is specific to its default adapter. It does not provide
a public Headless API.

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

Use `core.setRenderLayerOrder(name, zIndex)` to reorder a registered
`RenderContainer` layer. Smaller values update and draw first. Equal values
keep registration order. The order must be finite. Unknown names and
update-only registrations without a visual container reject the change.
An order change requests a frame. Interaction targets keep their own hit order.

Render reads `zIndex` when you register a layer. Use `core.setRenderLayerOrder`
for later changes. Editing the registration object does not reorder the layer.
Render calls `shouldUpdate` and `update` on the original registration after a
change, so class methods retain access to their instance state.

Register the layer with `core.registerRenderLayer`. Check the actual object
passed to that Core instance. In the 0.6.1 source, the optional
`RenderLayerRegistration.shouldUpdate` predicate controls work **during**
a frame. It does not request one. The registration has no `subscribe` hook.
Trace how relevant changes request a frame and who removes any listeners
when the layer is unregistered.

For each registration that `Render.updateLayers()` visits, distinguish the
following outcomes.

| Condition                                                           | Layer work                                                | Result    |
| ------------------------------------------------------------------- | --------------------------------------------------------- | --------- |
| `shouldUpdate()` returns `false`                                    | Only the predicate runs.                                  | Bypassed  |
| Predicate absent or true, `update()` returns `true`                 | The callback runs.                                        | Changed   |
| Predicate absent or true, `update()` returns `false` or `undefined` | The callback runs and may read, project and compare data. | Unchanged |
| Predicate absent or true, no `update` supplied                      | No update callback runs.                                  | Unchanged |

`Render.updateLayers()` returns whether any layer reported a change. A
`false` result alone cannot tell you which callbacks ran. Pending draws or
a dirty frame can still cause rendering.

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

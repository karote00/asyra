<!-- Generated from docs/public/reference/packages/preset.md; edit the source and regenerate. External links may describe a newer revision. -->

# `@asyra/preset`

Optional official design-tool baseline with selectable defaults and render
profile policy.

## Owns

- strict Preset profile/default resolution and catalog metadata
- official dependency expansion and deterministic install order
- official design-tool component, property, selection, Group, render, UI, and
  input defaults
- official `2D` and `3D` provider selection and rollback of partial install

Solid nonzero compound Vector paths preserve transparent holes and nested
islands according to contour winding. Their fill and hit region share the same
render projection, while the canonical cubic controls remain editable.

## Does not own

Core lifecycle, app-domain behavior, UI command policy, custom engine
implementation, provider ids as dynamic imports, or speculative unavailable
profiles.

## Compose when

Compose it when an app wants some or all official design-tool defaults. Skip it
for a fully custom Framework product. Selecting one default installs its
declared dependencies. The selected profile must support every default in the
expanded request. Pass `defaults: []` to install none.

## Public entrypoints and prerequisites

Use `@asyra/preset` with a composition-open Core. Public surfaces include
`applyPreset(...)`, `PresetProfiles`, `PresetDefaults`, `PresetCatalog`,
`PresetApplyError`, and official adapters such as Group behavior. Apply exactly
once before `core.start(...)`.

## Run an ordered batch

Use the independent `@asyra/preset/batch-actions` entry with a Map or an
existing registry that provides `get(name)`. No Core startup is required.

```ts
import { batchActions } from '@asyra/preset/batch-actions'

const registry = new Map([
  ['scale', (value: number) => value * 2],
  ['offset', (value: number) => value + 1]
])

const results = await batchActions(
  [
    { id: 'width', name: 'scale', arguments: 10 },
    { id: 'gap', name: 'offset', arguments: 4 }
  ],
  registry
)
// results.map(entry => entry.result) produces [20, 5].
```

The runner looks up every handler before dispatch. An empty list, duplicate
ID, blank ID or name, or unknown operation rejects before any handler runs.
Handlers receive the supplied argument and optional abort signal. The runner
awaits each result before starting the next action and stops on rejection or
cancellation. Earlier effects remain subject to the host's transaction policy.

For already bound functions, call `executeBatchActions(steps, signal)` from the
same entry. It returns the values in order. You can also supply your own runner
without changing Core or installing any default.

## Lifecycle, inputs, outputs, and failure

Preset validates the complete selection, installs defaults in catalog order,
optionally binds the profile provider, and returns a frozen result. It does not
start Core or publish ready. Validation fails before mutation. Installer or
provider failure rolls back resources in reverse order; retryable cleanup
failure remains explicit.

With a lifecycle-aware Core, successful apply retains its resource cleanup
through `registerRuntimeCleanup`. Core awaits it during complete runtime reset;
Preset releases resources in reverse order and reports incomplete cleanup.
The result still exposes no disposer, and the old Core cannot apply again.
A fresh successor may install the same defaults. Legacy adapters lacking this
capability keep ordinary apply behavior, not complete replacement support.

Use `withCanvasGestures(mappings, sessionName)` before input registration to
extend a primary pointer session with tap and drag. The default session is
`InputSystemEvents.INPUT_DRAG`. Supply left-button start, move and release
combinations. The helper preserves their App callbacks, modifiers and detail,
returns a new mapping and rejects missing phases. Gesture recognition and
thresholds remain in Input System. See the [input guide](input-system.md#map-gestures-to-existing-events).

## Relationships

Core exposes a strict Preset install surface. Preset `2D` binds
`@asyra/render-engine-pixi` through the engine contract. UI Context and Design
System remain distinct: Preset registers capabilities; the Design System is an
optional React presentation package.

## Maintained use path

Follow [Compose the official 2D baseline](../../start/preset-2d.md) for both the
complete Preset call and selective dependency expansion.

## Replacement and disabled behavior

Choose `PresetProfiles.CUSTOM` for an app-owned engine provider. Apps may
replace registered strategies/capabilities through declared Core lifecycle.
Without Preset, none of its defaults, selections, Group adapters, input maps,
or provider policy is installed.

## Support, migration, and deprecation

Official `2D` and `3D` providers are available; `HYBRID` remains unavailable.
For `3D`, pass `defaults: []` or an explicit list drawn from `INPUT`,
`SELECTION` and `UI_CONTEXT`. Omitting `defaults` selects all available
defaults, including incompatible ones, so the request fails before mutation.
The profile also admits optional `spatial` light and shadow settings.
UI Context includes Selection and standard scene/render projection; it does not
install the 2D selection overlay. Register product UI computations and consume
their narrow values through Core. The spatial entry supplies existing computed
references and applied changes, including live drags, to the shared UI Context.
Canonical computed detail keeps its identity and order across the 3D adapter.
Position-only updates do not enter the element-list projector; metadata and
hierarchy changes still update the affected rows. Migration from all defaults
to selective defaults must name the desired catalog entries and respect
dependency expansion.

## Canonical sources and release inventory

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/preset.md" target="_blank" rel="noopener noreferrer">Package contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/packages/preset/package.json" target="_blank" rel="noopener noreferrer">Package manifest</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/golden-paths/preset-composition.md" target="_blank" rel="noopener noreferrer">Preset composition guide</a>

The root entrypoint, version, catalog dependencies, and package relationships
are release-checked; version metadata remains generated from the manifest.

## Group geometry in the 2D defaults

An official Group's positive local scale is a transform inherited by its contents.
Scaling the Group leaves its children's stored dimensions intact. For an
explicit Group width or height edit, `projectGroupGeometryPropertyUpdates`
from `@asyra/preset` takes the property changes and explicit Group target IDs.
It computes the proportional local positions and sizes using live subtree
bounds. Apply the projected updates through the product's transaction. An
ordinary child edit leaves the Group's stored size snapshot alone. Derive current
content bounds when reading them for a measurement.

For insertion into an existing Group, `projectGroupInsertion` from
`@asyra/preset/group-bounds` accepts incoming parent-local bounds and readers
for Group hierarchy and element bounds. It returns the origin offset for the
incoming children and geometry updates for affected existing elements. Subtract
the offset from the incoming local positions and apply the returned updates
in the insertion transaction to preserve placement through transformed
ancestors. The projection itself makes no document writes.

## Optional spatial picking

The optional spatial engine supports full-shape queries through Render/Core.
Picking retains source instance index and stable ID across LoD/culling;
hidden/nonselectable objects are excluded, while transparent selectable geometry
remains eligible. Screen overlays take precedence. Queries reuse owned geometry
and do not create GPU resources or solver evidence. Apps keep camera modes,
angles, input actions and selection policy. Queries work through official `3D` and compatible CUSTOM providers.

## Opt-in mesh definitions and pose presentation

Import `registerSpatialMesh` from `@asyra/preset/spatial` and call it with Core
before startup to register independent mesh properties, schemas, a component and Render
strategy. Compose the ordinary Core state/projection channels separately, as in
[custom composition](../../start/custom-composition.md). No catalog default,
Camera, navigation mode or tree UI is added. Exported definitions support normal
Core customization; failed registration cleans up in reverse. The returned
cleanup is for open composition; Core `resetRuntime` retires successful runtime
registrations. Schema-invalid runtime writes reject; invalid loads use defaults.

Instances require stable IDs and quaternion poses; meshes and instances accept
positive scale. Explicit `castShadow`/`receiveShadow` are independent of
selection. Apps configure lights and supply full/distant shapes plus geometric
error and optional `pixelError` (2 physical pixels by default). Pose, material
and placement-count updates retain unchanged geometry/material resources.

Use `SpatialPosePresentation.retarget`, `advance`, `cancel` and `dispose` for
optional pose transitions. The caller supplies progress, tolerance and reduced
motion and chooses targets; the mechanism has no clock or document writes.

For transient transform editing, use `transformSpatialPose` or capture an
App-authorized target/revision with `previewSpatialEdit`, then call
`resolveSpatialEdit` inside the App Feature immediately before its transaction.
The shared mechanism supports translation, explicit local/world axis rotation,
positive scale capability, absolute poses and optional plane/grid snapping.
Apps own domain validity, feedback and history. On interruption, follow the
[Feature's cancellation policy](../../build/feature-session.md#choose-the-cancellation-policy)
to settle the edit before releasing the transient preview. Clearing a preview
alone does not roll back the transaction.

Use the explicit `@asyra/preset/spatial-assets` entry for restricted static,
self-contained GLB decoding. `decodeRestrictedGlb` returns detached immutable
triangles/bounds/source digest; `RestrictedGlbPreviewWorker` takes your bundled
Worker factory and handles bounded request lifetime/cancellation. This is the
existing `restricted-glb-v0` profile, not full glTF. Apps retain original bytes,
source binding, canonical acceptance and storage; decoding never edits a scene.

## Self-emissive spatial materials

Mesh descriptors accept optional `emissive` (24-bit sRGB color) and
`emissiveIntensity` (finite, nonnegative multiplier). Both default to zero,
preserving non-emissive materials. Preset admission rejects malformed values;
the official Three adapter applies emission on construction and appearance
updates, retaining unchanged geometry/material resources and copying the same
material to distant instances. Emission adds radiance independently of scene
lights. It does not create a light source that illuminates other surfaces and
does not enable bloom. App code supplies neutral values through public spatial
descriptors, never renderer-specific material objects. Restricted GLB import
continues to reject emissive materials; its import contract is unchanged.


## Optional emissive bloom

Set `spatial.bloom: { strength: 0.45, radius: 8 }` when applying the 3D preset
to give emissive surfaces a soft screen-space halo. The default is disabled.
`strength` must be finite in [0, 2]; `radius` must be finite in (0, 64] CSS
pixels, independent of device pixel ratio. Invalid settings are rejected.

The official provider renders an HDR emission-only mask, applies separable
Gaussian blur and adds the result before screen overlays. Ordinary lit surfaces
contribute no glow. Opaque geometry occludes the mask and transparent geometry
attenuates it by opacity. This is an optical halo, not illumination of neighboring
surfaces. The normal scene lighting and color pipeline are unchanged.

Preset owns the two resize-aware render targets and cached mask materials.
Masks are refreshed from current source materials and released on source disposal;
engine destruction releases all bloom resources. Failed passes restore scene
materials and renderer state. Bloom runs only with an existing scene frame and
adds no animation loop. Injected drivers must support render targets, clear-state
queries and rendering; unsupported drivers fail explicitly.

## Optional spatial environment reflections

Mesh descriptors accept `environmentIntensity`, a finite, nonnegative multiplier
that defaults to zero. Positive values opt the material into a shared studio
reflection map. The renderer generates this map lazily once per engine lifetime,
reuses it across meshes and updates, and disposes it at engine teardown. Changing
the multiplier does not regenerate the map. Setting zero detaches it from that
material. Invalid values are rejected at admission.

This is a studio reflection source, not a live scene capture. It never sets the
global scene environment or changes non-opted-in materials. Combine it with the
existing `metalness` and `roughness` fields to control metal highlights; it does
not change emission or bloom. The standard and distant material paths retain the
same reflection settings.


## Optional spatial optical materials

A mesh may supply `optics` with `transmission` (0..1), `ior` (1..2.333),
`thickness` (finite nonnegative scene units), `attenuationColor` (24-bit RGB),
and `attenuationDistance` (finite positive scene units). All five fields are
required when opting in. Admission detaches and freezes this object. Appearance
updates reuse geometry and material; distant instances copy the same settings.
Omitting optics resets transmission and thickness to zero, IOR to 1.5 and
attenuation to white/infinite distance, without enabling a transmission pass.

The provider uses MeshPhysicalMaterial. Opted-in optical volumes render front
faces, avoiding repeated absorption from double-sided boundaries; ordinary
meshes retain double-sided rendering. `opacity` remains independently validated
alpha coverage. Use one for fully covered optical surfaces. Lower opacity adds
alpha compositing and is not a replacement for physical absorption. Optical
meshes must retain their independent material and sorting boundaries when an
app batches ordinary opaque objects.

Transmission is screen-space, not recursive ray tracing: transparent objects
nested inside other transmissive objects may be missing from the sampled
background. Fully transmissive glass around transmissive liquid and ice is not
a supported claim of physically accurate nested media. No photographic caustics
or multiple-medium light transport is promised. The Office cup currently uses
reflective alpha glass and ice with transmissive liquid as an explicit hybrid;
its photographic appearance review remains open.


### Ordered transmission capture

`optics.captureLayer` optionally selects a nonnegative safe integer. Increasing
ranks represent enclosing surfaces. The Preset provider captures completed lower
ranks and ordinary scene objects, excluding equal-rank peers. Higher ranks
contribute back faces through native transmission sampling, outermost first and
without depth writes. Original visibility, side, depth writes, render order,
render target, tone mapping and XR state are restored even on a capture failure.
Omitting the rank retains Three.js native transmission.

Targets are shared per active rank and resized to the current drawing buffer.
Each flush refreshes one capture per camera-visible recipient rank; seven pieces at one rank do
not require seven captures. Target allocation is reused, captured output is not.
Ranks removed from the scene and engine disposal release targets. Offscreen ranks retain allocation but do not redraw; camera frustum, layers, material visibility and explicit culling opt-out determine admission each flush. Native renderer transmission
passes may also run inside these captures; the rank count is not a total draw-call
or GPU-time budget. The provider requires render-target support.

Within a synchronous flush, equivalent visible shadow casters share completed
shadow maps across capture and main passes. Different caster visibility/material
sides or explicit dirty requests recompute. Nothing is reused across flushes.
Enclosing back-face material variants retain shader programs, synchronize source
values and release when their sources disappear or are disposed.

Native transmission and the main scene retain their ordinary rendering path,
without an additional opaque framebuffer for ordinary or single-rank transmission.
Multiple admitted ranks may share opaque work as described below.

This is an ordered screen-space approximation, not a multi-medium ray tracer.
Equal-rank objects do not refract one another. Enclosing absorption may be sampled
more than once around embedded objects, producing overly dark regions; do not
claim physically correct nested liquid/ice from this option. The Office coffee
microscope currently records this as an open visual limitation.


## Authored triangle normals

Triangle shapes may provide `normals`: one finite unit XYZ vector per position,
in the same local coordinate system. Admission validates unit length (tolerance
0.0001), detaches and freezes the array, and includes it in geometry equality.
The spatial renderer uploads authored normals unchanged. Without this field,
it computes ordinary area-weighted vertex normals. A normal-only change
invalidates geometry; pose and appearance changes reuse geometry. This is
independent of `SpatialSurface.normals`, which describes a texture normal map.

### Same-flush opaque work in ordered optical rendering

When multiple ordered optical ranks are visible, Preset captures opaque radiance
and depth once at full resolution with linear half-float color and four-sample
antialiasing. Later native optical passes sample that completed opaque result,
preserving depth occlusion and applying tone/color conversion at their own output
boundary. The allocation is reusable; pixels are always recomputed per flush.
Ordinary transmission and single-rank scenes add no opaque target or prepass.
Non-opaque shadow casters and scene override materials retain native rendering
because their shadow/pass inputs cannot use this prepass contract. Renderer
state and source material visibility are restored even on failure. The replay
mesh is removed before bloom and overlays. This does not alter asset geometry,
materials, physical resolution or camera integration.

### Canonical 3D editor composition

Use the 3D INPUT/UI_CONTEXT defaults and ordinary component/property registration.
UI Context consumes computed detail through its incremental projection; Apps
declare field dependencies and receive narrow UI properties. Do not rebuild
selection records or mirror UI aggregates on each pointer move. The 2D route is
unchanged.

`registerSpatialMesh` exports `SpatialMeshPropertyOwners` and plural schema and
property definitions. Position, rotation, scale, geometry, appearance and
selectability have independent owners. Visibility remains raw scene metadata.
Pose edits travel as field detail through the ordinary Render adapter and retain
unchanged geometry/material resources. The former descriptor property is not
part of this current contract.

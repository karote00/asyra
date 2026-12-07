# Semantic creation and authoring acceptance

Status: the December 8 volumetric correction supersedes the prior flattened
view-frame acceptance. Focused geometry, interaction and performance gates pass.

## Product contract

One geometry creation session serves Box and Cylinder. BIM components use the
parameter construction route below; they never activate a drag tool. Tool data supplies immutable default
shape, dimensions, Fill, orientation and other settings. Pointer down creates
one preview with a 0.1 m envelope in the gesture's resize coordinate frame.
Click release without crossing the existing CSS-pixel drag threshold restores
the complete default member on that same ID. Drag updates the same member using
the shared resize operation; release commits once and cancellation rolls back.
There is no construction parameter panel, demo prerequisite or camera reframing.

Default resize is nonuniform. Modifiers are future rule inputs, never a second
session or tool-specific event path. This slice establishes that extension point
and proves rule substitution; it does not assign new modifier shortcuts or add
standalone resize handles. Existing member movement is unchanged.

## Resize coordinates and fixed anchor

The December 8 user recording rejects the earlier camera-frame deformation:
changing three world AABB dimensions is not evidence of a three-dimensional
resize. A camera-normal thickness fixed at 0.1 m produces flattened geometry.

Freeze the tool member's orthonormal local axes (its default rotation) as the
resize frame. The camera-parallel plane is only an input mapping surface. Resolve
the pointer ray on that plane, express the anchor-to-endpoint displacement in
all three object axes, and independently scale the source extents along those
axes. Do not discard a component or shear the primitive to fit a screen rectangle.
The moving object-envelope control corner, not a screen AABB corner, tracks the pointer.
For round geometry the envelope corner need not lie on the curved surface.

The initial preview measures 0.1 m along all three object axes. A completed click
restores exact template dimensions and orientation on the same ID. During a drag,
axes whose projected length is numerically unobservable retain their default
extent, extending away from the camera to remain usable at close zoom; the
pointer plane stays fixed. The active control corner stays on the interaction
face for an unobservable axis, rather than using the far-depth corner. Retained
depth must not introduce a pointer offset or change visible-axis resize ratios. The
observability epsilon is a dimensionless numerical tolerance, not a tool-specific
or demo-specific size rule. Other extents use the signed pointer displacement,
with the existing 1 mm admissibility dead zone and last nonzero signs at zero.
Oblique input can change all three local dimensions without uniform scaling.

Keep the starting object-envelope corner fixed through reversal. Derive every
result from the frozen source. Preserve independent resize policies and one
session/transaction. No normal-axis constant, view-oriented sheet, source-shape
replacement, camera mutation, setup panel or per-tool event branch is allowed.

## Canonical representation and output ownership

Round Member geometry has one radius, so independent local X/Z resize needs a
separate canonical transform. Preserve the source primitive and its orthogonal
axes during creation. Do not shear or flatten it to fit the camera plane, or
replace it with a camera-facing primitive. General affine storage remains valid
for previously authored members and other explicitly defined transform owners.

Add an App-owned affine deformation field with identity default, separate from
base geometry, position, rotation and Fill. It maps base local geometry to resized
local geometry; the existing pose then maps to world coordinates. Preserve the
base template as source and derive every live result from that source, never
compound the previously resized output. One generic composition maps the base
geometry envelope into the frozen resize-frame envelope. Matrices are internal
model data, not a new user-facing parameter panel.

Use finite nonsingular affine admission, declared element ordering, bounds and
precision limits. Version the document and migrate supported older documents to
identity only in the existing migration owner. Runtime writes require the new
contract; no per-consumer missing-field compatibility. Identity preserves every
existing landmark and property-edit result. Duplicate, Undo and import/export
retain the deformation. Properties must not silently present untransformed base
sizes as final sizes; expose effective dimensions through the normal inspector
and route their edits through the same resize owner where applicable.

The public spatial descriptor supports positive TRS, not arbitrary affine shear.
The App's geometry preparation owner therefore applies the admitted deformation
to its immutable source mesh and inverse-transpose normals, preserving winding
under reflections. Render, picking, bounds and selection consume the same prepared
solid. Do not add raw engine mutation or a second display-only mesh. Reuse source
topology when valid; curve tessellation must still satisfy world-space tolerance
under amplification. Refine only when transformed approximation error requires
it. Measure preparation counts and retained memory before adding any new cache.

## Flow and lifetime

Input -> one modeling Feature session -> pure resize rule -> command admission
-> changed Core fields -> prepared geometry/bounds and keyed projections ->
Render and ordinary inspector. Factory owns rollback and the single history
entry. Persistence consumes the completed publication, not pointer moves.

The shared resize operation accepts original geometry/envelope, fixed anchor,
frame and signed extents produced by the pointer rule; returns admitted
deformation/pose. Future modifier policies substitute those extent values. Tool identity
is absent from its calculation. A creation adapter supplies tool defaults; a
future handle adapter can supply an existing member using the same operation.
Only the active member's changed fields and dependent projections update.

## Executable acceptance

1. Pure rule tests: arbitrary oblique bases, reverse drags, crossing zero, near
   minimum extents, independent U/V growth, unchanged source data, finite output,
   and future rule substitution without changing identity/transaction lifecycle.
   Assert actual transformed corner coordinates and their screen projection;
   lengths or element counts alone are insufficient.
2. Shape/representation tests: prism, wall and round defaults all use the same
   rule. Round resize can become elliptical; never expands from the center.
   Analytic transformed points/bounds, normals, winding and curve-error limits
   must agree with the shared prepared mesh used by rendering and picking.
3. Schema/history/storage: invalid deformation rejects atomically; supported
   old documents migrate to identity; new documents round-trip the affine field.
   Click resets exact defaults on the preview ID. Drag produces one Undo; Escape,
   cancel, blur and replacement restore the prior document and produce no commit.
4. Normal-input E2E: both geometry tools, empty and landmark contexts, oblique/front/top/
   side views, reverse directions and overview/close zoom. No setup before tool
   use. Sample multiple held-pointer positions, compare anchor/handle projection
   within one CSS pixel outside the declared minimum-extent dead zone. Assert
   no construction form, stable viewport and camera, then Undo/Redo and reopen.
5. Work counts: no unrelated canonical reads, row enumeration, geometry rebuild
   or live document capture during resize. Source tessellation rebuilds only
   when its precision inputs change; derived preparation updates only the active
   member. One completed publication follows release. Keep existing timing,
   memory and landmark resource guards; report the actual rendering environment.
6. Inspect continuous recordings and close-up screenshots of both geometry tools,
   including the reported wall start drift and round-center growth. Record the
   same local URL/source the user receives. Counts, build success or screenshot
   existence cannot substitute for observing shape and pointer behavior.

## Bounded implementation order and closure

A. Red rule/representation regressions and an independently checked affine oracle.
B. Schema, migration and shared preparation, including identity preservation.
C. One Feature creation/resize lifecycle and tool-data handoff; remove superseded
   tool-ID drag branches and provisional tests, replacing them with stronger
   cross-tool cases. Do not remove valid history/cancel/storage coverage.
D. Normal inspector integration, focused interaction/performance/visual gates,
   typecheck/lint/build, and current Flow Inspector evidence.

This slice covers App domain/geometry, schema/commands, creation Feature/input,
projection, persistence migration, ordinary inspector and their direct tests/docs.
It does not add building components, change landmark data, modify Framework,
implement all resize gizmos/modifier bindings, merge or deploy. A missing public
Framework capability blocks its owner rather than authorizing private access.
Do not mark complete until every required new case and relevant existing case
passes on the same frozen source. Report any limitation instead of weakening the
anchor oracle or silently changing the resize contract.

## Building and bridge expansion

After the initial tools pass, deliver the existing plan's M1 scope in bounded
owner slices with tests established before each implementation:

1. Levels and component references: changing a level updates only its dependents;
   incompatible references reject atomically. Type and instance edits are distinct.
2. Buildings: hosted rectangular openings and doors/windows, polygon slabs,
   foundations and simple flat/pitched roofs. Host resize/move/delete has an
   explicit dependency policy; openings must remove actual geometry.
3. Straight bridges: alignment/stations, spans, abutments, piers/caps, bearings,
   girders, deck and parapets. Station/span edits update the declared members;
   unsupported curvature, grade and superelevation reject explicitly in M1.
4. Integrated authoring: create a small multistorey building and multispan bridge
   through public tools, edit dependencies, Undo, save and reopen both. Demo
   generators and low-level add calls do not substitute for authoring evidence.

Curved alignments, arbitrary loft authoring, cable systems, stairs, IFC, MEP,
structural analysis and engineering certification remain the roadmap's later
scope. Existing landmark data must continue to load unchanged.

## Reproduce the first tool gate

Start the App with its existing `.env` `APP_URL`, then run:

```sh
yarn workspace @asyra/asyra-bim verify:creation
```

This runs the retained domain/navigation cases, normal browser creation cases,
visual captures and landmark creation/movement work-count tests. To enforce the
existing hardware timing budget, run the same command with
`MODEL_HARDWARE_RENDER=1`; report the actual graphics environment and any variance.
The ordinary software-rendered gate proves behavior/work counts, not hardware FPS.
Browser artifacts are under `apps/asyra-bim/test-results/`. Visual screenshots
must be inspected; their existence or a passing browser process is not acceptance.
The full App verifier includes semantic creation in command, projection, storage
and visual owner mappings. This focused command does not close M1 dependencies.

## Closure

Run the focused cases at each owner boundary, then App types/lint/build, the
relevant existing interaction/storage cases and final representative performance
and visual review. Publish current results to the modeling Flow Inspector.
Missing, skipped or failed required cases block the corresponding completion.
Do not claim all building/bridge authoring from passing only the first five tools.

## Previous camera-frame evidence (superseded)

Run `MODEL_HARDWARE_RENDER=1 yarn workspace @asyra/asyra-bim verify:creation`
against the configured local App URL. The focused suite includes affine admission,
reflection normals, curve error, shared resize, version migration, one-session
creation, reversal, ordinary inspector edits, history, reload and work budgets.
The recording gate is `MODEL_HARDWARE_RENDER=1 MODEL_RECORD_CREATION=1 yarn
workspace @asyra/asyra-bim test:e2e creation-recording.spec.ts`.

The current slice also verified the five Scene Tree interaction cases. Source
preparation stayed at zero builds across 24 ordinary resize updates, with 24
member reads, zero scene enumerations, zero live snapshots and one completion
snapshot. The hardware-enabled browser run measured creation p95 at 17-17.5 ms;
software rendering timings are not hardware performance evidence. Existing lint
console warning and Vite chunk-size warnings remain outside this slice.

CPU sampling is opt-in with `MODEL_PROFILE_MOVEMENT=1`; the ordinary hardware
timing gate does not start a sampling profiler. Sampling runs measured 37-39 ms
for the 211-member move while an uninstrumented timing run measured 34.3 ms.
The 35 ms acceptance threshold is unchanged. Creation timing and source-work
counts now cover all five tools; curved source meshes may rebuild only for their
changed precision requirement. The verification command uses its own output
subdirectory so it does not erase recording evidence from other focused gates.

Final reproducible gate: 40 focused unit cases and 87 browser cases passed.
The separate five-case Scene Tree preservation gate and the two-case recording /
inspector gate also passed. Final creation p95 across all five tools was
17.4-18.0 ms; the 211-member movement p95 was 34.0 ms. No timing threshold was
relaxed. The continuous recording is retained under
`apps/asyra-bim/test-results/unified-creation-final/`.

## Volumetric correction verification - December 8

The five real-mesh volume and orthogonality cases failed before the correction.
The close-front visible-axis ratio regression also failed before removing the
hidden-depth plane offset. On the corrected source:

- Fifteen focused domain tests pass.
- Thirty creation cases across six views plus the close-front proportional
  displacement regression pass, including fixed anchors, picking, history and
  reopening.
- Five volumetric creation cases and five hardware creation performance cases
  pass. Performance retains the existing work-count and 35 ms p95 gates.
- App type checking, scoped lint, production build and naming checks pass.
- Each volumetric case records normal pointer input followed by camera rotation;
  rotated screenshots confirm actual solid depth. Artifacts are under
  `apps/asyra-bim/test-results/volume-final/`.

Previously saved members retain their authored geometry. This correction applies
to new creation gestures; it does not reshape existing documents.

## Geometry and component classification

Box and Cylinder are generic geometry tools. They retain the seed/default/resize
contract above and do not infer a building role from dimensions. Column, Beam,
Slab, Wall and Pier instead open local parameter dialogs. Confirmation passes
admitted parameters through a registered modeling Feature to one add transaction;
cancel and invalid input leave canonical data, history and persistence unchanged.
The camera and current demo do not affect parameter coordinates. Success selects
the new component and returns to Select. Modal input cannot activate canvas keys.

Beam uses start/end and a rectangle, I-section or circular-tube section. Column
uses position, base/top elevations and rectangular section. This slice offers
rectangular slabs (top elevation and thickness), straight walls (plan endpoints,
base/top and thickness) and round tapered piers (base/top radii and elevations).
All lengths are metres in Y-up local coordinates. These are authoring components,
not structural-analysis-certified families or host/level dependency systems.

Canonical geometry and pose retain reconstructible parameters without redundant
saved endpoint copies. I-section stores width/depth/web/flange/height; height is
extrusion length along local Y. Admission rejects impossible section thicknesses.
Its mesh is one closed extrusion with no internal coincident faces. Geometry is
prepared once by the existing document-owned producer and shared by picking,
Render and bounds. Existing saved geometry is preserved on version 6 to 7 load.

Beam section orientation uses the longitudinal direction and projected world-up,
so a horizontal beam's depth is vertical regardless of plan direction. An exactly
vertical beam has a deterministic section orientation. The corresponding axis
regression failed before the orientation correction and is retained permanently.

## Geometry/component verification command

`yarn workspace @asyra/asyra-bim verify:catalog` runs the scoped domain and normal
browser cases, retains JSON results and screenshots under
`apps/asyra-bim/test-results/creation-verification/`, and publishes source-bound
results to the `commands.creation-catalog` Flow Inspector criterion. Missing/skipped/failed cases
or a source change cannot pass. This does not mark unrelated roadmap tasks done.
Run `MODEL_HARDWARE_RENDER=1 yarn workspace @asyra/asyra-bim test:e2e
creation-performance.spec.ts -g "creation updates" --output=test-results/catalog-performance`
for the existing actual-work and hardware frame-time budgets. These are scoped
checks, not a monorepo CI command.

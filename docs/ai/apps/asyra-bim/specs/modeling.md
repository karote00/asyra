# Semantic modeling and landmark reconstruction

## Current implementation target

Deliver the plan's shared modeling foundation and editable building/bridge
models, including Taipei 101 and Danjiang Bridge demonstration documents.
The user authorized pushing validated implementation and demos on 2026-12-05.
No publication, deployment, dependency upgrade or third-party asset purchase
is implied. Later IFC, coordinated orthographic drawings and collaboration
remain separate milestones, not prerequisites for a perspective modeling slice.

## Precision contract

Canonical coordinates and dimensions use finite IEEE double precision meters.
Geometry is generated in local coordinates, with world poses applied exactly
once. Supported authoring dimensions range from 0.001 to 10000 meters; nonfinite,
negative, zero or resource-exhausting input rejects before canonical mutation.
This numeric range is not a survey-accuracy claim.

Straight edges are exact analytic segments. Circular tessellation is selected
from an explicit chord-error bound, never a fixed low segment count. For radius
r and n sides, the maximum radial error is r * (1 - cos(pi / n)). Reject any
request that would exceed the declared vertex budget rather than silently
lowering quality. Meshes have consistent outward winding, finite unit normals,
nondegenerate triangles and closed boundaries where solids are promised.
Hard architectural edges remain hard; smooth surfaces use analytic normals.

Rectangular wall openings are actual missing volume, not painted rectangles or
intersecting cover geometry. Opening admission requires strict host containment
and non-overlap; touching boundaries need a separately specified topology.
Primitive decomposition must represent exactly the union of the solid material.
No hidden volume may inflate net quantity reports.

Render antialiasing and geometric accuracy are different gates. Use the existing
spatial renderer's antialiasing and DPR contract. Inspect full-view and close-up
screenshots at recorded DPR and viewport sizes, including diagonals, cables,
curved profiles and coplanar seams. A finite pixel display cannot guarantee zero
aliasing at every scale. Acceptance means the declared geometric tolerance and
reviewed operating views pass; no universal 'perfect shape' claim is allowed.

## Landmark evidence

Original procedural demo data may use documented public dimensions. Third-party
meshes, textures, drawings or photographs are not bundled without usable rights.
Every known measurement has a source and unit; inferred proportions are labeled.
The model is a reconstruction, not an as-built engineering deliverable.

- Taipei 101: 508 m total height and 101 above-ground floors, according to the
  <a href="https://land.dof.gov.taipei/cp.aspx?n=F2C9F6EA2A053B01" target="_blank" rel="noopener noreferrer">Taipei Department of Finance</a>.
- Danjiang Bridge: 920 m main bridge and 450 m main span; the architect describes
  a 200 m mast in its
  <a href="https://www.zaha-hadid.com/architecture/danjiang-bridge/" target="_blank" rel="noopener noreferrer">project description</a>.
  Government publications also report 211.4 m tower height. These references
  do not establish an identical elevation datum: do not average or silently
  substitute them. The demo must state its chosen datum and source explicitly.
- The <a href="https://www.thb.gov.tw/News_Content_table.aspx?n=12181&s=280160&sms=14672" target="_blank" rel="noopener noreferrer">Highway Bureau</a>
  corroborates main bridge and main span dimensions.

Facade offsets, taper stations, cable anchor locations, deck profiles and
foundation geometry need drawings or declared reconstruction assumptions.
Neither mathematical mesh precision nor visual similarity proves those guessed
measurements correct. Commercial product release requires clearing source and
asset rights for its actual distributed content; this task does not claim that
public visibility of a reference grants redistribution rights.

## Owner route and errors

Input -> registered Feature -> validated App API -> Core Scene Tree/Props in one
Factory transaction -> affected read projections -> SpatialLayer/Render and UI.
Save/reopen uses the document-session and Core load contracts. Undo/Redo uses
owner replay. No UI/mesh state acts as another editable document.

UI intent and Feature runtime calls use `common-apis`; Feature definitions bind
the existing InputSystem events to the Framework session. Session state, queued
delivery, transaction ownership and rollback are supplied by Framework, not an
App closure or UI controller. Canvas creation, member movement, marquee and
navigation share that session lifecycle while their semantic geometry and tool
rules remain App definitions. The UI must not maintain a second drag state or
pending-admission lifecycle. Common APIs do not introduce a second queue or
duplicate data processing.

Inspector controls submit selected IDs, field identity and entered text to
common APIs. They do not assemble or compare full Member records, deep-clone
geometry or use computed presentation as the authored write baseline. Resolve
the required authored owners once per input, construct their changed values and
let Framework handle unchanged values and history. Extent editing uses the
rotated object frame to preserve the same fixed world corner and changes only
position/scale. Geometry preparation consumes geometry/scale and the public
shape admission contract; position and material are not shape dependencies.

Use InputSystem for supported interactions, including canvas drag, hover, wheel
actions and shortcuts. Native transport is allowed only where the current public
contract lacks the operation. Current canvas exceptions are pointer capture,
capture loss, cancellation and native subpixel pointer coordinates. Compatibility MouseEvent
coordinates lose fractional values; consume the matching PointerEvent metadata
without changing input ordering or introducing a gesture controller.
These adapters provide input to the same Framework session
or registered callback; they do not own document state, history or rendering.
Input System routes all three
buttons through the same drag session with a four CSS pixel threshold.
Pan, orbit, create, move and marquee are separate exclusive Features in that
priority order. Session Manager picks the first accepting Feature once.
Returning inside the threshold never turns a drag back into a click.

Geometry is an App domain producer. It accepts admitted parameters and returns
immutable local geometry and analytic quantities. Renderer, picking and exports
must consume that result instead of independently recreating shapes. Current
proof files own pure geometry only, not runtime admission or rendering.

Geometry failure returns a bounded error. No box fallback, reduced-fidelity
success, partial canonical document or stale retained geometry may mask it.
Camera-only updates must call the supported camera projection path and perform
zero geometry work. Pose and appearance updates preserve shape output.

## First owner step and formal cases

Task 1's first segment owns `apps/asyra-bim/src/geometry/` and its permanent
`__tests__` only, plus this specification and its exact flow. Implement analytic
rectangular sections, tapered extrusions and error-bounded round members, then
prove: finite/index-valid mesh, signed volume, outward winding, nondegeneracy,
chord error, host opening volume, rejection and resource limits. Quantities
compare to independent analytic formulas, not snapshots of generated arrays.

No reusable Framework geometry capability is replaced by this App domain
producer. Public spatial admission is a separate integration gate. Production
runtime wiring cannot begin until that integration and whole-flow review pass.
Persisted identifiers were subsequently fixed by the schema owner checkpoint below.

## Performance and verification

Measure generated vertex/triangle counts and generation time at fixed dimensions
and tolerances. Geometry limits are deterministic; timing is reported with the
machine and input. Camera reuse, affected-entity updates, disposal and persistence
require normal-caller tests in subsequent owner steps. Passing pure geometry
cannot close those runtime or visual criteria.

## Design review - initial geometry feasibility

Public spatial admission accepts the generated wall, tapered block and round
member through `@asyra/preset/spatial-contract`; immutable admitted descriptors
retain identity on repeated admission. The independent tests check volume,
watertight edge incidence, normal lengths, nondegenerate faces, resource rejection
and local Float32 conversion error at the 508 m landmark scale. No concrete
renderer or new dependency is required for these supported primitives.

This establishes only the initial geometry segment. Whole-flow implementation
readiness remains open for canonical schemas, revision-bound preparation, durable
storage, dependency propagation, landmark curved surfaces and visual interaction.
The user confirmed public-data reconstruction with explicit provenance on
2026-12-05. Missing as-built data is not a reason to falsify demo accuracy.

### Curved tower feasibility

The bounded elliptic-loft producer uses four cubic controls per center/radius
axis and monotone height. Positive radius controls prevent collapsed rings.
The tessellation bound includes longitudinal, angular and mixed derivatives;
analytic side normals preserve smooth shading, while caps keep hard normals.
A 250,000-vertex budget rejects finer requests rather than clamping quality.
The proof includes public spatial admission, source-space interpolation error,
watertight topology and finite unit normals. This does not claim a general CAD
Boolean/NURBS kernel or establish Danjiang's true tower profile.

Run `node apps/asyra-bim/scripts/verify-geometry.mjs` from the repository root.
The producer fingerprints its geometry, tests, configuration, specification and
public admission inputs; it accepts only a complete successful runner report
and updates the geometry criterion. It does not accept the remaining App flow.

## Command admission checkpoint

The next bounded checkpoint owns semantic validation and public Core schema
registration in `apps/asyra-bim/src/init/schema.ts`.
A member has one Scene Tree name. Runtime Props registers six independent
property instances: position, rotation, scale, geometry, solid Fill and
role. Each relation aliases only its own semantic field and has its own schema;
names are never duplicated in Props. The stored component and property
identities remain `model-member` and `model-member-data`, with the `memberData`
slot. That combined record exists only in the file codec, not in runtime
registration or ordinary updates. Document v2 migrates the prior local v1
numeric RGB format only at admission.

The command route admits detached immutable input before entering a transaction.
Malformed tuples, sparse arrays, extra geometry fields, invalid quaternions,
unsupported geometry kinds and exhausted tessellation budgets reject. Schema
validation uses the same admission owner and returns false for invalid values;
Framework invalid-load fallback semantics remain unchanged. App file admission
must reject invalid documents before invoking Core load.

This checkpoint does not register Features or start a production runtime. Its
DoD is strict runtime/load-value validation, shared geometry admission without
mesh generation, formal regression tests, TypeScript build, lint and naming.
Actual canonical transactions, revision-bound preparation, projection reuse and
save/reopen remain subsequent integration checkpoints. Passing this checkpoint
cannot satisfy the entire command owner or whole-flow readiness.

## Complete perspective workflow review

The 2026-12-05 continuation delivers the interactive perspective slice, without
claiming completion of the roadmap's coordinated drawings or IFC milestones.
Current Core facades supply schema registration, canonical create/update/remove,
shared publications, property-owner lookup, atomic history, save, preflightLoad,
load and awaited reset. SpatialLayer supplies immutable mesh submission and a
separate camera path. These existing contracts resolve the workflow composition;
no Framework mutation or new geometry backend is required.

Commands admit all member inputs, prepare their local meshes before the single
transaction, and reject a document above 50,000 members, 2,000,000 triangles or
40,000,000 serialized characters. The multi-101 demo creates five independent
Taipei 101 hierarchies with distinct member IDs. Exercise 40,000 selected leaves
with stationary siblings separately from moving the five group roots.
Preparation has no canonical side effects. The projection owns a per-member
shape receipt keyed by the admitted geometry parameters; preparation can reuse
that receipt for unchanged geometry. A successful edit hands its prepared receipt
to the projection, which reads only published affected IDs. Rejected edits do not
install receipts. Replay regenerates only changed geometry; camera and material
changes perform zero geometry builds. No whole-document serialization occurs on
ordinary edits. Save is the explicit serialization boundary.

Names live only in Scene Tree. Selection lives in a registered selection channel;
selected-member feedback, status and readiness live in UI properties. Field
inputs are temporary drafts; Enter or blur commits one field in one transaction
and Escape restores the current canonical value. Read-only entity rows retain identity; only changed
rows and the selected inspector update. Property publications extract property IDs from their typed payloads (delivery
orderedIds may instead identify canonical targets), then resolve affected IDs
with Core.getPropertyOwnerElementIds, never an App reverse-index copy.

Storage wraps a Core snapshot in a versioned envelope. Strict file admission
validates all member references and parameters and prepares all meshes before
preflightLoad/load. Invalid JSON, unknown versions, invalid fields, unsupported
components, excessive geometry and storage exceptions preserve the live model.
Save acknowledges the captured revision only; edits while serialization is pending
remain unsaved. Reopen replaces the document, clears selection and refreshes all
projections once. Initialization registers owners before startup; disposal cancels
subscriptions and timers, awaits startup, disposes the layer and awaits Core reset.

Demo generators produce the same Member inputs as manual authoring. Taipei 101
uses eight stepped modules and a spire reaching 508 m; Danjiang uses a 920 m deck,
450 m main span, a 200 m reconstructed mast and paired stay fans. Only documented
dimensions are evidence-backed. Other profiles, anchors, facade divisions and
supports are explicitly estimated. Sources are linked in the UI and documentation.
No third-party models, imagery or engineering drawings are redistributed.

Required permanent cases: normal UI add/edit/cancel/duplicate/delete; one-step
Undo/Redo and redo invalidation; save and browser reopen; malformed-load and invalid
edit preservation; demo source dimensions and member admission; finite watertight
source-space solids and declared curve error; affected-ID read counts and shape
build counts; camera-only zero canonical writes/builds; repeated teardown and
retired API rejection. Test source, accepted payload and runtime view must match.
Browser gates use the App's APP_URL, fixed viewport/DPR, full views and close-ups
of facade steps, spire, curved mast, diagonal stays and deck. A test screenshot
must be inspected before visual acceptance. The Task 28 acceptance contract below
supersedes the original edit/camera timing bounds. Demo preparation <10 s remains
a separate load guard; aggregate camera timings and work counts alone cannot
establish interactive throughput.

Accepted existing geometry tests and Preset spatial admission remain unchanged.
Only the App and its plan/spec/Flow, workspace manifests and generated build task
are mutation owners. Framework implementation, unrelated apps and their fixtures
are excluded. All required checks and inspected browser evidence must pass before
push; any failed check blocks delivery, not independent in-scope investigation.

### Authorized Render initialization correction

The user approved the precise Framework extension on 2026-12-05. The Render
adapter and runtime must forward an explicit finite positive `resolution` to the
engine initialization contract. Omission preserves the engine's own default and
the existing four-argument direct Render call. The App requests resolution 2;
the 3D engine retains its existing cap of 2. No cable dimensions, browser DPR,
engine internals or screenshot-only settings may substitute for this handoff.

The first failing normal-caller case observes 898 physical pixels instead of the
requested 1796 at an 898-CSS-pixel canvas. Add a RenderAdapter-to-recording-engine
regression before the owner correction; verify omitted and explicit settings,
invalid input rejection, existing adapter lifecycle, 2D behavior and spatial query
contracts. Then rerun the actual App canvas-resolution case and visual captures.

### Final projection and visual contract

Scene Tree owns computed fields. Standard Render consumes the computed changes
and calls the registered member strategy. UI Context consumes its declared
dependencies independently. BIM does not install a second computed subscriber
or maintain a member table of evaluated values. The hierarchy listener consumes
owner-scoped applied scene changes for structure, name, visibility and locks.
Durable publications drive automatic storage. Commands never flush rendering.

Translation uses one `memberPosition` owner with three numeric fields,
`x`, `y` and `z`. The plural Core command receives one entry per affected
member. Each entry contains only the axes changed by that pointer sample,
expressed as absolute coordinates relative to the authored gesture baseline.
For example, a horizontal drag in front view sends `values: { x: 12 }`.
A later Y edit leaves X and Z alone, including any computed-only overrides.
UI Context binds each coordinate input to its own key. An Inspector edit
submits that key without reading the other two coordinates.

Render forwards every computed field in order. The member strategy opts into
`directPropertyBatch` for distinct coordinate keys. Compatible rows for
different members share one ordered submission. The 3D adapter uses the
supplied scalars to update the retained pose once per changed member. Repeated keys, including reversals, retain their
ordered individual updates. The engine writes the affected instance slot at
flush. The translation path excludes shape preparation,
element snapshots, rotation, scale, Fill, role and name. Domain geometry and
stored documents keep their existing position tuples. Group selection remains
a Core selection.

Geometry admission retains the branded shape returned by public spatial
admission and its local extents on the graphic's lifetime. Shape identity
includes all semantic values and ignores field order. The selection overlay
invalidates affected bounds by ID in the scheduled Render frame. It uses
current positions and retained linear bounds on demand, including descendants
of selected groups. Camera changes reuse the aggregate. Document load uses
Core child enumeration for hierarchy and replaces the geometry lifetime.
Full computed record patches still follow the Framework Render contract.

Authored edits compare against the requested canonical property targets, never
evaluated presentation. A movement session reads the authored position once
and uses that baseline for reversal and failure recovery.
Each distinct sample sends only its changed axes to `updateLocalComputedData`.
Render, selection bounds, hit tests and UI Context follow these computed
values. The property components, shared channel, Undo history and saved file
stay unchanged while the pointer is down.

The Feature consumes the release position even if no move event covered it.
Common APIs write all net coordinate changes once through
`core.syncComputedToProperty`. Standard transaction settlement owns validation,
publication, one Undo entry and persistence. No second render update is needed
for a value already presented. Returning an axis to its origin restores its
starting coordinate and leaves that authored axis untouched. A newer
release coordinate is presented before the net write.
Interrupted sessions keep the last accepted
point. Rejected admission restores affected evaluated coordinates through Core.
A neutral gesture produces no authored command. These rules apply to translation.

Inspector component edits preserve other
authored components even when the display is animated. Duplication reads authored
members. Computed-only frames do not publish durable changes, enter Undo history,
or change saved files; reprojecting the current source restores the latest
editor values rather than an initial cached snapshot. Permanent cases live in
`e2e/computed-presentation.spec.ts` and `e2e/projection-delivery.spec.ts`, with focused strategy and hierarchy tests.

The six permanent visual baselines cover both overviews, Taipei's spire and facade
step, and Danjiang's mast and cable/deck detail. They use the real App, include its
view hints, and require source-space geometry checks plus manual image review.
The regression threshold is 150 differing pixels per viewport capture; this is
not a replacement for geometry tolerances or a universal zero-aliasing claim.

## Workspace and navigation refinement

Task 8 in the active plan owns responsive scene/model/properties layout, compact
scene rows, two top-tool demo buttons, consistent controls and on-demand help.
There is no persistent bottom status bar. Transient success feedback and durable
error feedback do not recapture the document. FieldScope/Sim inform navigation
and Design informs scene-row presentation; canonical ownership is unchanged.

The App input controller uses Core.registerInputKeyCombinations with owned
cleanup and routes camera actions through the existing registered Feature.
Pan uses panSpatialCamera; orbit/dolly retain public Preset helpers. View-direction
changes are perspective cameras and preserve the target/distance. Gestures have
a four-pixel threshold and explicit pointer identity; cancellation/blur/hidden
document/teardown release capture. Shortcuts skip editable controls and composition.
The exact bindings, five review widths and preservation cases are in Task 8.

Automatic persistence supersedes the Task 7 explicit-save UI: document publications identify changed transactions; the matching committed
transaction status immediately captures one Core snapshot and revision, then
writes in order. Intermediate gesture publications never serialize the document;
rollback/discard retires the pending identity without saving. Undo/Redo commits
use the same boundary. The storage owner retains the queue and acknowledgement, not UI.
No debounce, no camera/selection writes, no Save button. Startup restores the last
successful local document; errors remain visible and retry uses the same owner.

## Editor selection and feedback

Core's registered model selection channel owns an ordered set. The UI projects
that set without replacing selected group IDs with their descendants. A separate
read-only resolved-member projection feeds geometric commands and the Inspector.
Multiple members expose compatible shared fields with Mixed values; changing one
field preserves the others and produces one transaction. Geometry-specific fields
are available only for one member.
Plain clicks replace, Meta/Ctrl clicks toggle, and Shift tree clicks add the visible
anchored range using Design's advancing-anchor convention. Canvas Shift clicks
toggle; Shift-left dragging adds to selection. Select-tool dragging intersects projected member
bounds, including occluded members but excluding inherited hidden/locked members; Meta/Ctrl makes the marquee additive. Mod+A
selects visible tree rows when tree-focused, otherwise all members. Editable fields
retain native shortcuts. Escape and plain blank clicks clear selection.

A registered Core overlay projects world bounding boxes through the public spatial
facade. Blue indicates selected members, amber indicates hover; selection takes
precedence. The overlay never intercepts picking. Hover, selection and marquee are
transient and do not save or enter history. Camera/resize update the feedback;
member geometry/pose changes update its derived bounds. Bulk duplicate and delete
consume the complete set and each create one Undo operation. Focus frames the set.

Multi-selection feedback uses one aggregate world-bounds box. Selection or member
changes invalidate its retained union; camera, hover and viewport resize only
reproject it. For mixed group and leaf selections, match coordinate changes to
selected ancestors and check coverage against the movement target count.
Partial updates still need the affected union. The Inspector compares
directly selected computed coordinates before resolving group pivots.
Tree rows mount within a bounded visible window plus overscan; the
filtered identity order, including unmounted rows, owns range and keyboard
selection. Spatial projection queries read the rendered scene. Browser fixtures
must settle the scheduled frame after programmatic camera changes before using
projected coordinates as pointer targets; storage acknowledgement is independent.

Render binds SpatialLayer and feedback source subscriptions. These observers mark
pending presentation work and request Render-owned scheduling; no artificial
frame counter is stored in System Context. Selection-channel and hover-state
observers update feedback independently of the originating action. The input
controller uses Core frame completion to repick a stationary pointer, with no
second render loop and no persistence dependency.

## One-shot tools and orientation control

Box and Cylinder geometry icons arm drag creation with B/C. Column, Beam, Slab,
Wall and Pier icons instead open local parameter dialogs; Mod+B opens Beam.
The [semantic creation contract](semantic-creation.md) owns both routes, their
input data and cancellation behavior. Successful creation selects the member and
returns to Select with one Undo and ordinary autosave. Modal drafts do not mutate
the document. Geometry retains the fixed-anchor nonuniform resize rule; components
compile semantic parameters into geometry and pose through the registered Feature.

A view cube replaces the direction dropdown. Its visible faces and X/Y/Z axes
follow camera state through Core's projection facade. Dragging or arrow keys
orbit; clicking a face selects front/back/left/right/top/bottom, and Home returns
to the initial perspective direction. Face directions remain perspective views.
Target and distance are preserved; cube interactions never mutate the document,
rebuild geometry or save. Camera updates trigger bounded cube work only after
the spatial layer is applied. Teardown retires every subscription and gesture.

The orientation cube and its axes form one spatial control with one Core
projection origin and scale. Axis endpoints are fixed at 1.7 local units along
X, Y and Z; cube vertices remain at +/-0.7 local units. Lines, circles and labels
use those projected endpoints directly, without screen-space radial placement,
collision avoidance or forced separation at poles. Cube faces can occlude axes.
Text stays upright in screen space. Camera changes dirty this projection;
unchanged frames do no projection work. The control and its descendants have
no browser focus outline or focus ring. There is no separate axis inset.

## Direct property editing and solid Fill

The parameter panel has no duplicate title/name field, collapsed advanced fields,
Apply/Cancel footer or duplicate/delete buttons. Enter or blur commits one valid
field through the registered edit Feature; Escape restores its canonical value.
Invalid drafts remain visible and never write. Other fields use their latest
canonical values. Keyboard duplicate/delete are independent of DOM buttons.
Solid Fill uses shared FillAttrs kind/color/opacity semantics (hex RGB plus
unit opacity); a swatch opens the styled picker. Appearance edits retain geometry.
Document v2 replaces numeric color with solid Fill. Document admission alone
migrates v1 colors without changing identities; malformed legacy values reject.

The Fill swatch mounts the same public Design System ColorPicker as Design.
BIM supplies HEX/RGB/HSL profiles through public conversion helpers. Pointer
gestures use command-owned transactions with immediate state delivery and
replace-latest history; Escape/outside close and selection/disposal retire the
interaction. Popup focus protects scene shortcuts. Appearance edits skip the
unchanged aggregate geometry budget; changed geometry retains full admission.

One `INPUT_WHEEL_SCROLL` binding supplies each event's position, deltas and
modifiers to the wheel Features. BIM converts `raw.pointer.deltaMode` to CSS
pixels using 16 pixels per line or the canvas width and height per page.
Scrolling pans both axes. Ctrl or Meta selects cursor-anchored zoom, including
trackpad pinch delivered as Ctrl+wheel. For pixel-mode Ctrl+wheel, camera
distance scales by `exp(deltaY / 100)` to follow the encoded pinch scale.
Other zoom inputs use `exp(deltaY / 500)` after unit conversion. Both limit
each sample to ±100 pixels. Alt and captured drags suppress wheel
navigation. Camera movement leaves the model, history and selection unchanged.

Viewport navigation follows Blender's middle-drag orbit and Shift-middle-drag
pan bindings, independently of the active tool. Touchpad users can use
Option/Alt-left drag to orbit and Option/Alt-Shift-left drag to pan. These
modifiers take precedence over selection and creation and leave both unchanged.
Select is the initial tool;
left drag selects an area and Shift/Ctrl/Meta extends it. Camera gestures do not
start marquee selection or change the active tool. Explicit Pan/Orbit tools
retain their left-drag behavior. A stationary left click with either tool
selects a member. Meta, Ctrl and Shift clicks toggle membership. Moving past
the drag threshold keeps the gesture in navigation even on return to the
press point. Middle, right, Alt and Space navigation never synthesizes a click.

Pointer orbit negates both screen deltas before calling the public yaw/polar
API. A downward drag reduces polar angle (raises the camera); upward drag
increases it. Viewport tools, middle-button gestures, touchpad modifiers and
view-cube drag share that direction. Cube arrow keys follow the same mapping.

Free orbit retains an orthonormal camera up vector through the public Preset
camera API. No polar clamp applies to viewport or cube gestures. Named side/perspective views
reset the up vector to world Y; exact top/bottom views use negative/positive Z
as up to avoid a degenerate frame; camera-only publications include orientation
without rebuilding scene geometry or changing document history.

## Engineering-source landmark refinement

The current reconstruction replaces the earlier approximate tower stations,
symmetric stay distribution and single solid bridge mast. Detailed measurement
provenance, estimate boundaries and curve approximation are maintained in
`apps/asyra-bim/src/demos/landmark-sources.md`. Taipei has the sourced 101-floor
level chain, eight 33.6 m modules and 508 m summit, with authored facade grids,
ornaments and podium details. Danjiang uses the six published spans, 94 stays
in 27/20 pairs, longitudinal tower branches closing at EL 72 and reaching EL 200,
a separated carriageway, Y piers, bearings, anchor sleeves, paths and railings.
All are ordinary editable members inside the unchanged resource limits.

A `skew-prism` retains the same positive base/top section dimensions as a prism
and adds finite end-centre offsets within 10 km. Its analytic vertices share
exact longitudinal section planes; canonical offsets encode grade/plan changes
without rotating adjoining end planes apart. Strict member admission and the
existing immutable geometry preparation own validation and shared output.

Skew-prism section inset is finite and nonnegative, less than half both end
depths; it models sloped girder soffits without extra covering solids. A ring is
a closed annular extrusion with outer/inner radii, height and chord tolerance.
Strictly smaller positive inner radius leaves the centre genuinely open. Its
sides use analytic normals and its rims remain flat; the periodic seam reuses
the first angular station exactly. Coin ornaments use rings instead of joined
short cylinders, removing visible facet seams and redundant editable segments.

## Detailed landmark correction and depth range

The initial landmark delivery did not meet visual acceptance. The correction
uses ABRI Figure 9.1 and finished exterior photographs for the pinnacle assembly,
and Highway Engineering Figure 4.8 for the bridge's nonelliptical tower sections.
The source document distinguishes dimensional evidence from inferred cladding,
ornament and section proportions. Counts alone never establish visual acceptance.

A `notched-prism` owns a closed double-setback section with a finite corner ratio
strictly between zero and one quarter. A `profile-loft` owns a bounded explicit
radial counterclockwise section and cubic centre/radius controls. Admission rejects
crossing, repeated-winding, collapsed or over-budget profiles. The producer owns
closed caps, normals and the longitudinal/mixed interpolation error bound; the
profile polygon itself is authored data, not a claim of exact surveyed curvature.
These are ordinary editable App geometry variants with unchanged Core identity,
command, projection and picking routes. Pylon pieces meet at EL 72 with matching
section boundaries and tangents; the upper halves meet without intersecting
elliptical volumes. Repeated render families are scheduled by geometry and Fill,
not semantic role, without changing any member's data.

The Preset 3D provider uses logarithmic depth for its full perspective range.
Separated visible surfaces must keep their physical occlusion during navigation;
geometry offsets, forced draw order and hidden overlays may not conceal precision
failure. Orthographic depth and depth-texture replay retain their existing owners.
BIM permits a 0.1 mm minimum target distance and a 0.01 mm near plane for inspection
of millimetre members. This is a camera range, not an extension of the 1 mm minimum
authored dimension. Camera updates still rebuild/upload/save nothing.

Document v3 stores a geometry table in the serialization envelope. Each property
refers to one admitted table entry; canonical Core properties remain complete
member values. Export and autosave share this serialization owner. Admission
validates references and the expanded document budget before Core load, and
preserves v1/v2 migration in that existing load-only boundary. No live mutable
document copy or new persistence queue is introduced. Both detailed models must
save and reopen inside the browser's real storage quota. The default browser
adapter uses one IndexedDB record per document slot for all file sizes.
Startup reads the slot once before exposing readiness. Explicit reopen
reports an absent model. Saving acknowledges the captured revision only
after the transaction completes. A rejected write preserves the last
committed record and does not block the next save. Injected storage owns
its capacity and error policy.

Historical detail-refinement evidence, not current-source acceptance: M3 Max /
ANGLE Metal at 1440x960, DPR 1 (App buffer
resolution 2) produced 9385/6921 members, 535/1758 draws, and 17.5/17.6 ms p95
frame completion over 24 frames after six warmups. Geometry builds, uploads,
canonical reads and document revisions remain zero during orbit. The Taipei
fixture's draw envelope is 650 for the additional authored sections; the bridge
remains 2000 in those tests. The historical 35 ms frame-completion guard is
diagnostic only under Task 28; it does not satisfy the 60 FPS requirement. Those
measurements do not establish performance after later rollback/repair work or
claim a refresh rate above the measured display cadence.

Close-up cloud-scroll rings use a 0.2 mm chord-error bound; this controls mesh
approximation, not the accuracy of their photograph-derived proportions.

Demo buttons reset the camera to the standard upright perspective and then fit
the newly loaded model bounds, including when reloading the same demo. Ordinary
Fit retains the current orientation. Demo camera reset uses existing camera
actions and does not add a document history entry.

Demo hierarchy is canonical Scene Tree data. Non-transforming model-group
containers organize Taipei 101 by podium, lower tower, eight tiers and crown;
bridge groups organize tower, deck, piers/foundations and stays. Nested groups
retain authored member identities and poses. Demo replacement opens a new document session, not an Undo transaction.
The App disposes its UI subscriptions and runtime through the existing Core
lifecycle, initializes its registered composition, and admits/loads the detached
demo document. Old saves settle before the successor document autosaves.
Selection, hover, tool state and Undo/Redo do not cross the session boundary.
Existing camera actions reset perspective and fit after load. New edits retain
normal Undo/Redo; autosave/reopen preserve parent links. Admission rejects
cycles, missing parents and non-container parents. Group rows expand/collapse
without document writes; modifier-click toggles their descendant selection and
double-click frames descendants. Search reveals matching leaves with ancestors.
The flattened visible tree retains bounded DOM mounting. Camera-only frames
never rebuild the tree. The canvas has no redundant 3D badge.

The hierarchy projection derives inherited lock and visibility from canonical
flag and parent changes. Member queries reuse those results without rereading
ancestors during position updates. Changed ancestors and reparented roots update
only their descendants, in parent-before-child order; insertion, removal,
document reset and disposal preserve the same lifetime. Raw row flags remain
independent of their inherited effective values.

Spatial submission orders changed prepared rows by retained material values and
geometry keys, independently of canonical hierarchy order. This preserves
geometry batching for grouped documents without changing tree order or doing
preparation/sorting on camera-only frames.

Group hover publishes the canonical organizational group identity. Feedback derives the union of retained descendant world bounds once per target/model change; camera updates only reproject that retained box. Empty or removed groups draw no box, and pointer leave clears hover.

## Direct manipulation and exposed surfaces

In Select, a primary drag moves the current selection when the forward pointer
ray intersects its aggregate 3D world bounds, even if another member is closer.
When the ray misses, dragging a member selects and moves it. Dragging empty
space starts a marquee. Shift/Mod drag remains additive box selection. Movement
retains initial positions only for the active gesture, previews computed pose
changes through Core, reuses prepared geometry, and commits one net change on
release. Escape, blur, pointer cancellation and tool replacement commit the
current valid operation. Render and feedback observe the resulting state, never
a second gesture render loop.

Hover plus Tab cycles unique element identities in the public raycast's depth
order; click selects the highlighted identity. Pointer movement restarts normal
nearest-hit selection. No category-specific picking priority is applied.
Taipei tower-tier glass is currently one envelope per tier, with independent
frames, rather than separately authored curtain-wall panes.

The Taipei podium base course owns its exposed underside. The podium volume
starts at the course top; the lower tower glass starts at the podium roof top,
using the original tapered profile at that elevation. These exterior volumes
must not duplicate exposed coplanar bottom faces. Source-space triangle coverage
and multi-angle rendered samples verify this partition without depth bias.

## Static deployment

`bim-cloudflare.yml` builds, verifies and manually publishes only BIM;
`app-cloudflare.yml` includes BIM in its existing all-App publication matrix.
Both admit upstream main only, share the publication concurrency group, retain
exact-source artifacts, and require frozen release guidance before mutation.
A confirmed missing project or project with no deployment history represents an
absent initial baseline; provider errors and existing unverified history do not.
This is workflow support, not authorization to deploy or merge.

Creation and movement updates consume the projection-owned triangle total plus
changed-member counts instead of enumerating the model. The total updates on
canonical insert, replacement, removal and replay and resets with the document.
Free member dragging uses a fixed plane parallel to the initial camera view,
passing through the actual picked surface point. The grabbed point must follow
the pointer in screen pixels, including near-horizontal views and multi-selection.
Creation freezes the current camera frame and its target-depth plane for the gesture.

Document v8 registers position, rotation, scale, geometry, Fill and role independently.
Applied publications select each affected field through Core and retain all
unaffected admitted values. Existing v1-v7 files migrate only at file admission,
retaining world-space shape, identifiers, hierarchy, colors and authored geometry.
General legacy shear remains fixed rest geometry rather than a second pose owner. Unknown or
invalid values reject before load. Document publication identity and terminal
transaction outcome jointly determine snapshot eligibility, regardless of their
arrival order. Successful settlement captures once. Forced failure discards the
pending identity. Replay uses its own supported publication/status order. No
gesture-local autosave flag, preview document or direct renderer mutation is
introduced.

### Semantic change propagation

Member role, geometry, position, rotation and Fill have independent registered
property fields. Commands publish only changed semantic values; name belongs to
Scene Tree. Applied detail retains per-entity field identity through read-only
projections. Position updates retain local topology and tree rows; Fill retains
geometry and bounds; names retain spatial descriptors. Mixed-field batches and
replay follow these dependencies without tool-specific routing. Version 5 stores
these fields independently and migrates versions 1-4 at document admission while
preserving authored values and identities.

## Zoom-aware interaction

Camera navigation uses a visible-surface reference depth acquired through public
Core raycasting at gesture start. Reference rays use current camera state and
public Preset camera math, including camera changes awaiting their rendered frame. Pan retains that depth for the entire gesture and
maps CSS-pixel motion onto its view-parallel plane. Orbit adopts the same depth
on the central viewing ray, preserving the initial view before rotating. Cursor
zoom scales the camera around the indicated point on that plane and rebases the
view target to its depth. With no geometry hit, use the current view target plane;
never invent scene geometry or scan canonical members. References expire on
completion, cancellation, document replacement and teardown. Camera-only actions
perform no document writes, snapshots or geometry preparation.

Creation follows the [semantic creation contract](semantic-creation.md): tool
metadata supplies defaults while one session owns the 0.1 metre initial envelope,
click completion and nonuniform object-axis drag resize. The camera-target plane supplies
interaction depth, not an authored building datum. A canonical affine field keeps
base geometry intact; shared preparation supplies transformed solids for render,
picking and bounds. Public Preset camera math resolves current pointer rays.
The fixed envelope corner is retained through reversal; a 1 mm minimum extent
keeps the solid admissible while crossing the anchor. Selection, marquee thresholds
and view feedback use CSS pixels independently of document zoom. Free member
movement keeps its actual-hit view plane and selected relative positions.
Formal multi-scale pointer tests verify these boundaries, Undo and cancellation.

## Editor completion and data handoffs

Scene Tree retains per-ID hierarchy rows and mounted controls. Structural order,
metadata, selection and hover invalidate their own consumers. Lock/visibility
updates do not read or rebuild member geometry; the selected Inspector observes
flags directly. Camera, pose and Fill do not replace tree content. Group selection
uses direct ID membership, not descendant scans for each row. Tree accessibility
uses sibling positions, selected state and a single keyboard tab stop.

Group/Ungroup and Duplicate operate on selected roots. Grouping requires a common
parent. Duplication preserves nested containers, ordering and metadata, and Delete
removes selected subtrees. Each action has one Undo boundary. F2 renames the focused
tree row; Enter/blur commits and Escape discards its draft. Row lock/visibility
controls stop propagation to selection, disclosure and hierarchy drag.
Tree marquee updates are live. Interruption clears capture and the overlay while
retaining the last applied selection. A hierarchy drop indicator alone has
no applied reorder. The Input System routes Escape to the active tree gesture
first. A subsequent Escape clears selection.

The registered modeling Feature finalizes the last pointer sample before commit.
A hit on a selected surface keeps its exact grabbed depth. Other hits on the
selection box use a view-parallel plane through the aggregate center.
Undo/Redo, load, tool replacement, modal entry, Escape, blur and capture loss settle
incomplete edits before another action can write. Creation interruptions commit
the current size. A click without movement uses defaults only on normal release.
Opening a file validates it first and waits until the old Feature has settled
before replacing the runtime, just like switching demos. Old Undo entries stay
with the old document. Common APIs own canonical mutation and transactions.
The navigation controller only owns pointer capture and intent routing.

Shared Input owns Inspector drafts. Numeric display uses twelve significant digits;
unchanged focus/blur never writes the formatted value back. Rotation presents
intrinsic XYZ degrees and persists unit quaternions. Openings and profile arrays
expose labeled numeric fields rather than JSON. Admission validates every requested field and the combined geometry budget
before any canonical write; one Core property batch applies the complete request. Shared Fill edits apply to resolved members once
per transaction. Command descriptors own advertised shortcuts and keyboard matching.

Theme is a browser preference, not document data. The root dataset and shared
Design System dark class change together and restore on reload. Both UI themes
intentionally retain the neutral light drafting canvas and unchanged material
colors; no raw renderer mutation or lighting change is involved.

UI Context derives object dimensions from geometry and scale. One preparation
per measured member supplies all three axes. Translation does not invalidate
these dimensions. The registered graphic owns its prepared shape. Inputs mount with current values and receive admitted values
through shared control props after commit; direct DOM value assignment cannot
replace data-driven Undo/Redo updates.

### Task 25 presentation boundaries

BIM uses unrestricted public camera rotation. The App's near plane is one percent
of the current inspection target distance, with a 1e-8 metre numerical floor,
from initialization and on every camera publication;
zooming to millimetre geometry reduces the near plane rather than retaining a
large-model clip distance. Fit computes its new pose using the numerical near
floor before applying the distance-based policy, so a previous distant view cannot
prevent focusing a tiny member. This is clipping policy, not LoD or a global provider
depth-buffer change. The separated-surface and recorded underside regressions
must pass alongside millimetre picking; these cases do not certify every possible
coplanar source geometry.

Core UI Context publishes Inspector fields through registered dependencies.
The tree consumes its existing hierarchy data. Selection changes initialize
the aggregates. Views own input drafts, expansion, search and mounted controls.
BIM does not subscribe to computed batches to maintain UI records.

Numeric Inspector contributions remain numbers during aggregation. Only a
displayed homogeneous value is formatted; mixed values do not stringify every
selected contribution. UI Context publishes only changed display entries while
retaining unrelated entry identities and mounted controls. Undo, Redo
and computed changes invalidate the same dependencies. The overlay derives
world bounds from the graphic's linear extents and its current position.

Tree projection preserves per-ID row identity and supplies changed rows plus the
retained read-only index. Position/Fill changes do not republish tree data.
Canonical edits carry changed fields only. The spatial strategy retains complete state as independent spatial field
properties on the shared RenderMesh. Applied detail changes select only affected
properties for the existing update-object route; pose updates
must not copy geometry arrays, rebuild unrelated topology or include canonical
name/category metadata. These boundaries require producer-work and payload tests,
not only a React render count.

### Task 28 - Interactive acceptance baseline

The user requires sustained 60 FPS with Asyra Design as the reference. Validate
normal pan, free orbit, zoom, move, resize and drag-to-create with complete UI,
both detailed landmarks and at least 40,000 editable members. Preserve geometry
and rendering quality; do not hide detail, thicken geometry, blur, add trails or
silently reduce resolution to pass. Use a native 60-Hz-or-higher display and record its actual cadence.
The user revised this target from 80+ FPS to 60 FPS on 2026-12-08;
workload, quality and no-Framework-change requirements remain unchanged.

The detailed environment, proposed pacing/input bounds, workload matrix, source
oracles and measurement calibration are in
[Task 28](../plans/building-and-bridge-modeling-plan.md#task-28---plamo-research-and-60-fps-acceptance-planning).
Count distinct presented updates; Core completion events, callback frequency and
isolated GPU timings cannot establish FPS. Current 35-ms tests and historical
measurements remain diagnostic only. Additional pacing/latency and final visual
coverage thresholds are explicitly proposals, not silently accepted standards.

Canonical detail changes, retained projections and field-scoped UI Context own
updates; Render owns scheduling. Verify affected-ID/field work and resource
lifetimes before renderer optimization. Task 28 authorizes documentation and
research only, with no Framework/Preset implementation changes. Public Plamo
documentation and edited videos do not prove its rendering algorithm. Task 28's
bounded authenticated observations add surface-versus-selection-overlay checks,
explicit glass hit identities, separate Fit/Focus scopes and projection-switch
cases. They do not establish continuous-frame quality or FPS. New performance
evidence and unresolved visual correctness remain open; no prior pass closes
these criteria. No new product feature is authorized by this research follow-up.

### Task 32 - Incremental 3D presentation and batching

BIM retains one canonical identity and logical render handle per member. The
standard Render Scene Tree owns projection and frame scheduling, as in Design;
there is no App main-model presentation queue or custom main-model layer. A
registered strategy receives only each changed key and its before/after values
through the shared direct-property handoff. It translates them to sparse spatial
engine fields. Initial creation/load alone supplies complete member data. Core
and existing 2D behavior are unchanged. Task 36's later authorized shared-data
handoff repair also removes duplicate value copying in Factory.

The runtime has six independent property owners, defined by one App registry:

| Field    | Owned value                                  | Runtime relation |
| -------- | -------------------------------------------- | ---------------- |
| position | Independent x, y and z fields                | memberPosition   |
| rotation | Rotation quaternion                          | memberRotation   |
| scale    | Three independent signed scale factors       | memberScale      |
| geometry | Parametric geometry definition               | memberGeometry   |
| fill     | Independent fillColor and fillOpacity fields | memberFill       |
| role     | Semantic classification                      | memberRole       |

Every member has six distinct property instances; duplication creates independent
owners. A changed field forwards its owner's detail changes to computed
presentation without constructing a snapshot or rereading the full element. Unchanged fields
produce no mutation, owner work, UI notification or Render update. Resize writes
only position and scale when both change, retaining the grabbed world corner
while the member origin moves. Native positive scale preserves the source mesh;
negative signs derive retained mirror geometry with correct winding and normals.
Curve precision uses conservative power-of-two amplification levels and only
rebuilds when a level changes. Bounds and queries include the native scale. Parametric dimensions stay
inside geometry, rather than introducing a second authoritative dimension value.
Name, visibility, lock and hierarchy remain Scene Tree data; selection, camera
and UI context retain their existing owners and do not write these properties.

Framework sessions own drag updates, rollback and one Undo entry. All fields in
a batch are admitted before mutation; an invalid field cannot leave other fields
or members partly edited. UI subscriptions receive only their dependent changes,
and Render receives the changed key, before value and after value, never a full
member snapshot during an ordinary update.

The App document codec joins/splits runtime owners only at save/load. Version-8
files store scale rather than deformation, retaining IDs and property references.
Version-1-to-7 admission absorbs representable affine poses into position,
rotation and scale. Genuinely sheared rest shapes, or local offsets that cannot
be absorbed within the position contract, remain explicit `affine-solid` geometry
with preserved source parameters, fixed linear transform and offset. Ordinary
resize creates no affine geometry or shear. Unknown fields and versions reject.
The geometry owner preserves the stored property ID. A runtime checkpoint
records the original slot IDs in `propertyOwners` for subsequent canonical
replay. Compact samples without an owner table receive collision-safe IDs
on admission. Save rejects missing, shared,
misidentified, incorrectly typed or orphan owners and unexpected fields/relations.
Ordinary commits append a single ordered publication. An explicit save or
file import atomically replaces the IndexedDB checkpoint and clears its tail.
The file-scoped socket mode delegates to the same session as the 2D Apps.
Local selection can immediately expose dimensions during an open gesture.
Selection and computed frames never become document updates.
Permanent owner-isolation tests measure before that commit boundary and cover
every field, resize, mixed edits, no-ops, invalid-input atomicity, duplication,
deletion, Undo/Redo and reopening.

The 3D composition enables optional opaque mesh batching. Equivalent output
shares an engine-owned instance draw, while selection, editing, history and
persistence retain individual member identities. Pose edits update one matrix
slot and its buffer range, plus dependent aggregate bounds. The same bounds tree
limits ray candidates before exact logical-mesh queries. Structural allocation,
material migration and removal have separate invalidation/lifetime contracts.
Native draw traversal excludes the redundant individual Groups of batched
members. Logical attachment, visibility and picking remain owned by the engine
records; switching to individual rendering restores the native Group. This does
not reduce displayed geometry or omit any member from the logical scene.

Acceptance requires real complete-App picking, single and multiple selection,
edit/Undo/Redo/delete/reopen, exact changed-field payloads, unchanged sibling row
identity, and a 64-byte matrix upload for one steady-state pose edit. Both full
landmarks must pass navigation and edit frame budgets at 60 Hz, with browser
compositor evidence distinguished from render-completion cadence. Compare
automatic batching with individual rendering without changing source geometry.
Passing these cases does not establish 40,000-member performance or resolve
the separately open thin-line sampling problem.

The 211-member drag gate delivers 120 distinct DOM pointer inputs as browser
tasks, outside Render's animation-frame callback batch. Count 120 completed model
frames and compositor presentations within 2,000.2 ms at the unchanged 1,824 by
1,750 backing size and full Taipei scene. A one-member control detects input
scheduling artifacts; it is not a substitute for the large-selection gate.
Keep optional CPU sampling/phase diagnostics separate from acceptance timing.

Movement sessions retain their starting coordinates and latest plane point
only for the active gesture. Identical pointer intent produces no command,
source-target read, projection or render work. A changed point submits the
changed coordinates through the plural computed API. Movement checks locks
and presence at start and rechecks them before the release write. The normal
Core property transaction owns final value admission and Undo. The session
does not buffer intermediate samples or replay them through the journal.
Ordinary explicit
Inspector edits still compare against authored owners, never computed presentation.

The movement command passes the input batch and each member's values through
by reference. Schema validation checks each supplied number independently.
Consumers use the authored targets and applied computed fields directly.
They must not re-admit, deep-clone or freeze them. The registered Render strategy forwards each
accepted axis change in order, including A-to-B-to-A within one publication.
It never updates a second member record, reads triangle indices or prepares
a replacement shape during translation. File and creation admission stay
separate from internal position delivery.

The recorded large-selection case uses the complete Taipei scene, its default
perspective and a 1728 x 882 CSS viewport (2400 x 1594 backing pixels). Native
marquee input determines the selected IDs; the initial recording-shaped region
selects 4,512 members. Measure selection completion and first movement separately
from 120 distinct sustained updates, and verify one Undo/Redo after the gesture.
The recorded perspective changes all three coordinates on every sample.
Verify 541,440 member updates and 1,624,320 scalar changes separately.
Also verify front-view movement changes X and Y alone. A single-axis
reversal preserves the intermediate computed updates. Only a nonzero final
displacement creates history. Check zero held publications and one final
publication with all 13,536 coordinates for the recorded area. Check live
inspector values, cancellation, rejected release and document reopening in
`e2e/move-preview.spec.ts`. Keep the 211-member gate independent of the
4,512-member case. Count normal release and a subsequent interrupted
drag as separate publications. Each delivers 13,536 ordered coordinate
changes. Undo of the interrupted drag restores the first result.

For the paired Design measurement, run `e2e/drag-comparison.spec.ts` with
`MODEL_DRAG_COMPARISON=1`. Use the same browser and development settings
as Design, eight warmup movements and 120 timed movements of two horizontal
and one vertical CSS pixels each. Keep this controlled comparison separate
from the slower pointer path used for delivery diagnostics.

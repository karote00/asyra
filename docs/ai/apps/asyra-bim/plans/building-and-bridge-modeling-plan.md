# Building and Bridge Modeling Plan

Status: active roadmap; semantic creation and M1 authoring expansion are in progress.
Later M1 typologies and M2-M4 remain open.
Date: 2026-12-05.
Planning base: `origin/main` at `baa04fde032b5c2fb3330e3a0e61d3173689874f`.
Plan coordinator and closeout owner: the coordinating agent in the Asyra BIM
planning chat, with product acceptance by Asa.

## Task 0 - Establish the product roadmap

The user requests BIM authoring for buildings and bridges, strict Framework
composition, and Asyra Design as an architecture/performance reference. The
confirmed priority is equal building and bridge coverage, starting with basic
modeling. This task creates this plan and its discovery indexes only.

Discovery inspected current App/Framework Markdown, the maintained Starter,
Preset spatial exports and camera controls, recent Codex history, and the chat
`01a169d1-6cb5-7be3-9a5b-1d917dc601f2` (Preset 3D planning). No dedicated BIM plan was found in that bounded search.
This is not a claim that every archived conversation was searched. The existing
[Preset 3D plan](../../../framework/plans/completed/preset-3d-foundation-plan.md)
is a reusable foundation, not a BIM authoring specification.

Checks for this documentation task: review the changed documents against the
referenced owners, verify relative links, format the edited Markdown, and run
`git diff --check`. No runtime, dependency, existing Flow, or release changes.
The roadmap is complete when those checks pass; implementation readiness and
product completion remain separate future outcomes.

## Product outcome and release boundaries

Build a dedicated Asyra App, provisionally Asyra BIM, from the maintained
Starter composition. A user creates and edits semantic building and bridge
components with dimensions, materials, relationships and stable identities.
A mesh is a generated presentation of a component, not the editable BIM model.

| Milestone                      | Required user outcome                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1 - Basic modeling            | Create, select, numerically edit, move, duplicate and delete both a small multistory building and a straight multispan girder bridge; save, reopen, Undo and Redo.                         |
| M2 - Coordinated documentation | Derive accurate plans, elevations, sections, dimensions and quantity schedules from the same model; edit supported parameters through those views.                                         |
| M3 - Broader typologies        | Add curved building forms, richer roofs/stairs, curved and graded bridge alignments, variable sections, arches, trusses, cable-stayed and suspension forms with declared parameter limits. |
| M4 - Exchange and coordination | Import/export a declared IFC subset with explicit loss reporting; add reviewed model coordination and collaboration capabilities.                                                          |

M1 requires both disciplines. A building-only demonstration does not close M1.
"Various buildings and bridges" is delivered through reusable components and
explicit typology coverage, not an unlimited promise of arbitrary geometry.
MEP routing, reinforcement detailing, structural analysis, code compliance,
construction certification, terrain authoring, fabrication and time/cost
simulation are outside these milestones unless separately scoped. Modeling an
arch or cable system does not prove structural adequacy.

### M1 authoring coverage

- Shared: project units, site/local origin, axes, workplanes, component types and
  instances, material references, naming, visibility, selection, numeric input,
  axis/grid/endpoint snapping, placement previews and explicit cancel.
- Buildings: levels, straight walls, hosted rectangular openings, doors/windows,
  columns, beams, polygonal slabs, foundations and a simple pitched/flat roof.
  Include rooms/spaces as a later M2 semantic feature rather than silently
  equating a floor slab with usable room area.
- Bridges: straight horizontal alignment with stationing, spans, abutments,
  piers, caps, bearings, constant-section girders, deck and parapets. Repeated
  members retain individually addressable identities. Curvature, grade and
  superelevation belong to M3 and must reject rather than be flattened in M1.
- Editing: type-level versus instance-level changes are explicit. Level height,
  opening host and bridge span changes update their declared dependent members.
  Deleting a referenced host must show the affected set and use a defined atomic
  cascade or rejection policy; orphan components are not an accidental outcome.
- Model browser, properties panel and 3D viewport share one selected entity
  identity. A selected visual subpart resolves to its owning component.

## Framework ownership and composition

Follow [custom composition](../../../../public/start/custom-composition.md),
[Starter architecture](../../../../../apps/starter-app/docs/ARCHITECTURE.md),
[Asyra Design architecture](../../asyra-design/ARCHITECTURE.md), and the
[spatial contract](../../../framework/specs/preset-3d-foundation.md).

| Concern                               | Authoritative owner and boundary                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Product intent                        | Registered Features, including UI, keyboard and future automation; no direct mutation from React or renderer callbacks.   |
| BIM commands                          | App common APIs validate complete requested edits and call public Core operations inside the intended transaction.        |
| Persistent identities and containment | Scene Tree through Core; App defines site/building/level and bridge/span membership semantics.                            |
| Parameters and relationships          | Schema-backed Props through Core; App owns types, hosts, materials, levels, alignment and dependency rules.               |
| History and rollback                  | Factory through supported Core/Feature APIs; one intended completed edit owns one Undo entry.                             |
| Geometry and quantities               | App-owned deterministic derivation from admitted semantic inputs; shared read-only outputs for downstream consumers.      |
| Rendering and picking                 | Core/Render plus optional Preset spatial projection; engine resources and GPU instance slots never own BIM identities.    |
| UI                                    | Registered UI properties and keyed immutable projections; unfinished form input and interaction previews are transient.   |
| Saving                                | One App document session consumes committed publications, owns ordered storage and acknowledges the exact saved revision. |
| Lifetime                              | App composition registers before Core startup and awaits complete teardown before replacement.                            |

Use official `3D` composition with explicit empty defaults or supported `INPUT`
selection. Do not install 2D selection/vector/viewport defaults into 3D. Reuse
`@asyra/preset/spatial-contract`, `@asyra/preset/spatial` and public Core queries.
Use `spatial-assets` only for its declared restricted asset contract. App code
must not acquire raw Three.js objects or bypass Render with a second scene.
Any required shared extension belongs to its reviewed neutral owner; BIM-specific
wall joins, levels, openings, alignments and family rules remain App-owned.

Persist semantic parameters, relationships, units and versioned identities.
Keep generated triangles, spatial indexes, derived quantities and renderer
handles out of the editable document. Imported reference assets have explicit
immutable source identity and storage ownership. Avoid an editable React store
or parallel BIM database competing with Scene Tree and Props.

Proposed model convention: meters and right-handed Y-up at the spatial boundary,
consistent with Preset; display millimeters/meters independently. Complete world
poses are computed once by the App, with no second parent-transform accumulation
in the renderer. A surveyed origin is separate from local modeling coordinates;
large-coordinate precision and external axis/unit conversion need explicit tests.
Persisted schema keys and migration policy are decided during Task 1, not by this
roadmap. No renderer index or display name becomes a durable ID.

## End-to-end flow to admit before production work

1. Input owner normalizes pointer/keyboard or command input. Feature owner admits
   a specific modeling operation and its priority, exclusivity and cancel policy.
2. App command owner resolves workplane, units, type/host references and affected
   dependencies. Invalid or unsupported input returns a structured rejection.
3. Detached preparation, when needed, produces validated geometry/domain evidence
   bound to its source revision. Before apply, revalidate that revision. Stale,
   failed or cancelled preparation cannot write into a newer document.
4. The command applies all admitted semantic changes through Core in one intended
   transaction. Factory owns rollback, final validation, history and publication.
   Failed commands cannot leave a partially created span or opening.
5. App projection consumes affected canonical IDs and resolves the dependency
   closure. Geometry, quantities, tree rows and property views share their
   appropriate producer outputs; each consumer does not rebuild the whole model.
6. Render consumes admitted geometry and complete poses, preserving component
   identity through picking. UI observes only relevant property/entity changes.
7. The App storage owner receives committed publications in order, reports pending,
   saved or failed status for the matching revision, and performs recoverable
   checkpoint/journal handling. A runtime commit alone is never reported saved.
8. Reopen validates the App envelope and migrates supported versions before Core
   load. Undo/Redo and future accepted remote changes use canonical apply/replay,
   not a second execution of modeling Features. All update the same projections.

No independent flow bypass may hide a modeling failure with approximate boxes,
patched meshes, stale quantities or a full-scene replacement. Empty models are
valid. Invalid domain files are rejected before replacing the current model;
Framework property fallback semantics are preserved inside their proper owner.
Document replacement retires every worker, subscription and pending result.

This is the proposed route, not an admitted Inspector contract. Task 1 must bind
steps to exact code boundaries, allowed/forbidden contributors, failure owners,
conditions, bypasses, product cases and current evidence using the supported
[task-context workflow](../../../workflows/task-context.md). Do not fabricate
Inspector IDs, mark structural admission as runtime proof, or implement before
the whole-flow design and feasibility review pass.

## Capability gaps and design decisions

- Current camera controls require perspective. Orthographic world cameras,
  precise cut/section output and multi-view composition need a reviewed neutral
  capability design. A distant perspective camera is not a precision plan view.
- Triangle rendering is not a CAD geometry kernel. Task 1 must prove robust
  polygon extrusion, hosted openings and connected members within explicit
  tolerances, or select a separately approved dependency. Complex booleans,
  lofts and curved sweeps cannot be promised from existing mesh support alone.
- Spatial transforms reject shear and nonpositive scale. Mirror modeling must
  have an explicit domain geometry operation or a reviewed shared capability;
  negative render scale is not an undocumented workaround.
- Existing restricted GLB handling does not supply IFC semantics. IFC edition,
  supported entities, units, placements, georeferencing, property sets and
  round-trip limitations must be researched against official specifications and
  fixed in Task 6 before choosing an adapter. No IFC dependency is selected here.
- Current single-surface assumptions do not establish concurrent independent
  runtimes. M2 must prove a supported shared-model view arrangement and preserve
  startup/disposal contracts before promising simultaneous viewports.
- Reuse Asyra Design's publication, update and lifetime concepts. Its socket
  topology, 7076 fixture, AI tools and 2D geometry are not BIM defaults.

## Tasks and acceptance gates

### Task 1 - Resolve feasibility and admit the architecture

Prerequisite: this roadmap is available in the chosen feature-branch base.
Scope: BIM specification, exact Flow Inspector contract, retained feasibility
fixtures/tests, and bounded prototype proofs for the identified gaps. No
production BIM implementation or unapproved dependency installation.

Prove a wall with hosted opening and a two-span bridge member set through the
actual public spatial contracts. Decide numeric tolerances, invalid geometry
handling, family/instance semantics, host deletion, dependency propagation,
local storage and M2 view composition. Inspect current source/public exports
rather than assuming the Skill's SDK version matches the workspace.
Review each handoff, failure/cancel route, and whole-flow feasibility. Bind
permanent product cases and baseline-preservation gates to exact owners.
Exit: reviewed specification and admitted flow, no hidden feasibility blocker
for M1, and a separately bounded path for M2-M4. Unresolved gaps stay blocking.

### Task 2 - Deliver the shared modeling foundation

Prerequisite: Task 1 passes; production naming gate passes before identifiers
spread. Scope: the new App's composition, schemas, Features, common APIs,
selection, projections, storage and relevant permanent tests.

Deliver numeric placement and editing of one semantic component, snapping,
preview/cancel, duplicate/delete, browser/properties synchronization, Undo/Redo,
save/reopen and runtime replacement. Validate publication order, failed writes,
invalid imports and late async completion. Exit: a complete author-edit-save-load
path with no second state/history owner, including a visible saved-revision state.

### Task 3 - Deliver building and bridge authoring together

Prerequisite: Task 2 passes. Scope: App domain schemas, registered modeling
Features, geometry/relationship producers and consuming views. Implement one
reviewed Inspector owner segment at a time; building and bridge slices share
the foundation but keep separate domain rules.

Building case: two levels, structural frame, slabs, roof, walls and hosted
openings. Changing a level and moving/resizing an opening updates affected
geometry and quantities consistently; undo restores every relationship.
Bridge case: two spans with deck, girders, piers, bearings and abutments.
Changing span length/pier station updates dependent placements and lengths.
Reject zero spans, invalid profiles and unsupported curvature without partial
writes. Reopen both models and continue editing. Exit: both M1 product cases
pass through the real UI, canonical assertions and focused visual inspection.

### Task 4 - Deliver coordinated drawings and quantities

Prerequisite: M1 passes and Task 1's precision-view gaps are resolved in separately
reviewed shared-owner slices. Scope: those explicit capabilities plus BIM views,
section derivation, annotation references, room/space semantics and schedules.

Edit a supported parameter in plan/properties and observe the same component in
3D and section; view changes never duplicate the model. Dimensions reference
stable model geometry and refresh after edits/Undo. Quantity definitions specify
net/gross treatment, openings, units and unavailable results. Drawing exports
use the same accepted geometry and tolerance contract as the visible views.
Exit: M2 building and bridge view/export cases agree numerically, with orphaned
annotations and invalid sections explicitly reported.

### Task 5 - Expand architectural and bridge typologies

Prerequisite: M2 and the corresponding geometry feasibility proofs. Scope:
registered App component families and reviewed curve/sweep capabilities only.

Deliver bounded families for curved walls/facades, roofs/stairs, graded and
curved bridge alignments, variable sections, arches, trusses and cable systems.
Each family declares parameters, supported limits, invalid cases, edit/Undo/load
behavior and at least one permanent nontrivial fixture. Alignment updates must
propagate to supports/deck consistently. Exit: each advertised typology has
editable semantic data and source-space geometric assertions; no static mesh
is advertised as a fully parametric family.

### Task 6 - Add interoperable exchange and coordination

Prerequisite: stable semantic schema and Task 1 feasibility findings. Scope:
App-owned import/export adapters and, if separately selected, document-session
collaboration. No general server or Framework redesign is implied.

First freeze the IFC subset and supported exchange cases using official sources
and representative retained files. Import validates into detached admitted input
before canonical apply. Export/reimport preserves declared IDs, relationships,
placements, units and properties. Report unsupported entities and lossy changes;
never silently claim full IFC support. Exchange completion does not require
collaboration; collaboration has its own ordering/conflict/recovery acceptance.
Exit: agreed round-trip cases, large-file bounds and explicit capability report.

### Task 7 - Verify each milestone and close only delivered scope

Runs at the completion of each milestone, not only at the end. Use current-source
owner tests, integration, App build/type/lint, named browser/visual cases and
resource-bounded performance checks. Shared-owner changes also verify their
direct existing consumers: Design for 2D and the applicable Sim/FieldScope/Office
3D routes. Do not reuse an older green run as evidence for a changed contract.

Final plan closeout requires all advertised milestones and current required
Inspector criteria to pass. M1 acceptance leaves M2-M4 explicitly open. Remote
push, release and deployment remain separate authorized operations.

## Performance acceptance strategy

Carry architecture and measurement lessons from
[App optimization](../../../framework/rules/app-optimization-and-maintainability.md)
and [computation ownership](../../../framework/rules/computation-ownership-and-reuse.md).

Permanent fixtures should include a small correctness model, 1,000 and 10,000
semantic components with measured geometry complexity, and a later 100,000-member
stress case. Counts alone do not specify GPU/mesh cost. Record hardware, browser,
DPR, triangle counts, visible subset and cold/warm state with timing evidence.
The 100,000 case is a later stress target, not an M1 support claim.

Deterministic gates from M1:

- Camera-only updates cause zero canonical writes, geometry rebuilds or schedule
  recomputations; unrelated panels receive no document-change notifications.
- A single independent parameter edit rebuilds only its entity and declared
  dependency closure. An opening edit affects its host; a level/alignment edit
  may legitimately affect many dependents. Assert that exact affected set.
- Same-shape instances reuse valid shape output. Pose/material edits do not
  regenerate topology. Picking always returns stable entity identity.
- Bulk creation validates and prepares through supported batch boundaries; one
  transaction around repeated singular full scans does not establish efficiency.
- Undo, Redo, dependency changes and reload match a fresh derivation. Cancel,
  disposal, failed preparation and replacement cannot deliver stale outputs.
- Repeated open/close releases subscriptions, workers and graphics resources;
  measured retained memory must not grow monotonically across fixed cycles.

Task 28 supersedes the initial 10,000-component, 100 ms input-preview and 33 ms
navigation proposals. The user requires sustained 60 FPS, using Asyra Design as
the reference. Existing lower timing guards are diagnostic only, not acceptance.
Cold load, save, reopen, dependency-heavy edits and memory remain separately
reported; none substitutes for continuous interaction acceptance.

Profile before selecting caches, workers, LOD, culling or instancing. Any retained
artifact declares semantic dependencies, bounds, invalidation and disposal.
LOD may change display detail only; exact picking, quantities and export retain
their specified accuracy. Do not use React.memo or broad document comparisons
to hide repeated work. Preserve existing resource guards and run expensive gates
at the completed milestone after focused correctness/work-count tests pass.

## Remaining decisions and current result

Confirmed: buildings and bridges have equal priority; basic editable modeling
comes first. Proposed defaults: desktop web App, local single-user persistence
for M1, metric display, shared semantic model and later exchange/collaboration.
These defaults guide planning and are not claims of already implemented behavior.

Open design work: geometry approach and tolerances, exact precision-view API,
family/dependency schema, durable local storage protocol, reference performance
hardware and later IFC subset. Resolve them in Task 1 or their explicitly
blocked later task; do not fill gaps with unreviewed production code.

The original planning delivery contained only the roadmap and navigation indexes.
The authorized implementation checkpoints and Task 7 below supersede that initial
delivery state without closing the remaining roadmap.

## Authorized implementation extension - 2026-12-05

The user authorized plan push, iterative implementation/testing and subsequent
pushes of validated implementation and two editable landmark demos: Taipei 101
and Danjiang Bridge. This brings the required tapered/curved landmark geometry
into the current modeling slice; other M2-M4 outcomes retain their own gates.
Commercial readiness is measured through the [modeling contract](../specs/modeling.md),
including provenance, explicit accuracy limits and visual/resource evidence.
The [current flow](building-and-bridge-modeling/modeling.flow.json) retains
unexecuted work as incomplete. Plan push completed at `e586786438b019b9299691638d4260473dd8c871`.

### Initial geometry checkpoint

Implemented the first Task 1 feasibility segment: analytic solids, hosted wall
openings and bounded smooth elliptic lofts, plus public spatial admission.
Fourteen permanent tests cover source-space correctness and rejection. The
workspace exposes a geometry build and a source-bound Flow test producer.
This is an independently reviewable geometry checkpoint, not completion of
Task 1's whole-flow readiness or M1. Canonical editing, UI, persistence,
landmark documents and visual/performance acceptance remain unexecuted.

### Semantic admission checkpoint

Task 1 now includes the independently reviewable semantic admission checkpoint
specified in the modeling contract. Its boundary is the member domain, shared
opening admission, public Core schema registration and permanent tests. Names
belong to Scene Tree; semantic member data belongs to Props. Sparse values and
unknown geometry fields reject rather than disappear during normalization.

Checkpoint gates: all App tests, App build and lint, naming, generated workspace
configuration, Flow document admission, current geometry evidence and dependency
audit. Stop condition: these bounded gates pass and the diff contains only this
checkpoint. This does not complete canonical transaction, projection, persistence,
demo or visual acceptance, and does not admit a production runtime.

### Task 7 - Complete the interactive perspective slice

User-authorized continuation on 2026-12-05. Prerequisite: the semantic and geometry
checkpoints and the complete perspective workflow review in `specs/modeling.md`.
Deliver interactive member editing, atomic Undo/Redo, saved-revision feedback,
strict save/reopen, Taipei 101 and Danjiang Bridge reconstructions through the
normal commands, and formal precision/performance/browser evidence. This task
implements the bounded perspective subset of Tasks 2 and 3 and the authorized
landmark extension; it does not close all M1 typologies or M2-M4.

The complete flow has been reviewed against current Core and SpatialLayer public
facades. The contract defines preparation, projection lifetime, publication
handoffs, selection ownership, invalid-load preservation and reset ordering.
Production work may now follow those owner boundaries. Inspect only the changed
App, direct public consumers, relevant contracts and the frozen validation gates.
No Framework changes, new third-party packages, releases or deployments. Complete
all App tests/build/lint, naming, Flow admission/evidence, security audit, generated
configuration, source-space demo tests and synchronized E2E/visual review before
push. Do not close this task or push an incomplete interactive slice.

#### Task 7 iteration review - normal-caller evidence

The browser cases disproved assumptions at three boundaries: publication target
IDs are not always property IDs, a sealed Core composition cannot unregister an
individual Feature during teardown, and RenderAdapter discards `resolution`.
The publication regression now passes using payload property IDs and the public
owner lookup. Atomic edit/history/reopen, invalid-file preservation, captured-save
revision and quota-failure tests pass. The next bounded iteration replaces the
initial teardown approach with App subscription cleanup followed by Core-owned
reset; `awaited teardown retires APIs` is its focused normal-caller gate.

The storage owner now prepares under an incremental model budget; keep narrowing
of admitted records across that generator and prove count rejection before shape
work. Projection refresh uses paged child IDs rather than a full computed snapshot
followed by duplicate reads. The corresponding permanent work-count tests are
required before broader browser reruns. Scope remains these App owners and tests.

Visual acceptance is explicitly blocked on the Render initialization handoff.
A Framework scope extension was requested; no Framework edit is authorized by
this replan itself. Independently complete App cases and source-space proofs.
After that decision, run the exact rendering regression and inspect fresh overview,
facade, mast, stay and spire captures. Do not accept stale screenshots or inflate
cable geometry to conceal undersampling. The reviewed owner boundaries, revised
sequence and frozen gates agree; this replaces the earlier teardown/resolution
assumptions without expanding the unrelated discovery scope.

#### Task 7 approved scope extension - renderer initialization

The user explicitly approved fixing Framework initialization parameter forwarding
and its formal regressions. Add only `packages/render/src/renderer.ts`,
`packages/render/src/render.ts`, their adapter tests, and directly relevant Render
contract documentation to the mutation scope. The matching Flow owner is
`renderer`. Gates are test-first reproduction, Render tests, existing Preset
spatial engine/query tests, relevant package builds/lint, and the App's live-canvas
resolution plus visual cases. The rest of the prior Framework exclusion remains.

#### Task 7 delivery result - 2026-12-05

Completed interactive authoring, atomic Undo/Redo, strict local save/reopen and
file exchange, lifecycle retirement, and both editable exterior reconstructions.
The Render resolution handoff now reaches the engine and rejects invalid values.
All seven Flow owner checks pass on the same source; six fresh overview/detail
captures and their regression baselines were individually inspected. The manual
integration observation records this bounded acceptance, not whole-roadmap closure.

Validation: 42 App unit cases (including 17 geometry cases), 11 Chrome browser
cases, 298 Render cases, 43 spatial cases and 63 ordinary Pixi cases passed.
The separate retained-hierarchy/shared-program GPU experiments are outside this
initialization change and are not selected by the delivery producer. App/Render
builds, naming, generated configuration and scoped lint passed (two existing
Render console warnings). The dependency audit passed with recorded transitive
findings and no direct-dependency blockers.

The 1000-member normal-command measurement created members in 96.3 ms and applied
one pose edit in 2.4 ms, reading one affected member and rebuilding no geometry.
These are local Chrome software-WebGL measurements, not cross-device guarantees.
Both camera cases performed 100 updates without geometry builds or document
writes. Precision is bounded by the admitted analytic/chord/loft contracts;
reconstruction dimensions retain their explicit public-source/estimate labels.
The six visual cases cover the reviewed views, not every possible zoom or display.

Reproduce evidence with the App verification commands in its README. The complete
BIM roadmap remains active for orthographic views, hosted relationships, broader
typologies and IFC; none is implied by this delivery.

### Task 8 - Refine the modeling workspace and 3D navigation

Authorized UI/UX continuation of PR 417. Scope: BIM UI, input controller, runtime
camera actions, permanent tests, build styling integration and the owning App
documents/Flow. No Framework, geometry, persistence-format or other App mutations. Persistence
behavior is in scope following the user's immediate-autosave requirement.
Reference FieldScope and Sim navigation/lifecycle and Design's compact scene rows;
reuse public Framework contracts, not another App's code or editable store.
Tailwind 4.3.3 and its Vite integration were explicitly approved by the user.

Remove the bottom name/member status bar and large demo cards. Put two simple
demo buttons in top tools. Keep the left Scene Tree compact, searchable and
keyboard reachable; actual members remain flat because the saved graph is flat.
Unify controls, spacing, typography and focus. At narrow widths use explicit
Scene/Model/Properties tabs in normal layout, never a panel over the canvas.
Support 390, 473, 768, 1024 and 1440 px widths with no horizontal overflow.
Keep errors accessible; success messages are transient, not persistent chrome.

Navigation uses registered Feature APIs and public Preset camera helpers: left
drag orbit, Shift-left or middle drag pan, Shift-middle orbit, wheel zoom,
Space-left pan; V/H/O choose select/pan/orbit. F frames selection, Home/Mod+1
frames all, 1/3/7/0 select front/right/top/perspective directions (perspective
projection retained). Mod+Z/Shift+Z, Ctrl+Y, Mod+D, Delete and Escape use
the same commands as buttons. Editable fields, IME, repeats and lost capture
must not leak commands. Help is on demand. Camera work never reads canonical
members or builds meshes except explicit fit, and never writes document/history.

Step execution: navigation owner takes host gestures/Framework keyboard events
to registered transient camera actions; layout owner composes keyed UI rows and
field drafts only. Runtime owns the camera and teardown, Core owns canonical
selection/history. New identifiers are internal neutral DOM/controller names;
persisted identities do not change. Tests first reproduce missing pan and narrow
canvas overlap. Review both routes against the existing seven Flow owners before
production changes; broaden projection and visual acceptance to the cases above.
Gates: focused navigation/layout regressions, all App units/E2E and six updated
reviewed landmarks, desktop/narrow screenshots, work counts, build/lint/naming,
Flow current evidence, generated config and dependency audit. Stop only after
these pass and the scoped diff is reviewed; preserve all Task 7 editing/storage
behavior. No new geometry or whole-roadmap completion is implied.

Task 8 refinement: user requires immediate automatic persistence after completed
canonical actions (including history), with no Save button. Storage captures each
publication's snapshot/revision immediately and serializes writes in that order,
without debounce. Selection/camera/drafts do not save. Failed writes retain dirty
feedback and the last good stored value; retry is explicit. Startup restores the
saved document when present; invalid saved input shows an error without replacing
a valid current model. Icons replace recognizable action text, with accessible
names, focus and tooltips; the two requested demo names remain short text buttons.

Task 8 bounded iteration review: normal-caller tests exposed held-Space loss on
focus transfer and a stale direction selector after keyboard orientation. Retain
gesture intent before focus, and derive the selector from a registered Core UI
property updated by camera actions. A narrow-properties regression also proves
that command errors need a workspace-level transient layer, outside hidden model
panels. The affected owners remain input, runtime UI projection and shell only.
A 768 px run was interrupted by Vite reloading a README edit; final browser
verification must run with all watched source and documentation frozen. Re-run
these focused cases, then current full source-bound gates and visual review; no
new architecture or geometry work is admitted by this iteration.

#### Task 8 delivery result - 2026-12-05

Completed the responsive icon-based workspace, compact Scene Tree, top demo
buttons, registered navigation shortcuts and immediate ordered autosave. Removed
the Save button and permanent model/count footer. Startup restore, import failure
feedback, retry and Undo/Redo use the existing canonical document owner.

Validation passed: 43 App unit cases, 23 browser cases and 404 Framework cases;
App build, scoped lint, naming and generated configuration checks passed. The
dependency audit passed with recorded transitive findings. Reviewed five widths
(390, 473, 768, 1024 and 1440 px), light/dark layouts, all six landmark baselines
and the live Taipei 101 preview. Flow integration accepts this bounded slice.
The persisted format and geometry contracts remain unchanged; later roadmap
stages and cross-device visual guarantees are not implied.

### Task 9 - Complete editor selection and feedback

Continue PR 417 from Task 8. Audit the existing BIM tree, viewport, inspector,
commands and input lifecycle against Design selection and public Framework
contracts. Candidate classes are hover feedback, repeated/modifier selection,
marquee, select all, focus, bulk duplicate/delete, property safety and cancellation.
Repair these within BIM source/tests and owning docs/Flow; other apps and Framework
are read-only references. No geometry, saved format, dependencies or CAD gizmos.

Core selection channel owns the ordered set. UI properties project selected IDs
and single active ID; hover and range anchor are transient. Plain click replaces;
Meta/Ctrl toggles; tree Shift adds the visible anchored range and advances anchor
(as Design); canvas Shift click toggles, Shift drag still pans. Modified blank
click preserves selection; plain blank/Escape clears. Select-tool drag uses a
projected-bounds intersecting marquee, including occluded members, with additive
Meta/Ctrl selection. Mod+A selects visible tree rows when tree-focused,
otherwise all members; editable fields keep native shortcuts. Repeated actions
must not duplicate IDs or create document/history writes.

Step card - projection: Core channel and admitted model descriptors feed an
App-owned registered overlay using public spatial projection. Hover and selection
show distinct 3D bounding boxes; selected takes precedence, group fit includes all
selected members. Bounds preparation lives with descriptors and invalidates on
model updates, never camera-only movement. Hover clears on leave/cancel/removal;
feedback follows camera/resize/history and does not intercept picking. No DOM
canvas replacement or concrete engine access. Prove projection coordinates and
work counts, then inspect actual overlay screenshots.

Step card - commands/UI: consume the selection set, not one arbitrary member.
Bulk duplicate/delete each commit once. Multi-selection disables single-member
property editing and exposes bulk actions. Clear/prune stale IDs on delete/load;
keep rejected property drafts and existing autosave semantics. Existing navigation,
history, save/reopen and five responsive widths must remain functional.

Before production changes, permanent browser regressions must fail for missing
hover/selection and modifier behavior. Add unit cases for range/toggle semantics
and overlay edges, then run App units/E2E, precision and Framework preservation
checks, build/lint/naming, source-bound Flow and visual review. Stop when this
bounded editor contract passes; do not claim all possible editor capabilities.

Task 9 owner correction: user directed comparison with Preset's 2D detail-change
path. Render already emits targeted object/hierarchy commands. The Three adapter
reconstructs its entire projection on every query. Extend this task to its scene
synchronization owner and formal Preset tests; retain existing query APIs. Track
pending hierarchy/visibility changes separately from updated object matrices and
camera descriptors. Repeated unchanged queries must perform no detach/reparent or
world-matrix work; camera-only changes must not traverse unaffected meshes. Clear
pending work on disposal and preserve visibility, active-camera validation, order,
reparent, detach, content replacement, resize, picking and transform correctness.
No new batching API or alternate App projection mathematics is required.

The same 2D/3D comparison exposed a direct feedback-rendering defect: the Three
screen bridge restroked all previous paths for each new selection edge (quadratic
work). Include its graphics path-consumption owner and formal regression. Match
2D's consumed-path semantics while preserving immediate fill/stroke pairing; do
not hide it in App-specific geometry or reduce selection feedback fidelity.

### Task 10 - Reconcile editor architecture with Design's large-document path

User requested a deeper review after Task 9 and directed reference to Design's
40,000-element interactive workload. Do not push Task 9 as a completed performance
solution. Preserve its selection/history/autosave behavior while correcting the
underlying architecture. Review roots: Design input Features/controllers, contents
virtualization/providers, Preset default subscriptions and selection overlay,
Render change application/scheduling, Pixi batching, and Design's maintained large
navigation workload/probe. Exclude AI/backend/2D geometry algorithms and historical
reports as behavior authority. BIM and Preset spatial owners plus their direct
contracts/tests are the repair scope; Design itself remains read-only.

The discovery found: BIM allocates a DOM row per member; its model observer submits
all meshes for each changed ID; multi-selection paints every member rather than
Design's aggregate selection bounds; identical member geometry is prepared and
uploaded separately; per-action whole-document serialization and localStorage
capacity need measurement before claiming large-document durability. The raw
pointer bridge must preserve Design's cancellation, modifier, post-mutation hover
refresh and one-action history semantics. Public Framework composition and spatial
queries remain authoritative. Do not copy Design's React tree, networking or 2D
coordinate assumptions.

Review and correct one owner at a time: incremental spatial projection; retained
aggregate interaction feedback; visible-row UI; measured geometry/GPU resource
reuse; durable action publication. Use existing formal source/correctness gates,
add failing normal-caller work-count regressions before each correction, and keep
cold setup separate from steady interaction. Parameterized large-member fixtures
must obey explicit geometry, memory, storage and process budgets. Record browser,
renderer/GPU, DPR, viewport, element/triangle counts, frame samples, uploads, draw
calls, allocations and canonical work. Compare identical input/operation sequences;
never infer 80 FPS from a software renderer or a display with a lower refresh rate.
A 1,000-member latency gate alone cannot close this task. The larger supported
capacity and operating envelope must be proven rather than increased by assertion.

Task 9's current integration run has one unresolved hover/picking case after a
programmatic camera fit; preserve that failure and diagnose its frame/refresh
handoff in this review. No visual evidence or passing isolated unit case overrides
that failure. Close only after the reviewed behavior and current source-bound
performance, correctness, responsive and visual gates pass. No new dependencies,
engine-private App access, fidelity reduction or whole-roadmap completion.

### Task 11 - Strengthen Skill guidance from the editor implementation failures

User explicitly requested this related Skill correction while Task 10 continues.
The observed failures include full model submission for a keyed change, per-member
selection drawing, unbounded tree DOM and incomplete interaction acceptance.
Existing Skill/composition guidance already requires scoped updates and durable
publications; failure to follow it is an execution failure, not evidence that all
ownership guidance was absent. The proposed improvement makes the editor-specific
handoffs and acceptance criteria concrete before implementation.

Editable scope: Skill entrypoint, canonical custom-composition guide, existing
Skill acceptance scenarios, bundle identity/changelog and generated consumers.
Retain the current bundle identity as the comparison baseline. Discovery is limited
to those owners, the Task 10 findings and their directly linked contracts. No host
cache writes, installation, release, new dependencies or evaluator infrastructure.
Developer Agent adoption remains exempt from Flow Inspector; BIM runtime does not.
Gates: naming, public documentation generation/checks, bundle regeneration/check
and version baseline comparison, formal bundle tests, Skill validation and bounded
diff review. Retain realistic acceptance cases; independent behavioral improvement
remains unverified without fresh authorized trials. Do not substitute packaging
success or this solution-informed conversation for independent model evidence.

Task 10 step card - aggregate feedback: projection owns the union of selected
member world bounds. Inputs are channel IDs and retained row bounds; camera,
hover and resize invalidate screen output only. Selection and model changes
invalidate the union. Output is one group box plus an independent unselected
hover box. Use Core projection and the registered overlay; no engine access or
canonical writes. Prove 40,000 selected bounds produce eight point queries and
twelve edges, camera-only refresh performs zero row-bound reads, and membership,
geometry and removal invalidation preserve exact extrema. This isolated work
proof does not establish 40,000-member rendering or persistence capacity.

Task 10 step card - visible scene rows: the App UI projection retains filtered
identity order independently of mounted buttons. Fixed-height visible rows plus
bounded overscan own DOM lifetime; the Core channel owns selection. Scroll and
resize change only the mounted window. Membership/search rebuild identity order;
changed names update the relevant row and filter membership. Keyboard Home/End,
range selection and select-all operate on filtered identities, not mounted DOM.
Preserve focused-row identity across remount and unregister scroll/resize observers
on disposal. Prove bounded mounted rows and offscreen range/keyboard behavior in
the existing browser regression before changing the UI owner.

Task 10 visible-row iteration review: the initial extraction failed compilation
and was corrected before acceptance. The complete browser gate then detected
three changed rows where the preserved contract permits only old/new selection
rows. The owner is the UI selection subscriber, which assigns aria state to every
mounted row even when unchanged. Retain virtualization and filtered identity order;
compare each mounted row's existing state before writing. The existing normal-UI
MutationObserver regression is the failing oracle. Re-run that case and the seven
selection cases, then the full browser gate only after the bounded correction
passes. Do not relax row-mutation counts or expand discovery beyond this owner.

Task 10 geometry discovery: the normal 1,000-member command fixture currently
prepares one identical solid per member. Before choosing retained shape reuse,
measure preparation count/time through the existing owner and preserve an exact
shape-equivalence assertion. No change to tessellation, tolerances or model limits
is authorized by a favorable isolated preparation result. Any retained pool needs
an explicit byte bound and document disposal, plus invalidation/eviction tests.

Task 10 step card - shared admitted solids: the retained normal-size preparation
probe measured 1,000 identical builds in 18.50 ms with equivalent shapes. Geometry
Preparation owns reuse by complete semantic geometry (including tolerance and
openings), not member ID, pose or material. Retain admitted immutable shapes within
32 MiB of numeric payload plus UTF-16 keys; evict least-recently-used entries and
compute misses normally. This is a retention budget, never a fidelity limit.
Dispose the pool with ModelProjection. Prove sharing, dimension/tolerance misses,
semantic key ordering, bounded eviction and retired-owner rejection. Existing
solid precision gates remain authoritative; GPU reuse and large-document storage
remain separate outstanding owners.

Task 10 step card - live GPU geometry: the normal Three create/flush test proves
1,000 meshes with one admitted immutable shape allocate 1,000 BufferGeometries.
The engine owns one geometry per admitted shape identity while live mesh references
exist; material, transform, picking identity and instance buffers remain per object.
Release on the last reference, isolate engine lifetimes, and detach record visuals
before whole-engine traversal so nested records cannot be released twice. No GPU
resource remains cached without a live owner. Allow the existing engine and graphics
disposal helper plus spatial-engine regression; preserve all engine contracts.
This reduces topology buffers, not draw calls; batching remains separately measured.

Task 10 step card - stationary-pointer hover: navigation retains only the current
pointer coordinates while inside the canvas, never a second selected/hovered entity
store. After a requested frame changes camera, geometry or viewport, repick through
Core after the scheduled frame, coalescing refreshes. Suppress repicking during drag;
clear pointer state on leave/blur/cancel and cancel owned callbacks on disposal.
Tree row retirement clears its hover feedback. The permanent browser oracle keeps
the pointer stationary while panning the object away and requires hover to clear.
This is separate from fixture coordinate settlement and must fail before correction.

Task 10 data-driven replan - user direction supersedes the frame-counter route.
The review found Core already exposes subscribeToFrameComplete, while the App used
a silent synthetic system property to force rendering and attempted to observe it
for hover. That route is rejected. Render consumes change notifications from its
registered layer state and owns scheduling/coalescing; layer projection owners
subscribe to model/camera/selection/hover state. Actions change their owning state
only. Render never invokes product commands or classifies user actions. Input-owned
hover may observe completed rendered state through the existing Core facade; no
App animation loop or artificial frame/revision property coordinates behavior.

Bounded correction: RenderLayerRegistration gains a generic source subscription;
Render binds it once and retires callbacks on unregister/reset/dispose. Spatial and
feedback layers publish state invalidation through that contract. Preserve existing
SpatialLayer observer callbacks as supported state notifications, not a second
scheduler. BIM removes the synthetic frame counter and action-owned feedback
refresh calls, subscribes projections at initialization and keeps pointer refresh
in the input owner. Formal gates prove state-only changes request rendering,
unchanged state does not, retired sources cannot schedule work, direct canonical
selection updates feedback, and stationary-pointer hover follows rendered state.
Update public owner docs and Skill guidance; no command semantics enter Render.

### Task 12 - Record the Design architecture and correct misleading adoption guidance

The user explicitly identifies Asyra Design as the original architecture and the
only currently accepted implementation baseline. Sim, FieldScope, BIM and Starter
are comparison subjects, not alternative authorities. Pause the speculative Render
source-subscription API and local runtime iterations while this review establishes
the complete existing architecture. Preserve unfinished code/tests as pending work;
do not claim they implement the reviewed standard or push a failing product slice.

Discovery roots: Design initialization, Input/Features/common APIs, canonical and
local-computed change consumers, Preset subscriptions, Render stores/layers/runtime,
UI providers and tree virtualization, publication persistence and lifecycle, plus
their existing formal tests. Compare only the corresponding Sim/FieldScope/BIM and
Starter paths. Review authority wording in framework architecture/essentials/index,
app optimization and computation rules, public composition, Starter architecture,
Skill routing and developer-agent maintenance/acceptance docs. Historical plans
remain historical evidence, not current behavior authority.

Editable scope for this review: those existing architecture/routing documents,
necessary direct links, Skill bundle/config/changelog and generated consumers; this
plan and the affected modeling flow only to mark the revised contract accurately.
No production runtime changes, new scheduling API, App migrations, dependency,
installer or release work in this documentation slice. Write one authoritative
framework contract and a source-linked Design walkthrough, with the portable App
composition explaining the same handoffs. Mark observed deviations and missing
public capabilities honestly rather than documenting a proposal as implemented.

Completion requires a reviewed full flow covering startup, intent, state, detail
changes, projections, rendering, interactions, UI, history, durability and disposal;
concrete misleading statements corrected at their existing owners; verified source
references; public documentation, bundle baseline, structure and naming checks.
No independent agent-quality improvement or 40,000-element FPS claim follows from
these documentation checks. Runtime regression failures remain open under Task 10.

Task 12 authority clarification: the user distinguishes an accessible Framework
starting point from best-practice App composition. Design guides why/when/how to
adopt the relevant architecture; it is not a mandatory feature set, folder layout,
server topology or performance fixture for every product. The documentation slice
preserves this adaptation principle. Existing runtime differences remain open and
the speculative Render subscription test remains unimplemented evidence, not an
approved capability. No runtime mutation follows merely from writing this review.

Task 10 resumed after Task 12 delivery (`0e791b358`). Renderer step execution:
Design's state-observer bindings schedule Render directly; Core's custom layer
facade has no equivalent source subscription. Add an optional layer-owned
`subscribe(changed)` binding at the existing Render registration boundary. It
returns cleanup, binds once, and can only request a frame while registered.
Retire it before unregister/reset/disposal and preserve existing layer ordering,
demand coalescing and failure reporting. The existing two permanent regression
cases fail before implementation (missing subscription and reset cleanup).
Validate lifecycle, rollback and unchanged scheduling in Render's formal suite.
This is the previously scoped renderer step, not a product-command dispatcher.
Then bind BIM projection state to it and use Core's existing frame-completion
observer for input-owned hover reevaluation; do not add a second render clock.

Task 10 projection step revision: shared-channel observation alone does not supply
Design's immediate applied scene handoff. The retained direct canonical rename
case still reads the old projection before the next command; do not patch command
callers with flushes. Expose the existing applied Scene Tree stream through Core,
filtered by its Scene Tree projection owner and guarded by Core lifetime. This
facade is the only additional implementation boundary (`packages/core/src/core.ts`
and its app-runtime facade tests). Properties keep the existing registered batch
observer and canonical local-computed projection. Selection uses its existing
channel observer; Render observes projection notifications. Validate direct writes,
foreign-owner isolation, release, ordinary commands, replay, load and work counts.

Task 10 state-driven slice evidence: Core 305, Render 302, Preset 439, App 49
unit tests and the complete 33-case browser run pass; 19 precision cases pass.
The scoped source-bound flow reports all current criteria passed. This closes
this handoff correction, not the larger-capacity requirement. A 1,000-member
ordinary create/edit sequence measured 114 ms / 9.5 ms, one affected read and zero
geometry builds for a pose change. Next storage/capacity owner step exercises the
existing advertised 10,000-member limit through ordinary creation, autosave and
reopen. Retain failure and actual bytes/latency before changing storage or limits;
no 40,000-member or hardware FPS acceptance is inferred.

Task 10 actual-driver correction: the declared 10,000-member fixture reopens a
4,291,498-character document, but camera frames take 97-151 ms in SwiftShader.
The installed Three WebGLRenderer calls scene.updateMatrixWorld whenever the root
allows automatic updates. A permanent normal-driver-handoff regression measures
2,000 mesh updates for 1,000 unchanged meshes on a camera-only frame. The spatial
engine already owns explicit dirty hierarchy/matrix synchronization; give it sole
root-matrix ownership and preserve screen viewport transforms. Scope remains the
renderer step's Three engine/query tests. Prove ordinary/changed world transforms,
queries, screen viewport, lighting and actual browser frames before advancement.

The same retained driver regression identified a second whole-scene traversal in
TransmissionCapture before checking whether a transmission pass exists. Include
that direct renderer consumer in the same correction: respect the root's declared
matrix-update ownership, preserving standalone auto-updated capture behavior.
The first correction reduced 2,000 unchanged mesh updates to 1,000; this handoff
must reach zero before another large-scene timing run.

Task 10 opaque rendering step: actual-driver matrix reuse now passes all 440
Preset tests, but 10,000-member camera frames still take 119-145 ms in SwiftShader.
The next retained regression finds 1,000 independently submitted opaque meshes
for 1,000 identical admitted solids. Transfer Design's bounded-partition concept
inside the existing Three renderer, without changing canonical/App identities.
Partition eligible opaque ordinary meshes in blocks of at most 128; preserve
material ordering and borrow geometry/material only within live object ownership.
Leave explicit instancing/LoD, transparency, optical/surface/environment effects,
non-default render ordering and reflected transforms on their existing paths.
Camera frames must not rewrite instance matrices; one member change touches only
its partition. Bounds/picking use original logical objects and full geometry.
Dispose only owned instance buffers, never borrowed geometry/material. Prove
normal submissions, matrix counts, pose/material/visibility/removal invalidation,
logical hit identity, resource release and unchanged visual cases before measuring
browser frames. This is retained renderer state, not a new App batching API.

Task 10 retained-batch evidence: all 442 Preset tests pass. At the declared
10,000-member capacity, the actual Apple M3 Max Metal backend creates the document
in 940 ms and reopens 4,291,498 stored characters. Twelve camera frames report
960 draw calls, zero buffer uploads, canonical reads, geometry builds or document
revisions; steady samples are 14-18 ms at 1440 by 960, DPR 1. SwiftShader remains
slower despite the reduced work. These results do not establish 40,000-member
capacity or 80 FPS. Final same-source interaction and visual regression remains
required before closing this slice.

Task 10 validated delivery: the stationary-pointer hover and replay selection
projection failures are resolved. Final source-bound verification passes all six
flow owners: 49 App unit, 34 browser, 15 Core facade/reset, 302 Render, 62 spatial
and 63 Pixi handoff cases. Full Core (305) and Preset (442) suites also pass;
geometry verification passes 19 cases. Build, typecheck, naming (18), scoped lint
(no errors), public documentation and Skill bundle checks pass. The bundle suite
passes 28 cases with its existing installer case skipped. Dependency audit passes
with recorded transitive findings and no direct blockers.

Reviewed current captures for hover, aggregate selection, both landmark details
and surfaces, responsive panels and light/dark layouts. The final hardware
capacity rerun creates 10,000 members in 894 ms; steady camera samples are
12.4-18.4 ms, with 80 draws/frame and zero geometry buffer uploads, canonical
reads, geometry builds or document revisions. The supported capacity remains
10,000 members subject to existing triangle/storage limits; no 40,000-member or
80 FPS certification is made. This closes the bounded editor correction, not the
whole BIM roadmap, other Apps' adoption, or independent Skill efficacy evaluation.

Task 8 follow-up - one-shot creation tools and camera orientation control.
User requests replace the member dropdown/add button with five icon tools and
shortcuts, and replace the direction dropdown with a rotating draggable view
cube and axes. Scope: BIM domain tool registry, common APIs, registered Feature
composition, UI/navigation, direct tests, spec/flow and README. Design creation
and tool-switch Features are read-only references; no Framework changes, new
dependencies, persistence schema change or geometry algorithm change.

Commands step: tool selection is transient registered Core UI state, changed
through the existing Feature. C/B/S/W/P arm column/beam/slab/wall/pier tools. A
primary viewport click places the existing default-sized member at the public
spatial ray's work-plane intersection, then selects it and returns to Select.
The ground plane serves perspective/top/bottom; front/back use the target XY
plane and left/right the target YZ plane. Reject parallel/behind-camera rays.
Cancellation, interrupted gestures and mode changes create no document/history
entry. A completed placement owns one existing add transaction and autosave.

Projection step: one camera UI-state subscription owns the cube's constant-size
projection through Core spatial queries. No document reads, scene scans, private
engine access or independent camera authority. Six face targets preserve camera
target/distance; drag and arrow keys route through existing orbit Features.
Frame-complete handoff defers projection until the camera layer is applied;
unchanged model frames do no cube work. Retire listeners/capture on disposal.

Visual step: permanent normal-input tests prove icon/shortcut arming, placement,
cancellation, field-focus protection, one Undo, autosave/reopen, cube orientation
sync/face actions/drag and document neutrality. Inspect desktop and narrow
light/dark captures. Gates: App unit/type/lint/build, naming, source-bound App
verification and direct UI baselines. Preserve the existing 10,000-member test.
Stop at this bounded tool flow; do not expand into drag-sized geometry or
orthographic projection.

The keyboard review found that App key-table indexing does not resolve Home;
Core's exported KeyMap.mapKey is the existing authoritative physical-code
resolver. A strengthened cube Home case failed with the camera still at Bottom,
then passed after both touched keyboard adapters used mapKey. SVG face focus
is included in the viewport exclusion. No Framework mapping/API changes were
needed. Thin cube faces suppress labels that cannot fit, preserving face hit
targets and accessible names.

Task 8 follow-up delivery: 52 App unit cases, 45 browser cases and 19 geometry
cases pass on the final source, with all source-bound flow owners passing.
Build/typecheck, scoped lint (no errors), naming and public-doc checks pass.
Dependency audit passes with retained transitive findings. Current desktop and
390 px light/dark captures were inspected, and all five responsive widths retain
reachable controls. The 10,000-member Metal run reports 933 ms creation, successful
reopening of 4,291,538 stored characters, 15.2-18.4 ms steady camera frames and
80 draws/frame; uploads, canonical reads, geometry builds and revisions stay zero
during navigation. No 40,000-member or 80 FPS claim is introduced. Creation icons
and one-shot completion, six-face/axis navigation, dragging, keyboard focus,
cancellation, Undo and autosave are complete within this follow-up contract.

Task 8 visual correction - integrate cube and axes. The user rejects the
independent axis inset. Projection owns one shared origin and scale for the
cube and axis endpoints; cube surfaces occlude the center portions of axes.
Scope is view-cube.ts, direct browser evidence/baselines and current spec/flow.
Keep camera actions, tool creation, persistence and Framework unchanged. Prove
shared projection coordinates before implementation; preserve face/axis picking,
dragging, keyboard and narrow light/dark layout through the existing App gates.

Task 8 cube/axis correction validated: the formal shared-projection regression
failed before implementation and now checks both origins and endpoint scale
in front, perspective and right views. The final source passes 52 App unit
tests, 46 browser cases, 19 geometry tests, selected Framework regressions,
App build/type checks, naming and lint (one existing test-console warning).
Desktop and narrow dark captures plus six landmark baselines were inspected.
Dependency audit passed with recorded transitive findings.

Task 8 property-panel refinement (user-authorized schema extension): remove the
redundant heading, name field, advanced disclosure, form action footer and member
action icons. Field completion (Enter or blur) patches only that field against
current canonical state; Escape discards incomplete input. Keyboard duplicate
and delete invoke commands without DOM buttons. Solid Fill adopts the shared
FillAttrs color/opacity/kind semantics, a swatch/picker and percentage control.
Scope: BIM domain, UI, direct material projection, document migration, tests and
owning docs/flow. No Framework/Design mutation, dependencies or new geometry.
Migrate saved v1 RGB at the document admission owner to v2 solid Fill; retain
storage identity. Reject invalid data before writes. Appearance preserves mesh
preparation. Gates: regression-first panel cases, schema/migration/history,
all App E2E/unit/geometry, work counts, visual desktop/narrow/theme, build/lint,
naming, dependency audit and current flow evidence. Gradient materials remain
outside the supported spatial contract.
Step execution: commands own validated field edits and shortcut actions;
projection owns current selection/appearance; storage alone owns v1 migration.
Review each against existing flow, then prove its focused cases before advancing.

Property-panel checkpoint: 63 App unit tests, 48 browser tests, 19 geometry tests,
selected Framework regressions, build/type, lint and naming pass on this source.
Desktop and 390 px dark property captures were inspected; responsive cases cover
390/473/768/1024/1440 px. Migration/appearance history retains geometry and rejects
invalid legacy values atomically. Audit passed with transitive findings. Current
picker is the dependency-free solid RGB control. Direct reuse of Design System's
complete ColorPicker is pending explicit approval for existing React/React DOM
and Design System manifest dependencies; no dependency was added. This checkpoint
does not close the requested complete Fill UI integration.

The user approved matching Design dependencies on 2026-12-06. Continue Task 8
with the shared ColorPicker, React/React DOM and existing type packages at the
Design manifest versions. Remove the temporary RGB picker. The existing command
owner brackets continuous picker gestures; edits remain live and one gesture
produces one undo commit. Selection change/disposal retires the picker/session.
Scope adds only the BIM manifest/lockfile, picker adapter, command lifecycle,
and direct tests to the frozen property-panel scope.

Picker integration review: keep Design's immediate delivery and replace-latest
history options inside the command-owned transaction. A stale test selector and
missing post-reload readiness wait were corrected in the direct tests. Formal
normal-caller cases reproduce model-wide budget scans on appearance edits and
Delete leaking through an open picker. Limit correction to the same command
owner (geometry-key invalidation) and picker/navigation focus boundary; preserve
geometry admission and all existing selection/camera behavior.

Shared ColorPicker delivery: the approved Design dependencies and lockfile
relations are installed without version upgrades. The temporary RGB picker is
removed. Final source-bound evidence passes 69 App unit, 51 browser, 19 geometry,
selected Framework and 2 shared ColorPicker tests, build/type, naming and lint
(one existing console warning). Desktop light and narrow dark picker captures
were inspected. Formal tests cover live drag/single Undo, restart persistence,
Escape, focus protection, interrupted selection and zero aggregate budget scans
for unchanged geometry. Dependency audit passes with transitive findings. The
prior dependency approval blocker is resolved; this closes the property-panel
refinement without claiming completion of the entire BIM roadmap.

Navigation adjustment: user requests Blender-style mouse separation and defers
verification until the current UI adjustment round is complete (CI need not be
green during this round). Scope is input gesture resolution, default Select,
help/docs and retained regressions only. Middle drag orbits regardless of active
tool; Shift-middle pans. Default Select uses left drag for box selection; Shift,
Ctrl or Meta adds. Explicit Pan/Orbit tools and Space-pan remain available.
No Framework, geometry or Fill changes. Write/update regression cases now, but
do not run full or focused gates in this adjustment round. Completion reporting
must distinguish implemented behavior from verification deferred by the user.

Task 8 touchpad follow-up: the user has no middle mouse button. Navigation
accepts Option/Alt-left drag for orbit and Option/Alt-Shift-left drag for pan,
before selection/creation routing. Preserve default left box selection, active
tool, document, selection and existing mouse gestures. Scope is navigation,
help text and the existing normal-input regression. Full validation remains
deferred until the adjustment round, as requested by the user.

Task 7 landmark refinement - 2026-12-06. The user requests engineering-source
reconstruction at or above the supplied detailed Taipei facade reference. The
demos owner accepts documented elevation/section dimensions, emits admitted
editable members through the unchanged command route, and owns incorrect source
interpretation. Scope: demo generators/helpers, their permanent source-space
tests, direct browser baselines and current spec/source documentation. Exclude
lighting, Framework changes, new dependencies, invented as-built precision and
third-party assets in the distributed app. Preserve geometry/document limits.

Step card - demos: replace the incorrect Taipei tier stations and symmetric
bridge stay/deck assumptions with referenced stations, asymmetric spans and
longitudinal bifurcated pylon. Existing prism/round/loft parameters remain the
canonical data; facade/road details are individual editable members. Geometry
preparation continues to own immutable shared output, and cameras do no geometry
work. Verify source dimensions, floor count, independent endpoint alignment,
nondegenerate solids, document budgets and normal save/edit/Undo routes. Final
visual review includes full elevations and close-ups of podium, ornaments, crown,
pylon, stays and deck; final App/type/lint/build and performance gates follow the
completed adjustment round, not each edit. Stop and reassess if existing semantic
geometry cannot represent the required silhouette within current limits.

Task 8 free-orbit extension: the user explicitly requests unrestricted vertical
rotation through Asyra. Extend the Render Engine camera descriptor and Preset
admission, camera controls, camera-state comparison and driver application with
an optional unit up vector. BIM consumes the public orbit API; projection and
picking follow the same admitted camera. Test full revolutions, inverted pan,
orientation-only invalidation and renderer projection/reset. UI/UX delivery is
a separate first push; detailed landmark data follows in a second push. After
both, clear the worktree and resolve PR CI to all passing without merging.

Task 7 geometry iteration: detail screenshots show gaps from perpendicular-ended
rotated deck sections. The required canonical correction is an App-owned
skew-prism semantic variant with admitted finite end-section offsets. Adjacent
segments share exact X station planes; no overlap/cover geometry masks gaps.
Scope expands only to member admission, analytic prism production/preparation,
direct schema/solid/endpoint tests and current spec/flow. Existing upright prisms,
persistence and Framework mesh submission are unchanged. Verify closed topology,
analytic volume, matching section endpoints and invalid offset rejection before
repeating landmark visual review.

Task 7 model precision/performance iteration: smooth annular coin geometry removes
short-cylinder seam artifacts. Skew-prism section inset models the sloped box-girder
soffit. The initial detailed data produced 3187/3685 draws per frame; exact authored
precision and a deterministic construction-family schedule allow existing opaque
batching to reduce these to 303/1737 without Renderer changes. M3 Max / Metal,
1440x960, DPR 1, 24 measured frames after six warmups: p95 17.0/17.3 ms, zero
uploads, geometry builds, model reads or document revisions. Permanent hardware
and deterministic work-count gates retain the improvement. These measurements
are source-specific and do not claim 80 FPS on every device.

Task 7 correction - 2026-12-06. The user rejected the delivered landmark detail
and supplied a rotation recording showing depth interference on terraces and
facades. Earlier green gates did not establish visual acceptance. Replace that
completion assessment with a bounded refinement: first prove separated surfaces
retain occlusion while orbiting at landmark distances through the real Preset
3D provider; correct the responsible depth projection owner without changing
member positions to conceal the defect. The authorized scope includes Preset's
3D driver and direct depth consumers/tests if that reproduction establishes a
provider defect. Preserve camera orientation, picking, lighting defaults,
canonical geometry, autosave and zero camera-triggered geometry work.

Then refine the existing demos against ABRI design/construction drawings and
finished-building photographs, including crown/spire, notched corners, tier
cornices, ornaments and podium; compare bridge pylon sections, stays, deck and
supports against the published engineering sections and completed-bridge views.
The demos and geometry owner retain editable parameter data and strict admission.
Do not replace absent geometry with textures or inflate counts for acceptance.
Retain numeric, resource and performance limits unless measured evidence demands
an explicitly reviewed contract revision. Detail review covers overall silhouette
and close-ups from several orientations, followed by the complete existing App,
geometry, affected Preset, type/build/lint/naming and hardware frame gates. Push
only the completed validated correction, resolve CI, leave PR 417 unmerged.

Correction execution review: `geometry` adds notched-prism and profile-loft
admission/preparation with closed-volume and rejection tests. `demos` consumes
these ordinary semantic members for recessed facades and the four contiguous
pylon pieces; parameter controls remain explicitly reconstructed. `projection`
retains camera-only updates and extends close inspection down to millimetre parts.
A separate `depth` owner records the Preset provider's logarithmic-depth correction
and its normal-App GPU occlusion proof; the original Render resolution owner is
unchanged. The real detailed Taipei storage regression failed with quota exceeded,
so the same `storage` owner now deduplicates immutable geometry only in the detached
serialization envelope, with strict table/expanded-budget admission and existing
v1/v2 load migration. Canonical properties and the ordered acknowledgement queue
are unchanged. These necessary direct-consumer corrections stay in Task 7.

The detailed workload increased Taipei draws from 303 to 535 while measured p95
remained 17.2 ms and camera work stayed zero. Cross-role family scheduling removes
22 unnecessary draws without altering geometry. Review accepts a 650-draw fixture
envelope for the larger authored workload, retaining the existing 35 ms hardware
frame and all resource/edit budgets. Do not reduce visible detail to preserve the
old smaller fixture's draw count. Final visual and complete integration gates
remain pending until the current source is reviewed.

Correction verification - 2026-12-06: the final source passed 85 App unit,
62 browser, 26 geometry and 472 related Framework cases. The outer App verifier
now allows the existing 300-second Playwright watchdog to emit its report;
the previous 180-second wrapper interrupted the expanded suite during its final
responsive cases. Per-case and browser global limits remain unchanged.
Build, naming, lint and generated documentation checks passed. The dependency
audit passed with recorded transitive findings. Reviewed all six visual baselines
and close-up facade, ornament, pinnacle, entrance, pylon, deck, anchor and pier
captures. Confirmed both demos and pole-crossing orbit in the user-visible app,
then left Taipei 101 loaded. Final workload: 9385/6921 members, 535/1758 draws,
17.5/17.6 ms hardware p95 with no camera geometry/upload/document work.
Flow integration records agent review; owner review and remote CI remain separate.
Do not merge or close the broader modeling roadmap.

CI follow-up: run 47626849872 reported one failure at the aggregate bridge
closed-solid case: 22.7 seconds on the Linux runner exceeded its 20-second
case deadline; the other 84 cases passed. Partition the same distinct-geometry
set by its observed geometry kind. Preserve every topology, orientation and
analytic-volume assertion, every member and the 20-second per-case limit.
Nine independently reported geometry-kind cases pass locally; the longest
case is 4.6 seconds. Production code, geometry, visual baselines and runtime
budgets are unchanged. Refreshed source-bound integration passed 92 App unit,
62 browser and 472 related Framework cases; geometry evidence remains current.

Task 8 orientation control refinement: axes remain fixed to the cube-local
coordinate system, with upright labels and natural face occlusion. Remove the
focus outline and Tailwind ring. Stems do not intercept pointer input. The user
accepted this behavior and authorized push while continuing manual testing.
Focused validation passed seven cube browser cases, scoped ESLint, naming and
diff checks. No full-suite rerun or CI monitoring is included in this iteration.

Task 8 demo framing correction: the UI demo handler resets the camera through
the existing perspective action before fitting the new model. Preserve ordinary
Fit orientation, document replacement and selection behavior. Scope is the UI
handler, its browser regression and the projection contract. The new regression
fails before implementation after orbit, pan and zoom; verify both cross-demo
switching and same-demo reload. Run only the focused browser case and lint;
full suites, CI monitoring and push remain outside this correction.

Task 8 hierarchical demo browsing: persist organizational containers through Core
Scene Tree with authored demo paths. Member commands own creation in the same
replacement transaction; document admission validates the hierarchy; model
projection traverses containers only on full refresh. UI retains a virtualized
flattening, collapse state and search context. No geometry transforms belong to
organizational groups. Preserve leaf selection, hover, Fit, Undo and autosave.
Remove the redundant canvas 3D badge. Scope includes these owners, schema
registration, demo grouping, direct tests and contracts. Validate focused
hierarchy/persistence and browser cases; no full-suite or CI monitoring.

Hierarchy checkpoint: 12 focused unit cases and the disclosure/search/modifier
browser case pass; scoped typecheck, ESLint, naming and diff checks pass. Visual
inspection confirms nested tiers and compact rows. Reload preserves 9,385 Taipei
members. The replacement Undo browser case remains failing: its transaction
status reports canonical element removal of a nonempty model-group container,
followed by stale-subtree compensation failure. Framework mutation is pending
explicit scope authorization; do not claim hierarchy completion or push this
checkpoint. Preserve the failing case and its canonical/projection count oracle.

User-directed correction supersedes the transactional demo replacement and its
pending Framework scope request. Demo authoring now produces a detached
serialized Core document. The existing App disposal/Core reset/start lifecycle
establishes a fresh session, followed by admitted document load and perspective
Fit. Runtime registrations are rebuilt through composition, never mutated through
private Factory APIs. Existing queued saves settle before successor autosave.
No Framework changes are required. Remove the unused group-creation command
extension. Scoped regression covers both demo directions, same-demo load,
selection/hover clearing, empty prior history, new edits with Undo/Redo,
persistence, grouped browsing and camera framing.

Document-session correction validation: 12 scoped unit cases and three focused
browser cases pass. The browsing case also passes at 473 px; inspected desktop
and narrow screenshots show expandable nested tiers without the 3D badge.
Scoped typecheck, ESLint, naming and diff checks pass. Demo navigation, old-history
isolation, new-document Undo/Redo and autosave/reload are verified. No Framework
mutation, full-suite run, CI monitoring, commit or push was performed.

Push validation follow-up: the full browser gate exposed 1,103 Taipei draw calls
after hierarchical traversal replaced flat authored order (existing limit 650).
Keep canonical tree order and sort only changed prepared presentation rows by
material and retained geometry key before spatial submission. The existing
zero-upload/build/read/revision and draw-budget browser case is the regression
oracle; do not relax its budgets. Refresh overview/detail visual baselines only
for the accepted reset camera and cube/badge changes after image inspection.

### Group hover correction

User-authorized scope extends Task 8/9 to organizational group hover. The projection step retains the canonical hovered identity and derives descendant bounds from retained model rows. Camera refreshes reuse the resulting union. Permanent regression tests cover nested bounds, empty groups, invalidation, work counts, and tree-to-canvas feedback. No Framework API or dependency changes are required.

Group hover validation: the new feedback regression failed with zero edges before
implementation, then passed with twelve edges and retained bounds across camera
updates. All 100 App unit tests and 68 browser cases passed, including nested
groups, hover/leave, full document-session replacement, responsive layouts,
landmark draw budgets, precision, durability and visual baselines. The hover
screenshot was inspected. Production build passed; dependency audit passed with
recorded transitive findings. No merge is authorized.

## Direct modeling and deployment follow-up

The 2026-12-06 user request authorizes drag creation, direct member movement,
visible glass picking, removal of rotating podium surface conflicts, operation
and BIM capability documentation, an independent BIM deployment workflow and
inclusion in the all-Apps publication workflow. Push and exact-head CI follow-up
are authorized; merging and executing production deployment are excluded.

Owners: BIM Feature/commands interpret gestures and own one rollback-capable
transaction; canonical state drives ordinary projection and durability. The
navigation adapter only routes pointer input. Creation dimensions follow the
work plane; movement retains initial positions and moves the selected set by a
single shared delta. Empty-space drags remain marquee; modifier drags preserve
additive marquee. Escape, pointer cancellation, tool replacement and disposal
roll back an incomplete gesture. Completed gestures return creation to Select.
Pose changes must reuse geometry and update only affected members.

Picking uses the public Core spatial query and the actual displayed solid;
geometry/model corrections belong to the first incorrect owner, never selection
priorities or depth-bias patches. Glass identity and podium surfaces receive
formal source-space and public-query regressions before correction. Existing
millimetre camera access, free orbit, history, autosave and group behavior remain.
Deployment reuses the static artifact registry, security headers, exact-source
admission and release guidance. No new dependencies or environment upgrades.

Execution order: reproduce geometry/picking and interaction failures, correct
geometry/picking owner, implement gestures, integrate deployment, update user
operations, then focused tests followed by integrated App, visual/performance,
deployment contract/build checks and exact-head CI. Discovery is limited to
these owners, their direct consumers and Design equivalents. No unrelated App
refactor or expansion to IFC, MEP, structural analysis or a family editor.

The follow-up retains the exterior profile while partitioning the podium/base
and removing hidden facade members below its roof: Taipei now has 9,125 members.
The earlier 9,385-member performance measurements above remain historical evidence.
Direct creation/movement, cancellation, multi-selection history/reload, glass
ray ownership and Tab cycling have permanent tests. The operation guide records
the current per-tier glass-envelope boundary and missing full-BIM capabilities.

CI integration follow-up: the final workflow aggregator retained a separate
three-App allowlist and rejected the successful BIM producer. Bind that direct
consumer to the existing artifact registry through an explicit aggregate input;
the repository CLI supplies the canonical registry. Preserve installed module
loading without a repository-relative import, exact scope equality and rejection
of unknown, duplicate, missing, skipped or failed selected producers. Validate
all registered Apps, the workflow aggregate suite and the package load boundary.

CI screenshot follow-up: the Design gradient Undo baseline retained pointer
hover on the fourth vector. The failed screenshots differ only in its layer-row
background, not gradient pixels. Move the pointer to empty canvas and assert
canonical hover is clear before baseline capture. Retain exact pixel equality
and the existing picking, fill, Undo and Redo assertions; repeat the focused
formal test before pushing. No Design production behavior changes.

### Follow-up - Recorded orbit artifact and creation latency

Replan from the two December 6 recordings: the inspected envelope still has
Y=0 and height=117.6, identifying the pre-correction saved document. Do not
rewrite saved user geometry on application startup. Compare this evidence with
a freshly loaded demo at the recorded bottom/close views and retain a formal
DPR/close-orbit oracle. Projection/depth changes require a reproduced failure
on current canonical geometry; no depth bias, cover mesh or camera clamp.

For creation latency, trace Design's create Feature and immediate canonical
geometry updates against BIM's command, projection, renderer and publication
consumers. The existing commands/projection/storage Inspector steps remain the
authority: one transaction, changed-member work, render-owned scheduling and
committed-publication durability. First add a normal-runtime regression that
counts full-model enumeration, snapshot captures and geometry work over repeated
creation updates, alongside dimensions, cancellation and Undo/reopen correctness.
Correct only the first measured owner and its direct consumers. Retained budget
or render work must have explicit invalidation and be verified after edit,
remove, Undo/Redo and document replacement. No new dependencies, global audit,
model-detail expansion or saved-document migration. Focused regression and
hardware visual/performance evidence precede integrated checks and the already
authorized push/CI follow-through. Do not merge.

The additional reported multi-selection lag expands this follow-up to the App
property schema: CPU profiling shows full member data in every position delta.
Keep position as a separate registered array field, with geometry/material data
in its existing field. This matches Design's narrow position updates and avoids
copying unchanged geometry through each move transaction. Document v4 migrates
v1-v3 only at the existing import boundary; it must preserve all identities,
parameters and edited landmark geometry. This supersedes the earlier exclusion
of data-format migration for the newly requested multi-selection performance
work; automatic demo replacement remains excluded. The formal 211-member case
currently reports geometry in all 24 movement publications and p95 about 45 ms.
The correction must publish only positions, retain zero geometry builds, preserve
pixel tracking and relative offsets, and pass history/reopen plus legacy imports.

### Replan - Action-scoped data flow parity with Design

The user explicitly expands the review from gesture fixes to the full BIM
command, Scene Tree, derived-state and render handoff. The previous position-only
optimization is insufficient: member notifications still invalidate tree rows,
search and feedback indiscriminately, and the integrated selection test exposes
missing durability after delete/Undo/reopen. Do not push this incomplete slice.

Keep this task associated with the existing commands, projection, storage and
visual steps. Discovery follows each supported action from Feature to command,
canonical field change, applied/replayed change, computed projection, UI and
spatial consumer, then durability. Compare the corresponding Design command,
preset data-channel projection, retained hierarchy and row subscriptions; inspect
actual helpers rather than inferring work from API names. Include creation,
position, rotation, dimensions, Fill, name, hierarchy, selection, hover, camera,
Undo/Redo, cancellation and document replacement. No unrelated App changes,
new dependencies, rendering fallback, fixture-specific behavior or merge.

Commands must publish only changed semantic fields. Projection must preserve
field/identity changes through its consumer boundary; position cannot invalidate
names, hierarchy, topology or Fill. Metadata cannot rebuild spatial geometry.
Hierarchy changes affect the relevant branches. Selection/hover/camera remain
transient and invalidate only their dependent views. Render consumes projected
state changes without knowing tool or gesture identity. Initial load is an
explicit complete projection, not the ordinary edit path. Replay uses the same
semantic changes and its actual completion boundary for durability.

Before production changes, strengthen permanent normal-runtime tests to detect
unrelated canonical writes, row reads, geometry preparation, spatial updates,
DOM writes, hierarchy traversal and snapshot work. Cover mixed-field batches,
unchanged siblings, Undo/Redo, cancellation and load/disposal. Preserve existing
correct output, pointer tracking, exact relative positions and source geometry.
Use deterministic counts as the primary oracle and timings as supplemental
hardware evidence. Complete owner slices and their focused regressions before
integrated verification, source-bound visual review, push and exact-head CI.
The current verifier failures remain unresolved evidence, never a passed gate.

The user requests self-use of the revised Skill after the documentation change.
The candidate now directly explains App-to-Framework principles and executable
acceptance. Use it here as an informed implementation replay, not an independent
agent comparison. The normal-browser semantic-publication regression currently
fails for rotation, Fill, geometry and role (all publish the broad data field);
the filtered-tree position regression also fails. Position and name publication
cases already pass. The verifier now selects these cases for commands/projection
so they cannot remain detached demonstration tests. Existing delete/Undo/reopen
failure is the storage oracle. Retain these tests while correcting each owner.

Skill/eval scope includes the maintained SKILL.md, generated bundle, existing
support evidence and a minimal incremental-projection catalog/oracle/replay case.
No installed-cache edits or independent-agent claims. Packaging and replay tests
prove their own contracts only; the BIM normal-runtime gates prove this self-use.

### Action-scoped replay results

The current App schema registers role, geometry, position, rotation and Fill as
independent fields. Version 5 admits versions 1-4 at the document boundary while
preserving authored geometry and identities. Normal edits carry field detail
through projection, Inspector and spatial consumers; the retained hierarchy
updates affected parent lists. Snapshot persistence joins publication identity
with transaction settlement in either delivery order, including history replay.

Permanent regressions reproduced broad field publications, unrelated tree/input
writes, redundant geometry/feedback work, 792 hierarchy child-list reads, and
missed delete/Undo durability before their owner corrections. The revised Skill
was used to complete those owner slices in this informed conversation. Integrated
verification passes 112 App unit cases, 93 browser cases and 472 related Framework
cases. The unchanged-camera test now correctly expects a name-only edit to avoid
rendering; invalid-file coverage uses the current schema. No test budget was
relaxed. The 24-update creation workload performs zero whole-model enumerations
and zero live snapshots; 211-member movement has zero geometry publications or
builds, preserves relative positions, and captures once after completion. Hardware
p95 is 18.5/33 ms respectively for this run, with profiling overhead included in
the movement case. These are workload-specific results, not 80 FPS certification.

Current screenshots were inspected for the DPR2 underside, Taipei overview,
bridge detail and narrow Fill Inspector. The orbit oracle samples the exposed
underside across 16 frames. A saved pre-correction demo retains its original
geometry: use the demo button to load the current reconstruction. Do not silently
rewrite user files. The Skill's bundle and deterministic eval remain separate
from independent agent-improvement evidence. Final delivery gates and exact-head
CI must pass before review; the overall roadmap and owner acceptance remain open.

### Follow-up - Zoom-aware interaction

The user reports navigation and modeling becoming unusable after zoom. Associate
this correction with commands, projection and visual owner steps on source
0ae75616cd2656007d020bf2e3f34619dae48f44. Inspect existing pan/orbit/zoom,
fit/focus, picking/hover/marquee, creation and movement at overview, close and
millimetre scales. Discovery follows their current App callers and public Core
rays/projection and Preset camera controls, with Design's cursor-anchored viewport
conversion as the reference. Keep existing document/field/history boundaries.

App navigation owns reference-depth policy: resolve visible geometry at gesture
start through Core, retain the plane/depth for that gesture, and release it on
completion/cancel/replacement. Camera math uses the public Preset contract;
Render only consumes changed camera state. Cursor zoom preserves the indicated
world point in screen space. Orbit adopts visible depth without a pre-gesture
view jump. Empty-space navigation uses the existing view plane. Picking and
marquee stay in CSS pixels; movement retains its actual-hit view plane. Creation
uses one admitted axis work plane through its starting surface, shared by click
and drag, with explicit rejection for a parallel ray. Preserve the existing 1 mm minimum footprint admission and physical tool defaults.

Mutation scope: BIM domain/Feature/navigation/runtime owners, their formal tests,
operations/spec/flow and verifier mappings. No new dependencies, geometry/model
reconstruction, persistence migration, snapping system or unrelated App changes.
Test-first screen-space tracking and scale cases, no document/geometry work for
navigation, gesture cancellation, existing selection/tools/history regressions,
small and landmark workloads, then build/lint/naming and current flow verification.
Push and exact-head CI follow the existing authorization; do not merge.

Owner segment: projection consumes pointer, current camera and public hit data;
produces only transient camera changes and dependent feedback. Commands consume
the established work plane through the existing canonical edit route. Formal
oracles bind the grabbed/projected point to CSS-pixel motion at changed zoom,
including a target plane separated from the visible surface. No whole-model scan
or geometry preparation may be introduced on a camera gesture.

User-approved UI addition: reduce the orientation widget to 104 CSS pixels and
use fixed T/R/F/B/L/D face letters, preserving full accessible names and the
existing camera projection owner. Validate with the focused view-cube browser test.

Integration refinement: the first replay exposed pending-camera rays mixed with
last-frame projection. Navigation now derives the current ray through public
Preset camera controls and queries Core for the surface. Existing millimetre
focus and new consecutive-zoom tests cover the handoff. Framing and camera/tool
replacement retire the navigation reference; a failing framing regression proves
that boundary. No Framework mutation or forced render is required.

The expanded browser set exceeded the original combined 300-second watchdog
without an assertion failure. The verifier now runs complementary ordinary and
zoom-aware groups, each retaining its 300-second watchdog and 330-second process
limit. Missing, skipped, failed or empty group evidence cannot pass. Group reports
and screenshots remain separate, with combined evidence for the existing owners.

Validation completed: 115 BIM unit cases, 109 browser cases in complementary
94/15 groups, 26 geometry cases and 472 related Framework cases pass on the same
implementation. Build/typecheck, naming (19 cases) and scoped lint pass; lint
retains the existing prepare-test console warning. Dependency audit passes with
recorded transitive-only findings. Desktop/narrow cube and landmark screenshots
were inspected; updated image baselines reflect the compact orientation control.
Final hardware replay: creation p95 17.4 ms with zero whole-model enumerations or
live captures; 211-member movement p95 34.8 ms with zero geometry builds or live
captures. Each completed gesture captures once. These are workload-specific
measurements, not a universal frame-rate claim. Remote push and exact-head CI are
the remaining delivery steps; merging is not authorized.

### Task 13 - Semantic creation and M1 authoring expansion

Requested on 2026-12-07, with explicit verification-first direction. Base is
0dc378adb835568f2719cd529a24f210ff62c690 on codex/bim-planning-20261205.
The existing plan coordinator retains closeout responsibility.

The [semantic creation contract](../specs/semantic-creation.md) owns the current
behavior, acceptance cases and delivery order: five tools, building dependencies,
straight bridge dependencies, integrated authoring. Mutation scope is BIM domain,
Feature/common API, schema/load, derived state and UI owners, their formal tests,
App docs and current modeling flow/verifier mappings. Framework public mechanics
remain unchanged unless a proven missing capability requires a separately reviewed
extension. No new packages, unrelated cleanup, landmark reconstruction or merge.

The initial owner is commands: explicit construction input becomes admitted
member properties, then existing geometry/projection/storage consume changed
fields. Discovery follows the current tools, gesture, runtime, command, schema,
geometry, projection, UI and persistence callers and their direct tests; Design's
create-element/common-API/detail propagation are the reference. The new spec
replaces camera-selected creation planes and view-dependent resizing, while
retaining screen-correct navigation and selected-member movement.

First establish permanent assertion failures on current column/pier resizing,
wall/slab orientation and implicit wall openings. Then add normal-input datum,
parameter, completion/cancel/history/reopen cases before production wiring.
Expanded dependencies require source-bound schema and geometry feasibility proof
before their implementation slice. Do not declare an icon or role rename a new
BIM capability. Gate selection and stop conditions are in the linked contract.

Naming: reuse CreationTools and existing member schema identities. New creation
settings belong to App transient state; dependency identifiers belong to admitted
App schemas, with load migration at the existing document boundary. The baseline
naming gate passes all 19 cases. No production changes have been made yet.

#### Task 13 verification-first checkpoint

Before production edits, nine permanent domain cases produced eight assertion
failures and one pass on the previous source. Six normal-input browser cases all
failed by behavioral assertion: section distortion, implicit camera elevation,
and premature history completion. The parameter-control case subsequently failed
because its required control was absent. These are retained ordinary test files,
not temporary diagnostics.

The first implementation slice now passes 125 App unit cases and 47 related
browser cases, plus six focused desktop/narrow visual scenarios. A new collapsed
path case first exposed stale camera/layout rays (a roughly 0.48 m residual wall
after returning to the initial pixel); the shared App camera-ray adapter now uses
current camera/layout with public Preset math for navigation and modeling. The
same regression passes. Shape screenshots are synchronized to frame completion;
a screenshot taken before that boundary was rejected as capture evidence.

First hardware run: column placement preview has zero geometry builds, slab
preview has one build per distinct shape, and both have zero unrelated model
enumerations or live document captures. Their measured p95 values are 17.2 and
17.7 ms. The existing 211-member movement case initially exceeded its 35 ms
threshold at 40.3 ms; its isolated rerun measured 34.8 ms. Both retained zero
geometry builds and live captures with one final capture. This variance is not
a universal performance guarantee; keep the threshold and report both runs.

Building/bridge dependency authoring and integrated M1 acceptance remain pending.
Current Flow acceptance must not inherit the earlier perspective-slice verdict
for the expanded contract. No remote push or merge has occurred for Task 13.

#### Task 13 creation-layout correction

Owner step: projection, with visual normal-input evidence. The reported toolbar
insertion moves the viewport when creation begins or ends. Scope is the existing
construction/settings UI, inspector composition and their semantic E2E cases;
no geometry, document schema, camera or input gesture changes. Core tool/settings
notifications remain authoritative. Place settings inside the existing inspector,
using the existing Properties tab on narrow screens, without switching tabs on
activation. Both drag-release and optional two-click creation must remain valid.

Before implementation, five normal drag cases pass including one Undo and return
to Select. New stable-viewport assertions fail at 1440 and 390 px: the toolbar
insertion displaces the viewport by 43 and 183 px respectively. Required closure:
both layout regressions, all semantic creation cases, scoped lint/typecheck and
inspection of desktop/narrow captures. No CI monitoring or remote operation in
this correction. Building/bridge expansion remains the parent task.

Correction evidence: all 18 semantic browser cases pass, including five normal
press-drag-release workflows, one Undo per completed gesture, stable viewport
rectangles, desktop/narrow parameter access and optional two-click placement.
Scoped lint, typecheck and the 19-case naming gate pass. Desktop/narrow captures
were inspected. The first combined run was interrupted after it stopped making
progress during concurrent development reloads; it is not acceptance evidence.
A subsequent numeric-parameter case caught Tab leaving the page from the last
inspector field and canceling creation. The inspector now hands forward Tab from
that field back to the model viewport through its UI owner, including the narrow
Model tab; the original failing case and focus assertions pass. No geometry or
navigation gesture semantics changed in this correction. Parent M1 work remains
open; no remote operation or merge was performed.

#### Task 13 overview creation replan

The 2026-12-07 20:00 recording invalidates the earlier first-slice UX acceptance.
At the unchanged Taipei overview, a short screen drag creates a beam about
1277 m long and a wall about 931 m long. Default columns/piers are subpixel at
that scale. The mathematical horizontal-plane intersection is not itself proof
of usable placement. Earlier top-view and framed-small-fixture gates excluded
this product case. Preserve physical dimensions; do not multiply sections by
zoom, clamp long paths, or invent camera-facing fallback geometry.

Next owner boundary: commands/projection construction context and feedback before
canonical commit. First replay all five tools in the untouched perspective demo
with normal pointer input and inspect physical dimensions while the gesture is
open. Permanent creation-context browser cases require readable live dimensions
before commit; screenshots/canonical snapshots document the unresolved case.
The camera workflow decision is pending: explicit visible work-plane selection
with an optional modeling-scale action, or automatic plan-view entry. Do not
implement that dependent interaction until the user direction arrives. Common
requirements are a visible datum, physical scale and pre-commit feedback, retained
drag-release, one Undo, no unrelated model work, and stable panels.

Bounded files are the existing construction Feature, domain context math, Core
transient state, registered render feedback, construction inspector and direct
unit/E2E cases/spec/flow. No dependency additions, renderer hacks, landmark data
changes, broad test/CI runs or push in this replan. Self-review identified the
missing product decision and the false confidence from top-only tests; these
must be resolved before declaring five-tool authoring usable. Parent M1 remains
open. Revit work-plane/base-level documentation supports explicit context rather
than treating camera depth as a level; it does not justify copying its entire UI.

Implementation direction following the request to complete the fix: retain the
3D camera on activation and offer an explicit focus-work-area action. Construction
owns an editable finite horizontal work area (origin X/Z, elevation, size),
initially 20 m square at the origin. The registered overlay displays that exact
area and grid. Out-of-area/parallel rays produce visible guidance and no member;
never clamp a point to the boundary. Users can enlarge/move the area explicitly.
The Feature publishes live dimensions and insertion coordinates into transient
Core UI state. The overlay observes settings/tool/camera only; the inspector
observes preview separately. No per-pointer unrelated row reads or document
capture. Regression closure includes the original overview rejection, explicit
focus then successful drag for all five tools, exact source dimensions, rollback,
history and work-count evidence. This supersedes the pending camera choice above.

Overview correction verification: the six construction-context cases and related
semantic/shortcut/zoom cases pass together (37 browser cases, 60 seconds). Three
new domain/overlay unit cases prove finite-area admission, physical dimensions,
constant grid projection, unchanged-frame reuse and clearing/disposal. An initial
preview integration exposed the screen bridge's one-device-pixel stroke contract;
the overlay now uses supported 1 px strokes, with browser page-error assertions.
The leave-area regression first failed because release switched to Select after
discarding an invalid preview; release now retains the creation tool when there
is no completed member. The regression passes without a history entry.

Scoped lint, naming (19 cases), typecheck and the BIM production build pass.
The earlier mixed 41-case run had one transient column-shortcut failure; its
isolated replay and the final 37-case run both pass. Do not represent the earlier
run as all passing. Hardware creation workload p95 is 17.2 ms for column and
17.5 ms for slab. Both enumerate zero unrelated rows and capture no live document;
completion captures once, with 25 reads. Column has zero geometry builds; slab
has 24 distinct-shape builds. These are scoped measurements, not universal FPS.
Five focused preview screenshots and desktop/narrow settings were inspected.
Local server PID 21854 on 127.0.0.1:5186 serves this worktree and the new controls.
No remote push, CI monitoring or merge. Expanded M1 authoring remains open.

#### Task 13 default-creation contract correction

The user explicitly rejects all work-area prerequisites and confirms Design's
basic contract: every tool has a default value/shape, a click creates that shape,
and dragging immediately previews and sizes it. This is independent of demos.
The finite-area gate and mandatory two-point path completion were incorrect
product decisions, not user requirements. They are superseded and removed.

Owner commands/input: pointer down starts one transaction and creates the default
preview, drag updates that same ID, pointer up commits once, cancellation rolls
back. Zero displacement retains the default shape. Domain geometry controls only
the tool's intended dimensions; no hidden clamp or camera-size multiplier.
Projection keeps live physical dimensions but removes work-area UI, registration
and framing actions. Existing geometry/selection/document owners remain in use.

Formal closure starts with normal input in an empty document for all five tools,
then the identical input after loading a document. No focus, plane, numeric setup
or view switch is allowed in those cases. Exact defaults, live shape, one Undo,
unchanged camera, cancellation, drag changes and save/reopen are the oracles.
The obsolete area-rejection and incomplete-first-click tests must be replaced,
not retained as authority. Scope remains creation input/domain/UI and their direct
tests/docs; no unrelated model reconstruction, dependencies, CI or remote writes.

Default-creation verification: all five no-setup empty-document pointer-down cases
failed on the previous implementation before edits; front-view default creation
also failed because a mandatory horizontal plane could not intersect the ray.
The revised default view-plane interaction and optional explicit elevation are
now exercised by 40 normal-input click/drag cases across empty, loaded, front and
right-view documents. All 40 pass without setup or camera changes. Defaults are
asserted exactly, previews captured before release, and completion is one Undo.

The bounded 70-case browser run passed 68 cases; two older section/reopen cases
still asserted an implicit Y=0 plane. Their obsolete oracle was replaced with
view-plane depth and pointer-projection assertions, preserving exact section,
Undo/Redo and reopen assertions. Both pass on the same production source.
An earlier run during source/test edits had a navigation/context reset and was
not used as acceptance evidence; final browser runs froze the source.
19 focused domain cases, scoped lint, naming and the BIM build pass. Direct
creation screenshots were inspected for the actual default solids. Hardware
creation p95 is 18.1 ms for columns and 17.7 ms for slabs; both retain zero unrelated
row enumerations, zero live document captures and one completed capture. Column
position updates build no geometry; 24 distinct slab shapes build 24 solids.

The finite-work-area code, UI, overlay and rejection tests are removed, not kept
as a hidden fallback. The same 5186 local service serves this implementation.
No push, CI monitoring or merge. Broader M1 component authoring remains open.

### Task 13 drag-to-create correction

The user's recording rejects the previous placement-only column/pier contract.
The command step is the first incorrect owner: pointer down must retain an
anchor without creating a default member, a drag must size geometry from that
anchor, and release without a drag must create the configured default. Column
and slab drags define horizontal footprints; pier drags define radius about the
anchor; beam and wall drags retain their axis/baseline semantics. Unspecified
height/thickness remains configured. Live canonical previews stay in the existing
open Factory transaction; release commits once and cancellation rolls back.

Bounded implementation: domain/drag.ts, ui/navigation.ts, their direct creation
regressions and these existing product/flow contracts. No Framework, demo data,
camera or persistence redesign. Test-first domain corner/radius oracles and UI
pointer-down/no-write, intermediate geometry growth, single Undo, click defaults,
cancellation and reopen precede recording. Retain the scoped work-count gate:
resizing rebuilds only the active member, never unrelated landmark geometry.
Review: command inputs/outputs and Core write authority are unchanged; no manual
render calls, scale multipliers or parallel document state are introduced. This
replaces the prior position-only and pointer-down-default acceptance clauses.

Verification for the drag sizing correction: the new column/pier domain cases
failed on unchanged production code, and the pointer-down UI case failed because
it observed a member before movement. After correction, 18 domain cases passed;
all five intermediate-growth UI cases passed, including stable ID, doubled
size, fixed anchor, Undo/Redo and reopen. The first focused UI run passed 21/22:
the remaining old oracle incorrectly required the resized footprint center to
remain on a slightly tilted view plane rather than retain anchor elevation.
The corrected semantic placement case passed in the subsequent 44/44 run,
covering default click/drag across four views/scenes and the scoped work budget.
Column and slab each performed 24 active-member geometry preparations for 24
size updates, 25 canonical reads, zero row enumerations and zero live document
captures, with one completion capture. Measured p95 was 18.0/17.3 ms in hardware
Chrome. Types, scoped ESLint, naming and production build passed (existing large
chunk warning). No full repository test or CI monitoring was run for this slice.
The normal-input recording is retained separately from automated acceptance;
manual review remains available and broader M1 authoring is not closed.

### Scene Tree pointer interaction correction

Scope: Scene Tree blank-click deselection, blank-origin marquee, and row-origin
hierarchy moves (reorder/reparent, explicitly confirmed by the user). Existing
Shift range and modifier toggles remain unchanged. UI owns pointer capture and
transient feedback; the modeling Feature calls command-owned Core hierarchy
moves, while selection uses the existing selection Feature API. No 3D pose,
creation-tool or Framework changes. Tests first reproduce blank click/marquee
and row drag failures; then prove normal-input selection, no native text range,
move-versus-marquee arbitration, one Undo, unchanged poses and reload. Preserve
virtual row projection, touch only intersected rows for marquee, and clean up
capture/feedback on cancel, blur and disposal. Commands/projection are the
existing Inspector owners; their source authority and data-driven updates remain.

Scene Tree evidence: all three new regressions failed before implementation;
the focused five-case run and two additional move/cancel/group cases passed.
Reorder preserves member values and one Undo; group insertion performs no new
geometry preparation. The normal UI screenshots show marquee and drop feedback.
Build, typecheck and naming passed at this owner boundary.

The user subsequently replaced the creation contract: pointer down creates a
0.1 m cube-envelope preview from tool defaults, click release restores default
size, and an extra construction parameter panel is forbidden. The five-tool
lifecycle regression failed on old behavior and now passes. Third-axis sizing
while dragging is awaiting the user's explicit choice; no complete drag-to-create
claim is authorized by this partial lifecycle evidence.

### Task 13 unified creation and resize

This is the current implementation contract and supersedes the earlier Task 13
placement-only, per-tool footprint/radius and pointer-down/no-write revisions.
The user confirmed default nonuniform view-oriented resize, one shared lifecycle,
and future modifiers changing only the rule. The 0.1 m preview and default click
release remain required. No further user choice about a fixed world third axis
is pending. The complete contract and bounded A-D sequence are in
`../specs/semantic-creation.md` (resolved from this plan directory).

Planning self-review corrected three implementation hazards before coding:
(1) projecting onto the view plane and then discarding world Y causes anchor
drift; the entire operation must remain in the frozen frame;
(2) one-radius geometry and TRS cannot represent arbitrary nonuniform view-basis
deformation; an App canonical affine field and shared prepared solid are needed;
(3) scaling a cached coarse circle can violate world-space error tolerance;
preparation must account for deformation amplification without touching other
members. Pure and screen-space oracles precede implementation; modifier rules
are injected into the same owner, not additional interaction branches.

This turn is authorized to implement after self-review. Start with failing
rule/representation cases, then the exact schema/preparation owner, then the
Feature/input handoff, then UI and whole-flow evidence. Existing Scene Tree
fixes remain preserved. No new dependency, Framework mutation or remote write
is implied. Earlier passing tests are historical evidence, not this slice's
acceptance. All new implementation/proof remains pending at planning completion.

Unified resize implementation outcome: the App now preserves source geometry
and stores a version-six affine field, with strict migration and shared prepared
solids. All five tools share one Feature lifecycle; their obsolete per-tool drag
branches and construction panel are removed. Ordinary inspector extent edits use
the same resize operation. Canonical spatial/bounds dependency lists now serve
both model projection and spatial publication; the regression first reproduced
the omitted deformation publication as an unpickable live preview.

Focused evidence covers 86 normal-input interaction cases (including five
preserved Scene Tree cases), the affine/schema/migration/geometry unit gates,
three work-budget/performance cases and continuous empty/Taipei creation video.
Creation p95 was 17-17.5 ms in the hardware-enabled browser run. Software-renderer
samples were retained as work-count evidence only. Naming, typecheck, lint and
production build passed; existing console/chunk-size warnings remain. No new
package, Framework edit, remote write or merge was performed. This closes the
unified creation/resize slice, not the later building/bridge expansion roadmap.

Final gate review separated opt-in CPU profiling from normal performance timing:
the former adds observer cost to the measured gesture. The 35 ms limit remains
unchanged; the normal 211-member move measured p95 34.3 ms, with zero geometry
publications/builds and zero open-gesture snapshots. Profiling evidence is kept
under its explicit flag. The creation work-budget cases cover all five tools,
including the round member's precision-dependent source tessellation.

Final reproducible `verify:creation` run passed 40 unit and 87 browser cases.
All five creation tools measured p95 17.4-18.0 ms; 211-member movement measured
34.0 ms against the unchanged 35 ms gate. The separate Scene Tree gate passed
five cases; continuous recording and inspector replay passed. The latest video
is retained in `apps/asyra-bim/test-results/unified-creation-final/`.

### Task 13 volumetric resize correction - December 8

The user's recording invalidates the prior acceptance: camera-frame affine
scaling retained a 0.1 m normal extent, while the world AABB grew on three axes.
The first incorrect owner is the creation resize frame/rule, not Render. Previous
AABB and pointer tests verified the wrong product contract.

Bounded correction: domain/resize.ts, features/modeling-gesture.ts, their direct
creation tests, creation recording, and current specs/flow/docs. Preserve schema,
prepared solid/render/picking ownership, command changes, storage, history,
selection and default click behavior. No Framework, landmark or dependency edit.

Commands owner step: freeze object axes, map the pointer through a camera plane,
resolve all three signed local extents, preserve unobservable default depth with
perspective-correct endpoint mapping, and write only changed pose/deformation.
Geometry/projection owners remain unchanged. First prove the existing flow fails
orthogonal-axis, true edge-length and mesh-volume oracles for all five tools;
then implement the input rule. Follow with actual 3D opposite-corner projection,
front/top/oblique/zoom/reversal, Undo/reopen, work counts and rotated-view video.

Self-review: screen-box extents cannot establish volume; changing a camera-normal
number would only produce a thicker sheet; uniform scaling is not the contract.
Object-axis signed scaling preserves the primitive without shear. A face view
has an unobservable depth axis, so retain its template value and shift the ray
intersection plane by that contribution. This preserves pointer tracking in
perspective. Existing stored members retain their authored geometry. Stop after
these bounded gates and report evidence; do not mark the broader BIM plan done.

Volumetric self-review correction: retaining default depth by shifting the ray
plane introduces a constant lateral offset in perspective at close zoom. The
new normal-input visible-axis ratio regression reproduced this before correction.
Keep the original pointer plane; use the interaction-face corner as the active
control corner when depth is unobservable. Oblique control still uses the full
object diagonal. The retained solid depth extends away from the camera, but does
not participate in the visible pointer displacement. This replaces the earlier
plane-offset proposal without changing the session or mutation owners.

Focused closure: 15 domain tests, 31 view/zoom interaction cases, five actual
mesh-volume cases and five hardware creation performance cases pass. App type
checking, scoped lint, production build and naming pass. Rotated creation videos
and screenshots are retained under `apps/asyra-bim/test-results/volume-final/`.
This closes only the volumetric resize correction, not the broader BIM roadmap.
No push or merge was performed for this correction.

### Task 14 - Geometry tools and parameter-built components

Association: continuing the same BIM plan and coordinating owner on
`codex/bim-planning-20261205`, base `0dc378adb`. Preserve all prior local work.

Objective: separate generic geometry gestures from meaningful BIM construction.
Scope: BIM domain catalog/admission, geometry preparation, creation Feature,
UI composition/navigation, document admission, focused tests and owning docs/flow.
No Framework change, dependency, landmark rewrite, conversion tool, deployment,
remote operation, or whole-roadmap closeout.

Reviewed flow:

1. Geometry catalog provides Box and Cylinder defaults (generic roles), unique
   tool IDs and keys. Keep the proven seed/click/drag/cancel lifecycle unchanged.
2. Component catalog provides Column, Beam, rectangular Slab, straight Wall and
   round Pier. Its local dialog draft creates nothing until confirmation.
   Beam inputs are start/end and rectangle, I-section or circular-tube section;
   Column is position/base/top and rectangular section; Slab is rectangular
   footprint/top elevation/thickness; Wall is plan start/end/base/top/thickness;
   Pier is position/base/top/base radius/top radius. Explicit first-slice limits:
   no arbitrary slab outline, hosted relations, engineering design checks or
   conversion of free geometry into constrained components.
3. Domain admission compiles finite, physically valid parameters into one Member
   with role, local semantic geometry, position, unit quaternion, identity
   deformation and Fill. Geometry plus pose is canonical; do not persist duplicate
   endpoint/length copies that can drift after move/rotate. Section dimensions
   remain editable and serialized. I-section is a closed single solid with its
   own admitted cross-section, not overlapping boxes. Existing ring geometry
   supplies circular tubes. Document version 7 admits version 6 via the existing
   explicit migration owner, preserving old authored data.
4. UI invokes a registered createComponent Feature API, which validates and uses
   the existing commands.add transaction. Success selects the new member and
   returns to Select without moving camera. Invalid/cancelled drafts create zero
   history/publications. Existing changed-field projection and persistence follow
   canonical writes; no UI refresh orchestration or shadow document.
5. Geometry and components have distinct toolbar groups with accessible icon
   actions. Box B and Cylinder C select geometry; Mod+B opens Beam. Other components use their dedicated icon actions; do not consume system
   close-window or save shortcuts. Dialog uses existing styling and shared controls where supported,
   focus containment/restoration, Escape, retained invalid drafts and bounded
   scrolling. No parameter strip or viewport layout shift.

Self-review findings resolved before implementation: XYZ dimensions do not define
Beam semantics; use endpoints and section. Storing both endpoints and geometry
would create two authorities; retain invertible pose/section instead. A compound
of intersecting boxes creates internal faces; implement an admitted I-section
extrusion. Camera is not an input to parameter-built components. Existing drag
oracles must follow the two geometry tools, not retain retired BIM tool aliases.

Verification first: permanent domain tests for each constructor, invalid values,
endpoint transform, section area/volume and closed topology; browser tests for
separated tools, draft/cancel/invalid no mutation, confirmed one Undo, selection,
reopen and geometry drag. Retain volumetric/anchor/zoom/work-count tests with the
new catalog. Check narrow/wide dialog screenshots on the same live site. Run
scoped unit/integration, typecheck, lint, build and naming at completed slices.
Stop at these bounded gates; report any unexecuted gate honestly.

Task 14 self-review iteration: rendered I-section inspection exposed that the
shortest-arc quaternion alone can leave the section sideways. A failing permanent
axis test now requires projected world-up to own section depth for horizontal
beams. The correction preserves endpoints and deterministic vertical orientation.

Task 14 draft review: the retained-draft browser case failed when changing a
section before the shared Input emitted its blur commit. The dialog now retains
text on input as local draft state; confirmation still reads current form values
and invokes the same Feature. This neither writes canonical data while typing
nor creates a second document model. Start and end XYZ controls occupy separate
three-field rows at both reviewed widths.

Task 14 scoped outcome: implementation and focused verification complete. The
source-bound verifier passes 78 domain/integration cases and 55 normal-input
browser cases. Ten shortcut/zoom preservation cases and both hardware creation
work-budget cases pass separately. Geometry creation performs no unrelated scene
enumeration or live document capture, and preserves the existing 35 ms p95 gate.
App type checking/build, naming and lint pass; lint retains one pre-existing
console warning in the geometry preparation measurement test, and the build
retains its bundle-size advisory. Narrow/wide dialog and I-section screenshots
were inspected on the live local site. The permanent verifier records current
`commands.creation-catalog` evidence, not whole-roadmap completion. No full CI
run, push or merge was performed. Rectangular slabs, straight walls and the
listed section types remain the explicit authoring limits for this slice.

### Task 15 - Document-neutral viewport and deterministic whole-model Fit

Continue the same BIM plan/worktree. Scope: App camera/fit and document load/save
handoffs, direct regression tests and current operation/flow contracts. No
Framework, model geometry, dependency, deployment, push or merge change.
Whole-model Fit (toolbar, Home, Mod+1) resets perspective orientation and up before
framing every member. File import, reopen and startup restoration use this same
fit route. Selection Focus keeps its inspection angle. Viewport camera/zoom/pan
remain transient and never become saved model data. Verify current serializer
behavior before changing persistence. Add failing normal-input fit/load tests
first, prove serialization remains unchanged across camera operations, then test
loaded bounds framing, file admission, empty documents and selection Focus.
Required gates: scoped browser/unit regressions, App types, scoped lint, build
and naming. Do not rerun the full App suite or monitor CI.

Task 15 outcome: the five normal-input Fit/load routes failed before the fix and
all seven final browser cases pass, including empty-scene reset and unchanged
selection Focus/invalid-load behavior. Serialized model bytes remain identical
across orbit/pan/zoom and explicit save; camera was already transient, so no
serializer workaround was introduced. Thirteen camera/storage unit cases, App
build/typecheck, scoped lint and naming pass. The fitted viewport screenshot was
inspected. Permanent regression: `e2e/document-camera.spec.ts`; final JSON and
visual evidence are under `tmp/creation-recording-2117/document-camera-green.json`
and `apps/asyra-bim/test-results/document-camera/`. No full test suite, CI
monitoring, push or merge was performed.

### Task 16 - Separate group selection from disclosure

Scope: Scene Tree row/disclosure UI and direct pointer/keyboard regression tests,
plus owning operation/flow contracts. Preserve the existing group selection
mapping to descendant members, modifier toggles, row-origin hierarchy dragging,
blank-area marquee and document-neutral selection. Group row click selects;
only the disclosure icon handles pointer expand/collapse. Disclosure input must
not select, start a drag, or invoke row double-click framing. Retain standard
Left/Right keyboard disclosure and Enter/Space selection. Prove the current row
click regression first, then run focused tree tests, types, lint and build. No
Framework changes, whole-App tests, CI monitoring or remote operations.

Task 16 outcome: both new browser regressions failed before the correction;
all seven disclosure/tree-pointer cases now pass. Scoped lint, App typecheck/build
and naming pass (the build retains its bundle-size advisory). No full suite,
CI monitoring, push or merge was performed.

### Task 17 - Design-to-BIM editor behavior assessment

Assessment baseline: `0dc378adb835568f2719cd529a24f210ff62c690` plus the current
uncommitted BIM work, including Task 16, on 2026-12-08. This is a source-based
assessment, not certification of every visual state or a new FPS measurement.
Continue the existing BIM plan; no production changes are authorized by findings
alone. Discovery roots: Design and BIM UI, controllers, Features, common APIs,
projections, persistence and their direct tests. Methods: inventory interaction
entry points, trace input through canonical writes and observations, compare
end/cancel/history paths, and inspect relevant regression assertions. Exclude
Design-only vector/text/AI/collaboration features and landmark reconstruction.
Deliver concrete differences, their owning routes and regression requirements;
do not run full suites, monitor CI, push or merge for this assessment.

#### Confirmed behavior gaps

1. **Group selection loses group identity.** Design's
   `contents/contents-panel.tsx`, `contents/layer-selection.ts` and
   `controllers/element-selection.ts` keep selected row IDs, including groups.
   BIM `ui/studio.ts::selectGroup` expands a group to descendant member IDs;
   `init/runtime.ts::selectMany` rejects IDs absent from `model.rows`. Consequently
   Shift-click on a group toggles its descendants instead of extending a visible
   row range, an empty group cannot remain selected, and selection cannot express
   the hierarchy that the user sees. The Task 16 disclosure correction preserves
   this pre-existing contract; it does not resolve this larger issue. First fix
   the selection identity/resolution owner, then adapt canvas, Inspector and
   commands. Regressions: mixed group/member ranges, repeated modifiers, empty
   groups, nested groups, collapsed rows and filtered ranges.
2. **Group operations do not preserve hierarchy consistently.** Design has
   `features/group-elements`, `controllers/group-commands.ts` and shared command
   descriptors for Group/Ungroup. BIM has hierarchy movement but no authoring
   Group/Ungroup command. `ui/tree-pointer.ts` drags a group as `[source]`, while
   dragging a selected member uses all selected descendant IDs. Two selected
   groups therefore cannot move as two selected roots. `ui/studio.ts` Duplicate
   clones flattened members and `common-apis/members.ts::add` inserts them into
   the workspace; group structure is lost. Delete operates on members and can
   leave empty groups. Implement root-aware selection/command resolution before
   adding shortcuts. Verify subtree preservation, sibling order, prohibited
   cycles, mixed-parent decisions and one Undo for each action.
3. **Movement omits the final pointer sample.** Design
   `features/move-elements/feature.ts::onEnd` calculates and applies the final
   pointer position when it differs from the last update. BIM
   `ui/navigation.ts` pointerup updates the final position only for creation;
   movement immediately calls `finishGesture(true)`. A release coordinate newer
   than the last pointermove is discarded. Add a pointerup-with-new-coordinate
   regression for single/multiple objects at near/far zoom, then correct the
   shared gesture finalization route.
4. **Selection-box gaps start a new marquee.** Design's move Feature explicitly
   supports starting inside aggregate selected bounds, with a dedicated test in
   `features/move-elements/__tests__/feature.test.ts`. BIM navigation only starts
   movement with `drag.hit`; a gap inside the selected bounds has no hit and
   enters marquee selection. Resolve manipulation intent before marquee intent,
   with explicit 3D occlusion and modifier policy. Verify gap, actual member,
   outside bounds and additive-selection paths.
5. **Lock/visibility are not complete BIM capabilities.** Design row actions,
   common APIs and movement eligibility consume canonical `lock`/`visible`.
   BIM creates those metadata fields but exposes no row actions;
   `init/runtime.ts` submits meshes with `visible: true` and the projection
   creates `selectable: true` descriptors. Member command/gesture admission does
   not consult lock metadata. Adding icons alone would be insufficient: apply
   inherited flags to render, picking, movement and editing, and verify load,
   Undo and tree discoverability. Framework behavior outside these App paths
   still requires direct integration proof.
6. **Multi-selection has no editable Inspector.** Design
   `properties/inspector-template.tsx` updates the selected IDs and Fill exposes
   mixed values. BIM `syncSelection` sets the single selected ID to null when
   count is not one; `ui/studio.ts::renderInspector` then hides the form and
   only displays a count. It does not edit the first selected member. Add shared
   compatible fields, mixed-value presentation, valid batch admission and one
   transaction; exclude incompatible geometry-specific fields deliberately.
7. **Inspector controls expose internal representation.** BIM
   `ui/properties.ts` creates native inputs, formats numbers with `String`, and
   exposes rotation as quaternion JSON plus geometry object/array JSON fields.
   Design uses `InspectorNumberInput`, shared Input/PropertyControl, finite
   parsing, formatted display and cancellation handling. Reuse those component
   contracts, while preserving full canonical precision and defining an explicit
   3D rotation convention. Test long values, invalid drafts, Escape/Enter/blur,
   selection changes during editing and readable narrow layouts.
8. **Rename has no BIM user-facing entry.** BIM `common-apis/members.ts::edit`
   can update member names, but the current tree renders only a text span and
   the Inspector intentionally omits Name. Provide rename at the tree identity
   owner, not a duplicate Inspector field. This is a BIM usability gap; this
   assessment does not assert a matching inline rename exists in Design.
9. **Command presentation and input are separate registries.** Design's group
   descriptors connect enablement, shortcuts and invocation. BIM duplicates
   information between `ui/navigation.ts`, `ui/shell.ts` help text and Studio
   commands; for example Mod+1 works but Fit advertises only Home. Reuse a small
   App command owner for labels, shortcuts, capability/selection enablement and
   execution. Preserve the user's prohibition on redundant duplicate/delete
   toolbar buttons. Verify focused inputs, modal ownership, platform modifiers,
   command availability and help accuracy from the same descriptors.
10. **Shared visual controls are only partially adopted.** BIM uses the shared
    ColorPicker and component-dialog Input, but its toolbar SVG registry,
    Inspector inputs and global native-element CSS remain separate. Design
    itself uses some native wrappers, so native DOM alone is not a defect; the
    missing reuse is shared control behavior, tokens, states and icon semantics.
    Verify focus, invalid/disabled states and popup placement at desktop and
    narrow widths before declaring UI consistency.
11. **Theme behavior is incomplete.** Design's theme owner stores preference
    and controls the workspace theme target. BIM toggles a root dataset without
    persistence; dark CSS leaves the canvas light and Render startup uses a
    fixed background. Decide the intended canvas palette explicitly, then
    connect preference, shared controls and render presentation. Reload and
    dialog/picker theme tests are needed; no unrelated material/lighting work.
12. **Tree accessibility does not mirror selection semantics.** BIM treeitems
    publish `aria-pressed`, rather than `aria-selected`; position/set-size refer
    to the whole flattened list rather than siblings. Keyboard Up/Down select
    leaves but only focus groups. Define the group selection keyboard contract
    together with finding 1, retain separate disclosure activation, and test
    focus across virtualization, collapse, deletion and filtering.

#### Architecture and performance risks needing focused proof

- **Feature registration does not own the complete pointer session.** Design
  uses Feature session start/update/end/cancel with explicit cancellation policy
  and priority. BIM registers an API-only Feature; `ui/navigation.ts` and
  `features/modeling-gesture.ts` keep manual gesture state, while common APIs own
  a separate editing boolean. This is not proof that current history always
  fails, but registered exclusivity alone cannot prove these DOM-driven sessions
  arbitrate with Undo, tool switches, modal edits and file load. Test those
  interruptions against the current contract before deciding the bounded
  ownership correction. Preserve BIM's intentional Escape rollback behavior;
  do not blindly copy Design's COMMIT_CURRENT policy.
- **Group UI work scales with descendant selection.** `ui/studio.ts` tests
  `entry.members.every(...)` for each mounted group on selection updates, and
  `updateRow` rebuilds children and a selection Set. `filter()` traverses the
  hierarchy on structural/search changes. Virtualization bounds mounted DOM,
  not descendant scanning. Measure selection, group hover, hierarchy changes
  and search independently; assert computation counts and retained row/control
  identity before introducing caches. No new FPS claim is made here.
- **3D marquee scans every member.** `render-layers/selection-feedback.ts`
  projects eight bounds corners per member at selection completion. Existing
  feedback retains bounds across camera-only changes, so it would be incorrect
  to claim every rotation rebuilds geometry. Add work-count/latency proofs for
  dense models and small visible regions; only then choose a spatial query owner.
- **Input completion coverage is narrower than the product promise.** Existing
  selection/tree tests cover normal modifiers, hover, blank marquee, hierarchy
  move and Undo, but not the group-identity combinations above. Existing movement
  tests do not substitute for the final-release-coordinate oracle. Browser
  assertions on counts or one successful drag cannot establish full editor
  behavior equivalence.

#### Existing behavior to preserve

The current BIM is not wholly nonincremental: `derived-state/model.ts` consumes
property/scene changes, reuses geometry for position/Fill-only edits and notifies
with changed IDs/fields. Runtime updates only affected spatial descriptors;
Studio avoids tree rebuilds for ordinary position updates. Selection feedback
retains bounds separately from camera projection. Common APIs validate writes
and own transactions; `persistence/commits.ts` autosaves completed actions rather
than each pointer update. File admission precedes `core.load`, and load/Fit
camera reset now has dedicated regressions. The shared ColorPicker already has
continuous-interaction history boundaries. Preserve these owners and strengthen
the missing routes, rather than replacing them with a second App document store.

BIM-specific geometry creation, parameter-based component dialogs, 3D ray-plane
movement, orbit, perspective clipping, semantic reconstruction precision and
material behavior require their own product contracts. Design's 2D vector/text,
gradient stack, AI and collaboration capabilities are not automatically BIM
requirements. Copy/paste and transform handles need separate capability design;
this assessment does not falsely claim Design has every imaginable editor tool.

#### Recommended correction order and acceptance

1. Canonical group/member selection and root-aware command resolution, followed
   by range selection, group authoring, hierarchy-preserving duplicate/delete,
   lock/visibility and their input routes.
2. Shared gesture admission/finalization and interruption ownership; verify final
   pointer samples, selection-bound drags, zoom extremes, Escape, blur, capture
   loss, Undo during a gesture and load/tool/modal interruption.
3. Shared Inspector controls and mixed batch edits; verify one action/one Undo,
   invalid-input atomicity, precision retention and autosave/reload.
4. Command presentation, theme and responsive/accessibility behavior; run live
   screenshot review at narrow, intermediate and wide widths, with dialogs and
   pickers open and long names/values present.
5. Measure changed-owner work counts on a large grouped model. Camera motion must
   not rewrite members, move must not rebuild meshes, Fill must not rebuild
   geometry, and selection must not write document/history. Validate the complete
   affected interaction sequence on the same source, not isolated happy paths.

Assessment evidence: source comparisons above and inspection of their existing
formal tests. The seven Task 16 browser cases, scoped lint, typecheck/build and
naming passed in this session; they prove only the disclosure/tree-pointer slice.
No new all-behavior, visual, performance or CI pass is claimed. Findings remain
open; this assessment did not implement them or modify the Framework/Skill.

### Task 18 - Complete the assessed editor behavior routes

User authorization: repair Task 17 findings, including the element panel data
handoff and update cost. The previous source was pushed as `e95f38f78`; do not
monitor CI or merge. Scope is BIM App owners, direct tests, current specs/flow
and Design reference reads. No new dependency, Framework redesign, landmark or
unrelated repository work. Preserve canonical Core writes, validated load,
document-neutral navigation, precision and one action/one Undo.

Owner sequence: (1) projection-owned tree identity/data/DOM updates, (2)
command-owned canonical group selection and hierarchy actions plus gestures,
(3) projection-owned shared Inspector/controls and UI behavior. Each slice uses
regression-first tests, bounded types/lint/build, then direct interaction checks.
No full repository suite or CI monitoring. Findings requiring a new product
choice remain explicit rather than receiving invented behavior.

First Step Execution Card - projection: input is applied hierarchy detail with
stable per-ID rows; output is an identity-ordered virtual panel with retained
controls. Structural order, row fields, selection and hover have separate
invalidation. Only changed fields may touch a retained row; position, Fill and
camera cannot replace tree controls or reread full member geometry. A mounted
row receives its identity and reads the authoritative retained projection;
there is no second editable document. Permanent browser tests observe actual
node identity and mutation work for rename, creation and pose/camera changes.
Design reference: Preset hierarchy map/order publication and Design
providers/scene-tree.ts per-ID identity subscription. No React memo or
whole-document prop comparisons. The projection owner already allows UI and
hierarchy projection changes; no new Framework owner is required.

Projection slice result: the new tests first failed on rename and insertion
replacing mounted controls; camera/pose isolation already passed. Six existing
hierarchy/publication unit cases pass and retain unrelated row references.

Second Step Execution Card - commands and direct projection consumers: Core
selection stores the identities the user selected, including groups. Resolve
leaf members only for geometry operations, once per selection/hierarchy change;
never replace canonical selected group IDs with that derived list. Tree Shift
range uses visible row IDs, and selected state is direct identity membership.
Feedback and framing consume group bounds; tree movement consumes selected roots.
Removal admits selected groups and removes whole subtrees. Tests must cover
canonical group identity, visible group ranges and retained disclosure behavior.
This intentionally supersedes Task 16's descendant-selection representation,
while preserving its pointer disclosure separation and existing leaf semantics.

Command continuation: Group/Ungroup, root-preserving Duplicate and subtree
Delete route through the registered Feature and transactional hierarchy APIs.
Group creation requires a common parent; duplicate batches members per parent
and preserves nested containers. Group and ungroup use Mod+G/Mod+Shift+G; no
redundant toolbar controls. Canonical metadata owns rename, visibility and lock.
Flag changes invalidate only affected descendants' presentation; inherited lock
rejects geometry writes, inherited hidden state removes presentation/picking.
Tree controls stop row pointer propagation and do not start hierarchy drag.
F2 starts a local name draft; Enter/blur commits and Escape cancels. Required
regressions cover history, reloading and rejected locked writes.

Inspector continuation: common fields apply to the current resolved member
selection, preserving mixed values and one batch transaction. Shared Input owns
local text drafts; no-op focus/blur preserves exact canonical numbers despite
formatted display. Escape cancels local drafts. Rotation UI uses intrinsic XYZ
Euler degrees while persistence remains the admitted quaternion. Scalar geometry
parameters remain editable; complex geometry arrays require labeled structured
fields, not raw JSON. Verify mixed edits, Undo, invalid drafts, cancellation and
quaternion round trips before claiming this slice complete.

Element panel data-handoff checkpoint: rows consume retained hierarchy identities;
metadata updates retain unrelated row objects and mounted controls. Visibility and
lock updates now bypass member geometry reads, while the hierarchy flag channel
updates the selected Inspector independently. The new metadata-read regression
failed before the owner correction. The Inspector lock regression also failed
before its direct subscription was added. Seven projection unit cases and six
distinct tree/group browser cases pass, including zero geometry reads/builds for
flags and zero tree content mutations for pose/camera updates. Focused lint,
type checking and diff checks pass. This is not whole-Task-18 closure: session
ownership, remaining structured Inspector fields, command/help consistency and
the remaining accessibility/theme review still need their bounded implementation
and validation. No CI monitoring or additional push was performed at this checkpoint.

Task 18 closeout scope (2026-12-08): the assessed App editor routes now retain
canonical group identities; provide root-aware hierarchy commands, rename and
inherited visibility/lock; commit the final movement sample; move aggregate
selection gaps; settle creation interruptions; expose shared mixed-value fields,
structured numeric geometry and XYZ rotation; share shortcut descriptors; restore
theme preference; and preserve sibling accessibility and keyboard focus after
removal. The neutral light drafting canvas is an intentional palette shared by
both UI themes, not a raw renderer workaround. Geometry, camera/document separation
and landmark source data remain unchanged.

Data proof: metadata flags read/build no geometry; unrelated hierarchy insertion
emits no resolved-selection notification through Core's existing equality contract.
Mounted controls and unaffected rows retain identity. Twenty deformed members
share twenty Inspector envelope derivations instead of 121 repeated reads.
Multi-member edits validate the entire request and combined triangle budget before
one Core property batch; rejected input performs zero canonical property writes.
Shared Input mounts from current data and receives committed values through props;
Undo checks canonical extents separately from scheduled control presentation.
No App-owned equality layer, history queue or direct DOM value write is required.

The gesture risk was checked at the existing registered modeling Feature API and
command boundary, including Escape, blur, capture cancellation, tool/dialog change,
load and Undo during creation. The App retains its synchronous Feature API gesture
composition and explicit rollback contract; this does not certify arbitration with
hypothetical additional Framework session participants. The assessment did not
justify a Framework mutation. Representative 1000-member selection and existing
zoom/drag work-count contracts remain the performance proof, not a new 80-FPS or
40000-member claim.

Final bounded gates cover the editor browser suites, projection/command/navigation
unit tests, App types/build/lint, naming, dependency audit and the changed diff.
Visual review uses the App-owned `http://127.0.0.1:5186` origin at 390, 1024 and 1440
pixels, including shared Fill and component dialogs. Source artifacts remain under
App test-results and the task's ignored log directory. This closes Task 18 only;
it does not close unrelated whole-plan Inspector criteria or authorize merging.

Task 18 final result: 90 scoped browser cases passed, followed by seven direct
creation/hierarchy/layout rechecks after the lazy workspace lookup correction.
All 30 scoped unit cases pass. App typecheck/production build, lint, naming and
diff checks pass; lint retains the pre-existing test console warning and build
retains its bundle-size advisory. Dependency audit passes with recorded transitive
findings (`tmp/security-audit/run-xpU5kB`). Agent screenshot review passes for the
three viewport widths and Fill/component popups. User authorized this final push;
CI monitoring and merge remain excluded. No dependency or Framework change was
introduced. The broader BIM plan remains open outside this bounded editor task.

### Task 19 - Transparent icon button resting surfaces

Correct the App-owned base button surface: resting icon buttons inherit the
surrounding surface through transparency; hover and pressed/selected states alone
use theme state colors. Scope is the BIM stylesheet and direct browser regression;
exclude shared ColorPicker internals, rendering and document behavior. Preserve
keyboard focus and existing selected-tool indicators. Verify computed colors in
light/dark themes and inspect screenshots. Push authorized after scoped UI validation; do not monitor CI.

### Task 20 - Compact property sections

Use the shared Input prefix/suffix contract for axis labels and units. Remove the
selection count and order sections as Layout, Dimensions, Fill, Other; omit empty
dimensions. Preserve canonical writes, precision, mixed edits and subscriptions.
Scope: BIM property bindings, shell, direct consumers and browser regressions.
Verify light/dark and responsive layouts, input editing and selection. Include
Task 19 in the requested validated push; do not monitor CI or merge.

Tasks 19-20 validated: 29 scoped browser cases passed (editing, mixed values,
history, Fill, selection, resize and 390/1024/1440 layouts); two strengthened
light/dark inline-unit cases passed. Inspected responsive screenshots in both
themes. App build, lint and naming passed; lint retains the existing geometry
test console warning, and build retains its bundle-size advisory. Security audit
passed with transitive findings (run-a97cLC). Design's standard tool-button owner
already uses transparent resting surfaces, so no Design mutation was required.

### Task 21 - Demand-driven Skill verification and Framework change inventory

Authorized on 2026-12-08. Inventory package changes from main
81be48603bf85b158dddb890b482c1e2dfbf7d38 through
b0e23308864545df215269fd15007ec73d525c63 with commit, rationale, evidence and
unresolved necessity. Do not revert any change. Historical diffs describe changes;
current contracts remain authoritative.

Improve Skill guidance for channels, UI context, definition replacement, narrow
UI inputs, render deltas and computation reuse, using Design and existing APIs.
Mutation scope: Skill/public guides, generated bundle, developer-agent docs,
portable verification examples and their tests, and this plan/review record.
No Framework package code or tests, App/SDK runtime, hooks, dependencies,
installed cache or host settings may change. No remote operation is requested.
Use existing owners; do not export repository governance to consumer projects.

Establish negative examples before positive implementations. Verify correctness,
work counts, invalidation and cleanup. Gates: scoped example tests, bundle
relocation/freshness, public-doc checks, naming and changed-file lint. Report
informed replay separately from independent trials; no agents are authorized.
Completion is an actionable inventory and usable validated guidance/examples,
not a claim of measured model improvement. Developer-Agent Inspector exemption
applies. Stop at this bounded scope; Framework findings remain read-only.

Task 21 implementation and scoped validation complete. The Framework inventory
is in reviews/framework-changes.md. Candidate Skill 0.1.28 includes demand-driven
decisions and executable examples with broad/stale negative controls. Public
bundle/docs, naming, lint and source-integration checks passed; detailed evidence
and the installer skip remain in developer-agent/support-evidence.md. The final
package/App-runtime diff from b0e233088 is empty. No Framework edits, remote
operation, host installation or independent agent trial occurred.

### Task 22 - Restore pre-BIM Framework and diagnose the current App

User-directed rollback on 2026-12-08 supersedes Task 21's no-package-mutation
boundary only for exact restoration. Restore all 20 package paths changed between
main 81be48603bf85b158dddb890b482c1e2dfbf7d38 and BIM 4838211c7; remove only
package files introduced by those commits. Preserve all current App changes.
Restore the corresponding Core/Render/Preset contract documentation and refresh
its generated public/bundled descriptions so removed APIs are not advertised.
Do not substitute new Framework implementations or repair the App in this task.
Rebuild affected package declarations/outputs to avoid testing stale compiled
code. Check App typing, selected existing behavior tests and startup; classify
failures against Design's existing changes/observation flow and report remaining
blocked checks. Runtime failure after rollback is diagnostic evidence, not proof
that the removed Framework extension was necessary. Record findings in the
existing review. No push, merge, host changes or unrelated repairs are authorized.

Task 22 rollback and bounded diagnosis complete. All package source/test changes
match the pre-BIM baseline; corresponding package docs and generated references
are synchronized. App files remain unchanged. Four fresh package builds, 39
Preset subscription tests and eight BIM projection tests pass. BIM typing fails
on removed APIs; a fresh browser confirms startup is blocked at
`subscribeToAppliedSceneChanges`. Focused camera/feedback tests yield five passes
and one existing App mock mismatch (`readBounds`). Interaction, visual quality
and end-to-end performance remain unverified. The isolated diagnostic server was
stopped. Findings and limits are in reviews/framework-changes.md. No subsequent
repair, commit, push or merge was performed; the rollback remains reviewable in
the working tree for the user's next architecture decision.

### Task 23 - Repair BIM against the restored public Framework

Use the project candidate Asyra Skill 0.1.28. Preserve Task 22's exact package
rollback. Scope: BIM applied-data projection, registered render output, direct
consumers/tests and this App's existing spec/flow. Preserve canonical schemas,
landmark data, UI layout, commands, history and storage policies. No Framework,
Preset, dependency upgrades, remote operations or provider forks are authorized.

First establish formal normal-caller failures. Reuse Core-owned channel observers
and owner-filtered local Scene Tree event batches for member/hierarchy delivery,
plus existing Render objects/scheduler for
changed output. Install and retire each projection at its runtime lifetime. Keep
field detail, retained topology and unchanged row identity; no whole-model
submission per edit, redraw counters or tool-specific render dispatch. Load may
initialize the full projection. Verify immediate edits, rollback, replay, flags,
load and disposal, then browser startup and direct editing/feedback consumers.

The projection Inspector step owns this correction. Before each slice, review
its producer/consumer contracts. Existing canonical commands remain the write
owner; ModelProjection reads admitted affected values; presentation observes it.
Free orbit, resolution and GPU/provider behavior remain accepted product
requirements but may be blocked by restored capabilities. Prove and report such
limits separately; do not silently clamp orbit or copy provider internals into
the App. Focused tests, App typing/lint/build where feasible, browser tests and
an unchanged-package diff establish the bounded result, not whole-plan closure.

Task 23 App projection correction is implemented and bounded validation is
complete, but the task/plan is not closed. The user also requested listing 3D
Preset problems: inspect only current camera, query synchronization, screen
painting and mesh-update paths consumed by BIM; preserve the no-package-edit
boundary. Public App boundary regressions may demonstrate defects without
changing the provider. No unrelated Preset audit is implied.

The repaired App passes 33 scoped unit tests and 47 browser cases. Three workload
checks preserve changed-row work, topology and one final save. Provider boundary
regressions remain red for repeated screen paths (2 become 3; 12 become 78).
Free orbit and the frame budget remain red; the sampled movement trace localizes
88.4% under provider synchronization. Typing still exposes the missing camera
contract. See reviews/framework-changes.md for evidence, capability/defect
classification and limits. Do not reintroduce Framework APIs or claim closure.
No commit, push or merge occurred. The next decision belongs to the user after
reviewing these concrete Preset/Framework findings.

### Task 24 - Correct spatial synchronization and screen paint lifetime

The user explicitly authorizes these two Preset fixes on 2026-12-08. This
supersedes the no-Preset-edit boundary only for the existing ThreeEngine
projection/synchronization owner, graphics path lifetime, and direct matrix-owner
consumers, tests and contract documentation. Preserve all preceding rollback and
App changes. No camera capability, resolution, batching, geometry-sharing,
Framework facade, dependency, unrelated refactor, push or merge is authorized.

Owner execution: the existing renderer Inspector route consumes admitted engine
commands, synchronizes retained visual state, then serves queries/paint. Record
pose/material/camera changes at acceptance. Reuse synchronized hierarchy and
matrices until their actual inputs change; structural changes may reconcile the
composition once, but repeated queries and camera/pose updates must not reparent
unchanged objects. Visibility propagates through its affected logical subtree.
The engine owns matrix synchronization; downstream drawing/capture must respect
that ownership. Disposal retires pending work; rejected mutations retain prior
valid output. Existing query/picking/order/instance/optics contracts remain.

Screen graphics consumes completed independent paths, preserves immediate
fill/stroke pairing in either order, retains the pen endpoint for continuation,
and releases generated geometry/materials on clear/error/disposal. Public draw
operations and overlay calls remain unchanged.

Before production edits, reproduce the paint failure and add deterministic
projection work-count regressions against current source. Verify unchanged
queries, camera-only and one-member edits, material-only changes, resize,
hierarchy/visibility/order, detach/re-attach, invalid camera state and retirement.
Use existing package query/engine/optics tests plus narrow new paint tests.
Then rebuild Preset, rerun BIM's public-boundary and affected interaction/workload
checks, inspect selection feedback screenshots, and run affected lint/type/naming
checks. Record before/after work and performance limits without claiming whole
BIM closure: free orbit and its current App typing mismatch remain excluded.

Task 24's two authorized defects are corrected and the scoped acceptance checks
pass: 89 Preset tests, Preset build, 15 BIM projection/render unit tests and 21
browser cases. Before/after normal-caller profiling removes the repeated-sync
hotspot (88.4% to 0.01% sampled time); live feedback emits exactly 12 lines per
box. Selection/hover screenshots were inspected. Overall frame time, surface
artifacts, camera freedom and App camera typing are not closed by this task.
See reviews/framework-changes.md for evidence and remaining limits. The local
5186 service uses the corrected built provider; no push or merge occurred.

### Task 25 - Navigation capability and bounded presentation repairs

The user authorizes sequential work: (1) free camera rotation by default with
explicit optional polar limits, (2) investigate the current flicker against actual
geometry and clipping, (3) finish BIM UI Context projections and field-scoped
render delivery before considering further canvas performance work, (4) forward
requested rendering resolution. Recheck each current owner before its slice;
earlier fixes may remove a later symptom. Preserve all prior uncommitted work.
No push, merge, dependency changes, automatic batching, Core facade expansion,
or global depth-buffer policy is authorized. Flicker diagnosis may identify a
bounded App geometry/clipping correction; provider depth changes require evidence
and a separate decision. No LoD substitution for depth correctness.

Names and lifetime: optional camera `up` belongs to the public spatial descriptor,
not persisted BIM data. Existing polar-limit names remain; omission selects free
rotation. UI properties belong to the existing ViewKeys registry and runtime
lifetime, with source subscriptions retired before Core. Existing model fields,
selection authority, history, storage and UI layout remain unchanged.

Renderer step: admitted position/target/up -> pure camera math -> retained camera
projection -> provider matrix -> queries/draw. Default-up descriptors retain
upright semantics; explicit up supports poles and inverted views. App owns input
sensitivity and chosen restrictions. Test pole crossing, repeated rotations,
optional limits including a horizontal floor, frame/pan/ray consistency,
invalid state, orientation-only updates and existing consumers.

Projection step: canonical field/selection/hierarchy detail -> scoped derived
UI values -> UI Context -> dependent controls/rows. Retain initial snapshots and
unchanged row identities. No geometry reads for position-independent UI; no
whole-member canonical writes or full-document resubmission for a position edit.
Measure actual producer reads/aggregations, payload fields and consumer updates
at representative sizes, including rollback/replay/removal/replacement. Use
Design's property and tree data paths as the reference, adapting BIM semantics.

Resolution step: Core RenderOptions -> RenderAdapter -> Render init -> provider.
Prove the currently lost parameter first; preserve default resolution and reject
invalid explicit input before initializing the engine. No App provider bypass.

Each bug uses a permanent failing regression first. Run scoped package/App tests,
build/type/lint/naming checks and actual camera/UI browser cases on rebuilt
packages. Inspect scoped screenshots; profile UI separately from GPU/software
raster work. Existing excluded renderer criteria remain open unless proven by
this task. Do not claim whole BIM or hardware frame-budget closure.

The user's additional diagonal-aliasing clue is included as a separate bounded
sampling check: inspect actual context antialiasing, sample count, pixel ratio and
isolated thin-silhouette coverage over camera movement/zoom. Keep separated-face
occlusion tests distinct. This diagnosis does not authorize changing geometry,
LoD, global depth mode or adding a temporal-AA implementation without evidence.

Task 25 scoped results: camera defaults/limits, orientation-only presentation,
resolution forwarding and UI projection regressions pass. The initial and moved
camera share the App clipping policy; the final 13 depth/document/sampling cases
pass, including millimetre focus after large-scene framing. UI row reads for one
selected position edit are 4 at both 40 and 160 selected members (previously
125/485). The live sampling test reports 4 samples and a 2x backing buffer; this
is not proof of temporal aliasing elimination. Fine underside edge speckles and
overall frame budgets remain outside the closed slice. See the Task 25 section
of `../reviews/framework-changes.md` for exact evidence and remaining limits.
No remote operation was performed.

### Task 26 - Residual surface and thin-silhouette sampling

Continue Task 25 with a bounded diagnosis and repair of visible edge speckles
and moving thin silhouettes. First strengthen permanent pixel/source oracles;
the previous sparse underside and pixel-existence checks do not close these
failures. Compare isolated solids against the same camera/material in the demo,
then sweep subpixel translation, orientation and zoom with unchanged geometry.
Trace canonical geometry, prepared normals/positions, admitted spatial state,
camera clipping and provider raster/resolve. Use only these candidate classes
and their direct consumers. No geometry inflation, missing-detail substitution,
fixture draw priority, global blur or speculative Framework API is permitted.

Authorized mutation owners are BIM geometry/presentation if proven incorrect,
the existing Preset spatial raster owner if the isolated public path proves it
incorrect, their formal tests and current owner docs. Core, transactions, UI,
new dependencies, batching, remote operations and unrelated renderer features
are excluded. Preserve prior dirty work. Before a production change, record the
first failing owner, admitted input/output contract and a reproduced test. Any
new rendering pass must have correctness, work/lifetime and disposal evidence;
no recurring full-model rebuild or duplicate render scheduling. Keep the current
initial-depth, millimetre focus, camera and delta-update tests as direct regressions.

Projection/depth Step Execution Card: unchanged authored mesh and camera state
enter the ordinary App projection and Preset provider. Expected output preserves
front-surface occlusion and bounded, continuous thin-feature coverage. Geometry
identity, document revision and detail remain unchanged during camera motion.
A dense exposed-face oracle precedes microscope screenshots; isolated silhouette
phase tests distinguish depth defects from undersampling. Repair only the proven
owner and validate the same inputs before advancing. Inspect final live screenshots
at canonical APP_URL, run scoped tests/build/lint/naming and record limits honestly.

Task 26 investigation checkpoint: dense raster/source oracles reproduce both
failures. Native Apple GPU passes exposed-face occlusion while forced SwiftShader
fails, including a two-solid independent raster reproduction. Both backends fail
subpixel silhouette continuity. Reverse-depth and logarithmic candidates do not
close the full-scene oracle; the trial production change was withdrawn. Existing
32-sample SSAA remains only a measured test reference because it increases scene
draws 32-fold and still has coverage variation. No geometry/detail was changed.
The user selected interaction performance first; Task 27 investigates temporal sampling and reprojection before any integration. This task
is not complete; full-scene software and thin-phase tests remain red. See the
Task 26 investigation in `../reviews/framework-changes.md` for evidence and the
next owner boundary. Do not advance the Inspector as passed.

### Task 27 - Performance-first temporal sampling feasibility

The user selects interaction performance first, with no blur, ghost trails,
geometry inflation or hidden detail. Establish permanent verification before
trying a candidate; integration is conditional on evidence. Preserve Task 25
production behavior and all prior dirty work. No Framework source changes,
dependencies, remote operation or broad CI run. Test-only Preset fixtures, BIM
E2E admission tests, source-space oracle tests and these existing owner documents
are the authorized initial slice. A failed candidate remains outside production.

Depth Step Execution Card: immutable geometry and unjittered canonical cameras
enter an independent test renderer. Jitter belongs only to its draw camera;
previous matrices/history belong to that renderer's bounded lifetime. Compare
ordinary MSAA with one scene render plus one temporal resolve per input frame.
Reproject current depth through inverse/current and previous view-projection;
reject out-of-view/disoccluded history, compare neighborhood validation with
its unclamped ablation, and reset history on model revision/camera cuts. No
new scheduler, Core API, canonical data, geometry uploads or App bypass.
The exact depth flow remains the failure owner; renderer scheduling stays owned
by Render. This is a feasibility experiment, not a production architecture claim.

Verification precedes candidate code: analytic projected polygon/pixel intersection
is the independent coverage reference, validated for area conservation, fractional
translation, winding and empty input. Retain the existing failing App subpixel
regression. Test warm-up and continuous pan, orbit and zoom; disappearance,
recolor/move, disocclusion, resize and retirement must not reuse stale output.
For the first bounded candidate, require coverage error <=20%, no fully missing
thin line after 16 warm-up frames, integrated error <=25% of reference coverage,
and off-support contrast <=2% of reference coverage (plus 0.05 pixel numerical
allowance). Fully covered sharp interiors must remain within 0.02 contrast.
These are admission tolerances, not universal guarantees or user-approved quality
relaxation. Do not loosen them to pass the candidate. Report first-frame errors
and warm-up cost separately; interaction cannot be declared fixed by still views.

Record actual scene/resolve draw counts, retained geometry versions, target bytes,
allocation/disposal and CPU submission timing excluding readback/oracle. Native
GPU is authoritative for feasibility; record device and context. GPU timer data,
if supported, must exclude readback and discard disjoint queries. Small-fixture
timing is not BIM FPS. Only after quality passes should a representative landmark
workload establish input latency, frame budgets and current public scheduling
handoffs. Stop before production when an admission gate fails; document which
candidate failed, retain red acceptance tests and do not infer that all temporal
methods are impossible. Software surface corruption remains a separate open bug.

Task 27 result: the independent oracle passes four tests; the original App
coverage regression remains red. Two tested temporal candidates fail admission
on native Apple M3 Max despite passing source/camera identity, removal reset,
resource retirement, draw-count and thick-control calibration checks. A cubic
history filter reduces some off-support contrast but still loses entire thin
lines. Permanent tests retain the failures; no production integration is made.
GPU timing is limited to isolated scene/offscreen resolve, with no BIM FPS or
input-latency claim. Scoped fixture/App typing, lint and naming pass. See the
Task 27 section of `../reviews/framework-changes.md` for limits and reproduction.
The bounded candidate assessment is complete; the underlying rendering task and
Inspector depth/visual criteria remain failed. No push, merge or CI monitoring.

### Task 28 - Plamo research and 60-FPS acceptance planning

User revision on 2026-12-08: sustained 60 FPS replaces the previous 80+ FPS
target. This slice changes only this plan, its modeling specification and the
visual Flow criterion. The proposed frame pacing bounds become 16.67 ms p95
and 33.34 ms p99; input latency proposals, workloads and quality remain unchanged.
No runtime, Framework, test code or existing result is changed. Verify formatting,
Flow admission and direct contract consistency; do not publish a performance pass.

Date: 2026-12-08. Status: public-source research, bounded authenticated interaction
inspection and acceptance proposal prepared. The user requested a short follow-up
to conserve tokens. Renderer algorithms and continuous-frame quality remain
unverified; this is not a comprehensive product evaluation or a performance pass.

Bounded contract: investigate current official Plamo documentation, changelog,
public demonstrations and the normal application UI; compare the relevant Design
navigation/work-count tests and current BIM performance tests. Update this plan,
the modeling specification and the projection/visual/depth Flow conditions only.
Preserve all prior dirty work. No runtime, test implementation, Framework/Preset,
dependencies, account creation, paid generation, upload, push or merge changes.
Use existing test tooling in the later implementation proposal. This document
slice closes with source/link review, Flow admission, formatting and scoped diff
checks and inspection of an authenticated model. The follow-up is limited to one
existing model, navigation, selection and section controls; no generation or
model-content edits. Unmeasured behavior stays explicitly unverified.

#### Plamo evidence and limits

- The current <a href="https://illoca.com/docs/plamo/edit-your-model" target="_blank" rel="noopener noreferrer">editing guide</a>
  documents Layers, Views, Versions and Tweaks; selecting in the viewport or
  Layers scopes edits. Layers supports visibility, isolation, locking and material
  controls. Grouping/rearranging uses chat rather than direct tree reordering.
  Views includes perspective/orthographic, fit, saved views, section boxes and
  multiple viewports. Tweaks previews changes before saving a version. These are
  documented behaviors, not yet hands-on observations; they do not replace BIM's
  accepted direct editing, immediate saving or Undo contract.
- <a href="https://illoca.com/docs/plamo/make-a-render" target="_blank" rel="noopener noreferrer">Quick render</a>
  uses an image model to generate an image from the current view. Its output
  cannot establish interactive viewport fidelity, occlusion, latency or FPS.
- The <a href="https://illoca.com/changelog" target="_blank" rel="noopener noreferrer">changelog</a>
  records a November 12 fix for flickering faces/overlays and a November 25 fix
  for camera clipping in large models, plus independent multi-view navigation,
  measurements and rotated section boxes. These establish relevant product
  concerns, not their technical root causes or rendering algorithms. The December
  7 entry concerns Tracing Paper, not a new Plamo rendering implementation.
- The <a href="https://illoca.com/plamo/" target="_blank" rel="noopener noreferrer">product page</a>
  describes parametric BREP. A modeling representation does not identify the GPU
  engine, tessellation, antialiasing, transparency sorting or depth precision.
  Public evidence reviewed here does not establish those implementations.
- Public videos on <a href="https://hsinyinglee.com/" target="_blank" rel="noopener noreferrer">the CTO's website</a>
  and the official <a href="https://www.youtube.com/watch?v=4CTtc9jDlBU" target="_blank" rel="noopener noreferrer">Taipei 101 preview</a>
  were opened and inspected. They contain edited/composite demonstrations; the
  July 28 Taipei clip predates the November fixes. They are useful for feature
  discovery, not frame-quality or current interaction certification.
- Opening <a href="https://app.illoca.com/plamo" target="_blank" rel="noopener noreferrer">the actual application</a>
  initially redirected to sign-in. The user subsequently completed login, and
  the bounded observations below supersede that access blocker. Do not infer
  engine internals from videos, product names or third-party guesses.

After authentication, inspect a permitted existing/sample model without paid
generation or private uploads. Record app version/date, model and device; test
Mac touchpad mappings, orbit pivot before/after pan and zoom, selection focus,
fit orientation, zoom anchoring, orthographic/perspective, section clipping,
opaque/transparent overlap, thin diagonals and repeated movement/settling.
Record which operations are unavailable instead of inventing equivalents.
Compare the same scene while moving and stopped for loss of detail, changing
resolution, ghosts and delayed convergence. Record observable behavior separately
from algorithm hypotheses. Renderer/AA/depth/LOD claims need explicit official
technical evidence or accessible runtime diagnostics; otherwise remain unknown.
Do not use Plamo's unmeasured performance as the BIM pass threshold.

#### Authenticated follow-up - bounded observations

Inspected the existing courtyard-house model, latest V2, in Plamo Beta through
Chrome on 2026-12-08. The project title references landmarks, but its latest model
is a courtyard house; this inspection does not establish landmark-scale behavior.
No generation, export, sharing or authored-model changes were performed. Only
transient camera, selection, panel and section controls were exercised.

| Direct observation                                                                                                                                                                                   | BIM implication                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left-button drag changed the axonometric view to a view from below, then back above.                                                                                                                 | Include below-model navigation and occlusion in acceptance. Do not replace BIM's accepted selection/move gestures with Plamo's button mapping.                                                       |
| Selecting the Glazing layer displayed blue outlines even through opaque surfaces. Clicking canvas background cleared selection and the outlines.                                                     | Test intentional selection-overlay visibility separately from opaque surface depth correctness; overlays must clear without stale marks.                                                             |
| Fit with the glass layer selected enlarged that selection while preserving the below-model orientation. With selection cleared, Fit framed the whole model.                                          | Verify distinct selection-focus and whole-model-fit scopes. Preserve BIM's existing whole-model Fit orientation reset; do not copy Plamo's differing behavior.                                       |
| Scrolling zoomed from a close view to a small overview; the orthographic scale changed from 2 m to 20 m. Switching perspective/orthographic changed both the picture and view label.                 | Exercise zoom and projection changes with matching labels, hit testing and overlays. This does not establish cursor-anchor precision or physical touchpad gestures.                                  |
| A click on a visible blue window region reported one selected object under ExteriorWalls, while whole-layer Glazing selection was available separately.                                              | The result is ambiguous without model semantics and transparency policy. Require independent BIM expected-object IDs for glass/front-surface picks; never copy an observed hit result as the oracle. |
| Section cut displayed a bounding box and instructions to drag faces for resize and side handles for rotation; disabling it removed the box.                                                          | Direct spatial handles are a useful later UX reference. This inspection did not resize the box or prove cap geometry; section authoring is not added to current implementation scope.                |
| The ordinary view showed shaded solids, dark boundary lines, transparent-looking glazing and a ground grid. Both observed canvas elements had 2688 x 1522 backing buffers for 1344 x 761 CSS pixels. | Record backing resolution as well as CSS size in comparisons. A 2x backing ratio and visible edge lines do not identify MSAA/TAA, depth policy or pass ownership.                                    |

Screenshots were inspected after the operations. They establish end states only,
not continuous-motion sharpness, convergence time, ghosting, frame pacing or FPS.
No conclusion is made about Plamo's GPU engine, temporal reprojection, tessellation
or LOD. Pan mappings, physical Mac pinch gestures, precise orbit pivot, section
caps and large-model performance were not established in this bounded round.
The inspected house is not evidence for the landmark/large-scene workload.

Adopt the verification ideas, not the private renderer implementation: separate
surface and overlay oracles; assert tree/canvas selection identity; distinguish
whole-model Fit from selection Focus; test perspective/orthographic transitions;
record backing resolution and motion-versus-settled evidence independently.
The existing 60 FPS requirement, full-quality workloads and Framework exclusion
remain unchanged. No further competitor exploration is needed before presenting
this bounded plan; implementation still starts with calibrated formal tests.

#### Measurement contract

The user-approved requirement is sustained **60 FPS**, with Asyra Design as the
performance reference. It applies to normal interactive use with the complete
UI and preserved model quality. It is not an average CPU duration or a promise
that every workload already meets it. A native 60-Hz-or-higher environment can
validate this target; record actual display cadence and dropped/partial frames.
Window-boundary counting and timestamp rounding must not be mistaken for missed
frames, nor used to conceal real stalls.

Proposed execution protocol: native accelerated GPU, a verified 60-Hz-or-higher
display, foreground browser, fixed power conditions, same browser/build and
viewport for both Apps. Record device, GPU backend, display cadence, CSS size,
DPR, backing-buffer size, quality settings and source revision. Use production
builds; do not include DevTools docking or recording overhead silently. Warm up
for 30 seconds, then measure each continuous action for 60 seconds in three
separate runs. Preserve every run. A short uninstrumented control checks profiling
overhead; a missing or untrustworthy presentation signal makes the run inconclusive.

Count newly presented canvas updates correlated with input/state, excluding
duplicate/idle frames and compositor-only motion with stale canvas content.
Use supported browser presentation traces, not requestAnimationFrame counts or
Core frame-complete callbacks alone. Report dropped and partially presented
frames, CPU submission, GPU duration where supported, and input-to-presented-update
latency separately. Browser presentation timing is a proxy, not photon latency.
See <a href="https://developer.chrome.com/docs/devtools/rendering/performance" target="_blank" rel="noopener noreferrer">Chrome frame diagnostics</a>
and <a href="https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame" target="_blank" rel="noopener noreferrer">requestAnimationFrame timing</a>.
Calibrate the harness with known 120/60/30-FPS workloads, repeated unchanged
canvas frames and deliberate stalls before trusting its verdict. Use ordinary
pointer/wheel/keyboard events for acceptance; direct API loops remain diagnostics.

| Criterion            | Requirement or proposal                                                                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sustained throughput | User requirement: 60 FPS. Proposed oracle: at least 60 distinct presented updates in every measured one-second window during continuous input, in every run; publish the minimum and distribution, not only the mean.                    |
| Frame pacing         | Additional proposed gate: p95 presented-update interval <=16.67 ms, p99 <=33.34 ms, no unexplained interval >50 ms during continuous interaction. These are stricter pacing proposals, not implied by a 60-FPS average.                  |
| Input feedback       | Additional proposed gate: p95 <=25 ms and p99 <=50 ms from delivered input to the corresponding presented update. Report event coalescing and dispatch delay separately.                                                                 |
| Quality              | No geometry inflation, concealed detail, motion blur, trails, silent resolution reduction or unsupported quality switch to obtain performance. Identical geometry and quality settings for all compared runs.                            |
| Evidence             | Exact source, fixture, environment, raw trace, work counts, visual sequence and result per case. Software rendering is diagnostic; it cannot certify native interactive throughput or excuse an unresolved software correctness failure. |

The added pacing/latency gates are proposals for review, not previous user
agreements. A failed 60-FPS run remains failed; adjusting the fixture, percentile,
quality or sampling window to pass requires an explicit revised agreement.

#### Workloads and correctness

Use both full detailed landmark documents and a permanent fixture of at least
40,000 individually editable, visible members with declared semantic hierarchy,
geometry diversity, triangles, materials and projected detail. A repeated trivial
primitive fixture is useful for scaling but cannot replace the mixed scene.
Keep the authored model unchanged across runs; identify visible and occluded
subsets rather than counting hidden members as equivalent rendered work.
Compare Design on the same machine using its actual large-document path; record
its 2D complexity separately, without claiming identical 2D/3D workloads.

Run orbit through both poles, pan, cursor-anchored zoom, selected-member move,
resize and every geometry drag-to-create tool in each workload. Test overview,
facade/deck detail and millimetre close-up. Repeat editing with one member, the
existing 211-member fixture and a 1,000-member group; exercise full-group selection,
tree scrolling, hover, range selection and Properties updates with both panels
visible. Check gesture start/end, cancel, Undo/Redo, autosave and reopen separately
from steady motion; persistence must not block input unnoticed. Measure cold-load,
save/reopen and peak/retained memory separately before proposing their budgets.

Visual evidence uses source-space geometry and analytic pixel coverage first,
then time sequences at fixed subpixel phases, zooms and rotations. Cover podium
undersides, near-coplanar surfaces, facade diagonals, cables, transparent glass,
selection overlays and thin screws. Distinguish depth corruption, wrong topology,
sorting and sampling; one shared word such as flicker is not a diagnosis.
Require correct opaque occlusion, no unexpected holes, correct hit identities,
no stale history on removal/motion/disocclusion, and preserved edge sharpness.
Finite pixels cannot reproduce arbitrarily small geometry exactly: publish
coverage error and temporal variation against the independent reference. Task 27
candidate tolerances do not become final visual acceptance or authorize a blur.
Final numeric coverage tolerances must be reviewed against microscope sequences
before a candidate is accepted; until then visual acceptance remains open.

#### Asyra update boundaries and verification order

Design's large-document navigation and render-delta tests supply useful work
oracles: canonical document unchanged, no model publication during camera motion,
retained geometry and bounded tree membership work. The inspected navigation test
does not certify the user's Design 40,000-element/80-FPS observation by itself.
Design remains the architecture/performance comparison; the user has explicitly
changed BIM's acceptance target to 60 FPS.
Relevant sources: `apps/asyra-design/e2e/large-document-navigation.spec.ts`,
`navigation-work-probe.ts`, `render-delta-performance.spec.ts`, and
`docs/ai/apps/asyra-design/plans/large-document-navigation-performance-plan.md`.

Projection Step Execution Card: normal Features/common APIs produce canonical
detail changes; retained App projections derive only affected IDs/fields. Shared
data channels carry canonical/render dependencies; UI Context supplies the exact
derived UI fields/rows each consumer needs. Render observes those changes and
owns scheduling. Camera motion reads/writes/rebuilds/uploads no member data.
One pose/material edit preserves unrelated fields and geometry; topology changes
rebuild only their dependency closure. Prove work counts for one changed member
at 10,000 and 40,000 total members, then for k affected members. Atomic provider
descriptors may retain unchanged object references; they must not copy/rebuild
full geometry. UI row identity survives unrelated edits. Registration changes
occur for changed composition/lifetime, not ordinary value updates. Repeated
reload/disposal retires subscriptions, history targets and GPU resources.

Visual/depth Step Execution Card: unchanged admitted model, camera and normal UI
inputs enter existing projection and Preset presentation owners. Formal source
and sequence oracles produce correctness evidence; calibrated native presentation
measurements produce performance evidence. Neither substitutes for the other.
App miswiring is corrected at its first incorrect owner. A minimal public-path
reproduction is required before proposing a Preset/Framework defect; this task
does not authorize changing either one.

Implementation sequence proposed for the next task: (1) use the cross-product
and algorithm findings below, retaining their evidence limits; (2) calibrate permanent frame/input measurement and prove
existing bugs with formal tests; (3) verify UI/delta work counts before renderer
optimization; (4) evaluate sampling/depth candidates on small source oracles;
(5) run complete native interaction/visual cases, then longer resource tests.
Keep current red tests red until the behavior passes. Existing BIM 24-sample
35-ms frame-complete tests remain diagnostics pending harness implementation;
they cannot satisfy the new acceptance criterion. No full test run or CI watch
is part of this documentation slice.

#### Research correction - cross-product usability and defect remedies

The user clarified that competitor research should identify useful interaction
patterns, reported rendering defects, their remedies and applicability to BIM;
no competitor defines correctness or acceptance. This bounded follow-up uses
official Revit/Blender documentation, a Rhino user report, graphics literature
and the existing Task 26/27 reproductions. Only this plan is updated. No new
implementation, Framework change or test execution is authorized by this slice.

Navigation evidence: <a href="https://help.autodesk.com/cloudhelp/2026/ENU/RevitLT-DocumentPresent/files/GUID-A3F4A7B5-225F-46D2-99D3-4C9771282DCA.htm" target="_blank" rel="noopener noreferrer">Revit navigation</a>
documents cursor-centered zoom and selection-centered orbit.
<a href="https://docs.blender.org/manual/en/latest/editors/preferences/navigation.html" target="_blank" rel="noopener noreferrer">Blender</a>
offers cursor-depth navigation, zoom to mouse, selection orbit and alternate
orbit styles; it explicitly notes that a large object's center can be the wrong
inspection point. A <a href="https://discourse.mcneel.com/t/zoom-in-on-details-problem-in-rhino-8-3/174512/16" target="_blank" rel="noopener noreferrer">Rhino user report</a>
requests cursor-centered orbit and depth-sensitive zoom because overshooting
details is disruptive. This is qualitative preference evidence, not a majority
survey. Favor predictable inspection anchors and scale-aware movement; retain
explicit focus and configurable gesture rules rather than declaring one pivot
or button mapping universally preferred. Plamo observations remain limited to
the preceding authenticated session; Revit/Blender/Rhino were researched through
documentation/reports, not newly operated in this follow-up.

| Defect or method                                 | External evidence and applicability to current BIM                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Flashing overlapping surfaces                    | <a href="https://help.autodesk.com/cloudhelp/2026/ENU/Revit-Troubleshooting/files/GUID-75921749-0B70-4284-88DB-1ABFC04474D8.htm" target="_blank" rel="noopener noreferrer">Autodesk identifies coplanar faces</a> and recommends correcting/joining geometry. Check actual duplicated topology, but Task 26's failing exposed-face rays have separated surfaces; adding offsets to those solids would conceal a different defect.                                                                                                                                            |
| Thin objects flicker during perspective rotation | <a href="https://www.autodesk.com/support/technical/article/caas/sfdcarticles/sfdcarticles/Very-thin-Objects-in-the-model-as-flickering-in-realistic-when-view-is-rotated-in-Revit.html" target="_blank" rel="noopener noreferrer">Autodesk's incident</a> remains under investigation and lists thickness, crop-boundary and origin workarounds. This confirms similar symptoms, not an identical root cause. Geometry thickening is rejected for BIM.                                                                                                                      |
| Coordinate precision and backend artifacts       | <a href="https://www.autodesk.com/support/technical/article/caas/sfdcarticles/sfdcarticles/graphic-glitches-and-distortions-in-a-project-in-revit.html" target="_blank" rel="noopener noreferrer">Autodesk troubleshooting</a> separates large coordinates from hardware-related glitches. BIM must similarly separate coordinate magnitude, clip ranges and backend behavior. Task 26 currently isolates a software raster/depth discrepancy; it does not prove large coordinates are its cause. Disabling acceleration is a diagnostic comparison, not an 60-FPS solution. |
| Reduced detail while navigating                  | <a href="https://help.autodesk.com/cloudhelp/2024/ENU/Revit-Customize/files/GUID-64944142-3544-4CCC-A97B-B306DA8623F7.htm" target="_blank" rel="noopener noreferrer">Revit exposes navigation simplification</a>. Its existence does not authorize hiding BIM detail or lowering quality to pass the user's performance requirement.                                                                                                                                                                                                                                         |

Three algorithm directions address different causes:

1. Depth precision: <a href="https://developer.nvidia.com/blog/visualizing-depth-precision/" target="_blank" rel="noopener noreferrer">NVIDIA's depth analysis</a>
   explains the perspective mapping d = a/z + b and why reversed-Z combined with
   floating-point depth can improve precision. It requires the actual depth format
   and clip convention, not merely reversing a comparison. It does not recover
   missing silhouette samples. Task 26's full-scene reverse/log candidates failed;
   keep the isolated backend reproduction and inspect the first incorrect depth
   result rather than reintroducing either candidate based on reputation.
2. Subpixel coverage: <a href="https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-22-fast-prefiltered-lines" target="_blank" rel="noopener noreferrer">prefiltered line rendering</a>
   computes filtered coverage instead of relying only on a few point samples.
   For a box pixel filter, coverage is the area of the projected visible shape
   intersecting the pixel divided by pixel area. This motivates a spatial-coverage
   candidate without historical trails. Screen-line methods are not a drop-in
   solution for occluded solid cables: depth, junctions and partial visibility
   need their own proof. Conservative raster support is not permission to enlarge
   the authored solid or render a minimum-width substitute. Correct antialiasing
   includes fractional edge coverage; that differs from globally blurring detail.
3. Temporal reconstruction: <a href="https://www.leiy.cc/publications/TAA/TemporalAA.pdf" target="_blank" rel="noopener noreferrer">Yang, Liu and Salvi</a>
   describe missing thin features, resampling blur and invalid history. Task 27's
   rejected candidates fit these known failure classes; they do not disprove TAA.
   Any next candidate must preserve subpixel coverage and surface identity across
   frames while rejecting disoccluded history, rather than increasing history
   weight or weakening rejection until the test passes. Compare with the spatial
   coverage reference and keep first-frame quality visible.

Prioritize the native-GPU thin-silhouette failure with a source-coverage reference
and bounded candidate cost; keep the software-only exposed-face reproduction as
a separate depth/backend investigation. Geometry, depth, coverage, temporal
history and transparency cannot share a single generic flicker verdict. Record
whether each proposed remedy matches a reproduced cause before implementing it.
Keep 60 FPS and unchanged authored detail as simultaneous constraints. No claim
is made that a researched method has passed the App's quality/performance gates.

### Task 29 - Reproduce residual flicker and audit the earlier repair

The user requests implementation and specifically asks to inspect the repair
before the Framework rollback. Preserve Task 28's 60-FPS and unchanged-detail
contracts and the current no-Framework-change constraint. This first slice is
bounded to the recorded depth/coverage owners, named historical commits, existing
formal reproductions and these plan/review notes. History explains a former
change; current source and formal tests remain authoritative. No production,
Framework, dependency, runtime settings, saved user document or remote changes
were made. The existing server at APP_URL was verified to belong to this worktree.

Depth Step Execution Card: admitted source geometry/camera enter the App's normal
projection and Preset provider. Expected output retains front-surface occlusion
and thin-feature coverage without source deformation. Re-run old acceptance and
new dense/subpixel oracles separately; the old logarithmic setting is evaluated
only through the existing isolated test fixture. Do not reinstall a global
provider policy or alter test thresholds because an older screenshot passed.

Historical findings:

- Commit `305a5d00bc2a189ca4d23dc3bd292425dd0707b1` enabled
  `logarithmicDepthBuffer: true` in the Preset Three driver and added the distant
  occlusion/small-part App tests. The old occlusion case sampled one point per
  frame. This is the earlier depth repair, not a temporal antialiasing repair.
- Commit `419314bff` corrected overlapping Taipei podium/lower-envelope geometry
  and added `podium-surfaces.test.ts`. That App correction is still present.
- The current App scales the near plane to inspection distance and requests
  resolution 2. Therefore removing the historical logarithmic default does not
  imply the current App has the same inputs as the original failing version.

Current-source scoped results (2026-12-08):

| Case                                                       | Result                                                                                                                                                          |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing podium surface-ownership unit test                | Pass.                                                                                                                                                           |
| Original distant occlusion test, native GPU                | Pass without logarithmic depth.                                                                                                                                 |
| Original distant occlusion test, forced software backend   | Pass without logarithmic depth.                                                                                                                                 |
| Dense landmark underside, native GPU, 16 orientations      | Pass. This does not certify every view or software rendering.                                                                                                   |
| Thin diagonal subpixel phases, native GPU                  | Fail: three of 16 phases have zero integrated coverage. Source shape/revision remain unchanged.                                                                 |
| Complete-scene isolated depth comparison, software backend | Fail: logarithmic depth leaks 1/412/186 interior pixels in the three selected views; reverse depth leaks 1/13/10. Restoring the old flag alone is insufficient. |

Evidence is retained under `apps/asyra-bim/test-results/task29-current-native/`,
`task29-depth-native/`, `task29-depth-software/`, `task29-surface-native/` and
`task29-legacy-depth-comparison/`. The two failing gates remain failures; no
expected-failure annotation or production candidate was introduced. The first
native surface command matched no tests; the corrected named case was executed
and passed. No frame-throughput measurement or complete visual pass is claimed.

The first unresolved implementation boundary is Preset spatial sampling/depth.
The official 3D presentation options expose lighting/bloom, not a thin-coverage
resolve policy. The public CUSTOM engine and ThreeEngine driver injection are
real extension points, but substituting an App backend to evade the requested
Framework boundary is not this task's approved architecture. Core/Render
scheduling and canonical change channels are not implicated by these raster
reproductions. Before changing provider production code, clarify permission for
a bounded Preset-only correction and its formal tests; retain the exclusion of
Core, Render and other Framework runtime changes. The repair is not complete.

### Task 30 - Test analytic coverage before provider integration

The user approved the proposed candidate verification. This is a test-only
continuation of Task 29, not permission to modify Framework or Preset runtime.
Freeze mutations to Preset raster/oracle fixtures and their formal unit tests,
BIM candidate E2E tests, the existing raster comparison, and this plan/flow.
Discovery is limited to these owners and their direct callers. No dependencies,
App behavior, canonical geometry, broad suites, CI monitoring or remote changes.

Depth Step Execution Card: unchanged opaque source solids and camera matrices
enter an isolated GPU fixture. Compare analytic visible pixel area against an
independent double-precision polygon oracle; measure GPU time independently of
readback. Cover subpixel motion, orbit, zoom, front/back occlusion, intersections,
adjoining faces, removal, clipping and viewport resize. An immutable geometry
buffer and matrix-only navigation prove this experiment does not inflate source
solids or require canonical edits. Near-eye singularities must be rejected or
correctly clipped, never silently admitted as valid output.

Use Task 29's current native MSAA failure as the initial regression. Establish
known-answer depth/coverage oracle tests before the GPU candidate. The initial
quality budget is <=2% integrated area error, <=2% normalized image error,
<=0.01 outside ink and <=0.001 fully covered interior error for the bounded
fixtures. These are candidate admission bounds, not final BIM acceptance.
Record first-frame results, draw counts, resource disposal, precision and device.
A small offscreen GPU duration cannot prove 60 FPS with two landmarks, full UI
and 40,000 editable members. No production integration follows automatically.

Investigate the independent software depth reproduction by comparing default
and explicit multisampled render targets with identical geometry/camera. Do not
change near planes, geometry, draw order or depth thresholds to obtain a pass.
Required gates: oracle units, focused candidate/depth E2E on native and software
backends where supported, changed-file lint/format, naming, and flow admission.
Stop after a quantified candidate decision and isolated depth finding; retain
all unresolved production gates. No complete visual or performance pass claimed.

New names belong solely to test fixtures (coverage probe, visible-face oracle,
coverage candidate). They create no public, persisted, wire or product identities.
Naming baseline: 19 tests passed before this slice.

Task 30 results (2026-12-08):

- Eight independent oracle unit cases pass. The original MSAA run failed 249
  metric checks before the candidate was added; thresholds were not relaxed.
- The analytic candidate passes 208 frames on both Apple M3 Max/Metal and
  SwiftShader, including subpixel pan, orbit, zoom, front/back occlusion,
  intersecting solids, touching boundaries, removal, recolor, resize, near clip,
  a sharp control and a large world-coordinate offset. Native worst normalized
  image error is approximately 0.0079%; software is approximately 0.0182%.
- The first large-coordinate case exposed inappropriate world-frustum culling
  of the test's clip-space quad. The permanent case failed on both backends;
  disabling culling for that clip-space support fixed it. No product code changed.
- Geometry bytes, buffer identity/version, one candidate draw, disposal events
  and zero remaining GPU geometry/texture resources are checked. Eye-plane
  crossings, coincident overlapping surfaces and more than two convex solids
  are explicitly outside this bounded implementation; they are not silently
  approximated. The oracle and shader resolve intersecting depth inside pixels,
  not whole-object sorting or multiplication of coverage averages.
- Quality uses a float attachment and constant opaque colors. PNGs are
  quantized inspection artifacts, not proof of the production color/shading
  pipeline. Curved/nonconvex meshes, transparency, general scene visibility,
  final presentation and 40,000-member full-UI interaction remain unverified.

Queued timer queries initially produced inflated costs. Final timing drains
each query before the next measured draw, excludes readback/reference work,
checks disjoint state, and uses a warmed intersecting-solid scene:

- 256 pixels wide: GPU median 0.636 ms, maximum 1.223 ms over eight warmed isolated draws.
- 912 pixels wide: GPU median 2.057 ms, maximum 3.164 ms over eight warmed isolated draws.
- 1824 pixels wide: GPU median 2.990 ms, maximum 6.397 ms over eight warmed isolated draws.

These are eight-sample offscreen GPU observations, not frame pacing, input
latency or a 60-FPS App pass. Software costs approximately 16-21 ms even at
256 x 256; the formal cost probe stops before larger targets once a measured
draw exceeds 16.67 ms. No backend fallback or lower quality was installed.

The independent depth probe passes all seven target/depth modes on native GPU.
SwiftShader still fails: default 24-bit MSAA and explicit 24/32-bit targets each
leak ten interior pixels; single-sample targets leak three. Reverse/log modes
pass this reduced case but their Task 29 complete-scene failures remain open.
CPU rays against the actual source triangles validate the exposed-face oracle:
for one leaking pixel the slab is about 78.43 m away (NDC z 0.977092), while
the hidden member is about 408.20 m away (NDC z 0.995736). This is not coincident
source geometry or a marginal depth tie. Moving to a separate target and
changing depth storage alone do not repair it. The exact internal software
raster/depth failure remains unresolved; no global depth policy is justified.

Evidence: `apps/asyra-bim/test-results/task30-msaa-baseline`,
`task30-final-native`, `task30-final-software`, and
`task30-depth-rays-software`. The latter formal gate intentionally remains red
because the product/backend defect remains; it has no expected-failure bypass.
Candidate screenshots were inspected alongside the independent references.
Decision: analytic coverage is promising for bounded native-GPU cases, but
production integration is not admitted. Keep the existing production thin-line
and software depth failures open. No Framework/Preset runtime or App behavior,
model data, dependency, remote branch or merge was changed in this slice.

### Task 31 - General meshes and complete landmark admission

The user extends Task 30 to general triangle meshes and the complete Taipei 101
and Danjiang Bridge scenes, retaining full detail and 60 FPS before considering
integration. Freeze mutations to test fixtures/oracles under Preset tests, BIM
E2E tests and their test helpers, and this plan/flow. Runtime Framework, Preset,
App behavior, scene data, dependencies, CI and remote changes remain excluded.

Depth Step Execution Card: snapshot the actual admitted triangle descriptors
once per document, retain source buffers, then feed camera changes into a
test-only general visibility candidate. Canonical geometry must not change.
Unlike the two-solid oracle, sequential polygon subtraction must account for
unions of multiple occluders and depth crossings; source triangles may form
nonconvex or curved tessellated meshes. Homogeneous clipping precedes projection.
Any bounded GPU workspace overflow invalidates the candidate explicitly; no
truncation, simplified scene, thicker geometry or concealed details may pass.

Build known-answer oracle cases before the general candidate. Compare actual
complete scene descriptors with independent visible-area references at detailed
source-space probes, plus complete-frame evidence over camera movement. Keep
quality/reference readback outside timing. Measure preparation, upload, draw
and frame-completion costs separately. The scene index is derived camera data,
not canonical App state; count its work and do not treat unchanged input buffers
as proof that projection or candidate construction is cheap.

Measure the unmodified full-UI App separately through ordinary navigation,
using completed rendered frames and GPU fences as well as rAF timing. Existing
35-ms callback diagnostics are not the 60-FPS gate. Record hardware/backend,
actual drawing-buffer size, member/triangle counts, and render-work deltas.
A rAF-only count, offscreen candidate duration or lower-resolution image cannot
certify full-App 60 FPS. Collect compositor trace evidence where available.

Required gates: general visibility unit tests, native-GPU general and complete
landmark quality/cost tests, full-UI navigation tests for both landmarks, bounded
software comparisons where useful, scoped lint/types/format/naming and flow
admission. Preserve failing evidence and stop resource-heavy cases on explicit
CPU/GPU work guards, marking them failed/incomplete rather than lowering quality.
The completion target is full-scene quality plus 60 FPS; inability to reach it
remains an open result, not permission to alter Framework or integrate a candidate.
Discovery stays with these raster/camera/test owners and directly relevant
analytic-visibility literature. New identifiers are test-owned, brand-neutral
and non-persisted. No new App product contract is introduced.

Task 31 bounded iteration: the first general polygon-stack GPU prototype
exceeded the query wait; the second run exposed context loss at frame 2. The
per-subject work limit did not bound total per-pixel work across subjects. Stop
that workload. Revise the same test owner to enforce a total clip-operation
budget, retain partial failure evidence, and short-circuit only mathematically
proven fully covered front pixels. Budget exhaustion must remain an explicit
quality failure. Do not increase watchdog time, silently discard fragments or
run the unbounded kernel against a full landmark. CPU reference and source
geometry contracts remain unchanged. This is an in-scope resource-boundary
correction, not evidence that analytic visibility is ready for integration.

The bounded generic kernel now returns explicit overflow instead of losing
context, but fails quality. A known-answer regression identified repeated
clipped mask vertices duplicating CPU reference regions; preserve its red run
before correcting the zero-length edge. Reduce GPU work only through exact
pixel-triangle intersection and provable occlusion by a full-pixel front
surface. Recheck against the corrected independent union oracle, without
relaxing image tolerances or hiding overflow pixels.

Measurement correction: a completed-callback interval is not a display-frame
interval. Callback endpoint variation produced approximately 59.9 FPS despite
regular rAF slots. The maintained cadence gate uses the complete rAF timestamp
span against the exact 60-Hz budget, allowing only 0.2 ms total for timestamp
quantization (far below one dropped 16.67-ms slot), plus fresh rendered updates.
Provider CPU submission and non-disjoint GPU queries are checked independently.
The initial full-UI fence was sometimes sampled immediately after the current
frame; its timeout count is retirement diagnostics, not deadline-miss evidence.
Retain that raw evidence but do not use it to claim GPU presentation failures.
No observed callback-rate result alone establishes full-App 60 FPS.

Task 31 complete-scene result: admission failed; no production integration.
Both original landmark datasets were exercised at 1824 x 1750 on native Apple
M3 Max ANGLE Metal, without geometry reduction. Taipei contains 9,125 members
and 284,568 triangles; Danjiang contains 6,921 members and 446,560 triangles.
The test-only general candidate consumes retained transformed source buffers,
clips triangles homogeneously and rebuilds camera-dependent tile visibility.
Its bounded polygon-stack workload does not scale to these actual scenes.

| Complete source | Projection/index CPU, two views | Summed GPU draw, two views | Explicit overflow pixels |
| --------------- | ------------------------------- | -------------------------- | ------------------------ |
| Taipei 101      | 207.8 / 126.6 ms                | 1322.21 / 1378.82 ms       | 118,597 / 118,093        |
| Danjiang Bridge | 301.4 / 168.4 ms                | 582.97 / 578.90 ms         | 95,588 / 89,126          |

Full-frame strips bound watchdog exposure; GPU queries exclude readback and
reference work, and their sum is not interactive FPS. The complete-image CPU
reference stops after known overflow and is explicitly incomplete, so quality
admission fails rather than passing from partial probes. Images expose invalid
pixels in magenta. The general curved/nonconvex eight-view case also fails its
quality gate. These results reject this implementation, not every analytic
visibility algorithm. Larger workspaces or concealed overflow are not repairs.
The independent polygon-union oracle, clipping, source-retention, invalidation
and grouping regressions pass (17 focused tests including earlier oracles).

The final full-UI App run uses ordinary orbit, pan and zoom, no fence insertion,
and a bounded compositor trace. Each phase produces 120 fresh completed renders
with zero geometry uploads, preparation builds, model reads or document changes.
Each 120-slot span must fit 2000 ms plus only timestamp quantization:

| Complete App    | Orbit span | Pan span  | Zoom span |
| --------------- | ---------- | --------- | --------- |
| Taipei 101      | 4008.4 ms  | 4000.2 ms | 5833.2 ms |
| Danjiang Bridge | 3266.7 ms  | 3358.4 ms | 4383.1 ms |

Both full-UI gates fail. Callback diagnostics are approximately 20.5-29.8 and
27.2-36.5 FPS respectively, not an exact physical display measurement. Each
trace contains 384 DrawFrame events including warm-up. An earlier untraced,
unfenced control is also slow; tracing alone does not explain the failure.
Navigation still submits 9,125 / 6,921 mesh draw calls per frame, despite the
absence of full-document updates. This identifies a distinct submission cost
from UI invalidation or geometry regeneration.

A separate test uses the existing public ThreeEngine command and instances
contracts, preserving every source transform, mesh and material. It compares
individual versus grouped provider output at the same full resolution and
120 camera states; it is not a new rendering API or an App integration.

| Existing instances | Draws/frame        | CPU submission p95 | GPU query p95 | 119-slot span |
| ------------------ | ------------------ | ------------------ | ------------- | ------------- |
| Taipei 101         | 458 (from 9,125)   | 5.7 ms             | 3.928 ms      | 1983.2 ms     |
| Danjiang Bridge    | 1,716 (from 6,921) | 7.3 ms             | 3.208 ms      | 1983.2 ms     |

Both provider comparisons pass the 60-Hz span budget (1983.333 ms plus 0.2 ms
endpoint quantization), independent CPU/GPU budgets and zero hot geometry
uploads. All 9,125 / 6,921 instances remain. Full-frame mean image differences
are 0.00679 / 0.00161 on the 0-255 channel scale, and both images contain the
actual scene. Visual inspection still shows dotted thin bridge cables. These
comparisons preserve existing raster output; they do not certify anti-aliasing,
full-App UI, picking/editing/history behavior or general 40,000-member capacity.
No full-App 60-FPS pass is claimed from this isolated provider result.

Decision: keep the general analytic candidate out of production. Existing
instancing provides a demonstrated performance direction without Framework
modification, but it is not an anti-aliasing solution. Full-App performance,
thin-feature temporal quality and the earlier software depth failure remain
open. Any later integration must preserve per-member identity and keyed change
updates and repeat the full-App/quality gates; this slice does not authorize it.

Evidence: `apps/asyra-bim/test-results/task31-complete-landmarks`,
`task31-general-visible`, `task31-navigation-final`,
`task31-navigation-control`, `task31-instances-verified`, and
`task31-reference-red.log`. Failure gates remain ordinary failing tests, without
expected-failure annotations or weakened thresholds. No Framework/Preset/App
runtime, scene data, dependency, remote branch or merge was changed in Task 31.

### Task 32 - Incremental instances in the complete App

The user authorizes App integration of existing instances while preserving each
member's selection, edits and changed-data scope; complete-App evidence must not
be replaced by provider-only measurements. Framework/Preset runtime changes are
not authorized; a demonstrated missing capability must be discussed first.
Freeze mutations to BIM presentation, its direct projection/picking consumers,
formal unit/E2E tests, test-only Preset capability/coverage probes, and the existing
BIM plan/spec/flow. No new dependencies, model simplification, remote operations,
Framework changes or deployment. Continue sampling research as bounded test-only
alternatives with the same independent coverage/temporal oracles, not production
blur, thicker geometry or hidden details.

Projection Step Execution Card: canonical member values and geometry remain in
Core and ModelProjection. Applied affected IDs/fields drive retained instance
membership keyed by exact local geometry/material and actual presentation flags.
Instance IDs remain canonical member IDs, with public hit results resolved at
the App interaction boundary. Name/selection/camera changes do not regenerate
mesh groups; shape/material/visibility changes invalidate only their dependents.
Render's existing scheduler owns presentation. Undo/Redo and file replacement
use the same applied-change path; no gesture-specific render orchestration.
Before integration, prove the public instances handoff can preserve changed-only
work on a single edit, including admission, matrix writes and GPU uploads. If it
cannot, preserve the failing owner test and present the concrete capability gap
before runtime changes. Do not disguise full-group resubmission as sparse data.

Required gates: permanent work-count and identity tests first; normal App picking,
single/multiple edits, cancellation, removal, Undo/Redo, visibility/locks and
replacement; both complete-landmark navigation and interactive edit budgets at
full drawing-buffer resolution; scoped types/lint/format/naming. Source geometry,
public command path, transaction and durability behavior stay unchanged. No
full-App pass may be inferred from fewer draw calls or an isolated provider pass.

Task 32 capability finding: the public 3D Preset instance snapshot update keeps
geometry and final placement correct, but rewrites all 128 instance matrices
when only member 17 moves. The formal regression in `spatial-engine.test.ts`
fails on actual `setMatrixAt` indices 0-127 versus expected [17]; evidence is
`apps/asyra-bim/test-results/task32-instances-red.log`. Admission also clones a
new placement array; the published contract has no ID-keyed instance delta.
This finding is specific to the batched instance path, not proof that all 3D
updates or the upstream Core/Factory detail stream are broken. Task 31 measured
camera-only motion and did not establish per-instance edit work. The user has
been asked to discuss the minimal missing incremental boundary; the subsequent
clarifying question is not approval for runtime changes. Runtime remains untouched.

Research follow-up: spatial multi/supersampling and visibility/shading separation
remain candidate classes, rather than reusing the rejected polygon-stack kernel.
<a href="https://research.nvidia.com/sites/default/files/pubs/2015-08_Decoupled-Coverage-Anti-Aliasing/hpg15_DCAA.pdf" target="_blank" rel="noopener noreferrer">Decoupled Coverage Anti-Aliasing</a>
describes finer visibility sampling represented separately from shading;
<a href="https://onlinelibrary.wiley.com/doi/full/10.1111/j.1467-8659.2012.03014.x" target="_blank" rel="noopener noreferrer">SMAA</a>
combines morphological reconstruction with additional samples for subpixel
features. Neither citation demonstrates feasibility for this WebGL provider or
these scenes. New quality/cost evidence is required before choosing either.
No new sampling candidate or anti-aliasing improvement is claimed in this slice.

Task 32 architecture correction: the user reaffirms one shared RenderAdapter
and detail-change pipeline, with backend-specific processing behind the common
render-engine abstraction. The 128-matrix regression proves excessive work for
the current instance snapshot call, not that a new public delta API is necessary.
Do not treat the pending API proposal as an admitted design or authorization.
Trace and reuse the existing computed record/value patches and retained Render
objects before proposing any contract extension. Current BIM presentation filters
changed fields into an ID-only pending set, then submits the affected row's full
spatial descriptor through the Preset strategy; that strategy uses shared
RenderMesh.update but replaces the spatial property value. The Three provider
then loops over every placement when its instance-array identity changes.
Unchanged geometry references are retained, but field detail is not preserved
end to end. Both the App/Preset handoff and the provider work boundary require
review; this is not evidence for replacing Core/Factory or building a separate
3D renderer adapter. Runtime remains unchanged during this clarification.


Task 32 implementation authorization supersedes the earlier runtime exclusion:
the user authorizes repairing the 3D detail-change route and instancing, with an
absolute exclusion on 2D changes. Mutations are limited to BIM presentation and
composition, Preset spatial contracts/strategy/Three provider, their direct tests,
and this plan/spec/flow. Shared Core, Factory, RenderAdapter, RenderMesh and 2D
provider implementations remain unchanged. No new engine command is required:
the existing engine-neutral update-object properties carry spatial field values.
Preset's spatial strategy retains complete render state as independently updated
engine properties, rather than replacing one atomic spatial descriptor for a
pose edit. Full descriptor callers remain deliberate snapshot inputs.

Projection/renderer Step Execution Card: retain canonical IDs and per-member
RenderMesh objects. Preserve the App's affected fields through its pending layer;
spatial strategy sends only changed field properties through existing RenderMesh
and update-object. Three admits the changed spatial values against retained state.
Enable optional opaque mesh batching in the BIM 3D composition. The Three owner
groups equivalent immutable geometry/material output into InstancedMesh draws,
retains handle-to-slot identity, and updates only dirty slots plus logarithmic
aggregate bounds. Batching does not replace logical mesh identity, ray queries,
visibility/locks, canonical data or Undo. Transparent/transmissive and authored
explicit-instance/LoD meshes retain their own required rendering semantics.

Grouping keys are computed only on geometry/material dependency changes, never
on camera motion or ordinary placement edits. Batch resources own their lifetimes;
slot retirement/reuse and buffer-capacity growth have explicit work tests. Matrix
buffer ranges carry only dirty slots after initial allocation. Geometry remains
unchanged. New names belong to spatial presentation, not document persistence.

Self-review: a separate App instance collection would discard the existing
per-element update route and complicate picking. Reject that design. Backend
batching preserves the normal logical route and keeps all concrete draw/matrix
work in the 3D provider. Test narrow engine properties, actual matrix writes,
GPU upload bytes, logical picking, invalid atomic updates, disposal and replay.
Then run complete App navigation/edit/picking/history/reopen, never substitute
isolated provider timing. Initial geometry/material admission and capacity growth
are distinct from one-member steady edits. Quality remains unchanged by batching;
Task 31 anti-aliasing failures stay open.


Task 32 first complete-App result: orbit/pan reach about 120 Hz for Taipei and
99 Hz for Danjiang, but zoom still fails near 48 Hz. Ordinary zoom intentionally
repicks current depth; retain that behavior. The existing spatial ray query visits
every logical mesh. Reuse the batch's retained slot-bounds tree for conservative
ray candidates before exact triangle raycasts. The same changed-slot update owns
bounds invalidation; no separate camera cache or stale zoom anchor. A formal
128-member query-work regression must fail before this direct consumer fix.


Task 32 implemented result: BIM affected-field sets now reach independent
spatial RenderMesh properties through the existing common update-object path.
Three owns opt-in opaque instance batches; canonical members and logical handles
remain individual. Single steady-state member movement uploads one 64-byte
matrix range in both full Apps. A first-upload regression exposed stale initial
update ranges; the provider now retires them through the buffer upload callback.
The retained slot-bounds tree narrows exact picking without changing hit identity.

Formal evidence under `apps/asyra-bim/test-results/`:

- `task32-spatial-regression.log`: 109 tests across six Preset files passed,
  including field updates, one-slot writes, picking work, flags, migration,
  retirement/reuse, disposal and existing registration/query contracts.
- `task32-app-regression.log`: 10 projection/publication tests passed.
  `task32-evidence-unit.log`: three presentation-oracle tests and two real
  strategy/payload tests passed after final helper cleanup.
- `task32-final-interaction.log`: 14 full-App cases passed: field-only writes,
  stable unrelated rows/tree DOM, actual canvas selection, single/multiple edits,
  Undo/Redo, delete/Undo, and saved-file reload. One-member GPU uploads are 64
  bytes with zero unrelated geometry rebuilds.
- `task32-zoom-drag.log`: real pointer drags pass at scales 1, 0.1 and 0.001.
- `task32-drag.log`: complete Taipei/bridge single- and two-member drag phases
  each produce 120 fresh frame completions inside the 2,000 ms budget; reads
  are exactly 120 or 240 and geometry builds remain zero. This is App gesture
  cadence evidence, separately identified from compositor presentation.
- `task32-presentation-window.log`: both complete Apps pass actual compositor
  presentation. Each orbit/pan/zoom phase presents 120 complete frames in about
  2,000 ms, at 1824 x 1750 backing-buffer resolution on Apple M3 Max / ANGLE
  Metal. No source shape changes, geometry uploads, model reads or document
  revisions occur during navigation. Raw traces and presentation JSON remain
  beside the test output. These results supersede earlier faster-refresh runs.
- `task32-output.log`: full-resolution automatic batching versus individual
  rendering passes for both entire source datasets, with mean channel error
  0.00680 (Taipei) / 0.00161 (bridge) on the 0-255 scale. This is output
  preservation evidence, not a new anti-aliasing solution.

Presentation measurement correction: first-to-last completion callback span
contains asynchronous feedback jitter, so it is retained as a diagnostic.
Acceptance counts unique complete presented frames originating in the entire
measured input window at 60 Hz, excluding foreign, dropped, partial, missing or
unfinished reports. A bounded trace drain captures the final frame's feedback
after the measurement; drain frames are outside the markers and never counted.
The queue must drain within one 60-Hz interval. Permanent oracle tests reject
119 frames in 2,000 ms and 120 frames in 2,017 ms; the threshold was not lowered.
The earlier `task32-presentation-final` failure is retained as measurement
regression evidence, not removed or silently relabeled as a pass.

This task changes no 2D, shared RenderAdapter, RenderMesh, Core or Factory
implementation. Preexisting rollback edits in the worktree belong to earlier
authorized tasks. No dependency, publication, push or merge is part of this
slice. Thin-line sampling/edge speckles remain open. Neither 40,000-member
performance, all tools nor arbitrary devices are certified by these two scenes.


Task 32 delivery checkpoint: the user authorizes pushing the validated
incremental 3D route before further sampling work. Include its required earlier
rollback/UI/projection corrections and their passing regression coverage. Keep
unresolved sampling experiments local; this checkpoint does not claim complete
visual closure. Target/source freshness, affected tests/builds, lint, naming,
document generation and the dependency audit gate delivery. The retained
resolution forwarding contract has an omitted fifth argument; two facade spy
assertions still expected four arguments and are synchronized to the existing
contract without changing runtime or 2D behavior.

Checkpoint validation: BIM 170 unit tests, Preset 136 scoped tests, Render
299 tests, Core 14 scoped tests and 18 browser integration cases pass. Render
Engine/Render/Core/Preset/BIM builds pass; scoped lint has no errors and three
existing console warnings. Naming and generated documentation checks pass.
Security audit passes with recorded transitive-only findings; no dependency
changes are made. The full-App Task 32 60-Hz evidence remains the performance
baseline. Sampling experiment sources and failing visual admissions remain local
for the next task and are excluded from this completed checkpoint.


### Task 33 - Residual raster coverage after incremental batching

Checkpoint `331bc314b` is pushed to the existing PR without merging. Recheck
current formal subpixel and dense exposed-face cases before attributing the
remaining failures to Task 29 causes. This task preserves the accepted 3D
detail-change/instance path, original geometry and complete-App 60-Hz baseline.

Depth Step Execution Card: the owner under investigation is concrete spatial
raster coverage/depth, not Core state, shared Render scheduling or 2D. First
reuse current production reproductions, then test spatial sample distribution
and depth/visibility controls against independent source-space area and ray
oracles. Research/experimental changes are bounded to Preset test fixtures, BIM
E2E, and this plan/spec/flow. Production correction is admitted only after the
first failing owner is demonstrated and the concrete change is discussed if
it requires a new Framework/Preset capability. No new dependency or backend,
geometry inflation, hidden detail, post-blur, stale-history blending or reduced
frame threshold. No abandoned candidate may be installed just to close this
task. Formal failing evidence precedes a correction; full-App visual sequences
and 60-Hz presentation must both pass before declaring it fixed.

Task 33 current evidence: production remains at the pushed Task 32 checkpoint;
no raster candidate is admitted. The strengthened full-App subpixel oracle
checks source bytes and projected source area independently. Across 16 phases,
the exact projected area stays between 138.9491 and 138.9846 square backing
pixels, while three frames have zero raster ink. The backend is Apple M3 Max /
ANGLE Metal with four samples at 1824 x 1750. This localizes that native failure
to spatial visibility undersampling, not canonical shape mutation or lost detail
changes. Evidence: task33-source-oracle/sampling-thin-diagonal-ret-0e27e-rage-across-subpixel-phases/phase.json and its failing formal gate.
The native isolated and landmark exposed-face tests still pass.

A separate spatial-sampling fixture compares ordinary MSAA and Three's 2/4/8/16/32
scene-sample SSAA, with and without four-sample attachments. It measures exact
convex projected area, per-pixel error, outside coverage and sharp interiors,
including first-frame output. All candidates fail at least one retained quality
criterion. Combining independently jittered pixel footprints with MSAA cannot
be assumed to preserve the original pixel filter; nonzero ink is not sufficient.
No spatial candidate is promoted to the App. Evidence: task33-spatial-candidate
and task33-combined-candidate.

The software-only occlusion controls distinguish ordinary fixed-function depth,
explicit fragment depth, centroid depth, reversed depth and logarithmic depth.
The two-mesh fragment/centroid controls remove ten leaking pixels, but those
results do not transfer to all full-scene views. Reversed centroid depth passes
the three recorded problematic views, then fails five pixels in another view
when expanded to 16. Shader compilation failures throw and millions of expected
front-surface pixels must remain visible, preventing blank-output false passes.
A source-triangle plane-equation depth control also fails some complete-scene
views; it is not installed. These results constrain the precision/interpolation
hypothesis but do not establish one repaired backend root cause. Keep the full
software occlusion failure open. Evidence: task33-depth-controls, task33-depth-full,
task33-depth-centroid, task33-depth-all-views and task33-depth-plane.

Investigation stop condition: do not continue toggling depth modes or reinstate
an old flag after the complete-view counterexamples. No production correction
has yet passed both quality and whole-App cost. The next implementation requires
a reviewed visibility/coverage algorithm that addresses the native sample gaps,
not a depth-only change or an accumulation kernel that spreads history. Any new
3D provider capability must be discussed before integration; 2D/Core/shared
Render remain excluded. This task is incomplete, not a visual closeout.

The unchanged complete App was rechecked after these experiments: both landmark
edit and navigation performance gates pass (four cases), with 120 fully presented
frames per approximately 2,000 ms for each navigation phase. Evidence:
task33-retained-performance. This is evidence for the current App, not for any
rejected candidate. No geometry inflation, detail removal, blurred history,
production shader replacement or dependency change was made.

Research used to choose bounded controls:
<a href="https://threejs.org/docs/pages/SSAARenderPass.html" target="_blank" rel="noopener noreferrer">Three.js SSAA render pass</a>
documents repeated jittered scene draws;
<a href="https://learn.microsoft.com/en-us/windows/win32/direct3d11/d3d10-graphics-programming-guide-rasterizer-stage-rules" target="_blank" rel="noopener noreferrer">Rasterization and centroid sampling rules</a>
explain sample coverage and attribute interpolation. These references guide
hypotheses; the formal local measurements, not the citations, own admission.

Task 33 resumed investigation: re-audit the existing raster fixture before choosing
another algorithm. The plane-depth control is named reversed but its renderer
option list omits that mode. Correct this test configuration and assert its
reported capability; preserve the existing 16-view zero-leak admission. This is
a test-only evidence correction, not permission to integrate a shader. Then
inspect actual failing sample locations and triangle depth instead of trying
additional depth flags. The depth Inspector owner, source invariance, sharpness,
complete-scene coverage and 60-Hz obligations remain unchanged. Only the existing
raster/coverage fixtures, their formal tests and this plan/flow are mutable in
this investigation. Self-review: stale candidate conclusions must be corrected
before runtime design; native undersampling remains a separate obligation.

Task 33 depth finding: after correcting the missing reversed-depth option, the
plane control still fails. Evaluating that plane directly at pixel centers also
fails. The next control measures a mathematical invariant instead of selecting
a different depth format: a projected triangle wholly in front of the eye has
a depth within its vertex extrema. The five remaining reverse-centroid leaks
all violate that invariant. A diagnostic shader marks invalid depth samples
in yellow; at each original leaking pixel, resolved red equals green and red
plus blue is 255 within one byte, proving every leaking contribution is marked
out of range despite MSAA mixing. The foreground remains blue in valid samples.
Evidence: task33-depth-root (software, 16 views) and task33-depth-root-native
(native, 16 views), both passing the bounded candidate plus root-cause checks.

The test candidate supplies original triangle corners as derived GPU attributes,
keeps centroid depth, and bounds it by the triangle's vertex depth interval.
The ordinary depth buffer is sufficient for the admitted 16-view control; no
camera alteration, depth bias, reversed projection, source inflation or omission
is used. Eye-plane crossings retain the legal clip interval instead of dividing
an invalid vertex range. This identifies a software raster interpolation failure;
it does not establish that every user-visible native artifact has that cause.
Separated planes at 0.001/1/1000-metre scales pass with ordinary and rotated/scaled
instanced meshes; the formal result asserts actual instance counts and unchanged
source data. Evidence: task33-depth-instanced-verified. Near-plane crossings,
intersecting surfaces, lifecycle, material variants and whole-App cost remain
required for production integration. The entire visual task remains incomplete.

Proposed integration boundary, pending the user's requested discussion of
necessary Preset changes: prepare triangle attributes once with geometry inside
the 3D provider, reuse them through instance transforms, and install the bounded
depth calculation with the provider material. Geometry replacement invalidates
those attributes; camera, selection, transform and Fill changes do not rebuild
them. Original source data, IDs, picking, shared detail changes, Render scheduling,
Core and 2D stay unchanged. The complete App must pass selection/edit/Undo plus
60-Hz presentation and source-space visual checks before this can ship. No
production file was changed in this resumed investigation; approval is pending.

Native sampling follow-up: exact pixel-footprint box integration was compared
at square 2/4/8 grids and rectangular 2x3/3x4/4x5/5x7 grids, each with four-sample
attachments. It eliminates the jitter-kernel outside-footprint error, but still
fails retained per-pixel coverage thresholds (the 5x7 case fails five of 48
cases). Square sampling also retains phase-dependent ink changes. These controls
do not justify an expensive production resolution increase. Evidence:
task33-box-sampling and task33-box-aspect. The native subpixel gap remains open;
no new full-App 60-Hz claim is made for any raster candidate.

### Task 34 - Complete 3D raster correction and App verification

The user authorizes necessary 3D Preset changes and explicitly forbids Core,
shared Render and 2D changes. Push only after full quality, selection, editing,
Undo and 60-Hz App gates pass; do not merge. Retain source detail and incremental
changes. Task 33 evidence remains the baseline, not a completion claim.

First owner slice: depth. The existing App surface-sampling landmark regression
fails before runtime changes (task33-integration-red). Prepare retained triangle
corner attributes in the 3D geometry owner; install bounded centroid depth in
the material owner, composing with transmission hooks and shader cache identity.
Do not change source data, picking identities, geometry during navigation or
render scheduling. Cover indexed attributes, primitive/triangle meshes, instances,
material variants, source replacement/disposal and unchanged work for field edits.
Internal identifiers belong to Preset spatial rendering, with no new persisted
identity or public API. Naming baseline precedes implementation.

Next owner slice: thin-feature coverage. Continue exact source-area and sharpness
regressions in the existing raster fixture family; no thicker geometry, hidden
detail, stale temporal history or blur. A candidate must pass full landmark
quality and complete-App 60-Hz frames before delivery. Review actual work counts
and screen output through normal App scheduling, not isolated timing alone.
Self-review: these two failures have distinct oracles; depth success cannot
close sampling. Geometry attributes share existing geometry lifetime, not a
camera-dependent cache. Existing normal material hooks and resource release
remain required; geometry expansion cost must be measured in the whole App.

Task 34 depth slice result: the production normal-caller surface regression now
passes both isolated and full Taipei underside cases, with zero speckles in all
16 complete-scene views. The first integration attempt exposed that instance
batch material clones discard Three's compile hook; a failing batch program
regression precedes installing the same material-owned depth policy in that
clone path. Ninety-five focused Preset consumer tests pass. Both full Apps pass
instance picking/edit/Undo and 60-Hz navigation/drag gates (six cases). The source
geometry remains unchanged. Evidence: task34-depth-app-batched,
task34-depth-consumers, task34-depth-performance. This does not close sampling.

Task 34 sampling iteration: the rejected exact-visibility implementation spent
126-301 ms rebuilding screen triangles/tiles on CPU and 579-1379 ms in its GPU
partition loop. Spatial supersampling also fails retained coverage criteria.
Before integrating any coverage renderer, test a resident world-space hierarchy
that conservatively queries each pixel footprint, visits nearer nodes first and
rejects nodes provably behind an already complete foreground pixel. Geometry and
hierarchy preparation are camera-independent. Reuse the independent visible-area
oracle and existing exact partition resolver initially; do not assume faster
candidate selection makes the resolver cheap. Unit tests must prove conservative
query containment, source retention and no rebuild on camera changes. GPU tests
must measure query/partition overflow and work as failures, then compare full
landmark cost and quality. Keep this candidate in Preset test fixtures and BIM
formal E2E until it passes; renderer material/shading and incremental mutation
integration remain further required steps. Runtime sampling is unchanged.

Task 34 hierarchy evidence identifies the next exact-coverage owner correction:
only 5-18 local triangles exhaust 512 polygon clips. The resolver partitions
pieces even when an occluder has no positive-area intersection. Before changing
runtime or increasing budgets, add conservative separating-half-plane rejection
inside the test-only partition owner, plus a full-cover rejection when proven.
The existing eight-view curved/near-clip GPU regression is red and remains the
acceptance oracle. Bound edits to the candidate shaders and direct tests; retain
all original coordinates, pixel-area tolerances and explicit overflow failures.
Self-review: separation tests are on the current remaining polygon, including
the relative depth plane, not a center sample or approximate depth order. Thus
only provably empty intersections bypass partitioning. Re-evaluate small-case
work before any full-landmark run; passing this does not admit runtime integration.

The separating-plane test reduces curved-fixture overflow from 149-176 pixels
to 1-5, but GPU work remains 8-15 ms at only 96 by 96. Repeated face access still
reprojects and near-clips the same source triangle inside every partition loop.
The next bounded candidate slice moves that computation to one GPU projection
pass per camera, retaining source geometry and the world hierarchy. Store each
clipped fan once, then query those results from the existing resolver. Record
projection GPU time separately and include it in total frame cost; never report
only the cheaper resolve pass. Files remain test fixtures and their E2E. Existing
coverage/near-plane oracle and no-hot-CPU-upload assertions are unchanged.
Self-review: this removes duplicate computation without changing the visibility
algorithm or its known overflow. Projection output lifetime is the current
camera and geometry revision. This candidate does not establish incremental
runtime updates or App material support; those remain admission requirements.

Task 34 exact-coverage replan: projection reuse removes repeated transforms, but
the current recursive region subtraction still overflows 1-4 pixels and costs
4.8-12.8 ms at 96 by 96. Do not integrate it or enlarge its work limits. The next
slice changes the analytic visibility resolver itself, within the same depth /
coverage owner and source-invariant contract. Evaluate Green's theorem on the
visible color-region boundary instead of storing recursively split polygons.
Boundaries comprise the pixel border, triangle edges, and intersecting depth
planes clipped to both triangles. Split them at visibility events, identify
left/right visible colors using infinitesimal-side predicates, and integrate
the color difference. Collinear boundary segments must have one owner; opaque
coplanar ties retain primitive ID ownership. No screen sample grid, geometry
inflation, temporal history or coverage threshold is introduced.

Step execution: first add a test-only CPU boundary resolver and permanent unit
comparisons with the existing independent polygon-subtraction oracle, covering
holes, adjacent/shared edges, intersecting planes, coplanar ties, many layers,
subpixel slivers and input order. Only after those pass add its GPU candidate
and rerun the existing eight-view curved / near-clip E2E before full landmarks.
The allowlist is Preset raster test fixtures/tests, BIM coverage E2E and this
plan; runtime and public APIs stay unchanged in this slice. Self-review confirms
both ordinary silhouette edges and depth-order boundaries are necessary; merely
integrating source edges would miss intersections. Floating-point predicates
must account for arithmetic error without discarding positive-area features.
Guard complexity and fail explicitly on overflow; keep all earlier candidate
failures as evidence. Final acceptance still includes complete-App material,
source mutation, selection, Undo and 60-Hz verification before push.

Boundary cross-check exposed an upstream oracle defect: clipping on an existing
endpoint emitted that endpoint again, sometimes with slightly different rounded
coordinates. Polygon subtraction then double-counted visible area. A new dense
independent point-classification regression fails by 0.117 before the fix and
passes after crossing intersections require strictly opposite signs; boundary
vertices are already emitted by their own edge. The reference coverage suites
pass (17 cases). Boundary integration still has a smaller unresolved event case.
The GPU partition candidate shares the endpoint condition, so verify this same
canonical clipping correction there before attributing all remaining overflow
to algorithmic complexity. Preserve previous failures, and rerun impacted GPU
and oracle cases; do not treat earlier oracle comparisons as final admission.

The CPU boundary solver now matches the independent polygon oracle for all
144 layered/tilted prefixes, both orders, and 48 positive subpixel-width cases.
GPU boundary integration has no overflow in the eight general views, but isolated
errors exceed 0.03. A new boundary-owner invariant independently proves that
rounded clipped endpoints misclassify the original edge's own inside/outside
side (8-270 events per frame). Preserve original edge ownership through clipping
and evaluate that edge's side by its oriented normal; do not inflate a numerical
epsilon. Shared original endpoints identify the same canonical boundary across
adjacent triangles. Existing complete-pixel reference comparison remains required
and prevents an ownership-only assertion from masking other visibility errors.
GPU costs are still too high: query alone 0.67-1.64 ms at 96 by 96; whole boundary
candidate 4.57-9.13 ms. No runtime admission or App completion is implied.

Task 34 boundary result: all eight general-mesh GPU quality views now pass,
including near clipping. The worst per-channel error is 0.00598; source-space
threshold remains 0.03. Root causes were loss of source/depth-boundary ownership
and evaluating rounded clipped points on nearly coincident edges. Source-segment
predicates and adaptive compensated orientation preserve distinct positive-area
features without a minimum width. CPU oracles agree on the exact GPU input at
failed pixels. Evidence: task34-boundary-parametric. This is only a small quality
admission: 8.68-14.25 ms at 96 by 96 is not full-App performance acceptance.

Next bounded performance slice: avoid running analytic visibility on every pixel.
Within the same raster-test owner, retain the hardware-rendered base color for
proven interiors. Render a conservative full-pixel occluder depth pass, then mark
pixels touched by potentially visible source boundaries in stencil. Raster bounds
may enclose the source footprint, but source geometry, analytical coverage and
visible thickness stay unchanged. An edge is rejected only behind a proven fully
covered foreground pixel. The analytic resolver runs only on the marked pixels;
its output and oracle are unchanged. Pixel center/depth samples alone must never
be used to cull fine geometry. Numeric uncertainty expands work, not geometry.

Step execution allowlist: new Preset coverage-mask test fixture, existing general
probe / coverage E2E, and this plan. No runtime integration yet. Reuse source GPU
buffers across views; measure projection, base/depth/mask passes and analytic
resolve together. Preserve bounded strips for expensive full-scene work and add
all pass times before comparing 16.67 ms. First compare the same eight complete
small images against the independent oracle, then full Taipei and bridge source
at actual viewport resolution. Only a passing candidate may proceed to normal
App material, detail-change, identity/edit/Undo and presentation integration.
Self-review: a partially covered occluder cannot suppress a rear boundary; multiple
partial faces still reach the exact resolver. Fully covered nearest pixels retain
base color only when no potentially visible boundary intersects their footprint.
Stencil is transient camera-derived work, with the existing geometry lifetime and
explicit disposal. This does not authorize Core/shared Render/2D or App engine
mutation, and it does not replace the final complete-App 60-Hz gate.

Full-source admission rejects the boundary candidate: the complete Taipei scene
has 9,125 members and 284,568 triangles at 1824 by 1750. Source retention and
resource cleanup pass, but the bounded native-GPU run reports invalid context /
timing before a complete frame. Evidence: task34-masked-taipei. The work mask
preserves quality in the eight-view fixture but does not materially reduce its
8.8-19.5 ms cost. Do not rerun broad gates or integrate this resolver unchanged.

Task 34 visibility-work replan: the first unresolved owner is repeated per-edge
visibility classification and boundary-event construction. Replace that candidate
resolver with a disjoint region worklist, using triangles as the temporary pixel
regions. Every split is a source edge or relative depth plane, not a sample grid.
Each child excludes a source face proven absent or hidden by another face that
covers that entire child. A fully resolved region contributes its exact area and
visible color once. Keep candidate bitsets per region so rejected faces never
return in descendants. Starting with two unit-pixel triangles bounds region
storage to three vertices; splitting yields at most three positive-area children.

First prove the CPU algorithm against the independent polygon oracle, including
all existing layered/near-coincident tests, work counts, and invalidation-free
source ownership. Then implement only its GPU test candidate and compare the same
general views, isolated fine-feature cases and full-landmark gates. Fixed allowlist:
Preset coverage test fixtures / tests, BIM coverage E2E and this plan. Retain both
previous algorithms as evidence until a validated replacement exists. No runtime
mutation in this slice. Guards remain explicit failures, never omitted detail.
Self-review: a competitor can be removed only after the current winner covers
the entire current region and is in front there, or after a separating edge proves
no intersection. A centroid chooses work order only; it cannot certify visibility.
Both sides of every split remain in the worklist and total source area must be
conserved. Relative-depth cuts are required for intersecting surfaces. This stays
inside the existing analytic-coverage owner and does not expand framework scope.

Region work proof: GPU readback shows 17/16 candidates at the two failed pixels.
The CPU algorithm on those exact projected inputs also needs 2,583/2,110 regions,
so the remaining failure is real unnecessary partition work, not merely shader
translation. The current depth test uses the entire region, even where the other
triangle does not exist. Add a tight intersection proof before partitioning:
clip the current region to the competitor footprint and evaluate relative depth
only on that overlap. An empty or wholly-behind overlap removes the competitor
without splitting. A new formal work-count test fails (one unnecessary split)
before this correction. Retained half-plane progress still prevents rounded
intersection endpoints from restarting an already completed source-edge test.
Do not raise GPU work limits. The eight-view and full-source admission thresholds
remain unchanged; runtime sampling is still not admitted.

Task 34 worklist refinement: tight-overlap proofs remove the two GPU overflows,
but the same eight views still cost 15.35-23.95 ms at 96 by 96. Exact captured
inputs require 1,292/1,190 regions. The remaining owner duplicates work by fan
triangulating every clipped region, introducing artificial diagonal partitions.
Within the same test-only resolver slice, retain convex polygons through splits.
Each half-plane creates at most two positive-area children; only actual source
edges or relative-depth planes create region boundaries. Add a failing work-count
case where one source cut must produce exactly two children, then preserve all
six native-pixel and independent area/depth/color oracle comparisons. GPU storage
must have explicit guards and cannot omit a region on overflow. This is not
runtime admission; first prove reduced work, then measure whole-frame GPU costs.
Self-review against the depth owner: candidate discovery, source triangles, material
contract and data-channel lifetimes do not change. The allowlist remains the
region fixtures/tests, coverage E2E and this plan. No Core/shared Render/2D edits.

Convex region retention passes 12 CPU cases and all eight native quality views.
Captured-region work falls from 1,292/1,190 to 142/124; GPU cost falls to 7.11-12.73
ms, still not sufficient. Before another visibility algorithm change, isolate
resident candidate discovery at complete landmark resolution, independently of
area resolution. This is a stage-cost diagnostic, not quality or App admission.
Keep complete source geometry and camera, explicit overflow and GPU timing guards;
use a bounded reference budget because query output is candidate count, not color.
Record context loss separately from disjoint timing and identify failed stage /
strip. Also measure smaller bounded polygon workspace in the existing eight-view
candidate; overflow remains failure and no runtime fallback is permitted. The
same depth-owner test-fixture/E2E allowlist and final App gates remain unchanged.

Task 34 query-owner replan: complete native query-only measurement costs 543 ms
for Taipei and 562 ms for the bridge, before area resolution. The BVH per-pixel
query also exceeds its work guard. Further region arithmetic tuning alone cannot
reach 60 Hz. Add formal no-overflow / 16.67 ms query assertions to reproduce this
first failing stage, then replace only candidate discovery in the test fixture
with conservative hardware rasterization and deterministic primitive-ID peeling.
Each projected triangle generates a work bound, never visible replacement geometry.
Fragment intersection tests retain every positive-area candidate; a face can be
excluded only behind a proven full-pixel occluder. Each peel returns the next
source ID, using alternating texture arrays to avoid read/write feedback. A final
extra layer proves capacity overflow explicitly. Coverage still uses the existing
exact region solver and independent oracle. No supersampling, temporal history,
thicker geometry or hidden source faces are introduced.

Step execution scope: a Preset raster-query fixture, probe integration, its CPU
source-intersection/work regression and existing coverage E2Es. First small eight
views must preserve full-image reference, near clipping and zero hot source upload;
then measure query-only full landmarks before expensive full analytic resolution.
Self-review: query output lifetime is one camera/source revision; source geometry
buffers remain retained. Include all depth, peeling, copy and resolution costs.
The finite capacity is an experiment failure guard, not a runtime cap or fallback.
This replaces the stale BVH-query performance approach inside the depth owner.
Final normal-App materials, selection/edit/Undo, detail changes and 60-Hz presentation
remain required, so a fast query alone cannot authorize integration or push.

Raster query passes the eight native quality views but the bridge query still
costs 133 ms and overflows 41,979 pixels. A focused precision regression shows
that two widely separated fully overlapping triangles both survive when near is
0.0001 and their camera distances are 100/101. The current NDC-depth bound loses
relative precision near 1; its conservative arithmetic margin overwhelms the
true separation. Use negative reciprocal clip W for perspective candidate-depth
planes, an affine screen-space quantity with the same visibility ordering and
relative precision at distance. Retain near/far clipping in homogeneous source
space. Keep raw depth in the occlusion color attachment; only the hardware depth
test maps it to [0,1], and any retained full-pixel occluder is a valid exclusion
proof. This changes test-only raster-query projection, not native raster depth,
Core/shared Render/2D, geometry or the independent double-precision oracle.
The new exact candidate-count test must pass before rerunning full query cost.

The focused depth-precision case now passes: preserving reciprocal depth plus a
logarithmic hardware ordering key retains only the actual full-pixel foreground.
The eight general views remain within the source-area tolerance. Full-source
raster query still costs 72/141 ms and overflows 8,798/41,876 pixels (Taipei/bridge).
This rejects integration. The 32 sequential ID peels repeatedly submit all source
bounds. Next isolate that repeated submission with four independent ID residue
channels per peel and hardware MIN blending. Every primitive has exactly one
channel; the next layer must exceed the previous ID in that channel. Retain the
same 32 total candidate capacity and explicit per-channel overflow, so extra work
or collisions remain visible failures. Native precision and all eight full-image
oracle cases run first; full query cost follows only if those pass. This is the
same test-only candidate-discovery owner, not a new runtime or sampling contract.

Four-channel peeling preserves the focused precision and eight-view quality gates,
reducing complete query time to 34/75 ms, still above budget with explicit capacity
failures. The next repeated-work correction stays in candidate discovery: submit
one work bound per original source triangle, not three fixed fan instances. Near
clipping already computes one convex polygon; retain its bounds in the projection
cache and let one fragment inspect its up to three exact fan triangles. No fan is
removed; distinct fan IDs and source ownership remain intact. Add a failing
submitted-instance count assertion before implementation, retain all near-plane
quality cases, then measure the full query stage again. This changes only test
projection/query fixtures and their diagnostics. Larger capacity is not a substitute
for this correction and all prior overflow evidence remains open.

Source-bound submission passes correctness and its instance-count proof but makes
complete query slower (103/239 ms). The count is not a performance verdict: broad
axis-aligned bounds invoke the fragment shader far outside long diagonal faces,
and inspecting all clipped fans there multiplies that work. Do not integrate or
claim this count as an optimization. The next query-owner correction replaces the
raster work rectangle with the exact convex Minkowski sum of each projected fan
and a half-pixel square, plus conservative raster/numeric uncertainty. These are
work bounds only; the analytic resolver continues to use unchanged source fans.
A long sliver's work area must scale with its length, not its bounding-box area.

First add a CPU work-bound oracle and tests that independently check all translated
triangle corners, positive-area pixel intersection containment, orientation and
long-diagonal work area. Then retain those bounds once in the GPU projection
cache and rasterize their convex fan. Include projection/cache bandwidth and all
vertex work in frame measurements; fewer source instances alone cannot pass.
The allowlist remains Preset coverage fixtures/tests, BIM coverage E2E and this
plan, under the same depth owner. Source geometry, visible coverage and user-facing
60-Hz acceptance do not change. Near clipping and all eight native quality views
remain required before another complete query run.

Tight raster bounds reduce the diagonal fixture from 54,756 to 694 fragment
invocations with unchanged analytic coverage. The CPU footprint tests and three
native gates pass. Complete query remains 34/40 ms with capacity failures, so it
is not admitted. A new grazing-depth regression identifies another false-positive
owner: evaluating a slanted triangle's depth plane over the whole pixel extends
beyond the triangle's actual footprint. A triangle entirely behind a full-pixel
foreground survives at 31 pixels. Retain the original clipped fan's minimum
reciprocal depth in the existing footprint cache and clamp the conservative near
bound to that source minimum (including arithmetic uncertainty). This is the
same source-depth bounding principle already proven for native depth artifacts,
now applied to query work. It does not discard any potentially visible source
point or change the coverage resolver. The focused grazing count must turn green
before general quality and complete-query cost are rerun.

The grazing-depth regression and all four focused native gates pass. Move the
source-minimum rejection before detailed edge evaluation so fully hidden source
faces avoid that repeated fragment work. For the raster-query-only timing pass,
measure one actual full-frame draw: its loop is statically bounded to nine ID
texture reads and has no visibility partition or hierarchy traversal. Summing 16-row
flush/readback strips includes repeated GPU submission overhead and is not the
normal frame execution. Expensive analytic resolvers and the 4,096-node BVH query
retain their strip guard. Record actual draw count and all preceding projection /
raster pass costs; no 60-Hz threshold or quality assertion changes.

Task 34 storage-path replan: the corrected raster query still costs 20.47/30.16 ms
for complete Taipei/bridge before analytic resolution, with 10,774/55,031 overflow
pixels. Native browser capability evidence confirms writable GPU storage, timestamp
queries and 32 KiB workgroup memory are available. Do not widen fixed peel capacity
or integrate the rejected path. Test the same conservative source-fan query using
one GPU linked-list gather instead of repeated ID peeling. This changes discovery
storage/execution only, not the exact visibility/coverage contract or source data.

The next bounded slice is test-only: a Preset storage-query shader/probe, extraction
of the existing source-triangle packing helper for reuse, and BIM candidate E2E.
One camera/source revision owns projection, conservative footprints, full-pixel
occluder bounds and candidate lists. Source buffers upload once; later camera
frames update only camera parameters and transient GPU work. Compact valid fan IDs
on GPU, draw their existing conservative hulls, and append original face IDs into
per-pixel lists using storage atomics. Size and report the node allocation, detect
all overflow explicitly, and dispose every buffer/device. No runtime backend, public
API, dependency, Core/shared Render/2D or App implementation changes in this slice.

Proof order: retain the current WebGL rejection; test writable-query completeness
against independently evaluated visible source polygons on the same projected
inputs, near clipping, depth precision, grazing surfaces and source invariance;
then measure projection + occlusion + gathering on both complete landmarks. Include
all passes and uploads, with GPU timestamps and CPU submission measured separately.
A fast storage query is only stage evidence: exact color/material resolution,
normal-App selection/edit/Undo, incremental changes and 60-Hz presentation remain
required before any production integration or push. Self-review: per-pixel lists
remove the 32-candidate quality cap but replace it with an explicit total-memory
admission guard, never silent truncation or a fallback image. Existing independent
coverage oracles remain authoritative. The supported storage algorithm reference is
<a href="https://diglib.eg.org/server/api/core/bitstreams/e3ac9d3e-4f8b-4717-8d1c-a400f20e700d/content" target="_blank" rel="noopener noreferrer">Real-Time Concurrent Linked List Construction on the GPU</a>;
the browser's current WGSL atomic rules govern implementation, not old OpenGL APIs.

Storage-query evidence: all eight motion/clipping views and separate precise /
grazing depth cases pass visible-ID completeness with no duplicates. Two retained
CPU regressions repair the oracle's framebuffer-product cancellation and axis
boundary interpolation; neither changes an acceptance tolerance. Complete Taipei
query costs 10.9-11.5 ms; bridge costs 17.4-19.9 ms. Both have no node overflow,
but their 2.51/3.69 million references and 497/613 maximum local candidates leave
insufficient resolution budget. The dominant measured pass is linked-list gather.

Next owner slice replaces the single globally contended per-fragment allocator
with count / GPU prefix / contiguous scatter. Keep identical conservative face
admission and independent visible-ID checks; first count each pixel, prefix those
counts on GPU, then scatter face IDs into disjoint pixel ranges. Retain and measure
all extra raster / prefix passes and transient storage. Explicit total-capacity
failure remains required, with no fixed per-pixel truncation. This is still a
test-only discovery implementation in Preset fixtures and BIM storage-query E2E;
no runtime integration, source changes or Framework expansion. Compare against the
retained linked-list rejection and rerun complete cost only after focused proofs.
Avoid subgroup fragment allocation: WGSL permits helper invocations to participate
in subgroup operations while their atomic results are indeterminate, so a naive
subgroup-elected allocator would not be portable.

Prefix discovery preserves all focused correctness cases and removes global
allocation contention, but complete-query times remain marginal (Taipei about
10-14 ms, bridge 16-20 ms across repeated views), before color resolution. It is
not a runtime candidate yet. Read-only prefix access does not materially change
that outcome. Before another implementation route, capture bounded worst-density
pixels from the current GPU source records and run the existing independent
polygon and retained-region resolvers on those exact inputs. This is diagnostic
complexity evidence, not full-source visibility admission: the returned candidate
set alone cannot prove that discovery omitted no full-scene source face. Measure
region counts, plane work, conservation and color agreement to establish whether
analytic resolution can fit the remaining budget; keep this outside timed passes.
The same test-only owner/allowlist and all production exclusions remain in effect.

Dense-pixel diagnosis is now permanent in `landmark-pixel-cases.json` and
`landmark-regions.test.ts`: eight native projected inputs contain 344-613 faces.
The retained-region exact CPU path conserves area but six cases exceed its 4,096
work budget (up to 14,927 regions / 4.9 million plane tests). This rejects simply
porting the current exhaustive partition to storage shaders. No candidate has
passed whole-App quality/performance admission.

Bounded next slice: test a certified color-integral stopping rule inside the
existing retained-region CPU candidate. The geometry, clipping, depth ownership
and source candidates remain identical. A region already proven inside a chosen
source face excludes background from its possible-color range; otherwise include
background conservatively. The integrated midpoint of that range has a per-channel
error bound of half the range times exact region area. Sum those bounds explicitly
and only admit an approximate terminal when the total remains below the declared
linear-color error budget. Equal-color, fully covered regions have zero error.
Never use a feature-size cutoff, drop input faces or modify source geometry.

Test first against the retained dense-work failure, exact region results and the
independent existing simple-scene polygon oracle. Assert reported bounds, actual
color error, area conservation, input/order invariance and the unchanged 4,096
work cap before considering a GPU implementation. This test-only feasibility
slice does not claim App/PBR support, replace any visual threshold or admit an
approximate output on an overflow. The bounded integration principle is consistent
with <a href="https://doi.org/10.1145/192161.192173" target="_blank" rel="noopener noreferrer">Error-bounded antialiased rendering of complex environments</a>;
this implementation's specific proof and work counts must stand on its tests.

The first bounded integral passes native-order dense cases, but deterministic
source-ID ordering exposes one 4,411-region failure. The per-region greedy rule
spends nearly all error budget on early fragments; later regions receive no useful
budget. Tight overlap proof is shared for a region lifetime and reduces false
possible colors, but does not close that work failure. Stop tuning local cutoffs.
Revise only the CPU candidate scheduler: retain bounds for pending disjoint regions,
process the largest remaining uncertainty first, and stop only when the sum of all
pending per-channel bounds fits the same 0.0001 budget. All remaining regions then
contribute their bounded midpoint integral. Deterministic IDs, the 4,096 work cap,
source-area conservation and independent simple-scene oracles remain unchanged.
No GPU port or production admission until this revised proof is green.

The priority variant is not admitted despite passing its dense absolute-error
cases. A new unambiguous 1e-6 / 1e-9 pixel-width regression detects a 50% contrast
loss: the summed absolute error can be small while losing a large fraction of a
thin feature's energy. Keep that failure and the original per-feature quality
requirements. Test the same geometry/color exclusion proofs with a zero color
error budget before pursuing more approximations. Zero-range terminals are exact
because every possible visible owner has identical output; no unresolved mixed
color region may terminate. This is still a constant-color feasibility fixture,
not a material/PBR promise or runtime integration. Compare dense pixel colors to
the retained exact baseline, tiny features both against empty background and a
covering background surface, deterministic input order, work and workspace bounds.

Zero-error color equivalence retains all unambiguous thin contrast and matches
exact dense-pixel colors, but one case still costs 5,409 regions. Best-first queues
also retain up to 1,406 pending regions, incompatible with a bounded workgroup
workspace. The next CPU-only correction returns zero-error evaluation to depth-first
traversal and adds a 64-region storage gate before any GPU port. Prioritize competing
surfaces by their actual front-of-chosen intersection area in the current region,
with stable ID ties, so large visible occluders remove work before small cuts.
Cache that exact overlap/depth proof for the region lifetime and reuse it for
color exclusion and subsequent splitting. This changes traversal only; source
faces, visible integral, zero-error requirement and 4,096 work gate are unchanged.

Zero-error foreground-area ordering now passes all eight dense captures and
14 retained geometry cases: worst work is 2,239 regions, pending workspace at
most 25, and every recorded approximation bound is zero. Source order reversal
produces identical results and arbitrarily thin unambiguous area remains exact.
The count is still substantial (up to 1.25 million plane tests at a worst pixel),
so this is not runtime/performance admission.

Next step card - GPU replay of the proven zero-error resolver: allow only a Preset
storage-region shader/probe and BIM storage-region E2E, plus existing fixture/unit
strengthening and this plan. Retain 1,024 candidate, 64-region, 512-vertex and
4,096-work guards with explicit failures. One workgroup owns one pixel's region
stack, candidate masks, interval proofs and color sum. Parallel lanes perform
candidate tests/reductions; a single lane changes the disjoint region topology.
No nonzero color-error terminal is allowed. Camera-relative pixel/depth coordinates
are an equivalent numeric representation, not displaced source geometry; compare
both the GPU input representation and original retained source colors. Measure
all GPU replay work and destroy its resources. Proceed to actual scene discovery /
resolution integration only after dense replay and the general geometric cases
pass. This remains an isolated proof, never evidence of complete-App 60 FPS.

Native zero-error GPU replay matches all eight retained colors within 4.3e-7,
conserves area and avoids overflow, but its 77 ms cost fails even the necessary
single-stage 16.67 ms ceiling. The same work with 1 / 32 / 64 lanes costs about
442 / 85 / 77 ms; serial execution is worse, so synchronization alone is not the
root cost. Keep the new replay cost gate red. Next bounded experiment removes
repeated by-value polygon argument transfers from interval tests: read the one
workgroup-owned current polygon directly and borrow local overlap polygons by
function pointer. Do not change topology, work limits, colors or input records;
rerun the same 64-lane replay and retain both timing and numeric evidence. No
full-scene/runtime integration is justified by the existing replay quality pass.

Borrowing interval polygons leaves replay cost near 77 ms, so retain that negative
result and stop attributing the cost to argument copies without evidence. Review
of the hot loop finds a missed derived-data owner: triangle edge equations are
reconstructed repeatedly from corners during every candidate/region test, whereas
they are invariant for one projected source. Next replay stores each triangle's
three edge planes, depth plane, constant color and identity once in the same
64-byte input record. It consumes those planes directly throughout the region
lifetime. Include preparation cost separately and preserve original-source color
comparison; a later scene integration must include GPU projection of these fields
and sparse source invalidation. No new cache key or App update channel is needed.
The same failing cost gate and geometry/error/workspace gates decide admission.

Precomputed edge planes also leave eight-pixel replay near 78 ms. Retire the
workgroup-owned sequential region solver as a performance candidate; keep all
its correctness and failed timing evidence. The first unresolved owner remains
source visibility integration, not App state or scheduling. The revised bounded
slice assigns each source face an independent visible-area job. Subtract only
proved foreground overlap, retain unaffected convex pieces unchanged, and stop
an occluded face immediately. A depth-ordered candidate traversal may reduce
work but cannot decide visibility by itself. Sum each face's visible area times
its color difference from the background, including exact depth-crossing cuts
and deterministic coplanar ownership. This avoids the pixel-wide sequential
topology/barrier bottleneck without approximating coverage or merging source IDs.

Step execution scope is Preset face-coverage fixtures/unit tests, a native replay
probe and BIM E2E, and this plan under the existing depth owner. First retain a
formal dense-pixel failure of the existing independent subtraction reference.
Then prove source/order invariance, tiny contrast against empty and covered
backgrounds, area conservation, all dense captured colors, and bounded per-face
workspace/work. Compare to the independently implemented retained-region oracle;
do not alter that oracle to match the candidate. Only a successful GPU cost gate
permits subsequent complete-scene investigation. All App/material/60-Hz gates
remain open. Self-review: this tests a different decomposition of the same exact
visibility integral; no source displacement, detail cutoff, Framework scope
expansion, or production backend replacement is authorized by this experiment.

Independent face jobs pass the geometric CPU cases and native dense colors, but
GPU replay costs 151 ms. The independent source decomposition alone does not fix
the work: source-near ordering creates up to 2,385 intermediate fragments of one
face. Keep that failure. Before another GPU run, precompute actual foreground
intersections once for each source job, reject disjoint masks, and process masks
in decreasing source-overlap area with stable identity ties. Reuse their planes
throughout that face's fragments. Add a 128-fragment work admission test first;
this is a necessary algorithm-cost gate, not a change to quality or a 60-Hz claim.

Overlap ordering alone still fails seven dense work cases. The next exact
algebraic reduction selects an integration baseline only when one source face
provably covers the entire pixel. Its color replaces clear color in the integral;
all visible source contributions then use (source color - baseline color).
Equal-color terms are exactly zero and need no visibility partition, but those
sources remain in the occluder set and retain identity/geometry. Full-pixel
coverage is proven geometrically, never from a sample or approximate area.
Without that proof use the original background and ordinary coverage computation.
This is constant-color integration research only; spatially varying material
shading would need its own valid proof before integration. Add a colored-cover
tiny-feature regression and compare all existing independent color oracles.

The constant baseline closes Taipei work but not bridge: two broad surfaces of
different colors remain cut into hundreds of fragments by tiny foreground faces.
Stop repeating order changes. Revise the same exact integral into a bounded base
partition plus source-detail corrections. Up to eight largest projected source
faces establish an exact visible polygon partition with background. Every other
face still computes its visibility against all original sources, then integrates
its color minus that partition's color over its visible pieces. All base geometry
and detail sources remain; the eight-face choice changes work decomposition only,
never output, cutoff, sampling or detail admission. Include depth crossings and
source identity ties in both stages. Reuse projected polygons/planes and each
source's foreground overlap list within this pixel lifetime. Keep the 128 per-face
work, 64 pending-piece, independent color, tiny-contrast and source/order gates;
add explicit conservation of the base partition and vary the partition size to
prove output independence. Only then measure the native GPU including partition
construction and correction reduction. This replaces the failed constant-baseline
candidate inside the same test-only depth owner and existing final App obligations.

Largest-footprint admission initially wastes base slots on fully hidden surfaces.
Add an exact per-pixel dominance proof before selecting the base: every vertex of
the clipped subject must lie inside one foreground cover, including its relative
depth half-plane and deterministic equal-depth ownership. Convexity certifies the
entire footprint. This is source visibility rejection, never a size/area cutoff;
the original source records stay immutable. Add adjacent and equal-depth cases
to ensure this proof does not remove touching or partially visible triangles.

Eight base sources still leave three bridge work failures after exact zero-color
terms are excluded within each base region. This invalidates the fixed eight-face
decomposition, not the color identity. Re-audit confirms each remaining costly job
is another broad surface, not a thin-detail job. Test a 32-source base partition
under the unchanged per-source 128-work, 64-stack and GPU 16.67-ms necessary gates.
Keep base partition construction, source admission, all detailed jobs and reduction
inside measured cost; increasing the base set must not increase any quality,
workspace or time allowance. This is a bounded decomposition-size experiment;
if it still fails work, do not port it or keep increasing its size. Preserve the
eight-source failure and compare geometry, input-order and partition-size invariance.

The 32-source replay exposes a separate numerical failure before GPU admission:
base colors and total area agree, but intersecting a source piece with the derived
partition loses 0.00313 pixel area. Captured polygons contain adjacent vertices
separated only by rounding. Reconstructing a half-plane from that extremely short
derived edge amplifies rounding into a false clipping boundary. Preserve original
source/depth/clip-plane ownership through each subtraction and use those exact
constraints for later intersections. Do not drop small edges by epsilon or enlarge
regions. The new per-piece partition-conservation regression must pass in addition
to colors; the existing bridge work failures remain open independently.

Retaining original half-planes repairs both dense partition-conservation/color
failures; it does not close work. The 32-source split still exceeds its 128-work
admission (170-290) and introduces costly baseline construction. Retain the failed
candidate; stop changing base size or source order. No production path uses it.

Revised depth-owner execution card: partition the pixel's exact integration domain
into a fixed binary grid and run the already-proven zero-error retained-region
solver independently for each cell. Sum all exact cell integrals on GPU. This is
parallel work decomposition, not raster supersampling: every source edge/depth cut
still contributes analytically within every intersected cell, including features
smaller than a cell. Cell boundaries partition the original pixel filter exactly;
they add no image blur, omitted geometry, temporal history or color approximation.
Use existing storage-region shader/probe plus a dedicated subdivision E2E and
permanent partition-conservation unit cases. Keep all original numeric, per-cell
workspace and full-App gates. Record total work as well as the critical-path
maximum and time all partition groups plus reduction, not CPU readback sums.
Compare 1/2/4/8 subdivisions against original captured dense pixels and thin,
intersecting, adjacent and coplanar cases. This replaces the failed base/detail
decomposition; do not port either candidate without native timing admission.

Exact 2/4/8-axis subdivision retains all dense numeric/area/workspace checks.
Eight-axis replay falls to 17.69 ms but still fails the same 16.67-ms necessary
gate. The hot loops still walk every original source ID after most candidates
have been removed. Compact each popped region's retained candidate bitset once
into workgroup-owned IDs, then share that list across its source-choice and
foreground/color phases. Preserve the bitset for branch lifetime/invalidation;
do not rescan source records to recreate membership. Measure the same eight-axis
replay, including GPU reduction. This is computation ownership inside the existing
region step, not another source filter or a wider time allowance.

Compaction leaves eight-axis replay near 17.04 ms, so it is not the missing
performance result. The measured maximum region count remains 734 while total
work stays about 18,175 across eight pixels. Extend the same exact-domain
decomposition to 16/32 axes to measure the tradeoff between critical-path length
and repeated source admission. Keep source/oracle/color/workspace/time gates
unchanged and count all groups plus GPU reduction. This is an explicit bounded
parallelization experiment, not permission for uniform full-frame subdivision;
complete-scene work distribution and App cost would still need admission.

Sixteen-axis native replay passes its necessary stage gate at 7.41 ms; 32 axes
cost 10.75 ms because repeated admission overtakes the shorter critical path.
Both retain dense color/area/workspace checks, but neither is App admission.
Before scaling source discovery, remove proved hidden candidates once per cell:
find a triangle covering the entire integration cell, then reject another source
only when its cell-clipped footprint lies entirely behind that cover's depth
plane (stable ID for exact coincidence). Retain partial/ambiguous intersections.
The certified cover and candidate mask belong to the cell lifetime; subsequent
region branches share that admission. Include this prepass in the same GPU timer
and rerun dense quality plus small occlusion/near/tiny cases before full scenes.

The cell cover proof retains quality but does not reduce region work; 16-axis
replay remains about 6.3 ms for eight worst pixels. Complete source distribution
has 11,410 bridge pixels with at least 64 triangle candidates and discovery alone
is near the frame budget, so isolated replay does not justify runtime integration.
Bounded source-ownership diagnosis shows the worst 350-613 candidates belong to
only 2-13 members. Round anchor bolts contribute up to 192 faces each; Taipei's
annular pendant contributes 336-350 faces from one 776-triangle mesh. This is
actual source metadata from the current App, not inferred primitive names.

Before more GPU tuning, test exact projected-footprint union per source owner.
Preserve all triangle records and IDs. A convex hull is forbidden as a substitute
for nonconvex or holed geometry. Use independent boundary interval union, first
prove polygon area against retained triangle visibility at identical source color,
and preserve annular holes, coplanar adjacency, thin features and source/order
invariance. Record immutable triangle-to-member ranges from the native capture.
This test-only source grouping does not establish inter-member depth ordering or
material support: those remain required before any integration. The fixed mutation
scope remains Preset coverage fixtures/unit tests, BIM coverage E2E, and this plan;
Core/shared Render/2D and runtime remain unchanged in this diagnostic slice.

Native per-owner footprint union now passes all 63 captured sources at 1.64 ms.
The first Float32 replay failed because nearly collinear shared edges were
classified on different sides. Adaptive compensated orientation, retaining
subtraction/product residuals, repairs that predicate without a width epsilon.
Before extending ownership, add native synthetic coverage cases for holes, shared
edges, duplicate faces, phase shifts and representable tiny positive areas.
Then establish a source-order certificate from pixel-clipped depth bounds.
Certified disjoint owner ranges may use exact cumulative footprint unions;
ambiguous or intersecting owner ranges must return an explicit unresolved result,
never painter ordering or independent alpha blending. The existing polygon oracle
remains independent. Measure certificate applicability to all eight original dense
captures before designing a GPU owner-composition path. This test-only segment
retains the depth owner, current fixture/unit/E2E allowlist, source invariance,
work counts and final complete-App gates. No runtime admission is implied.

The native synthetic suite exposed lost coverage at a representable 2^-30 width.
A reversed pixel-edge parameter and subtracting remaining length from one lost
half the area. Increasing-coordinate pixel-edge parameters plus direct removed
interval accumulation preserve the exact source area. All 81 native cases pass.

Whole-owner depth ranges overlap in six of the eight captures (12-28 ambiguous
pairs in each bridge pixel). A whole-owner painter certificate is therefore not
a complete solution; do not add or integrate that shortcut. The new interval
evidence supports a bounded revision of the failed boundary resolver: retain
source boundaries and genuine different-color depth-intersection boundaries,
but resolve each boundary using a streaming one-dimensional nearest-depth
envelope rather than constructing every pairwise boundary event and repeatedly
classifying both sides. Original and depth-boundary ownership must be retained.
Compute left/right visible colors from the same source geometry and integrate
their difference. Coincident boundaries have one stable owner. Same-color depth
intersections contribute zero and need no boundary job, but their faces remain
visibility candidates. This changes work decomposition, not source geometry or
output. Add a CPU envelope candidate and compare the independent polygon oracle
for intersections, holes, shared edges, thin features and all dense captures.
Only after correctness/work proof, replay native GPU with construction/reduction
costs included. No runtime admission; complete-App obligations remain unchanged.
The fixed slice remains Preset coverage fixtures/tests, BIM coverage E2E and this
plan, under the existing depth step. This replaces the insufficient owner-order
proposal; do not repeat the retired global boundary-event algorithm unchanged.

The boundary-local CPU envelope matches independent color in all eight dense
captures and all synthetic intersections/thin cases. Three bridge sources exceed
the unchanged 64-interval workspace (65-73 intervals). Split each boundary's
parameter domain into two exact halves before envelope construction; preserve
its original endpoints and plane ownership. This is bounded parallel work
decomposition, not geometry subdivision or sample filtering. Prove color
invariance against the unsplit result and count total interval work. Native
replay must construct boundary jobs, resolve both halves and reduce on GPU within
the measured timer; CPU-prepared jobs cannot establish runtime performance.

Native envelope replay costs about 11.3 ms including source ordering, boundary
construction and reduction, but two bridge inputs overflow 64 intervals. CPU
replay of the exact packed inputs stays within 54-60, so this is not evidence
for simply increasing workspace or splitting again. Compensated depth evaluation
does not change the failure; remove that ineffective trial. Investigate shared
edge intersection ownership: reversing an edge recomputes subtraction/product
rounding and can produce different interval endpoints for one boundary. Use a
canonical endpoint order for orientation magnitude, then restore the signed
winding. The existing native overflow/color regression remains the test-first
gate; rerun footprint native cases because the predicate is shared by both
test candidates. No production owner changes are involved.

Canonical endpoint order repairs both native overflow cases; all 26 envelope and
81 footprint cases pass with unchanged workspace and source geometry. Worst
envelope color error is 4.31e-6. Per-stage timestamps show 0.066 ms source order,
0.655 ms boundary construction, 11.14 ms envelope resolution and 0.918 ms
reduction. This is still eight dense pixels, not complete-App admission.

The next bounded performance correction owns duplicate boundary work at job
construction. Adjacent triangles emit the identical original edge repeatedly,
then each resolver scans every other boundary independently for both sides and
both halves. Add a native job-uniqueness regression first. Canonical identical
endpoint pairs must produce one original edge job; all source triangles remain
visibility candidates. Keep the general collinear partial-overlap ownership path
for unequal endpoints and depth-intersection boundaries. Compact valid jobs into
the same bounded GPU list using stable keys independent of append order; remove
padded inactive slots from all subsequent scans and reduction. Compare exact
colors, work, source-order invariance and construction-inclusive timestamps. The
mutation scope and unresolved full-scene/material/App obligations are unchanged.

Original-edge uniqueness and color gates pass after compaction. The initial job
assertion also counted depth-intersection duplicates, although this slice's
contract explicitly retains their general ownership resolution; narrow that
assertion to original-edge keys. Taipei's prior 442-622 duplicates are original
edges and now zero. Bridge retains 4-14 depth boundaries for the general path.
Total replay time remains about 13 ms: fewer jobs alone does not prove faster
resolution. Preserve that result and do not claim full-scene admission.

The unresolved repeated work is maintaining detailed nearest-depth intervals
after the last remaining surface color is already known. For constant-color
integration, process the largest equal-color cohort last, retaining all other
cohorts' ordinary depth envelopes. Within that terminal cohort, an interval
already showing the same color needs no further depth subdivision; adjacent
same-color intervals may merge because no later different color can query their
retired depth. Earlier cohorts retain exact depth and IDs. Prove this with many
intersecting but identical-shade surfaces, tiny contrasting foregrounds, existing
independent dense colors and source-order permutations. Count intervals and GPU
source grouping/order work. This optimization applies only to proven identical
shader output, not merely equal material IDs or equal base colors with varying
lighting. PBR/material integration remains unadmitted. Runtime and final complete
App requirements are unchanged.

Terminal identical-output retirement passes all CPU and native colors; the 72
changing nearest surfaces now require one native interval instead of 36. Dense
workspace falls to 5-28 intervals and replay to 11.34 ms. This remains far from
full-scene proof. Unsplit CPU replay also passes the same 64-interval gate.
Next remove repeated ownership queries for each side/half: establish each
boundary's canonical parameter domains once, retain that result for both
left/right envelopes, and use one unsplit job where the current native workspace
proof passes. Add a native count gate before refactoring: an ordered boundary
pair may undergo canonical ownership comparison at most once. Report ownership
work separately from depth-envelope work and retain color/overflow/timing gates.
No geometry or color term is omitted, no workspace is enlarged, and no runtime
integration is admitted by this small replay.

Canonical domain retention passes the native one-comparison-per-ordered-pair
gate and unsplit workspace (maximum 49), but replay remains 11.21 ms. The next
first incorrect work owner is interval mutation: the resolver rebuilds and copies
its entire private envelope for every candidate, including candidates proved
fully hidden. Add a permanent hidden-layer regression comparing interval writes
with two and 72 wholly occluded surfaces on identical geometry. Then replace
whole-array reconstruction with an in-place disjoint interval pool. Only a
winning subinterval may replace/split a slot; adjacent intervals with identical
remaining semantics merge. A two-word visited bitset follows swapped pool slots,
so newly produced pieces are not processed again for the same source. Keep the
same 64-slot guard and exact color/source/order proofs, and time all stages.
This is an internal candidate work correction, not a new source cutoff or runtime
admission. The declared final App/material requirements remain open.

The sparse interval pool passes both native source orders and reduces the hidden
layer case from 56/896 writes to 26/26. Dense replay remains approximately 8.8 ms,
so it is not full-scene admission. The next bounded depth-owner slice examines
continuous internal edges. Exact opposite edges with identical endpoint depths
and output colors can have no color jump of their own. Source topology and all
triangles remain intact. Preserve original edges lacking this certificate,
nonmanifold edges, silhouettes, holes, different shades and coplanar ID ties.
Retain genuine inter-surface depth boundaries, including intersections coincident
with a source edge; otherwise cancellation would remove a real visibility jump.

First add CPU regressions for a subdivided continuous surface, depth/color seams,
nonmanifold sharing and a contrasting occluder crossing exactly on the shared
edge. Then retain original per-vertex projected depth in the existing GPU face
record and capture new evidence without rewriting the immutable earlier pixel
fixtures. Native projection metadata must agree with its independent CPU input;
do not infer continuity from approximate affine coefficients. Compare cancellation
with independent visibility, source permutations and work counts before timing
the same native dense inputs. The certificate is valid for this projection and
shader-output cohort only. The source mesh remains its canonical owner; no
runtime cache, App material substitution or integration is authorized by this
test-only slice. Scope: Preset coverage fixture/tests, BIM coverage E2E, this plan.
The Inspector depth route, exact geometry/coverage clauses and eventual complete
App quality/interaction/60-Hz gates are unchanged. Self-review specifically adds
edge-coincident intersections and coplanar ties to prevent a topology shortcut
from concealing an occlusion defect.

Continuity passes 39 CPU cases and 43 native cases in both source orders. The
new capture revealed a separate numeric distinction: rounded global affine
coefficients introduce artificial discontinuities of about 1e-5 color. The new
source oracle reconstructs depth from retained native projected vertices;
immutable earlier affine fixtures keep their original semantics and gates.
Native Taipei boundary counts fall to 60-126; bridge still needs 437-512. Combined
old/new replay costs 7.9-9.3 ms, not App admission. Full discovery remains red
(bridge 17.04 ms in one frame), so no runtime coverage integration is justified.

Next depth-step slice: add a hidden-intersection work regression, then reject a
boundary job only when one original triangle covers its entire parameter domain
on both infinitesimal sides and is provably closer than every incident source
at both endpoints. Keep uncertain cases, partial covers, coplanar ties and genuine
visible crossings. Count certificate work and include it in construction timing.
This is an exact occlusion proof before expensive envelope work, not a source
removal, geometry change or depth bias. Use conservative floating-point error
bounds for native certification. Retain all prior color/source-order and thin
coverage tests. The fixture/unit/E2E mutation boundary, depth owner and final
complete-App obligations remain unchanged; no new runtime integration is admitted.

Boundary occlusion certification passes all 40 CPU and 44 native cases in both
orders. Hidden intersections fall from 167 jobs to the four pixel edges; bridge
vertex captures fall to 148-203 jobs. Construction now costs 1.4-2.4 ms and total
combined replay remains 8.0-9.2 ms. The first remaining repeated-work boundary is
whole source fragments: many original faces are completely hidden inside the
pixel, yet every boundary still examines them. Before per-boundary work, establish
one conservative admission mask per pixel. Clip each source to that pixel and
reject it only if one original triangle covers every clipped vertex and is closer
throughout (or wins exact coplanar depth by stable source ID). This is stronger
than the earlier full-cell cover proof, which incorrectly required the occluder
to cover the whole pixel instead of the candidate footprint. Keep all partial,
ambiguous and positive sliver cases. The source records and IDs remain unchanged;
only the invocation-owned visibility candidate list is compacted. Prove unchanged
visible color, tiny contrasts and source order, and count admission plus downstream
work. Native admission must be inside the measured GPU passes. Reuse the existing
depth fixture/test scope; no material/backend/runtime or final-App admission.

Per-source pixel admission passes 41 CPU cases and 47 native cases, including
positive uncovered slivers down to 2^-30. Its 0.3-0.5 ms prepass retains 434-505
of the 583-613 bridge faces, so it does not remove the main dense-surface cost.
Combined replay remains about 7.6-10.9 ms. Fix the replay depth origin to the
lowest stable source ID: reversing input order previously changed the rounded
packed coordinates, confounding an order-only comparison. This is a harness
correction; original captures and source geometry are unchanged. Include source
admission comparisons in the reported total work.

Revisited <a href="https://research.nvidia.com/sites/default/files/pubs/2018-08_Correlation-Aware-Semi-Analytic-Visibility/CorrelationAwareVisibility_AuthorsVersion.pdf" target="_blank" rel="noopener noreferrer">Crassin et al.'s correlation-aware visibility study</a>.
Its scalar coverage plus sampled spatial distribution reduces resolve storage,
but uniform-distribution assumptions leave visibility leakage unresolved. This
does not justify replacing the current exact occlusion gates with approximate
blending or claiming a deployable performance result.

Next bounded query-owner diagnosis: prove whether closed convex source meshes
can certify their back-facing surfaces as occluded before raster candidate
collection. Certify topology and supporting planes generically from unchanged
source vertices; never classify by object names or primitive labels. Unknown,
open, nonconvex, inconsistently wound or numerically uncertain meshes retain all
faces. Disable the certificate whenever the near plane intersects the source
bounds, preserving interior/cut views. Preserve every projected face record for
the independent visibility oracle; only the raster discovery list may exclude
certified hidden faces. Add closed/open/concave/reversed-winding/near-cut cases,
then measure the same full native scenes including admission and projection.
Prepare topology once per source geometry; camera-dependent near-plane admission
belongs once per mesh per view, not once per triangle. Scope remains test-only
Preset geometry/query fixtures, their unit tests, BIM query E2E and this plan.
This replaces further tuning of the insufficient one-triangle cover strategy.
All depth-route source, material, whole-App and no-Core/Render/2D restrictions
remain unchanged. Self-review requires a genuinely independent all-face oracle
and conservative clipping admission before any face may leave the query list.

The convex certificate passes six topology tests and reduces complete query cost
to about 9.5 ms (Taipei) and 12.6-13.7 ms (bridge), including per-mesh admission.
It is not yet admitted: the independent small-source gate reports false slivers
and a degenerate projected face. Reconstruct the source oracle from captured
vertex depths instead of rounded global plane coefficients; that removes the
cube's false back-face contribution without changing source geometry or gates.
A new native predicate regression further isolates a genuine shader arithmetic
failure: the collinear points (34.84264373779297,34.84264373779297),
(382.96063232421875,382.96063232421875), (16,16) produce determinant -0.000203268.
The one-ULP neighbors and reversed edge are retained in the same formal test.
Thus a projection handoff or larger geometry tolerance is not the repair.
Correct the adaptive orientation's product residual first, using explicit fused
multiply-add residuals instead of the contraction-sensitive split-product
expression. Verify the captured predicate, both native envelope orders, footprint
cases and source query. If residual arithmetic is still unreliable, replan this
predicate owner before any further culling or runtime integration. Keep all
canonical/source/color and complete-App requirements unchanged.

The explicit-FMA experiment still loses the adjacent negative representable
triangle. Replan the predicate owner: WGSL permits reassociation and contraction,
so error-free floating residual transforms are not a portable exact predicate.
Use a bounded integer fallback on uncertain determinants. Decode the six original
Float32 coordinate products into exact signed dyadic integers, accumulate their
positive/negative parts and round their exact difference back to Float32. The
fast determinant remains only outside its conservative arithmetic bound. Preserve
all finite source coordinates and signs, and validate translated, scaled and
permuted input with an independent CPU integer oracle before downstream replay.
This is the same test-fixture depth-owner slice, not runtime admission or a larger
geometry tolerance. Full App/material/performance obligations remain unchanged.

Integer predicate replay passes 553 finite, translated, scaled and permuted cases.
All six convex/open/concave/cut query cases now pass. Dense envelope correctness
also passes, but its total native cost rises to 32-37 ms; this candidate remains
unadmitted. General query still reports tiny missing areas and one 8.87e-5 pixel
area. Retain seven immutable projected source captures, then diagnose those
claims with exact rational source-plane clipping. The existing double reference
uses area cutoffs and rounded plane differences; add a positive tiny-area oracle
regression before revising reference arithmetic. Exact zero proofs may distinguish
reference roundoff from genuine source loss; no epsilon may waive a positive
visible source. This is reference validation in the same test-only depth slice.
Keep the original native missing-source gate and downstream runtime requirements.

Exact rational clipping proves all seven captured missing-source claims have zero
visible area, including the 8.87e-5 double result. The revised query oracle checks
every absent source in each pixel, including areas below the former reference
cutoff, and all nine native query tests pass. Next reduce the robust predicate's
workspace only when its decoded exponent span proves a smaller exact accumulator
is sufficient. Retain the full finite-Float32 path, the independent 553-case
bit-level oracle and dense color/workspace gates. Do not substitute approximate
collinearity or loosen performance admission. This is a predicate implementation
optimization inside the existing test-only depth owner; no runtime admission.

The smaller-workspace path did not reduce measured resolve cost. A certified
subtraction/two-product specialization then exceeded the native 120-second shader
compilation gate, so both optimizations are removed. Re-audit the canonical
caller: clipping and ownership often require only the orientation sign, but were
requesting its accurately rounded magnitude. Separate the sign filter from the
intersection magnitude and evaluate the latter only for a true crossing. Exact
collinearity retains the integer fallback. Add sign results to the independent
finite-input oracle, preserve every dense reference and time all GPU stages.
No approximation threshold, source cutoff or runtime integration is introduced.

Sign-only filtering preserves the expanded oracle and dense color gates while
reducing the replay to about 23 ms. Next first repeated-work owner: left/right
boundary resolution recomputes the same triangle interval. Add a counter gate
requiring at most one source-span evaluation per admitted source and boundary.
Prepare both side-admission bits with the interval once in workgroup-owned
storage, then consume it for both envelopes. Keep the 64-slot envelope limit,
finite source guards and original geometry. The shared result lifetime is one
boundary invocation, so source/view changes cannot reuse stale intervals.
Use four boundaries per workgroup within the existing 32-KiB storage admission;
measure the changed dispatch and all stages. No global per-boundary/source buffer,
extra runtime cache or product integration is authorized by this slice.

Shared source spans pass the once-per-boundary/source work gate and both color
orders, reducing total replay to 18-19 ms. Profiling still identifies resolve as
13-15 ms. The dispatch uses maximum boundary capacity for every sample, creating
mostly empty workgroups that nevertheless initialize shared storage. Add a
permanent actual-dispatch count gate, then compact boundary workgroups on the
GPU after construction and dispatch indirectly from that generated schedule.
Every actual boundary retains its source index and exactly one workgroup slot;
capacity overflow stays explicit. Include scheduling in timestamps and prove
dispatched groups equal the sum of per-sample actual boundary groups. This
schedule is invocation-owned test data, with no cross-frame cache or App path.

Indirect scheduling passes both native orders: 1,314 groups replace 57,669 and
total dense replay is 11.1-11.6 ms. This still is not complete-scene admission.
The full query retains 2.01M references/35.2M candidate pairs for Taipei and
3.33M references/105.5M pairs for the bridge. Discovery alone costs about 9/14 ms.
Do not extrapolate the small replay to full material presentation.

Next query-owner slice targets a specific conservative-depth limitation: a
covering sloped triangle currently publishes only its farthest pixel depth.
A fully hidden parallel face can cross that scalar range and survive even though
its depth is farther at every common coordinate. Add a native layered tilted
plane regression first. Retain the covering face identity with the existing
depth certificate, then compare the two depth planes over the pixel with
conservative arithmetic bounds. Unknown or ambiguous differences remain. This
is exact visibility pruning, not geometry omission; prove zero source loss with
the exact reference, near/precision/grazing cases and actual complete-scene
timings before any runtime decision. Keep the same test-only Preset query, BIM
E2E and plan scope. Core/shared Render/2D remain untouched.

Covering-plane comparison passes all ten native query cases, including exact
source visibility and tilted hidden layers. Complete reference counts improve
only slightly (Taipei 1.94M; bridge 3.30M), with discovery still 10-13 ms. It is
not an admitted full pipeline. Dense ownership evidence identifies hundreds of
triangles from one planar cap or annular rim in a single pixel. Recomputing their
internal topology per pixel is the next incorrect computation boundary.

Next bounded source-preparation slice: derive connected coplanar patches and
their oriented boundary edges once from unchanged canonical source coordinates
and indices. Use exact dyadic plane keys, not an angle or distance tolerance.
Retain original triangle/vertex identities, holes, disconnected components,
nonmanifold seams, creases and shading attributes. These patches describe depth
geometry only; they do not authorize equal-material or constant-shading output.
A patch projection will require a conservative residual bound for transformed
vertex depths and consistent near clipping before it may certify coverage.
First prove source topology, positive tiny creases and source immutability in
permanent tests, then retain it with prepared geometry and measure complete
source counts. Do not discard visible source triangles or integrate a runtime
from the preparation result alone. Scope remains Preset test geometry/query
fixtures, their unit tests, BIM E2E and this plan; all complete-App gates remain.

The source topology oracle passes planar fans, annular holes, disconnected
patches, nonmanifold seams, reversed faces and positive creases down to 2^-70.
A subsequent producer-work regression fails because shared geometry was prepared
again for each pose. Retain topology by immutable positions/indices identity
within prepared source lifetime, count actual preparation calls/face predicates,
and invalidate replacement arrays. Camera projection consumes the retained result
without topology work. Complete scene census reports patches/edges and preparation
cost; it does not imply a new visibility or shading certificate.

Integration checkpoint after the user's token-conservation request: stop adding
alternative candidates. The proven triangle-depth runtime correction is already
used by the local App; its six complete landmark identity/edit/Undo/navigation
tests passed at 60 Hz. The analytic coverage candidate remains test-only. Its
WGSL storage pipeline does not connect directly to the current WebGL Three
driver, and its constant-output fixture does not implement MeshPhysicalMaterial.
Earlier integration authorization does not make those missing owners refinements.
No renderer replacement, material substitution or lower acceptance threshold has
been applied. A delivery-scope question is pending because shipping only the
validated depth correction would change the original all-outcomes-before-push
instruction. Preserve all research evidence; do not push or mark the goal complete
from partial admission. Current source-topology proofs pass 25 focused tests;
shared geometry prepares once per immutable positions/indices pair and camera
projection performs no additional topology work.

Bounded integration execution card: the depth owner first tests the existing
ThreeEngine with the current WebGL driver and the candidate's required WebGPU
driver, using its public platform injection and unchanged object/flush/query
flow. Record actual physical material output, canonical picking, execution of
the bounded-depth shader and environment reflection. This is a permanent native
handoff regression in Preset fixtures and BIM E2E, not a backend replacement.
Do not expand the analytic candidate until the current provider handoff has a
supported material/depth route. Preserve native failure evidence, source identity,
all complete-App gates, and the original no-push-until-complete instruction.

Native driver handoff evidence: both drivers retain the source pick and produce
the same 6,084-pixel physical-material silhouette. The current WebGL route passes;
the WebGPU substitution changes the requested white background to [227,227,227]
and rejects environment reflection with the existing provider. It also does not
invoke the GLSL depth hook. Hook counts are diagnostic, not a correctness oracle:
an alternative backend may implement equivalent depth without that callback, so
its final admission needs the original exposed-surface source oracle. The formal
handoff gate checks the observable background and reflection differences instead.
No runtime driver or material has been replaced. This preflight does not prove
thin coverage, arbitrary material parity, full-scene shading cost or App 60 FPS.

Full-source census now runs both unchanged landmarks: Taipei has 284,568 triangles,
98,473 planar patches and a maximum 322-face patch; the bridge has 446,560
triangles, 258,754 patches and a maximum 1,068-face patch. Native discovery still
costs 10-16 ms before color resolution. This does not admit the coverage pipeline.
Before using source patch boundaries for GPU coverage, correct a concrete topology
failure: coincident, opposite-facing triangles currently join and cancel every
boundary edge. Add a failing permanent case, then preserve oriented plane identity
when joining adjacent faces. Keep ordinary same-facing fans, holes, creases and
source bytes unchanged. This bounded depth-owner slice changes only planar source
preparation fixtures, their existing tests and this plan; it does not change
runtime, canonical geometry, query admission or any visual threshold.

The source-boundary handoff next retains a three-bit boundary mask per original
triangle in the same topology lifetime. Upload it with immutable source data;
GPU projection remaps bits when normalizing projected winding. Near/far-clipped
triangles retain all generated boundaries until their clipping provenance is
available. Expose these values through the existing native diagnostic readback
before using them to omit any pixel-local boundary work. First fail and pass fan,
annular-hole and opposed-face masks plus native front/back/cut-view round trips.
This is metadata only: query candidate counts, source visibility and color output
must not change. Scope stays within existing Preset fixtures, BIM source-query
regressions and this plan. No runtime or shader coverage admission follows from
the handoff alone.

Boundary handoff passes 26 focused unit cases and all 11 native query cases;
complete-scene references remain exactly 1,944,653 and 3,301,277, with zero
overflow and no camera-only source uploads. Retain eight new immutable source
captures carrying the verified masks, without changing earlier captures.

Next depth-owner slice is a conservative, constant-output optimization in the
existing envelope fixture. When every admitted source has exactly the same
output color, a certified interior edge of a connected planar source cannot
introduce a color discontinuity. Omit its repeated pixel-local edge matching;
the original outer/hole edges and all source triangles remain. Mixed outputs
keep the existing visibility calculation. This is not a same-base-color PBR
certificate. Add actual edge-comparison counters and compare the same native
captures with and without the source masks, retaining the independent pixel
color oracle, input-order replay, overflow and timing gates. First demonstrate
the unchanged implementation repeats interior-edge matching. Do not alter query
admission, materials, geometry, runtime or final full-App requirements.

The uniform-output path preserves all eight native source captures and both
input orders, reducing actual matching comparisons from about 5.96M to 4.94M.
Measured total GPU cost does not improve consistently (5.2-5.6 ms baseline versus
5.7-7.6 ms candidate); do not claim a frame-rate improvement. The remaining dense
cases have mixed output. Extend the source-edge certificate only when every
different-output plane is provably noncoincident with that entire edge. Such
visibility boundaries are already represented by their original edges or depth
intersections. Uncertain/coincident planes retain existing matching. Add native
separated/crossing/coincident foreground and annular-hole source cases first;
count the new certification comparisons as work, and retain all pixel oracles.
This remains the same test-only boundary owner and is not a PBR equivalence claim.

The mixed certificate preserves all 13 source cases and both input orders,
reducing matching plus certification by about 40 percent without a consistent
GPU-time reduction. The existing 47-case replay and 75 focused units also pass.
The next bounded depth-owner correction removes the quadratic empty dispatch:
build original edges separately, reuse color counting to group admitted sources,
and schedule only distinct-output source pairs on the GPU. Every such pair must
execute exactly once; uniform outputs schedule zero pair groups. Keep all source
faces, clipping, depth/visibility predicates, overflow checks and pixel oracles.
Before implementation, add a failing actual-dispatch gate and independent pair
counts from admitted source readback. Measure preparation and pair scheduling
inside native timestamps. Scope is the existing envelope shader/probe, their
two native E2E consumers and this plan. This changes no production renderer,
material or App admission; complete-App quality and 60 FPS remain required.

Pair scheduling result: the permanent gate first failed at 50,180 dispatched
groups versus 1,435 required. All four native replays now pass with exact
admitted-pair visit counts, zero uniform-output pair groups, both input orders,
zero overflow and unchanged independent pixel references. The 13-case replay
executes 91,315 pairs in 1,435 groups; the original 47-case replay executes
308,751 pairs in 4,842 groups. Maximum color error remains below 0.000004.
However total GPU time is 6.4-7.5 ms and 13.2-13.5 ms respectively, no reliable
improvement over the earlier implementation. This is rejected as a performance
admission, despite reduced dispatch. Evidence is in task34-pair-schedule-red and
task34-pair-schedule-green. Do not spend another iteration on empty-work counters
alone or extrapolate these replays to full-scene performance. The current
analytic path still lacks a complete material/presentation route and sufficient
whole-frame cost. No additional runtime change or push follows from this result.

Task iteration after the failed dispatch-speed admission: driver inspection
confirms the existing WebGL material hooks and color-output ownership still do
not admit a WebGPU replacement. Do not change that production path merely to
host an unadmitted resolver. The next bounded correction targets canonical
boundary ownership rather than dispatch counts. Prepared constant-output sources
already certify coplanar internal edges. Those edges must neither emit output
boundaries nor claim ownership when an unrelated foreground edge coincides.
The current matcher nevertheless includes them, then compensates with repeated
pixel-local certificates. First require zero internal-edge matching/certification
even for coincident foreground/depth cuts, keeping the independent image oracle,
holes, both input orders and all previous captures. Exclude certified internal
edges at both sides of matching; preserve the actual foreground/intersection
boundaries. The certificate applies only to the already-admitted constant-output
source path, not PBR base-color equivalence. Scope remains the envelope fixture,
its two E2E consumers and this plan; no production admission follows from it.

Canonical boundary ownership passes the same four native replays, including
coincident cuts and holes. Prepared-source matching drops from about 5.96M to
1.27M with zero internal matching/certification and unchanged pixel references.
Timings remain inconsistent across separate runs. Inspection finds a verification
defect: the probe warms only one frame and reports only the following frame.
Before any further performance decision, strengthen this existing formal probe
to report 16 consecutive GPU frame samples after eight warm frames, retaining
all stages inside timestamps and keeping readback outside them. Require the
actual sample count, finite timings and p95 within the existing 60-Hz replay
budget. Preserve median stage costs for diagnosis and the last-frame pixel
oracle. This is a bounded correction to the current probe and its two E2E
consumers; it is neither a full-App FPS claim nor a runtime integration gate.

The 16-frame replay is stable: source-boundary baseline/candidate medians are
both approximately 6.4 ms; the 47-case replay is 13.6 ms with p95 below 14.1 ms.
Reduced comparisons have not delivered a material throughput gain. Apply the
same verification correction to the existing complete-landmark query gate before
allocating more implementation effort to resolution. Its bounded probe accepts
16 measured frames after eight warm frames, retains the current two source views,
and reads geometry/count evidence only from the last sample. Include counter
clears between the existing first/last stage timestamps; admission does not read
those counters and may precede their clear. Keep every source-upload, missing-face,
overflow and immutable-source assertion. Scope adds only the existing query probe
and query E2E. These are GPU stage costs at full source/resolution, not presented
App FPS or successful material integration.

Continuous complete-source evidence now rejects the bridge query's p95 gate:
17.17 ms in the first view (median 13.04 ms), before color resolution. Taipei
medians are 9.37 ms with p95 11.21-11.47 ms. All source/overflow checks remain
unchanged. The next bounded owner fix addresses repeated admission: count and
scatter both recompute the identical face/pixel visibility predicate. Instrument
that producer in the small native source gate first and require scatter to make
zero producer calls. Retain each decision in a transient GPU bitset addressed by
face ID and a conservative screen rectangle. Prefix rectangle word counts once
per frame, fail explicitly on total workspace overflow, and reuse the bitset in
scatter. Preserve original source IDs, conservative admission, current pixel
prefix output and all completeness oracles. Camera changes clear/rebuild this
frame-owned result; no source reupload or cross-frame history is introduced.
Include preparation and clear cost in complete-scene 16-frame timestamps. Scope
is existing Preset storage-query fixtures and their E2E/plan only; no new backend,
App runtime, Core, shared Render or 2D mutation. Do not integrate if the full
source cost/visibility gate fails, and do not infer App 60 FPS from this stage.

The retained-admission experiment preserves all source identities and clipping,
but fails performance: bridge p95 reaches 20-22 ms. Interleaving bitset words does
not recover the cost, so stop layout-only tuning. Re-audit the full consumer:
scatter still rerasterizes every conservative hull even though admission is now
available. Add a failing actual raster-draw gate (three draws versus two), then
consume the retained bits directly in a compute scatter. Resolve each nonzero
word to its source rectangle through existing GPU prefix offsets, enumerate its
admitted pixels and populate the unchanged per-pixel lists. This removes the
second geometry rasterization rather than merely caching its arithmetic. Keep
the 32-MiB explicit workspace guard, source IDs, clipped geometry and full native
gates; measure all preparation, clearing and scatter work. Same query-owner scope
only. Reject this route if complete-scene cost still does not improve; no more
bitmap-layout variants are authorized by this revised slice.

The complete native query gate now passes all 12 cases. Both 16-frame views retain
exactly 1,944,653 / 3,301,277 references, two raster draws, zero overflow and zero
camera-only source uploads. Taipei medians are 5.11-5.18 ms and bridge medians
7.08-7.14 ms; p95 stays below 9.38 ms. This is query-stage improvement only.

Next depth-owner execution card: resume the existing renderer handoff prerequisite
before further resolver work. The current native regression again fails WebGPU
background output (227 instead of 255) and requested environment reflection.
The WebGL provider applies tone mapping to materials; the substituted driver
applies it to the entire frame, including the background and subsequent overlay
pass. Environment creation also hardcodes the WebGL PMREM implementation.
Keep WebGL as the production default. Allow the existing Preset platform injection
to supply its environment resource factory, retaining the current shared lifetime
and disposal owner. In the native handoff fixture, use the installed driver's
material-node extension and PMREM implementation to preserve material tone mapping
and environment radiance. No source material replacement by flat colors, Core,
shared Render, 2D, App runtime or default backend change.

Formal gates cover environment factory call/reuse/release, multiple exact canvas
background colors, unchanged source picking, visible physical-material reflection
and camera/overlay frame stability on both native drivers. The existing shader
hook is not a WebGPU depth proof: source-space depth and full-App integration
remain separate required gates. Scope is Preset spatial environment/platform
owners, their direct unit tests, renderer-handoff fixture/E2E and current plan/flow.
Self-review: a backend-specific factory is a platform responsibility; the
ReflectionEnvironment retains creation count, assignment and retirement. No
backend inference or fallback is introduced. This repairs the proven handoff
without claiming that the analytic resolver or App has been admitted.

The handoff slice passes 41 focused unit cases and four native individual/batched
material cases. Three exact background colors remain stable through repeated
world/overlay draws; environment reflection visibly changes 4,624 inspected
pixels and restoring the original material restores the exact image. Production
WebGL remains unchanged. The scoped Preset build and naming gate pass.

Next depth-owner evidence slice uses the same injected provider with both complete
landmark descriptors, full backing resolution and real camera poses. Measure one
GPU interval around the entire provider flush (world, clear and overlay), not
Three's last-pass timestamp. Retain source geometry and batch matrix versions
across camera motion; test source picking and one changed-field placement/replay.
Reuse the exact exposed podium quad and interior-pixel oracle from the existing
underside regression for 16 rotated complete-scene views. Add no speculative
WebGPU depth hook: only a reproduced depth failure permits its repair. Scope is
the existing handoff fixture/E2E and plan. These are full-source provider gates,
not full-App FPS, analytic coverage or final integration acceptance. The original
App and all source geometry remain intact.

Full-source provider results retain source picking and exact changed-field replay:
zero camera attribute updates, one matrix write per edit/replay, and zero underside
speckles across all 16 complete Taipei views. The GPU interval gate rejects the
bridge (18.68-22.74 ms p95, approximately 10.5-11.9 ms median). Actual counters
exclude material conversion or pipeline creation: both are zero on every measured
camera frame, while 1,720 backend draws are submitted each time. Empty timestamp
passes had first returned zero; permanent marker-count and positive-time gates
now reject that invalid measurement. All markers execute real one-invocation work.

Bounded depth-owner replan: test retained draw commands at the existing mesh-batch
owner. An optional platform factory supplies one backend batch host per opaque
instance batch. The default still attaches directly to the WebGL scene. A native
WebGPU BundleGroup can retain each batch's command, with whole-batch frustum
culling disabled so camera changes cannot omit newly visible members. Geometry
and per-ID bounds remain unchanged. Only that batch's actual slot/material/count
change invalidates its host; other hosts and camera-only frames keep their commands.
Use per-batch invalidation rather than rebuilding a scene-wide bundle for one edit.
First prove a failing factory/invalidation unit contract; then compare native
material/edit/replay results, actual draw calls and the same complete-source timing
and underside gates. Never change Three internals, source shape, Core, shared Render
or 2D. Scope adds only the necessary Preset batch/platform owner, its direct tests
and documentation to this handoff slice. Reject admission if real pixel replay,
source identities or bounded timing fails; no default backend change follows.

Retained commands reduce steady native backend draw submission from 1,720 to four
output-pass calls; editing/replaying one member submits five calls. The complete
bridge interval improves to 6.42 ms median / 7.93 ms p95, with unchanged source
IDs and exact placement replay. However the new whole-image equivalence gate
fails: Taipei has 220 changed pixels (maximum channel difference 41). Keep the
strict gate. Installed renderer source shows that ordinary opaque items are
sorted by projected geometry-center depth and object identity, whereas bundle
items execute in scene traversal order. Preserve that existing ordering in the
candidate driver before reusing per-batch commands. This is a backend ordering
handoff, not a new priority or a fixture-specific geometry/depth exception.
Retain ordered host records and scene slot membership; rebuild membership only
on structural changes and update depth keys for camera changes. Recheck exact
full-source images, source identities, edit/replay and the unchanged cost gate.
No default renderer switch or analytic integration is admitted by these results.

Restoring ordinary opaque ordering gives exact pixel equality for both complete
landmarks and all underside views. Their retained-provider p95 intervals are
6.68 / 10.49 / 6.49 ms. Camera frames submit only four output-pass draws; a
changed member submits one additional batch command. This remains provider-only
evidence, not analytic coverage or the complete-App goal.

The next handoff regression traces actual GPU writes, beyond setMatrixAt calls.
It fails for 128 instances: camera motion uploads 131,072 matrix bytes over
16 frames; one member edit and replay each upload 8,192 bytes. Installed Three
uses a uniform-buffer instance binding for this size, which does not inherit
InstancedBufferAttribute change ranges. In the candidate backend batch host,
create its supported StorageInstancedBufferAttribute when a batch mesh attaches,
retaining the same array and logical slot. The first full upload consumes its
initial dirty ranges; later uploads consume only existing changed ranges. Keep
this backend preparation outside App, Core, shared Render and 2D. Require zero
camera matrix bytes and exactly one 64-byte edit/replay range, plus unchanged
full-source pixel, identity and timing gates. No driver internals or prototype
flags may be changed to impersonate a storage attribute.


### Task 34 - current handoff and full-resolution coverage evidence

The native handoff passes eight cases and 97 direct Preset consumer regressions.
Its retained-command comparison uses identical storage-backed matrix bindings on
both sides. Comparing uniform versus storage bindings had changed two bridge
pixels (maximum channel difference four), independently of command retention.
The controlled comparison is pixel-identical. Camera matrix writes are zero;
each edit/replay writes exactly 64 bytes. Taipei / bridge / underside provider
p95 is 5.70 / 7.21 / 7.93 ms. Preset build, focused lint and naming checks pass.
This remains provider evidence, not analytic-coverage admission.

The next depth-owner slice adds a test-only simple coverage consumer to the
existing storage-query fixtures/E2E. It integrates a single clipped face, or sums
faces of one source only with the existing near-plane-safe convex certificate.
Constant-color output is also exact when every retained face has identical color
and one face contains all four pixel corners, checked with robust orientation.
Other pixels remain explicitly unresolved. Shared color alone, rounded area and
unproven overlapping area sums are never sufficient. This cannot substitute
constant colors for physical-material shading. Scope excludes backend integration,
App runtime, Core, shared Render and 2D.

Missing simple output and missing uniform-overlap classification each failed
formal native regressions before implementation. Independent polygon visibility
checks every resolved small-case pixel, including open, reversed, concave,
near-clipped, overlapping and differently colored sources. The initial complete
bridge gate failed at 16.84 ms p95: diagnostic per-pixel global atomics themselves
caused contention. One local histogram per workgroup preserves all counts and
reduces that stage from 6.82 ms to about 1.84 ms with uniform classification.
No source, coverage threshold or quality assertion was weakened.

All 18 current native storage-query cases pass. At 1824 by 1750, the simple
consumer resolves 64,607 nonempty Taipei pixels and 26,605 bridge pixels; 182,031
and 99,709 respectively still require general overlapping-surface resolution.
No invalid result or source loss occurs. Full query plus simple-stage p95 is at
most 7.60 / 11.80 ms; these values do not include the missing general resolution,
physical shading or App presentation. Do not allocate dense replay workspaces
across the whole image or mistake these partial results for completed rendering.

The production-default complete App separately passes all eight current checks:
source identity, sparse edit uploads, Undo, navigation, dragging and planar-depth
stability. Both landmarks retain the 60-Hz cadence contract on native Apple M3 Max
rendering. Each of the isolated and complete-Taipei exposed-face sequences has
zero interior speckles across 16 views. This verifies the integrated depth fix,
not the unresolved thin-line coverage goal. Artifacts are in the existing project
test-results directories: task34-handoff-storage-parity, task34-handoff-consumers,
task34-query-final and task34-app-final. No commit, push or merge closes Task 34;
general thin-feature overlap, full shaded presentation and joint App quality/FPS
remain required before push.


### Task 35 - Admit the native driver through the existing 3D flow

User direction pauses raster-quality research. Complete the previously validated
WebGPU driver handoff using the existing Preset deferred initialization, shared
Render command flow, per-member detail changes and batch owner. App selects the
backend through official 3D composition; it must not import Three or own a driver.
Backend selection is startup configuration, never persisted document data. Keep
the WebGL default for other Preset consumers. No Core, shared Render, 2D, source
geometry, analytic coverage, dependencies, releases or merges are in scope.

Extract the candidate's material/environment, storage-matrix and retained-command
behavior into responsibility-sized Preset modules; tests consume those modules.
Do not copy the experimental resolver or add a continuous render loop. Preserve
existing material, input, picking, file, history and teardown semantics. Required
checks: presentation admission, deferred lifecycle, existing native handoff,
and two complete-App source identity/edit/Undo/navigation cases with idle work
counts and actual sparse matrix writes. Functional tests use observable state;
60-Hz performance retains its controlled workload and outer job guard. Generated
evidence belongs under main tmp/bim-render-integration. Directly affected existing
GL-specific tests must observe the selected backend without weakening assertions.
Inspector owners remain commands -> state -> projection -> render -> Preset engine;
only backend preparation at the last owner and App composition change. Review:
the existing deferred loader already awaits asynchronous SDK startup and owns
retirement; no new App queue, render scheduler or source-of-truth is needed.

Task 35 build admission also includes type-only corrections to the existing
research E2E callbacks and discriminated results in source-boundaries,
storage-envelope, storage-query and raster-provider. The App TypeScript build
includes these retained formal files. Their algorithms, workloads and assertions
remain unchanged; no raster-quality experiment is resumed.

### Task 35 - integrated backend evidence and remaining limit

BIM now uses the production native platform through `applyPreset`; the candidate
fixture imports the same implementation. Core, shared Render and 2D have no diff.
Backend admission and native retirement regressions failed before their owner
changes. The retained loader disposes prepared native resources even when startup
is cancelled before engine initialization, without another public lifecycle API.

Focused results at `tmp/bim-render-integration` in the main repository:

- 75 unique Preset cases pass across admission, deferred lifecycle, native
  retirement and existing spatial engine behavior (`unit.log`,
  `lifecycle-green.log`). Preset build, BIM build/types, focused lint and the
  19-case naming gate pass. BIM build retains its existing large-chunk warning.
- `final-native.log`: all 13 cases pass, including both complete-App identity,
  selection, exact 64-byte single-slot editing, Undo/Redo, removal/replay and
  reopening; three initial native idle/startup checks; and eight driver handoff
  cases. Full-source comparison preserves material, background, reflection and
  retained-command output. App screenshots were inspected after reopen at the
  `.env` URL `http://127.0.0.1:5186` with both complete models and cleared selection.
  This review checks integration output only, not fine-line quality completion.
- `work-final.log`: 13 of 14 affected-consumer cases pass. Both complete models
  present 120 compositor frames in approximately 2000 ms during orbit, pan and
  zoom at 1824 by 1750 backing pixels. Single/two-member drag cadence, creation
  work counts, 10000-member persistence and actual draw counts pass. Idle draws,
  submissions, uploads, member reads and geometry builds are all zero. A native
  encoder test proves draw counters include each replayed bundle command rather
  than substituting queue submissions for draws.
- One existing 211-member drag timing gate remains failed: initial native p95
  35.1 ms exceeds the unchanged 35 ms limit. A controlled same-App comparison
  changes only the official backend startup selection, then restores WebGPU.
  WebGL p95 is 41.4 ms; WebGPU p95 is 37.4 ms. Both retain exactly 5064 affected
  reads, zero geometry builds/publications, no in-drag save and one completed
  save. See `group-drag-comparison.json` and the two group-drag directories.
  This is not evidence of a native-backend regression, but it also does not
  establish 60-Hz large-selection dragging. Keep the failure visible.

The user's current direction pauses bug repair. The integration is implemented;
the overall renderer/performance/quality criteria remain open for large-selection
dragging and unresolved thin-feature quality. Do not report an all-pass App,
push a quality closeout, or merge. Navigation necessarily renders changed camera
views; zero idle work does not eliminate sampling artifacts during navigation.

### Task 36 - Framework-owned multi-member drag and 60-Hz delivery

The user authorizes repairing BIM drag session ownership, no-op updates and the
211-member full-App bottleneck. Keep native backend, visual fidelity, per-member
identity, selection, creation defaults, cancel rollback, one-action Undo/Redo and
autosave behavior. Mutations are limited to BIM Features, input transport,
commands, projections, their direct tests/consumers and this flow contract. No
Core, shared Render, 2D, dependency, schema/version, raster-quality or publication
changes. Any necessary additional owner requires evidence and discussion.

Use the existing Core SessionManager and registered session Feature, following
Design's canvas/layer session handoffs. Input captures pointer intent; session
start captures the immutable drag plane and initial positions, update submits
one changed-position batch, end commits, and cancellation rolls back. Framework
owns transaction/session ordering, interruption and teardown. Common APIs retain
canonical validation and immediate gesture-keyed replace-latest history. Async
start/update/end callers must await completion and preserve pointer cancellation
and the final sample without an App queue or a second model. Geometry creation
uses the same lifecycle and retains click defaults and fixed-anchor resizing.

Before production changes, establish formal regressions for active Framework
session ownership, identical-sample zero work, single computed projection per
property change, cancellation, final sample and one Undo/Redo. Profile the current
211-member gesture using existing BrowserDragPhase diagnostics and a separate CPU
profile. Measure command/owner projection, UI, rendering and presentation stages;
do not add a global diagnostics service. Snapshot work at completed autosave is
separate from in-drag work.

The existing Scene Tree event-batch subscriber already projects applied property
changes. Verify whether BIM's extra projection is redundant before removing it;
keep current outputs through edit/replay/load and inspect actual owner work
counts. Preserve immutable source geometry. Run the complete Taipei 101 scene
with 211 selected members, actual pointer transport and 120 distinct updates in
2000 ms, compositor completion, no in-drag saves, exact affected reads and no
geometry builds. Gate 60 Hz without weakening the workload or resolution; include
zoomed pointer alignment and cancelled/finished creation direct regressions.
Functional timeouts remain disabled with outer hang guards. Evidence belongs in
main tmp/bim-drag-session. No full suites, CI monitoring or merge.

Self-review: SessionManager is asynchronous, so API/UI callers must migrate as a
unit. Avoid holding manual transactions around its handlers. Do not infer the
211-member CPU bottleneck from sparse GPU uploads or from profiler-enabled FPS.
Keep stage timing and uninstrumented presentation gates separate. Replan inside
this scope if formal evidence invalidates the approach; do not patch geometry.


Task 36 current evidence and bounded iteration (2026-12-10):

- The registered `model-member-drag` Feature now delegates start/update/end,
  cancellation and rollback to Core SessionManager. Pointer transport enqueues
  the final sample before end without an App queue. Creation, document load,
  Undo/Redo and teardown await the same owner. Common movement commands reject
  unchanged positions before canonical mutation.
- The initial projection-removal experiment exposed stale computed reads:
  immediate PROPS delivery precedes the canonical Scene Tree applied subscriber.
  ModelProjection now consumes the admitted changed fields at that boundary,
  retaining unchanged geometry and avoiding a second canonical projection.
  The formal session test passes active ownership, repeated-sample zero writes,
  zero extra projection, move output, one Undo/Redo and cancelled movement.
- Eight projection unit cases and 21 related native-browser lifecycle/zoom cases
  pass. The latter cover click defaults, creation cancellation through Undo,
  Escape, blur, pointer capture, tool/dialog/load transitions, grabbed-pixel
  tracking and zoom factors 1, 0.1 and 0.001. Typecheck, focused lint, naming and
  the BIM production build pass. The build retains the existing large-chunk
  advisory. These results do not close the complete modeling flow.
- Full Taipei 101 contains 9,125 editable members, with 211 selected and a
  1,824 by 1,750 backing canvas. The current uninstrumented test delivers 120
  distinct pointer updates in 2,499.9 ms but completes only 60 Render frames.
  Input/compositor frequency is not distinct model-frame throughput; the 60-FPS
  gate remains failed. There are exactly 25,320 affected member reads, zero
  geometry preparations and zero in-drag document captures, with untouched rows
  and source geometry retained.
- Separate phase measurement reports 16.39 ms mean canonical write per update
  (including 1.35 ms App projection) and 8.77 ms Render flush per completed frame
  (including 6.82 ms backend rendering). CPU sampling identifies canonical
  snapshot cloning, admission/history and computed projection as substantial
  cost. Sampling and phase-instrumented runs are not FPS acceptance runs.
- The new cold-owner regression fails as intended: one position-only movement
  calls the geometry-containing component's `save` four times and `getValue`
  once. The current single property component combines position with geometry,
  deformation, rotation, fill and role. Narrow update payloads alone cannot
  eliminate this component-level work.

Evidence is retained under main `tmp/bim-drag-session/`: `current-gates/` and
`current-gates.log`, `owner-red-confirmed.log`, `stages-current/`,
`current-profile/`, `lifecycle-related.log`, `projection-unit.log`,
`types-current.log`, `lint-final.log`, `naming-after.log` and `build-current.log`.
The initial reproduction is in `session-red/`, `cadence-red/` and
`baseline-profile/`; the same source-space/work oracles remain permanent tests.

At the pre-approval audit, the runtime position-property split proposal was
withdrawn and schema changes had not started. The later explicit position-owner
approval below supersedes that restriction. The user requires the same session, canonical change projection,
Render Scene Tree and engine handoff as Design, with differences limited to
application schema, spatial engine behavior and required UI/input semantics.
Component snapshot counts describe upstream mutation/projection work; they do
not prove that Render receives a snapshot. Preserve that distinction in tests
and reports.

Bounded replan - canonical rendering handoff (2026-12-10):

1. Add permanent BIM browser regressions for standard projected member identity
   and for the existing spatial registration through the public Preset/Core
   composition. Observe canonical computed output, Render property arguments,
   retained mesh output and Undo. Do not call the spatial presentation helper
   directly in place of the actual canonical handoff.
2. Use the public Custom profile with the existing spatial engine and Basic
   Shapes default only in the isolated composition probe to acquire the same
   standard scene projection as Design. The 3D profile rejects that default.
   This is a public composition path, not a proposed BIM dependency on 2D shapes.
   Verify initial creation and a supported direct field before classifying an
   update failure.
3. If the standard spatial handoff works, replace the BIM main-model projection
   route with that supported route and rerun directly affected identity, edit,
   selection, lifecycle and 211-member delivery cases. UI projections remain
   separate readers of only the fields they need.
4. If the public handoff drops a spatial field, retain the failing regression
   and identify the first incorrect owner. Do not bypass it with another App
   renderer, full-element snapshot, schema workaround or private import. Any
   necessary change to an excluded owner requires user direction.

The mutation scope remains BIM tests, directly relevant App integration and this
plan/flow evidence. Core, shared Render, 2D, schema, dependencies and publication
remain excluded. Self-review: checking only the terminal mesh patch previously
missed the nonstandard App route. The new boundary oracles must precede another
production iteration; the 60-FPS gate remains failed and is not waived.

Canonical handoff findings (2026-12-10):

- The full-App test confirms that a BIM member exists in the canonical Scene
  Tree but `core.hasProjectedElement(id)` is false. The custom main-model layer
  bypasses the standard Render Scene Tree used by Design.
- The isolated public composition uses the unchanged BIM schema, a registered
  spatial strategy and the real native engine. A built-in rectangle position
  control and the BIM member's raw visibility change succeed. Updating the
  member position produces `[2, 3, 4]` in both the property and canonical computed
  output. Render receives exactly four arguments: member ID, `position`, the
  before tuple and the after tuple. There is no complete element argument.
- The retained mesh nevertheless remains at `[0, 0, 0]`, including after Redo.
  The first incorrect downstream step is SceneRenderLayer.updateElement: a
  direct update has no complete data argument, so it reaches the built-in
  property switch, which has no registered-strategy dispatcher for `position`.
  RenderStrategyCapabilities declares directPropertyKeys but no corresponding
  field update handler. A terminal RenderMesh patch test cannot detect this gap.
- The separate existing `registerSpatialMesh` probe exposes an earlier problem:
  the property changes, but canonical computed output remains stale. Its
  descriptor property also projects `visible`, which is a reserved raw Scene
  Tree key. This is separate from the member-schema handoff above; it does not
  justify altering BIM's position schema or bypassing canonical projection.

Permanent cases live in `e2e/standard-render.spec.ts` and its public-composition
fixture. Final failing evidence is in main
`tmp/bim-drag-session/standard-render-final-red/` and its adjacent log. Initial
fixture iterations are diagnostic setup evidence only, not proof of an engine
failure. No production files were changed for this audit.

Proposed next slice, requiring explicit direction because shared Render is
currently excluded: add a generic registered-strategy direct-field handoff to
the existing Render path; the spatial strategy translates only that changed
field into engine properties. Preserve the existing built-in 2D handlers and
Core. Make the canonical scene projection available to the 3D Preset through
supported composition, correct its raw/property ownership, then reconnect BIM
and remove its alternative main-render route. Initial creation/load may supply
initial complete data; ordinary position edits may not. Require these boundary
cases to pass before selection/history/lifecycle tests and the unchanged full-App
211-member 60-FPS gate.

Authorized implementation slice (2026-12-10): the user approves the necessary
shared Render direct-property handoff, 3D Preset integration and replacement of
BIM's alternative main-model rendering route. Core and existing 2D behavior
remain unchanged. Keep Task 36's remaining exclusions, accepted interactions and
60-FPS requirement. The registered strategy receives only the changed key and
before/after values; initialization alone receives complete element data. The
3D Preset exposes installation of the existing shared scene projection with
ordinary Core lifetime cleanup. BIM owns schema-to-spatial translation and
retained derived geometry, not its own Render Scene Tree or frame queue.

First prove the shared dispatcher with a focused Render regression and unchanged
built-in transform behavior. Then connect the App and verify the existing
standard-render, instance-editing, drag-session and 211-member performance
cases, including no-op work counts, Undo and selection identity. Build only the
changed package artifacts required by the real App, run focused type/lint/naming
checks, and inspect measured owner costs if the same workload remains below
60 FPS. Do not change Core or silently move performance work into a snapshot
fallback, schema migration, hidden detail or weaker workload.

Position ownership extension approved (2026-12-10): the user explicitly approves
an independent BIM runtime position property, following Design's ownership
boundary. Position remains a three-number vector. The existing version-7 file
format, element IDs and stored member-property IDs remain unchanged; the App's
document codec joins/splits runtime owners only at save/load, not during drag.
Core, 2D and shared Render receive no further expansion. Scope is BIM schema,
creation/projection direct consumers, the document codec and focused regressions.
First retain the failing cold-owner work-count test, add a permanent codec
roundtrip/ownership case and prove its failure, then implement. Verify atomic
creation, pose edits, invalid-input rejection, cancellation, selection, Undo/Redo,
save/reopen, duplication and the identical complete-App 211-member 60-FPS gate.
Review deterministic generated runtime property IDs for collisions; never share
a mutable position owner across members or copy geometry during pose updates.

Position-owner implementation evidence (2026-12-10):

- Runtime `memberPosition` owns only `position`; `memberData` retains the other
  fields. The original failing cold-owner test now observes zero geometry-owner
  snapshots and projections for a pose edit. Canonical computed projection runs
  once; standard Render receives only the position delta. Session no-ops, Undo,
  Redo and cancellation pass. Core and existing 2D source remain untouched.
- The codec splits validated stored data and rejoins detached runtime data at
  load/save only. Fourteen focused unit cases pass, including legacy files,
  preserved IDs/format, generated-ID collisions, independent owners, rejection
  of missing/shared/incorrect owners and unchanged input graphs.
- Five session/canonical-render browser cases and eleven creation, grouping,
  duplicate, full-landmark edit/selection/Undo and persistence cases pass. Legacy
  browser fixtures now explicitly obtain stored data before constructing legacy
  envelopes. The existing field-cancellation test targets the field, rather than
  sending Escape to the viewport after Enter has blurred the input. Typecheck,
  focused lint, naming and the BIM production build pass; the existing bundle
  size advisory remains. No full suite, CI, push or merge was run for this slice.
- The initial performance harness scheduled pointer input inside RAF, ahead of
  Render's callback. A new one-member control reproduced exactly 60 completed
  frames for 120 inputs despite a 2,000 ms window. Delivering DOM pointer events
  as browser tasks outside that callback batch resolves this harness artifact:
  the one-member control now completes 120 frames in 2,000 ms. Do not reinterpret
  the earlier compositor/input rate as distinct model-frame throughput.
- The unchanged 9,125-member Taipei scene, 211 selected members and 1,824 by 1,750
  buffer completes all 120 model frames in 2,433.2 ms, or 49.3 FPS. It retains
  25,320 affected reads, zero geometry preparations, zero document captures and
  unchanged sibling rows/shapes. The 60-FPS requirement remains failed. Separate
  optional phase/CPU sampling measures about 12 ms canonical updates and 7-8 ms
  backend drawing. Shared Render scheduling is not modified to compensate.

Current evidence is under main `tmp/bim-drag-session/`: `position-owner-green/`,
`position-unit-final.log`, `position-consumers/` (seven passes and the stale
field-target failure), `position-persistence/` (four passes),
`single-frame-control/`, `task-input-cadence/`, `position-cpu/`,
`frame-scheduling/`, `position-build.log`, `position-lint-final.log`, and
`naming-position-after.log`. CPU and phase sampling are diagnostic modes, not
acceptance timing. The source tests retain both low-load control and the complete
211-member gate. Further 3D traversal optimization requires the pending scope
direction; no additional Preset runtime optimization has been made in this slice.

Complete property-owner isolation extension (2026-12-10): the user requests all
BIM property owners to be isolated, not only position and dimensions. This is
Task 36 App development on the existing feature worktree. Scope is the six
canonical member fields (position, rotation, deformation, geometry, Fill and
role), schema registration, atomic creation, property consumers, save/load codec,
related tests and current contract evidence. Name, visibility, lock and hierarchy
remain raw Scene Tree concerns; selection, UI context and camera keep their
existing owners. Core, Preset, shared Render and 2D receive no new changes in this
slice; the pending backend traversal proposal is separate.

Use one App registry to map each semantic field to its runtime property type,
relation and schema. Remove the combined runtime member-data registration.
Preserve the version-7 stored graph and IDs by using the geometry owner's ID as
the stored member-data identity and joining/splitting only at file boundaries.
Generate independent property IDs per member, admit all six owners on load,
and reject missing/shared/incorrect runtime relations on save. Existing editing
commands keep the supported Core field-update and transaction path.

First extend permanent schema and real-App work-count regressions: for each
field, only its owner may snapshot/project; Render receives only changed fields;
unrelated property/UI/geometry work stays zero and sibling identities remain
stable. Also cover simultaneous resize position/deformation, mixed-field batches,
no-ops, invalid-input atomicity, Undo/Redo, clone/delete/replay, legacy files,
collision-safe codec roundtrips and both full landmarks. Run focused tests,
types/lint/naming/build and the same 211-member performance measurement; preserve
its failed state if it remains below 60 FPS. No full suite, CI or remote delivery.

Self-review: independent field names are insufficient without independent
component instances. Geometry remains one semantic parametric definition, Fill
one solid appearance value, and deformation one affine value; do not duplicate
derived dimensions or split their constrained internal values arbitrarily.
Dependent bounds/mesh recomputation is legitimate, but unrelated owners must not
participate. The new formal counts must distinguish in-transaction edit work from
the complete durable snapshot taken once when the user action commits.

Complete property-owner isolation results (2026-12-10): the schema registry now
creates six distinct property types, relations and per-member instances. The
combined `model-member-data` record exists only at the version-7 persistence
boundary. Field edits preserve the standard Core alias/update, transaction,
computed projection and Render detail-change path; no Framework/Preset source
was changed for this extension. Metadata, selection, camera and UI context keep
their existing owners.

Before production changes, the schema and codec regressions failed because two
owners still served six fields. The real-App regression separately demonstrated
four snapshots and one projection of the mixed owner for each rotation,
deformation, geometry, Fill or role edit. After isolation, every field touches
only its own owner, no-op updates do no work, invalid mixed batches mutate
nothing, and position/deformation resize touches exactly those two owners.
Metadata/navigation touch no member property owners. Unrelated UI fields,
geometry, sibling rows and Render payloads retain their expected work bounds.

Current focused validation: 27 unit tests passed across schema, codec and
publication; the six initial browser cases passed, the ten consumer cases passed,
and five persistence/lifecycle cases passed. This includes both full landmark
instance-editing cases, geometry/component creation, grouping, duplication,
resize, single and mixed edits, Undo/Redo, deletion/recovery, legacy admission,
save/reopen and failed local-write preservation. Typecheck, scoped ESLint,
naming (19 checks) and the BIM production build passed. Build retains its
existing large-chunk advisory. No full local suite or CI was run.

The unchanged 211-member gate still fails: 120 model and compositor frames took
2,533.2 ms (47.4 FPS), against the required 2,000.2 ms. The full scene remains
9,125 members at 1,824 by 1,750 backing pixels; 25,320 affected-member reads,
zero geometry rebuilds, zero in-drag document captures, unchanged sibling rows
and unchanged shapes. Owner isolation is complete; 60-Hz and raster-quality
acceptance remain open. This result does not authorize further backend changes.

Evidence under main-repository `tmp/bim-drag-session/`: `all-owners-schema-red.log`,
`all-owners-codec-red.log`, `all-owners-red/`, `all-owners-green/`,
`all-owners-consumers/`, `all-owners-persistence/`, `all-owners-performance/`,
their runner logs, `all-owners-final-unit.log`, `all-owners-typecheck.log`,
`all-owners-lint.log`, `all-owners-naming-final.log` and `all-owners-build.log`.

### Task 36 continuation - Canonical position, rotation and scale

The 2026-12-10 user request authorizes a BIM-only transform refactor after an
audit of the available authored landmarks, creation/resize paths and legacy
file fixtures. Preserve shapes, selection, resize, history and reopening. The
six property owners become position, rotation, scale, geometry, Fill and role;
each remains an independent instance with changed-field publications. No
Framework, Preset, shared Render, Core or 2D edits, new dependency, full suite,
CI, commit, push or merge belongs to this continuation.

Current discovery: landmark factories use identity deformation. Production
resize uses the object's orthogonal frame; synthetic tests and version-6/7
admission also permit shear, reflection and local translation. The existing
public spatial mesh contract accepts positive scale and sparse scale updates.
Therefore ordinary resize can use native scale; signed scale must retain mirror
orientation in prepared geometry because the provider does not admit negative
scale. Retain outward normals and winding, without changing the provider.

Flow: admit a three-number nonzero signed scale -> independent registered owner
-> standard Core field changes -> retained geometry preparation only when
reflection or curve precision requires it -> dependent bounds/UI and sparse
Render scale update. Freeze the object's frame and original member for resize;
compute its new origin from the fixed corner, rather than storing a second
translation in a deformation matrix. Parametric geometry remains unchanged.

Save new data as version 8. At explicit version-1-to-7 admission only, absorb
matrix translation into position and decompose orthogonal matrix columns into
rotation and signed scale. A genuinely sheared legacy shape cannot be represented
by TRS alone: preserve its fixed linear shape transform in a geometry definition,
with no second pose owner and no ordinary resize path that creates shear. Keep
the underlying parametric geometry and expose ordinary effective extents rather
than raw matrix inputs. Do not approximate away shear or reject a previously
valid model solely to simplify its transform representation.

Establish permanent regressions before production changes: both complete
landmarks use no extra transform; legacy point/normal/winding preservation,
rotation/translation/reflection/shear, exact source identity, invalid admission
atomicity; anchored signed resize at rotated views; independent scale owner and
Render detail changes; source-mesh retention for ordinary scale with explicit
curve-precision invalidation; Undo/Redo, duplicate/delete and save/reopen.
Run only affected geometry/domain/persistence/publication/strategy tests and
focused browser resize/creation/owner/lifecycle/full-landmark cases, types,
scoped lint, naming and BIM build. Existing 211-member FPS and raster-quality
failures remain separate and cannot be relabeled passed by this refactor.

Self-review: native scale must be included in queries, bounds, hit testing and
extent measurements, not just rendering. Signed resize changes the member origin
while keeping its grabbed corner fixed; tests must verify world-space points,
not the old internal origin representation. Curve tessellation must retain its
world-space tolerance after scaling. Legacy geometry adaptation belongs only to
explicit file migration and the canonical geometry owner, never a render-only
fallback or demo-specific path. Unknown versions and malformed transforms reject
before canonical load and cannot replace the saved/live document.

TRS validation iteration review: source digest checks caught loss of authored
rounding in a helper; retaining its admitted primitive value restored both
landmark digests. The existing semantic geometry-key test then caught ordering
sensitivity introduced during preparation refactoring, and the new malformed
rest-geometry test caught an implicit default for an explicitly invalid offset.
Both failures are formal and remain inside the original owner boundary. Restore
the existing canonical key normalization; require the declared offset rather
than inferring it. Preserve the native-scale fast path and geometry identity.
The browser migration fixture must use the complete canonical hierarchy fields
already produced by the landmark document builder; do not relax Framework load
validation to accommodate a minimal test graph. Recheck these exact regressions,
affected preparation tests, native scale work counts and lifecycle checks, then
close the slice. No new runtime owner or scope expansion is needed.

TRS continuation results (2026-12-11): the permanent pre-change audit found
identity transforms in all 9,125 Taipei and 6,921 bridge members. Both authored
geometry/pose digests remain unchanged after excluding the replaced identity
transform field. Runtime pose is now position, rotation and signed scale, each
with its own registered property instance. Geometry, Fill and role remain
separate. Ordinary resize writes position/scale detail changes, retains base
geometry and uses the existing positive native scale contract. Mirror signs and
curve precision are the only scale-dependent shape preparation inputs.

Version-8 saves contain scale, never a deformation pose. Explicit version-1-to-7
admission preserves translation, rotation, reflection, vertices, normals and
winding. Genuine shear is retained as fixed rest geometry. The same geometry
representation retains a legacy local offset when absorbing it into position
would exceed the existing origin bound; no valid old shape is dropped or
approximated. Current malformed transforms reject before canonical writes.

Validation completed: 66 tests across 12 focused unit files; 17 browser creation,
anchor, reversal and volume cases; eight final real-App component/owner/resize/
lifecycle/migration and full-landmark instance cases; two full-Taipei creation
work-count cases. Typecheck, scoped ESLint, naming (19 checks) and the BIM
production build passed. ESLint retains one existing test logging warning and
the build retains the existing chunk-size advisory. The creation work test now
derives its permitted curve refinements from admitted scale transitions instead
of an assumed fixed count, and captures the created ID from the model publication
handoff. This changes the test oracle, not the interaction contract.

Across 24 creation updates, box work was 24 affected-row reads, zero shape builds,
zero whole-model enumerations and zero document captures; cylinder work was 24
reads and three required precision refinements. Each completed gesture saved
once. Observed update p95 was 17.8 ms for Box and 21.7 ms for Cylinder, passing
the existing 35 ms focused work gate. These figures are not a 60 FPS acceptance
result. The earlier 211-member 47.4 FPS failure and raster-quality work remain
open and were not remeasured. No Framework source changed in this continuation;
no full suite, CI, commit, push or merge was run.

Flow Inspector records the scoped TRS evidence in separate criteria without
relabeling broader or stale acceptance criteria passed. Evidence under the main
repository `tmp/bim-drag-session/`: `trs-red.log`, `trs-offset-red.log`,
`trs-geometry-admission-red.log`, `trs-cache-red.log`, `trs-unit-final.log`,
`trs-creation.log`, `trs-final-app.log`, `trs-final-app/`, `trs-import-final.log`,
`trs-creation-work-verified.log`, `trs-creation-work-verified/`,
`trs-types-final.log`, `trs-lint-final.log`, `trs-work-lint.log`,
`trs-naming-final.log` and `trs-build.log`.

### Task 36 continuation - Computed presentation guidance

The user authorizes documentation and Asyra Skill changes explaining why
canonical authored data and independently changeable computed presentation must
remain separate. Update the existing Framework architecture/essentials/Scene Tree
contract, public composition and ownership guides, Skill body and generated
offline references. Preserve current APIs, 2D/3D runtime behavior and all existing
App changes. This developer-Agent guidance continuation is Inspector-exempt;
it does not close BIM's unresolved Props-based derived-state integration.

Make canonical edits, computed-only presentation and durable publications
explicitly distinct routes. Explain optional animation/module composition,
current-base restoration, presentation-dependent bounds/picking and authored
Inspector semantics. Define a permanent computed-only consumer test and its
Props-only negative control without claiming an animation module exists.
Use the maintained generators, a new unreleased Skill patch version, focused
bundle/link/example checks, skill validation, naming and bounded diff review.
No runtime changes, dependencies, full test suite, CI, installation outside the
repository, publication, push or merge belongs to this continuation.

Documentation continuation completed (2026-12-11): architecture and Skill body
now distinguish authored base, computed presentation and durable publication,
including module removal, authored versus evaluated UI and the computed-only
negative-control proof. Skill 0.1.29 remains unreleased; canonical public guides,
generated documentation indexes, both plugin manifests and offline references
are synchronized through the maintained generators. Those indexes reflect the
current worktree, including previously authorized runtime source changes.

Validation: six focused bundle/relocation/version/link cases and five existing
executable guide-example cases passed; skill validation, 62 source-document
links/anchors, naming (19 checks), generated-document and bundle checks passed.
The scoped diff is whitespace-clean, and all 1,012 pre-existing Framework source
files match the task-entry hashes. No runtime implementation, host installation,
full suite or remote operation was performed. This proves documentation and
packaging consistency; the newly specified BIM computed-only integration test
and consumer repair remain runtime work, not a completed result here.
Evidence: main `tmp/bim-drag-session/computed-docs-*.log` and
`computed-docs-final-review.json`; generated test-copy fixtures were removed.

### Task 36 continuation - Consume computed presentation in BIM

The user authorizes the BIM repair using the updated Skill. Reuse Scene's local
computed projection and the existing public applied-event batch subscription;
do not change Framework, shared Render, Preset or 2D. BIM may declare the existing
workspace reactive-events dependency to consume its public subscription, with
no third-party dependency. Scope includes the App projection, registration
ordering, direct authored-data consumers, formal tests, spec and this flow.
No animation scheduler, new presentation state owner, full suite, CI or push.

Flow: canonical edits -> existing Scene computed resolution, or public local
computed update/patch -> one applied computed batch -> BIM's retained member
shape/bounds projection -> existing registered Render strategy and dependent
UI/selection feedback. Register the App projection before the standard Render
consumer. Initial add/load establishes complete rows; ordinary updates preserve
element/field detail, consume replacement values directly and read only fields
whose record patches require the already-updated computed value. Retire the
subscription with the runtime. Raw hierarchy/metadata keep their existing route.

Authored operations must read the relevant canonical property targets rather
than treat computed presentation as a writable base. Preserve explicit edit,
duplicate, move, resize, Undo and save/load behavior. The existing Inspector is
an evaluated presentation view; writing a control applies its explicit edit to
authored data, preserving untouched authored components. No animation frame is
automatically baked into a document or duplicate.

First add a real-App computed-only regression: position/rotation/scale/geometry/
Fill and supported record patches update retained output, bounds, picking and
selected controls; unrelated rows, topology and field consumers do no work.
Source values, document publication, storage and history stay unchanged. Prove
base restoration after an authored edit, Undo/Redo and reopening, and no updates
after disposal. The current Props-only implementation must fail before repair.
Adapt permanent projection/connection tests to the computed contract, then run
the focused new cases, owner isolation, resize, lifecycle and both full landmark
instance cases, types, scoped lint, naming and BIM build. Retain earlier FPS and
raster failures as unclosed; this slice does not claim 60-Hz acceptance.

Self-review: an ordinary committed observer is too late for live transaction
feedback; use the existing applied-batch semantic boundary without forcing a
second projection. Presentation preparation must precede scale/shape strategy
consumption in the same batch. Source comparison, duplicate and coordinate
editing must not read presentation values merely because their IDs match.
Tests must exercise real subscriptions, never call refresh to make output pass.


Computed presentation continuation results (2026-12-11): the permanent real-App
regression first failed because the retained row stayed at `[0, 0, 0]` after a
public computed-only position change to `[2, 1, 0]`. BIM now subscribes to the
existing applied computed batch before standard Render registration. Its former
Props observer and property-owner translation path are removed. Field replacements
are consumed directly; record patches read only the affected computed field.
Per-batch coalescing updates a member once, retaining unrelated rows and geometry.

Explicit edits compare the requested canonical owners. Duplication reads source
members, gestures capture source positions, and Inspector writes preserve untouched
source vector components. An authored edit equal to the evaluated display still
creates the intended source/history change. The no-op work oracle now accounts
for exactly one canonical owner read while still requiring zero additional
projection, render, UI or geometry updates. This is not a second source cache.

Focused validation passed: 12 unit cases across connection, projection, command
admission and render strategy; 13 real-App cases across computed presentation,
owner isolation, lifecycle, resize, pointer tracking and both complete landmarks;
3 additional creation-work/detail-consumption cases; TypeScript and BIM build;
scoped ESLint, naming (19 checks), and scoped whitespace review. Both full scenes
retain every member: Taipei 9,125 and bridge 6,921. A single position edit updates
one projected row, builds zero shapes, and uploads exactly one 64-byte instance
matrix; selection, multi-edit, deletion, Undo and Redo pass. Full-App screenshots
were inspected for retained presentation, not used to close raster-quality gates.
The 24-frame creation cases enumerate zero unrelated members and capture zero
documents during the gesture. Round-solid tessellation retains its existing
precision invalidation behavior.

Test setup corrections are bounded to the current contract: record patches use
Framework's scheduled Render flush, and a computed member moved outside the old
camera requires ordinary Fit before a pointer hit test. A run interrupted by
ESLint's Vite reload was rerun after all source writes stopped. No product fallback,
manual refresh, forced projection or timing delay was added to conceal a failure.

Evidence is under main repository `tmp/bim-drag-session/`: `computed-app-red.log`,
`computed-app-unit.log`, `computed-app-functional.log`, `computed-app-work.log`,
`computed-app-build.log`, `computed-app-lint.log`, `computed-app-naming-after.log`,
the two corresponding App artifact directories, and `computed-app-review.json`.
All 1,012 Framework files match the pre-guidance runtime hash baseline. Only this
computed-presentation criterion is closed; 211-member 60 FPS and raster-quality
failures remain open and were not remeasured. No Framework/Preset/2D modification,
full suite, CI, commit, push or merge occurred in this continuation.


### Task 36 checkpoint - Publish current integration before performance repair

On 2026-12-11 the user explicitly requested pushing all existing work before
resuming multi-selection performance repair. Publish the current coherent BIM
integration, retained raster research tests, TRS owners, computed presentation,
necessary previously authorized Render/3D integration, and updated guidance.
This checkpoint preserves the existing source-bound evidence and does not close
known 211-member FPS or raster-quality failures. Prior focused unit, App, build,
lint, naming and documentation results remain the validation for their completed
slices; do not rerun unrelated suites merely to push. Review the staged inventory,
whitespace, delivery audit and remote ancestry. No merge or release is authorized.


### Task 36 continuation - Profile and repair multi-selection work

The user requested the current checkpoint push first, then focused performance
repair. Checkpoint `2853422ca` is on the task branch remote; this continuation
starts from that clean source. Scope is BIM movement/session, direct command and
presentation consumers, their permanent tests and this flow. Read the existing
3D engine and Design handoffs to identify redundant work; any necessary additional
Framework/Preset runtime owner must be discussed before mutation. Core, shared
Render and 2D remain excluded, as do raster-quality experiments, schema changes,
third-party dependencies, full test suites, CI monitoring and merge.

Fixed discovery: the real 211-member Taipei pointer test, its existing CPU/phase
instrumentation, Design move-elements session and setElementPositions, BIM source
read/command/computed/UI/feedback owners, and the 3D driver/batching paths named
by the profile. First reproduce with existing formal tests, then add deterministic
work assertions before each repair. Preserve authored/computed separation,
per-member editability, last pointer sample, session cancellation, one Undo/Redo,
autosave and existing shape/detail fidelity. The acceptance remains 120 distinct
updates and Render/compositor frames within 2,000.2 ms on the complete 9,125-member
scene, at 1,824 x 1,750 backing pixels. Profiled FPS is never acceptance evidence.

Current baseline: 120 distinct model frames in 2,616.6 ms; compositor reports
46.24 FPS. There are 25,320 affected-row updates, zero geometry builds and zero
in-gesture document captures. A separate profile reports 12.83 ms canonical write,
7.84 ms Render flush and 2.01 ms repeated authored target reads per update. The
App computed projection is 1.27 ms per gesture and UI contribution is small.

First reviewed slice: Feature session retains its admitted authored start positions
and last applied drag-plane point. Skip identical pointer intent there, as Design
retains latest positions; changed intent submits the position batch through the
same Core API. The movement common API validates requested positions and locks,
then lets the canonical owner detect value no-ops. It must not re-read and clone
all selected authored targets just to submit those already-computed positions.
No persistent source cache or computed-as-authored shortcut is introduced.
Session disposal/cancel retires the last-point state; source restoration and Undo
continue through normal Framework events. Strengthen drag-session tests to count
canonical target reads after session start, then run computed-only, owner-isolation,
movement and creation regressions plus the same full-App timing gate. If App-only
work remains insufficient, report the measured next owner before expanding scope.


App movement slice results: the strengthened session regression first failed on
one repeated authored target resolution for each changed sample and eight for
eight identical samples. Session-owned input deduplication and direct position
intent submission remove those reads without a persistent source mirror. Two
command unit cases and 13 targeted real-App cases pass, including computed-only
presentation/source separation, drag cancellation and Undo, owner isolation,
pointer tracking in three views, and creation work budgets. BIM build/typecheck
and scoped lint pass. The one-member timing control presents all 120 frames in
2,000 ms (60 FPS). The first 211-member retest presents 120 frames in 2,416.5 ms
(49.66 FPS), so the performance criterion remains failed.

The next concrete candidate belongs to 3D Preset. Native batching hides source
mesh contents but leaves one native Group per source attached to the renderable
scene; Three still traverses those Groups. Transmission discovery also traverses
the visible scene each frame. CPU samples place `_projectObject` and visible-tree
traversal among the main native costs. The existing logical object/handle graph
already owns identity and queries, so native drawing membership should not force
all source objects through the rendering walk after batching. Review any exclusion
at that owner against visibility, reparenting, material eligibility, exact ray
queries, deletion and teardown; preserve source shape/detail. The user approval
request is pending before any new Preset runtime or test mutation. Core/shared
Render/2D remain excluded. Do not declare 60 FPS or overall task completion.

Evidence: main `tmp/bim-drag-session/perf-current-baseline/`,
`perf-current-profile/`, `perf-source-red/`, `perf-session-green/`,
`perf-session-timing/`, `perf-app-regressions/`, `perf-single-control/` and the
matching logs, plus `perf-app-build.log` and `perf-work-unit.log`. The initial
checkpoint was pushed to PR 417; subsequent performance changes remain local.

### Task 36 continuation - User-recorded area selection and movement

The 2026-12-11 02:21:18 recording selects most tower tiers in the default
perspective and then moves the selection twice. The fixed 211-member front-view
benchmark does not represent this workload. Add a permanent real-App pointer
regression at the recording's 1728 x 882 CSS viewport. Reproduce the marquee at
normalized canvas coordinates (0.309, 0.355) through (0.700, 0.672); let the actual
selection determine the count. Measure marquee completion, first movement,
sustained movement, affected-only work and one Undo/Redo. Preserve full UI,
geometry and resolution; retain the existing 211-member criterion independently.
Read the supplied video only, and retain extracted evidence in main repository
`tmp/bim-drag-session/user-area-video/`.

Bounded discovery extends only to the actual selection, pointer-start and movement
paths and their named callees. App fixes remain authorized; the prior necessary
3D Preset request remains pending. Do not interpret another lag report as approval
for Framework changes. Add failing formal work assertions before any production
repair. Reuse Framework session, source owners, computed projection and UI Context;
do not introduce a direct-draw preview or substitute computed data as authored
state. Full-App 60 FPS remains required; a profile run or a partial App repair does
not close it. No Core/shared Render/2D changes, full suites, CI monitoring or merge.

The user authorized a separate Design comparison on the preserved Taipei 101
file. Add a permanent opt-in measurement in Design E2E only; its runtime and 2D
engine remain unchanged. Load all 18,287 recorded elements through the normal
document service, keep the complete UI, perform actual canvas marquee and drag,
and record the selected count, affected position writes, first-frame latency,
Render completions and compositor evidence. Use the same source checkout and
browser. Report differing source geometry, selection counts and backing sizes;
do not present unequal workloads as proof of equal throughput. This is a
read-only product comparison, not authorization to change shared runtime owners.
The user reaffirmed that changes must flow once and unidirectionally, without
intermediate cloning/freezing. Trace the first violated handoff explicitly;
profiling a clone does not justify it as necessary architecture.

The user stopped Design performance work and redirected all repair to BIM. Stop
the isolated Design measurement and its owned servers; retain its formal test and
startup/partial-work evidence without making a Design performance acceptance
claim. Do not modify Design runtime or pursue its unrelated failures.

The first App-owned violation is position re-admission: the session produces a
position intent, commands.move clones/freezes it through admitPosition, and the
computed projection re-admits/clones/freezes the already-applied value. Establish
identity-preserving handoff regressions before removing those duplicate steps.
Use non-allocating validation at the explicit command boundary, retain external
file/creation admission, and consume trusted applied computed values by reference.
The derived row combines fields but must not deep-clone or freeze their payload.
Prove invalid command atomicity, computed/source separation, shape preservation,
Undo/cancel and full-scene measured work. Shared runtime cloning is a separate
observed violation; no new Framework mutation is authorized by this App repair.

App handoff results: four permanent assertions first detected position identity
loss in authored reads, movement submission, computed presentation, and schema
validation's extra freeze. The repaired App retains canonical/computed payload
references and removes internal row freezing; explicit numeric admission does not
allocate a duplicate position. All 26 scoped unit cases and 8 real-App cases pass,
including source/computed separation, cancel, Undo/Redo, independent owners and
resize. The recorded 4,512-member case preserves all selected movement, untouched
rows/shapes, zero geometry builds and zero in-drag saves; its one Undo/Redo passes.
However, 120 frames still take 35,648.6 ms (3.37 compositor FPS), versus 36,981.7 ms
before this App handoff repair. The small timing improvement does not establish a
stable speedup or approach the 60 FPS requirement. First movement is 634 ms and
selection's first frame is 72.2 ms. The renderer criterion remains failed.

The next proposed repair is not the previously suggested native 3D traversal
optimization. The large-selection CPU trace puts 38,154 ms over 128 updates inside
canonical writes (298 ms/update), while Render flush averages about 17.9 ms.
The first remaining shared duplication is SceneTree.resolveElementPropertyTargets:
it clones each requested value in mergeValue, then clones/freezes the entire
resolved result. resolveElementPropertyBindings clones/freezes the next handoff;
PropsManager.preparePropertyMutationBatch creates further snapshots/contracts;
Reactive Events.detachTransactionEvents clones and deeply freezes the prepared
transaction events again. These are identified violations of the user's trusted,
single-direction, single-delivery architecture, not justified safety costs.

Pending authorization proposal: repair only the existing generic value-update
handoffs in Scene Tree, Props Manager, Reactive Events and their Factory consumer,
so one owner-generated changes batch is passed without duplicate cloning/freezing.
Keep canonical before/after evidence for Undo, per-owner changes, one session commit,
and external input admission. Add formal identity/work-count and history regressions
before mutation; no BIM-specific alternative write route, direct renderer preview,
new public API, Core, shared Render, 2D engine or Design runtime changes. Check the
direct existing consumers of any changed generic handoff. Re-run the full BIM
4,512-member case after those owner steps pass. No Framework files have changed in
this continuation, and the user has not yet approved this proposed scope.

Evidence under main `tmp/bim-drag-session/`: `area-baseline/`, `area-profile/`,
`position-handoff-red.log`, `position-source-red.log`, `position-schema-red.log`,
`position-handoff-green.log`, `position-handoff-app/`, `area-handoff/` and matching
logs. Design's isolated servers and comparison process were stopped at the user's
request; its opt-in formal test is retained but its measurement is not accepted.

The user requested deeper cause investigation before authorizing shared repairs.
Continue Task 36 with a permanent App-level handoff work regression: use the
complete Taipei scene and the recorded selection, then count one actual session
update for 1, 211 and all selected members. Trace position identity, requested and
loaded fields, save/load calls, structured clones and freezes at existing owner
boundaries. Sample caller stacks only for the one-member control; instrumentation
is not FPS evidence. Restore all probes before session cancellation. Inspect only
the named canonical handoffs and their direct callees. No Framework runtime edits,
Design measurement, full suites, CI monitoring or new push in this investigation.

The permanent `position-handoff-work.spec.ts` regression now detects the violation
on the live App route. All three cases actually move the selected member, retain
its shape and submit only `position`; all shared-root and inherited-root counts
are zero. The assertions fail on snapshot loads and changed target identity.
One distinct session update has the following work counts:

| Selected members | Property save calls | Property load calls | structuredClone calls | Object.freeze calls |
| --- | --- | --- | --- | --- |
| 1 | 4 | 1 | 16 | 165 |
| 211 | 844 | 211 | 2,536 | 18,219 |
| 4,512 | 18,048 | 4,512 | 54,148 | 388,105 |

These count calls, not unique objects or milliseconds. Save means property
serialization, not persistence to disk. Loaded records contain only `id`, `type`
and `position`, not the complete BIM member or its geometry. The structured-clone
count is `12 * selected + 4` in these cases: target-value copies, two resolved
handoffs, eight preparation copies per owner, one load copy per owner, two
computed-projection copies per value, a computed-event batch copy and one session
context snapshot. Reactive Events' recursive descriptor-based transaction clone
is additional and is not included in structuredClone counts. Freeze counts also
include metadata, spatial descriptors and development UI objects; they must not
be described as an equal number of independent payload copies. Instrumented
counts are not a new FPS result.

The first identity loss is Scene Tree's target resolution. Preparation creates
original, working and next owner snapshots; history candidates and ordinary
applied evidence each copy before/after values. Apply serializes again to check
the preparation, loads the full position owner, then serializes again to compare
the result. This is the measured four saves and one load per changed owner.
Reactive Events clones the prepared event batch again because Props Manager's
frozen events are not issued through its existing detached-owner contract.
Factory already recognizes the resulting trusted payload; its measured owner
batch cloning is negligible. Removing Factory wholesale is not a justified fix.

Two further direct handoffs are confirmed. Root binding calls the insertion
registration-contract capture for every member, reconstructing both six-field
definition lists even though no registration changed; this accounts for 76,705
freezes in the 4,512-member binding stage. Computed projection copies each
property value, copies it again in updateLocalComputedData, then copies/freezes
the event batch. The App finally receives another position identity. Authored
and computed ownership must remain separate, but internal handoff duplication
does not establish that separation. The App's descriptor refresh also invokes
readSpatialDescriptor for position-only changes and re-admits unchanged rotation,
scale and material fields. It remains a secondary direct consumer to repair after
the dominant canonical path; no new geometry is built.

The bounded repair design is to preserve the existing public route and owner
boundaries, but represent ordinary value mutations with the exact changed keys
and before/after values instead of full-owner save/load snapshots; reuse the same
changes for apply, history and projection. Registry contracts belong to their
registration lifetime. Creation, graph structure changes, inheritance, external
admission and asynchronous transport retain their own explicit contracts. Do not
add a BIM-only fast path, merely mark an already-frozen batch as a complete fix,
or remove validation/Undo semantics without the corresponding owner regressions.
Framework mutation remains unapproved; this investigation changes only App test
sources and this task record. The prior full-App 60-FPS criterion remains failed.

Evidence: main `tmp/bim-drag-session/handoff-work-red-valid/` contains the work
counts, first-member caller stacks and identity trace. The earlier
`handoff-work-red/` attempt did not start a valid hit-anchored session and is not
accepted evidence. Scoped ESLint, BIM TypeScript checking and all 19 naming
checks pass; the new behavior regression intentionally remains red pending repair.

### Task 36 continuation - Apply shared detail changes without data detachment

The user approved the necessary shared value-flow repair. Keep the current Core
API, Feature session, authored/computed ownership and Render route. Ordinary
property writes must validate changed fields, retain their before/after changes,
apply those fields and pass the same values to transaction/history/projection;
no snapshot, copying or freezing is needed to record this flow. App code uses
these owners and must not implement another mutation or history pipeline.

Authorized owners are Scene Tree, Props Manager, Reactive Events, their Factory
consumer, directly affected BIM consumers, formal tests and contract docs. Core,
shared Render, 2D engine and Design runtime remain untouched. Structural graph
creation/removal, document import and external transports are separate operations;
do not silently route ordinary fields through their full-record preparation.
Review existing shared/inherited property and custom-field behavior when selecting
the value operation; preserve validation atomicity, registered field semantics,
one-shot preparation, Undo/Redo and cancellation. Registry reads use their existing
owner. No BIM-specific property types or special benchmark counts are permitted.

Order: first make the existing failing handoff test and new owner-level work and
atomicity tests pass; then run direct transaction/projection and BIM regressions;
finally measure the unchanged complete 4,512-member pointer workload at 60 FPS.
Record intermediate failures without claiming completion. No full suites, CI
monitoring, merge or unrelated cleanup. Current discovery is limited to the
already-profiled value/change path and its direct consumers.

The user additionally authorized correcting misleading guidance in the App
composition guide, canonical-state/history contracts, relevant owner documents,
and the developer Skill with its generated references. Document that App code
uses owner-issued changes without snapshots, copying, freezing or reread/diff.
Preserve explicit file/transport boundaries as distinct operations. The portable
delta example must consume supplied values by identity and include negative
controls for copied values, freezing and broad delivery. This documentation scope
does not authorize additional runtime owners or a package release.

After canonical handoff repair, the complete 4,512-member run improved from
3.37 to 11.30 FPS; it remains failed against 60 FPS. Profiling identifies redundant
App descriptor/bounds preparation and repeated 3D adapter descriptor/material
work. A proposed App change reused Core spatial bounds queries for feedback/fit.
Small operation tests passed, but the complete-scene test exposed that each
3D spatial query enumerates all retained objects in `spatialObject`. The repeated
queries become quadratic. The run was stopped and this integration was withdrawn;
no App cache or private-engine shortcut replaces it. Keep the existing bounds
owner until a supported bounded query is available.

Bounded iteration review: canonical field and transaction owners now retain
before/after values; this is proven separately from spatial presentation. Do not
repeat the public-query substitution. The next required review is the existing
3D Preset's field update/admission and query work. Its descriptor/material update
alone measured about 20.5 ms per 4,512-member input. An explicit user question
requests permission to narrow that owner; runtime work there remains pending.
The unchanged full-App gate remains 60 FPS. Core/shared Render/2D remain excluded.

Current scoped evidence (2026-12-11; no completion claim):

- `tmp/bim-drag-session/detail-values-final2.log`: five value-owner cases,
  including accepted/rejected handoff failure and replay acknowledgement.
- `detail-event-consumers.log`: 37 ordered-event/batch/replay cases. Superseded
  tests that required cloning/freezing now assert same-value identity and
  ordering; structural admission marker tests remain separate.
- `detail-history-consumers.log`: 20 journal, staged History, rollback and
  instance replay cases; `detail-final-factory-tests.log`: six handoff/owner cases.
- `detail-scene-green.log` and `detail-projection-consumer.log`: 19 target,
  computed-value and local projection cases.
- `app-delta-final.log`: ten App projection/feedback cases, including no
  serialization to rediscover supplied computed changes.
- `detail-app-final.log`: six computed/gesture cases passed before the required
  performance case failed; `detail-app-final-rest.log`: ten owner, handoff and
  camera/document cases passed. These are focused files, not a full local suite.
- Complete Taipei model: 9,125 members, actual marquee selection of 4,512,
  canvas 2,400 x 1,594. Latest run: 120 completed updates in 10,449.5 ms,
  119 compositor frames, 11.39 FPS, first movement frame 250.1 ms. Zero geometry
  builds/captures; unchanged row and shape identities stable. The 60 FPS
  criterion remains failed, including the missing compositor frame. Evidence:
  `detail-app-final/multi-drag-performance-are-2f273--Hz-with-affected-only-work/drag.json`.
- Canonical movement values retain the same identity from command through
  target resolution, apply evidence and App presentation. No per-member property
  save/load or structured cloning remains in those owners. The full App still
  includes excluded Core context capture and 3D descriptor/bounds freezing;
  these are explicitly not claimed fixed by the canonical value regression.
- Documentation example and bundled Skill: five executable practice cases,
  three standalone-bundle cases, plus generated bundle consistency checks.
  Core, shared Render, 2D and 3D Preset source were not changed in this slice.
  No push, merge or CI monitoring was performed.

All paths above resolve under the main repository's task evidence directory.
The performance investigation remains open, pending the requested 3D Preset
scope decision. Do not compensate with App-owned mutation/history paths or
per-object whole-scene query loops.

### Task 36 continuation - Complete 3D field updates and bounded queries

The user approved the necessary 3D Preset repair on 2026-12-11. Scope: spatial
field admission, native material/transform application, hierarchy-backed spatial
queries, their formal tests and direct BIM consumers/docs. Keep Core, shared
Render, 2D providers and their behavior unchanged. Continue using existing
update-object/detail-change and Feature session contracts; no alternate App
mutation path, data cache, renderer, quality reduction or input dropping.

The same field validator must serve complete admission and partial updates.
Partial updates validate the supplied fields plus actual cross-field dependencies,
retain untouched values/resources, and validate the whole patch before applying.
Native work follows changed fields: pose edits do not reset material or topology;
material edits do not rewrite transforms. Attachment membership belongs to the
existing engine hierarchy synchronization lifetime. Bounds/conversion queries
use that membership without enumerating the scene per object; reparenting,
detachment, removal and destruction invalidate it through the same owner.

Regression first: count admission/pose-copy work and native material writes for
field updates; count scene enumeration across many bounds/conversion queries;
verify invalid later fields are atomic, full replacement matches partial results,
mesh/instance/material changes still work, and hierarchy lifecycle rejects stale
queries. Keep BIM bounds in the existing Preset bounds owner: the shared Render
ID resolver still enumerates nodes, so replacing each App query with a Core
query would reintroduce a scene-size multiplier outside this slice's scope.
Run directly affected operation/selection/Undo/cancel tests and the
unchanged complete 9,125-member model with 4,512 actual marquee-selected members.
The acceptance target remains 60 FPS with unchanged quality, per-member editing
and all 120 presented updates. Profile remaining stages if it fails; do not mark
completion from unit counts or smaller cases. No full local suites, CI monitoring,
merge, release or additional runtime owner expansion.

Design review: initial/untrusted geometry admission remains distinct from ordinary
field updates. A custom descriptor reader retains its explicitly selected policy.
No-op changes schedule no native transform/material/batch work. Query attachment
state is derived during existing hierarchy synchronization, not a second App map.
The engine-level query fix does not prove the excluded Render ID resolver is
bounded. Do not report that public-query handoff as completed.

Current evidence: 86 focused Preset cases, 10 App projection cases and nine real
App operation cases pass. The complete area-drag gate still fails at 13.14 FPS
(120 presented frames, 9,133 ms). Profiling identifies repeated eight-corner
bounds transforms and descriptor admission among the remaining 3D costs; it also
identifies upstream canonical/computed work outside this final Preset slice.

Bounded iteration: replace eight-corner bounds transforms with equivalent affine
center/extent evaluation in `spatial/bounds.ts`, using the existing corner oracle
for rotated, scaled and instanced meshes. Add a formal arithmetic-work regression
before editing. Complete partial-admission dependency and kind-transition tests
in `spatial-detail-admission.test.ts`. Re-run these owner tests, directly affected
App operations, then the same full-App gate. No scope expansion or acceptance
threshold change. Self-review: composing instance and mesh matrices before the
extent calculation is necessary to preserve rotated nonuniform scale; taking
an intermediate instance AABB would overestimate bounds and is rejected.

Current validation on 2026-12-11:

- 99 distinct focused Preset cases pass, including admission, native material
  work, attachment lifetime, exact affine bounds and lazy SDK import boundaries.
  Bounds remain SDK-neutral; the pure spatial entry does not import Three.js.
- Ten App projection/selection unit cases and ten browser operation cases pass:
  selection, field edits, resize, authored/computed separation, Undo/Redo,
  cancellation and reopen. Preset build, BIM typecheck, scoped ESLint and naming
  checks pass. Core, shared Render and existing 2D runtime files have no diff.
- The unchanged full scene contains 9,125 members; the recorded marquee selects
  exactly 4,512. Apple Metal-3 WebGPU reports `fallback: false`. The latest
  uninstrumented hardware run takes 7,933.1 ms, with 120 Core completions and
  120 recorded presented frames: 15.13 FPS, not a 60 FPS pass. Canvas stays
  2400 by 1594, geometry builds and document captures stay zero, unchanged rows
  and shapes retain identity, and complete-selection Undo/Redo and cancellation pass.
- CPU-only sampling without the phase wrappers independently reports 14.94 FPS
  and 120 presented frames. Removing diagnostic wrappers does not close the gap.
- The strengthened position-handoff regression fails: Scene Tree's applied
  subscription discards the available changed fields, retains property IDs,
  then `projectLocalComputedDataFromPropertyIds` reads each property's value.
  The counts are 1, 211 and 4,512 rereads for the corresponding selection sizes.
  Existing copied/frozen-value fixes do not eliminate this reread. A request to
  extend this final Preset-only slice to that Scene Tree handoff is pending;
  no additional shared-owner runtime modification has been made.

Evidence is retained under the main repository's `tmp/bim-drag-session/`:
`spatial-final-owners.log`, `spatial-neutral-green.log`, `spatial-storage-green.log`,
`spatial-app-final-unit.log`, `spatial-storage-operations.log`,
`spatial-storage-selection.log`, `spatial-complete-hardware/`, `spatial-area-cpu/`
and `spatial-reread-red/`. The task and FPS criterion remain incomplete. No push,
CI monitoring, merge or broad local suite was performed for this continuation.

### Task 36 continuation - Forward applied property fields into computed state

The user approved this handoff repair and a push only after the full 4,512-member
drag passes 60 FPS. The measured starting point is 15.13 FPS. Scope is Scene
Tree's applied subscription and computed projection, the configured Property
projection capability needed to honor its existing `valueKeys` semantics, their
formal tests, direct BIM integration evidence and documentation. Core, shared
Render, 2D rendering/App behavior and authored/history ownership stay unchanged.

Applied canonical field changes already contain accepted values. Preserve them
through the Scene reverse relation index; do not collapse them to property IDs,
re-read full values, copy/freeze payload values, or rebuild element snapshots.
Configured properties own filtering/projecting their fields, including dynamic
keys and child-value conversion. Scene must not duplicate that policy. Custom
derived components and nested/shared relationships retain their existing owner
projection semantics. Explicit read-current-source restoration/load remains a
separate API, not the ordinary movement path. Computed before-values come from
the current computed field, which can differ from the authored base.

Test first: actual applied batches must retain field identity, leave unrelated
computed presentation fields untouched, perform zero ordinary property rereads,
and preserve ordering/shared owners, non-projecting fields and explicit source
restoration. Existing nested-child/load/2D value projection tests remain required.
Then run the real App handoff regression and affected edit/selection/history/
cancel/reopen cases, followed by the unchanged complete-scene hardware test.
Report the modified FPS explicitly. No whole-suite local run, CI monitoring,
merge or quality/input reduction. If 60 FPS remains red, profile the authorized
owners and repair demonstrated redundant work rather than claiming completion.

Self-review: raw property keys are not universally computed keys. Reusing the
configured Property owner's projection rule avoids leaking units/private fields
or interpreting custom child getters in Scene. A read-only projection capability
is the minimal adjacent owner change; it neither writes Props nor adds a second
App data route. No generic source reprojection may overwrite unrelated animation
fields during an ordinary accepted field change.

Current evidence and bounded iteration:

- Direct projection removes all 1/211/4,512 property rereads, preserves the
  accepted position reference, and leaves unrelated computed fields intact.
  Alias indexes now live with component registration and invalidate on redefine.
  Ordinary App presentation rows retain their owner and receive field assignments.
- The first complete hardware run after direct projection measured 15.22 FPS.
  Removing redundant alias preparation and App row reconstruction measured
  15.93 FPS (120 presented/completed frames in 7,533 ms). This is not a 60-FPS
  pass. Full-selection Undo, Redo and cancel all restored their expected values.
- Retaining presentation rows exposed E2E oracles that retained a live row as
  historical expected data. Preserve field references at each observation in
  the tests, without adding product snapshots. Recheck authored/computed
  separation, resize, rejected writes, Undo/Redo/cancel and reopen with the same
  assertions. Self-review: a mutable row identity alone cannot prove rejection;
  compare captured values too, including the unaffected sibling.
- A new real-App regression, `renderer-detail-work.spec.ts`, locates a remaining
  excluded owner: shared Render's `ComputedDataMirror.applyTopLevelChanges`
  spreads raw and computed records, then `installSnapshot` composes a complete
  Render record. One 4,512-member movement replaces each record 4,512 times
  (13,536 full-record containers). The Scene handoff no longer causes that work.
  Shared Render source remains unchanged as requested; keep this regression red
  and request direction before repairing that owner. This finding is not a claim
  that its repair alone will achieve 60 FPS.
- Evidence lives under main-repository `tmp/bim-drag-session/`: `computed-direct-*`,
  `computed-reuse-*`, `computed-retained-fps/`, `computed-retained-stages/`,
  `computed-final-*` and `renderer-detail-red/`. Stage instrumentation is diagnostic
  only; its timing is not substituted for the uninstrumented FPS gate.
- The prior approvals for shared data handoffs and necessary 3D work persist,
  but this finding does not authorize touching the explicitly excluded shared
  Render owner. No push, merge, full-suite local tests or CI monitoring.

The user subsequently approved only the demonstrated shared Render field handoff
repair. Extend mutation scope to `ComputedDataMirror` scalar/batch field application,
its internal field helper, directly affected formal Render/App tests and docs.
Core, engine scheduling, 2D engine/App implementation and other Render paths stay
excluded. Preserve existing owner precedence, invalid-batch atomicity, resync,
direct strategy dispatch and ordered changes. Prove retained raw/computed/render
container identity and exact value references before full App measurement.

The user also clarified that A-to-B followed by B-to-A is two real changes.
Remove the newly introduced net-result coalescing from Scene projection. Its
regression must require both ordered changes, not suppress them because their
final value matches the starting value. This is not an observed BIM bottleneck;
do not introduce more speculative deduplication or reinterpret accepted changes.

Next bounded iteration - retained native pose:

- Shared Render's retained-field regression and ten actual App operation cases
  pass. The uninstrumented 4,512-member run is 16.22 FPS, still incomplete.
  CPU sampling identifies `updateSpatialDescriptor` reconstruction at the next
  authorized 3D boundary; this does not justify dropping accepted changes.
- Repair only native mesh pose application in Preset, its field validation
  handoff and focused tests. Initial admission establishes object-owned native
  state; subsequent position/rotation/scale fields update that state and the
  existing matrix/batch queues. Do not re-evaluate geometry or material.
- The formal retained-pose test fails before implementation. Add atomic invalid
  multi-field and shared-input isolation cases; retain mixed material/pose,
  spatial query, batching and custom descriptor admission behavior.
- Self-review: public descriptor inputs may be shared/frozen. Native retained
  state must be established at object creation, never mutate the shared input.
  Custom admission callbacks and non-pose updates keep their existing route.
  This is within the earlier necessary 3D Preset approval, not another shared
  Render, Core or 2D expansion. Apply the existing spatial-detail-work criterion,
  then affected App operations and the unchanged full-scene 60-FPS gate.

Retained-pose results and next authorized boundary:

- Forty-six directly affected Preset cases and ten App operation cases pass.
  The unchanged full-scene run is 16.51 FPS (120 frames in 7,266.3 ms).
  Native pose now retains its state, but CPU sampling still attributes 261 ms
  to App calls rebuilding `updateSpatialDescriptor` during 128 input samples.
- Inspection confirms `ModelRow.descriptor` has only one production consumer: App bounds.
  Its fill/material data is unrelated to that consumer. Replace this redundant
  rendering descriptor with a keyed placement/bounds update at the existing
  `SpatialBoundsOwner`, accepting only shape and pose fields. Initial admission
  establishes local geometry and affine state; later changes update that owner.
  Reuse its linear transform for position-only updates. Drop removed placements
  and dispose all retained state with the existing App lifecycle.
- This extends the next slice within the already approved BIM presentation and
  necessary 3D Preset owners: bounds, App model projection, direct tests/docs.
  Core, shared Render beyond the approved handoff, 2D, input rate, geometry and
  visual quality stay unchanged. The existing `spatial-detail-work` and
  `area-drag` criteria apply. Test the current complete-descriptor measurement
  before implementation; then prove changed fields, retained local/linear work,
  rejection, removal/reuse and geometric equivalence before App/FPS checks.
- Self-review: bounds are derived output, not another editable model. Do not
  make App assemble or validate full rendering input for a bounds query. Keep
  existing full-descriptor/instance bounds consumers working; the new placement
  path has an explicit field contract and does not own history or scheduling.
- Typechecking identifies explicit complete reads in the permanent raster probes.
  Preserve that current read contract through an on-demand row getter, with no
  maintained descriptor or field-update work. Also remove a redundant self-assign
  left after retaining App member rows; the formal setter-count regression fails
  with two position writes for one accepted change and must require exactly one.

Current continuation evidence:

- Real shared-source A-to-B-to-A transactions and a single ordered computed batch
  both retain the two accepted changes. The four Scene detail cases pass, as do
  80 Render cases including ordered 2D updates and existing rejection/resync rules.
- Native pose tests preserve custom admission and shared-input isolation. The
  keyed bounds cases prove geometric results, unchanged linear work on translation,
  atomic invalid/overflow rejection, removal/reuse and disposal. Twelve App
  projection/UI cases pass, including zero whole-descriptor bounds calls and one
  presentation position assignment per change. Preset build, BIM typecheck,
  scoped ESLint and the 19 naming checks pass.
- Ten actual App operation cases pass on the new bounds/row handoff. The latest
  uninstrumented complete-scene run measures **17.87 FPS**: 120 presented/completed
  frames in 6,716.4 ms, 4,512 selected of 9,125 members, canvas 2400 by 1594,
  zero geometry builds/document captures, retained unaffected rows/shapes and
  successful full-selection Undo/Redo/cancel. This remains a failed 60-FPS gate.
- Evidence is under main-repository `tmp/bim-drag-session/`: `ordered-real-writes.log`,
  `render-tuple-*`, `retained-pose-*`, `bounds-handoff-red.log`, `placement-bounds-*`,
  `retained-row-writes-red.log`, `retained-row-*`, `placement-operations/`,
  `placement-final-green.log` and `placement-final-fps/`. The moved-view screenshot
  was inspected for this operation; it is not a microscopic rendering-quality claim.
- No push, merge, full local suite or CI monitoring. The performance goal remains
  active. Further work must use measured owner work, keep accepted changes intact,
  and preserve the unchanged full-App gate rather than reporting isolated speedups
  as completion. Core and existing 2D implementation remain untouched.

Next measured 3D batch boundary:

- Current CPU evidence (`placement-current-cpu/`) attributes about 16 ms per
  input frame to Render's native flush, including 6.5 ms in spatial synchronization.
  The existing native-work observer now reports its counts in the same full-App
  test: 474 draws, 4,512 matrix uploads and 8 submissions per presented frame.
  `native-counts/` measures 18.14 FPS under the unchanged gate.
- Existing `MeshBatches` owns slot matrices and bounds. It currently appends one
  GPU range and recomputes all ancestor boxes for every edited slot. Repair this
  owner and its `ThreeEngine.syncProjection` flush handoff: merge only adjacent
  or overlapping dirty matrix ranges and reduce each affected bound-tree ancestor
  once before queries/render. Keep disjoint untouched slots outside uploads.
- Formal tests first require exact changed ranges, bounded ancestor work, correct
  raycasts, removal/growth and no stale bounds. Preserve existing host invalidation
  semantics, logical IDs, shapes, material membership, history and input rate.
  No event/change coalescing is authorized: GPU transfer ranges are derived work
  within the existing frame flush, not accepted application changes.
- Scope is the necessary 3D Preset batch owner and its direct tests/docs plus the
  existing full-App evidence test. Core, shared Render and 2D stay unchanged.
  Self-review: queries already synchronize before reading; removal/growth must
  invalidate pending bounds correctly, and first buffer allocation is separate
  from steady-state dirty-range uploads. The spatial-detail-work and area-drag
  gates remain required; no isolated-case completion claim.

Native command retention continuation:

- The batch range/bounds regression passes (41 focused Preset cases). Actual
  hardware preserves a single changed 64-byte matrix transfer, picking and replay.
  Full-App uploads fall from 4,512 to 191 per frame, but the unchanged gate remains
  red at 17.60 FPS. Reduced work is not a complete-App performance pass.
- Current phase evidence still separates about 28 ms of canonical updates from
  14 ms of frame work. Native batch invalidation re-records unchanged draw command
  layouts for position-only changes. The next bounded owner is the existing
  WebGPU batch host: retain command layout while updating its matrix buffer;
  invalidate when mesh identity or instance count changes. Keep dynamic camera
  and material bindings active. Core's lifetime facade was inspected and does
  not traverse/copy payloads; it is not a repair target.
- First strengthen the hardware handoff test with zero pose-only command
  recordings and a visible edited-versus-original pixel assertion, followed by
  exact replay and source picking. Validate child replacement, instance-count
  changes, camera output and unchanged materials at this native owner. Scope is
  webgpu-platform, its existing fixture/tests and current App performance evidence.
  No source data events, command ordering, geometry, quality or input rate change.
- Self-review: a static bundle would incorrectly skip dynamic binding work, so
  retain the existing dynamic bundle. GPU buffer writes must still occur. The
  current spatial-detail-work and area-drag criteria remain the closure gates.

Current data-routing work boundary:

- Native retained commands pass hardware movement, exact replay, matrix bytes,
  picking and layout-invalidation tests. The next complete-App CPU run is 17.96
  FPS. It still spends time resolving the same property owner for each alias,
  constructing serialized owner keys, and scanning every inspector subscription
  for each changed member. The Core facade performs no payload traversal and is
  excluded. Native command retention is valid, but not the dominant remaining cost.
- Continue within the approved Scene target-resolution and BIM UI projection
  owners. Unique element requests permit owner lookup by registered property
  name inside each request; reuse that resolution for all its field aliases,
  preserve ordered relations and independent intentions for shared sources, and
  create record-only collections only for record mutations. Avoid stringifying
  owner identities. UI registration owns a dependency index; on changes inspect
  only subscribed fields for those keys, including multi-dependency deduplication
  and unsubscribe/re-registration. Do not inspect every dependency repeatedly.
- Formal work-count regressions must fail first: one owner resolution for x/y,
  no serialized target identities, no dependency enumeration on value updates,
  correct mixed/unmixed output, single evaluation with overlapping dependencies,
  and cleanup/re-registration. Existing target and UI tests preserve accepted
  behavior. Source files are SceneTree target resolution, BIM derived-state/ui,
  their tests and docs; Core, shared Render and native 2D remain unchanged.
- Self-review: lookup lifetime is one target request, not cached editable state;
  definition re-registration must remain immediately effective. UI dependency
  index lifetime is its existing subscription and cannot retain released fields.
  This is measured handoff work, not changed event semantics or a new scheduler.
- The same measured selection-overlay path requests individual member bounds.
  Its App projection currently allocates a fresh aggregate for that one retained
  result. Reuse the member's existing read-only bounds; keep group/iterable union
  behavior. Add identity and lookup-count assertions to the existing formal
  bounds publication case before the small direct-consumer repair.

Sparse native validation routing:

- The current native pose path reads only changed values, but its validator still
  visits every mesh rule and allocates each rule's key argument list for every
  position change. Both native poses and keyed App bounds use this validator.
  Output-only tests did not expose that repeated work.
- Replace rule scanning with one module-owned field-to-rule index at the existing
  3D descriptor validator. Full admission runs all applicable rules; sparse
  admission runs supplied fields plus only declared cross-field dependencies,
  once per rule. Keep camera direction/clipping, mesh pose/material, surface UV
  and distant/instance constraints unchanged. No App-side validation or new API.
- First prove that a position change currently probes unrelated field membership;
  then require zero such probes, dependency checks, atomic rejection and equivalence
  with complete admission. Scope is descriptor-validation and direct admission,
  engine and bounds tests, package docs and existing App performance evidence.
  Core/shared Render/2D, field values and accepted event order remain unchanged.
- Self-review: camera position requires direction/up validation; near and far share
  one range rule; surface depends on shape/distant; distant depends on instances.
  These dependencies must be indexed together, not skipped as unrelated work.

Current routed-work results and explicit approval boundary:

- Scene owner routing passes 14 focused cases. UI dependency routing, retained
  bounds queries and feedback pass 15 App cases. Spatial field dispatch passes
  81 directly affected admission/engine/bounds cases; the additional invalid-field
  and camera dependency cases pass (21 in the focused admission file). Four Scene
  computed regressions preserve both accepted A-to-B-to-A changes, including real
  shared-source transactions. Native command lifetime and matrix-transfer hardware
  tests pass. Ten real App operation cases passed before strengthening the mesh
  storage oracle; the unchanged behavioral cases remain valid on this source.
- Preset/Scene builds, BIM typechecking, focused ESLint and 19 naming checks pass.
  The final no-CPU/phase-profiling App run measures **19.46 FPS**, with 120
  completed/presented frames in 6,166.5 ms. All 4,512 selected members move in the
  unchanged 9,125-member scene at 2400 by 1594. Geometry builds and document
  captures remain zero; unaffected rows and geometry identities are retained;
  full-selection Undo/Redo/cancel pass. The moved screenshot was inspected for
  this operation, not as microscopic rendering-quality closure. No push or merge.
- Current CPU samples restricted to the actual measured drag interval attribute
  about 30.72 ms/input to canonical updates, including downstream computed/App/
  Render work, and 13.27 ms/input to frame work. These inclusive costs overlap;
  they must not be added as independent functions. Evidence is under the main
  repository `tmp/bim-drag-session/`: `routed-validation-cpu/owner-costs.json`,
  `routed-final-fps/`, `routed-operations/`, `routed-ordered-changes.log`,
  `field-validation-*`, `target-resolution-*`, `ui-dependencies-*`, `ui-bounds-*`,
  `bundle-native-final/` and `batch-work-*`.
- A later direct-consumer check identified another complete-container replacement
  in `RenderMesh.update`, after the already repaired Render Store handoff. A formal
  mesh regression confirms two accepted pose updates both reach the engine, but
  unchanged shape fields are read while reconstructing mesh storage. The strengthened
  full-App test measures raw/computed/render replacements at zero and **4,512 mesh
  field-container replacements** for one movement. These are field-container
  copies, not geometry rebuilds. `mesh-field-handoff-red.log` and
  `mesh-field-app-red/renderer-detail-work-*/renderer-detail-work.json` hold the
  permanent-test failure evidence; the spatial-detail-work criterion is red again.
- Runtime changes to `RenderMesh` are not included in the user's last explicit
  Render Store-only approval. Requested approval for this specific additional
  owner; do not modify it while approval is pending. Proposed repair: retain its
  existing property bag, assign only supplied enumerable own fields using the
  existing own-property utility, preserve arbitrary-key semantics and both ordered
  updates, and keep full reads only for explicit initialization/re-attachment.
  Required gates: mesh field work, existing engine-neutral mesh/2D behavior,
  native pose/history, the strengthened App storage oracle and the same 60-FPS
  test. Core and existing 2D implementation remain excluded. No new public API,
  scheduler, model cache, event suppression, geometry or quality change.

RenderMesh approval (2026-12-11): the user explicitly approved the additional
`RenderMesh.update` field handoff. Execute the proposed retained-field repair
and focused gates above. The mesh regression still fails on this source before
implementation (`mesh-field-approved-red.log`); both accepted updates arrive,
but an unchanged shape is read during container replacement. Preserve enumerable
own string/symbol keys and initialization/re-attachment semantics. No adjacent
Render owner, Core, 2D behavior, event suppression or reduced workload is authorized
by this approval.

The approved mesh repair passes 53 directly affected Render cases and nine App
operation cases. Full App storage replacements are now zero at all four owners;
4,512-member dragging remains 19.15 FPS with Undo/Redo/cancel passing. CPU evidence
(`mesh-field-cpu/`) still attributes about 31 ms/input to the complete canonical
handoff and 13 ms/input to frame work, including downstream work rather than
exclusive Core cost. Continue the already authorized Preset detail boundary:
native batch placement updates currently inspect unchanged geometry/material
fields. Prove this in `spatial-batch-work.test.ts`, preserve full admission for
actual geometry/appearance changes (including mixed queued changes), and route
pose-only changes to the existing placement owner. No new shared Render, Core
or 2D scope is introduced. Reuse the unchanged full App gate after the owner
regressions pass; partial work reductions do not satisfy 60 FPS.

Current results after the approved mesh repair and Preset field routing:

- `mesh-field-green.log`: 53 directly affected Render cases pass. Both accepted
  A-to-B-to-A updates are delivered; retained mesh fields include arbitrary own
  string/symbol keys and preserve later attachment semantics.
- `mesh-field-operations/`: nine App operation cases pass. One actual 4,512-member
  movement replaces zero raw, computed, render or mesh field containers.
- Formal Preset failures recorded nine unchanged shape/material reads for one
  admitted placement and 24 unrelated schema-field probes for a position patch.
  Both counts are now zero. `placement-field-green.log` passes 53 cases; the final
  14-case subset in `mesh-placement-final-tests.log` also passes. Appearance
  admission wins over queued pose changes in either order. `placement-native/`
  passes both hardware command-lifetime and changed-matrix/pixel-output cases.
- Preset/Render typechecking, scoped ESLint and 19 naming checks pass. Core and
  native 2D source remain unchanged; no commit, push, merge or CI monitoring.
- The unchanged full App remains below target: **18.95 FPS**, 120 completed and
  presented frames in 6,333.1 ms, 4,512 selected of 9,125 members at 2400 by 1594.
  All selected members move, geometry builds/document captures remain zero,
  untouched rows/shapes are retained, and Undo/Redo/cancel pass. Evidence:
  `placement-field-fps/`. Existing native-work/compositor observers remain active;
  CPU/phase profiling is off. This is not a meaningful FPS improvement over the
  prior approximately 19-FPS measurements and does not close Task 36.

Bounded iteration after the repeated whole-App performance failure:

The retained-field and sparse-admission assertions are now passing, so further
implementation must not assume another isolated allocation removal will reach
60 FPS. The unresolved boundary is the cumulative per-member work from the
existing property request through computed delivery and native frame completion.
Recheck the existing one-member and 211-member full-App controls, then use the
existing measured-interval CPU/phase evidence to attribute that work. These are
the same pointer, canonical mutation, computed, UI and Preset paths already in
Task 36; no repository-wide search or new runtime owner is admitted.

The next production change requires a concrete repeated-work failure in those
owners and a permanent failing oracle at its canonical boundary. Preserve all
accepted changes in order and the current complete scene, resolution, UI and
60-FPS gate. Do not replace movement with a renderer-only group preview or
drop computed updates to improve the number. Any additional Core, Render or
2D mutation still requires explicit user direction. Self-review: the previous
plan incorrectly treated local work removal as sufficient performance progress;
the revised gate requires actual end-to-end improvement, not just a lower local
counter. Existing behavior results remain evidence for their tested boundaries,
while the whole-App performance criterion stays failed and the goal stays active.

The ordinary one-member/211-member controls pass at 60 FPS. Added permanent
recorded-perspective controls with the same full 9,125-member scene and
2400-by-1594 canvas; both also pass 60 FPS with the same 474 native draws/frame.
The 4,512-member workload therefore still requires cheaper affected-member work,
not reduced scene detail or resolution. Evidence: `mesh-placement-controls/`
and `mesh-placement-perspective-controls/`. The current phase diagnostic
(`mesh-placement-phases/`) is diagnostic only: instrumentation is enabled and
the performance assertion is intentionally disabled by the existing profile mode.

The next confirmed repeated preparation is inside the already authorized Props
field handoff: each accepted field builds equivalent event envelopes separately
for immediate delivery and its history candidate, and serializes the same
property/field identity again on every sample. Scope the repair to
`property-value-changes.ts`, its formal regression, direct history consumers and
this existing contract. Reuse accepted events for history evidence without
creating a cyclic candidate; retain every actual A-to-B and B-to-A delivery.
Stable history-key derivation belongs to the live property instance and field,
with weak lifetime ownership, rather than an App cache. Preserve the existing
key encoding and keep pending value validation, rollback and cancellation.
The regression checks cold and repeated preparation work, exact event/value
identity and both accepted changes. Self-review preserves the public payload,
current property-owner lifecycle and existing shared-source routes; no new API,
Core change, Render change or 2D behavior is introduced. Run the existing full
App gate only after these direct owner/history regressions pass.

Props event/history preparation results:

- The permanent regression fails before repair because the second sample
  serializes both unchanged field identities again. After repair, cold identity
  preparation is two and repeated preparation is zero; both accepted update
  batches and exact before/after references remain present. Candidate evidence
  reuses accepted events without a self-reference cycle.
- Six Props cases, nine directly selected Factory history cases and seven
  actual App computed/session/storage cases pass. Props typechecking and scoped
  ESLint pass. Evidence: `field-history-red.log`, `field-history-green.log`,
  `field-history-consumers.log`, `field-history-operations/`.
- The latest unchanged full-App measurement is **20.75 FPS**, 120 completed and
  presented frames in 5,783.1 ms. The full 4,512 of 9,125 members, 2400-by-1594
  canvas, unchanged geometry, zero document captures, and Undo/Redo/cancel remain
  verified. Evidence: `field-history-fps/`. This improves the latest sample but
  remains far below 60 FPS; no complete performance claim, push or merge.
- The next work remains the already traced per-member canonical-to-computed/UI
  and native placement costs. Do not reopen completed container-copy repairs,
  blame Core from inclusive timings, suppress accepted changes, or infer that
  another small counter reduction will by itself satisfy the complete-App gate.

Next App-owned slice: numeric inspector aggregation and retained row updates.
The UI dependency index already limits affected fields, but numeric selectors
still format every selected contribution into text before determining whether
the display is mixed. Keep numeric values in the UI aggregation owner and format
only the displayed homogeneous value. Scope: `derived-state/ui.ts`, its tests,
`ui/properties.ts`, and direct App computed/inspector cases. Preserve the emitted
UI Context contract (`value: string`, `mixed: boolean`), exact numeric comparison,
mixed-to-homogeneous transitions and all input editing behavior. The permanent
regression uses 128 selected numeric contributions, changing all values while
remaining mixed and then converging to one displayed value; it checks read work
and formatting work separately. No native renderer or Framework mutation is
authorized by this slice. Review the existing `ModelProjection` field path only
for repeated unaffected work before selecting another concrete implementation.

Numeric UI slice: six unit cases, four actual App inspector cases, typechecking
and scoped lint pass. Numeric contributions stay numeric until a homogeneous
value is displayed; the public UI Context contract stays unchanged. CPU sampling
of the same 4,512-member gate still records only 20.57 FPS (diagnostic, not
acceptance). Evidence: `numeric-ui-green.log`, `numeric-ui-operations/`,
`numeric-ui-cpu/`. The next slice targets the measured App projection work.

Bounded App projection replan: `applyComputedChanges` currently accumulates only
the final field value in an intermediate map before `refresh`. This loses ordered
A-to-B-to-A writes in the presentation owner. Extract one row-update owner used
by document/metadata refresh and computed events. Consume each accepted computed
event in order; aggregate only notification identities/dependencies after those
writes. Retain the UI Context route and dependency index. Ordinary position
changes must not construct member snapshots, reprepare shapes, or inspect shape
indices for unchanged triangle totals. Record patches retain the existing narrow
computed-field read; external admission and authored/history owners are unchanged.
Scope: App derived-state model, its direct tests and current spec/flow. No Core,
Preset, shared Render, UI Context package or 2D edits. First prove ordered-value
and unchanged-geometry work failures, then run direct projection/UI regressions,
computed/drag/inspector App consumers and the same full-scene FPS gate. The
self-review preserves one UI notification per accepted publication, independent
authored values, shape rebuilding on real geometry/scale changes, removal totals,
Undo/Redo/cancel and disposal. No claim that these savings alone guarantee 60 FPS.

Ordered App projection results: the new regression first sees only the final
A value; it now observes A-to-B and B-to-A assignments in order, with one
publication notification. A position-only update previously read shape indices
twice; it now reads neither. Sixteen direct projection/UI cases pass, as do the
eleven initial App operation cases. The resize consumer exposed a stale UI
dimension result keyed only by retained Member identity. Its existing E2E now
also checks dimensions immediately after creation; explicit geometry, rotation
and scale dependencies repair that lifetime. The focused resize case then passes
initial extents, edit, Undo, Redo and reopening; multi-selection reuse still passes.
The full unchanged 4,512-member App currently measures **20.93 FPS**, 120 frames
in 5,733.1 ms (`ordered-app-fps/`). No push/merge or 60 FPS claim.

Next authorized 3D Preset slice: native batch bounds currently transform all
eight geometry-box corners after each position-only change. The linear part
(rotation/scale) did not change. Keep the linear transformed bounds with each
existing placement; update only its translation until the linear matrix or
batch geometry changes. Ownership is MeshBatches, retired with its placement.
This consumes existing native pose changes, with no App instance state, public
API, Core, shared Render, 2D or geometry modification. A permanent regression
must first show repeated full-box transforms on translation, then prove zero
repeated linear work, unchanged transformed-corner bounds, rotation/scale
invalidation, hide/show and lifetime. Direct native batch tests and hardware
App selection/edit/history/60 FPS remain required. No accumulation of translated
bounds is allowed: derive each translation from the retained origin-relative
linear result to preserve accuracy. This slice does not lower the full-App gate.

Native linear-bounds result and next iteration boundary:

- The 128-member translation regression fails before repair with 128 full
  Box3 transforms, then passes with zero. Fifteen focused Preset cases pass;
  rotated/nonuniform/reflected scale, large reversible translations, hide/show
  and placement retirement preserve transformed-corner equivalence to 1e-9.
  Preset build and scoped lint pass. No geometry or rendering quality is reduced.
- The actual UI Context handoff case passes: one Inspector-fields publication
  changes only XYZ entries, no Fill/layout publication, and mounted controls
  remain the same. Both actual hardware native batch cases pass. Evidence:
  `batch-linear-green.log`, `batch-linear-operations/`.
- Latest complete-App result is **20.40 FPS**, 120 completed/presented updates
  in 5,883.1 ms, unchanged 4,512 of 9,125 members and 2400-by-1594 canvas.
  Geometry builds and document captures stay zero; history evidence verifies
  Undo/Redo/cancel. Evidence: `batch-linear-fps/`. This is within the recent
  roughly 20-21 FPS range, not a demonstrated whole-App speed improvement.
- Inspector revision 616 records current native work and computed/TRS results,
  retains area-drag as failed, and leaves unverified historical criteria stale.
  Goal remains active. No commit, push, CI monitoring or merge occurred.
- The next iteration must address the combined canonical/transaction/projection
  cost measured in `numeric-ui-cpu/`, rather than treating further small constant
  reductions as sufficient. Current exclusive sampled costs per input were
  approximately Factory 5.63 ms, Scene Tree 4.57 ms, Props 3.58 ms, App 6.45 ms,
  Preset 7.65 ms and Render 2.96 ms; engine-library totals also include lodash.
  These precede the latest App/native repair and are diagnostics, not current
  acceptance timings. Core's own sampled work was only 0.28 ms. Do not reopen
  Core, classify inclusive Core time as Core work, drop ordered accepted changes,
  expand target resolution/history semantics without scope review, or lower FPS.
  Factory's journal still retains per-accepted-event delivery/rollback evidence;
  replace-latest history staging does not authorize dropping those event records.
  Further changes require an explicit repeated-work oracle at their existing
  authorized owner before implementation.

Next measurement control: compile the same complete App for production and run
the unchanged full-area test against Vite preview. Development versus production
cost has not been isolated by the current evidence. Add a permanent App-owned
performance-build script, using the declared Vite dependency and a main-repo
task output directory. Keep production dependency compilation and minification;
enable only the existing two DEV-guarded window references for the unchanged
E2E access, without a new runtime diagnostics API or instrumentation in product
code. No other Framework/App sources use import.meta.env.DEV in this checkout.
The benchmark still checks all 4,512 selected members, 9,125-member scene, exact
canvas, completed/presented frames, geometry work, Undo/Redo and cancellation.
Record the build mode as evidence; do not silently replace or erase development
results. The temporary preview port is owned and cleaned up after measurement.
This control changes no production API, event flow, visual quality or FPS gate.

Production control result: the unchanged full scene measures 23.30 FPS, versus
20.40 FPS in development. A separate sampled run measures 23.68 FPS; neither
passes. Production CPU evidence still attributes about 2.46 ms per input to
Three render traversal and 0.80 ms to visible-object traversal. Current opaque
batching leaves every logical member Group and its hidden source Mesh attached
to the native scene, so every render pass visits them alongside their instances.

Bounded native traversal slice: ThreeEngine retains logical ownership, visibility,
matrices and query identity in ObjectRecord/attachedRecords; the native draw
scene should contain only batch draw objects for batched opaque members. Detach
the redundant native Group after batch admission, and reattach it on a transition
to individual output. Logical visibility and selection must use existing logical
attachment evidence, not native Group.parent. This does not hide any rendered
member or change geometry, material, sampling, shared Render, Core or 2D behavior.
Scope is the 3D engine, permanent batch traversal/lifetime tests and owner docs.
First prove native traversal scales with logical members on the current code;
then verify bounded draw traversal, pose edits, queries, transparency migration,
ancestor visibility, detach/reattach and disposal. Run direct existing batch and
spatial correctness regressions, actual App selection/edit/history tests and the
same full 4,512-member gate. No FPS claim follows from work counts alone.
Self-review: native matrices are maintained by the existing matrix update owner;
spatial members already use world-space poses under the identity native scene.
Children keep their existing logical owner and independent native placement.
No new canonical state, cache, public API, event suppression or scheduling is added.

Bounded UI Context aggregation slice: production sampling attributes about
1.17 ms/input to field contribution updates plus dependency iteration. Most large
selections display Mixed before and after every translation. The projection can
prove that display from two currently valid unequal contributions rather than
rebuild every count on each publication. Keep the existing field contribution
index and exact counts for homogeneous/one-member updates. Mark affected selected
IDs pending; refresh the existing mixed witnesses from current projected values.
If they still differ, the Mixed result is exact. Otherwise drain only pending
contributions, then choose witnesses from the completed index. Removed members
must retire their contribution immediately; selection replacement resets all
pending values. Only UI presentation work may be deferred: ModelProjection still
applies every ordered computed change, and no canonical/history event is omitted.
Scope: ModelUIProjection and its formal tests/spec/flow; no new public API or
Framework change. First demonstrate all 128 mixed contributors are reread after
a translation although two suffice, then prove convergence to one value, witness
replacement/removal, unchanged-field isolation, selection reset and disposal.
Keep the existing single-member delta-only work oracle. The source remains the
retained computed projection; this adds no reread of canonical data or snapshot.
The existing UI Context field channel and mounted-control subscriptions remain.

Native traversal and UI Context aggregation results:

- The native regression first visits 262 objects for 128 opaque members; the
  revised engine visits fewer than 10 native nodes while preserving all logical
  handles. Twenty-two focused Preset tests pass. Both complete landmark raster
  comparisons pass (mean channel differences 0.00680 and 0.00523, limit 0.1).
  The four-case operation command reported all cases passed but was interrupted
  during delayed runner cleanup; the geometry-read case was rerun successfully
  in the next command. Do not treat its exit 130 as a clean job exit.
- The UI work regression first reads all 128 mixed contributors per publication;
  it now reads two current witnesses. Fifteen projection/UI unit cases pass,
  including convergence, removal, selection reset and single-field isolation.
  The actual UI Context publication and geometry-isolation cases pass, followed
  by five complete-App landmark identity/edit/history and mixed-properties cases.
- The old instance-editing test retained a mutable Member as its before oracle.
  It now retains the original position value and geometry reference at the
  observed boundary, asserts the exact requested translation, then compares
  Undo/Redo/reload against those values. No product workaround or copying added.
- Five computed-presentation/resize cases pass on the current source. Scoped
  lint, App typechecking, Preset compilation and naming gates pass.
- Full 4,512-of-9,125-member drag remains below 60 FPS: development 23.96 FPS
  (120 completed inputs, 121 compositor frames in 5,049.8 ms), production
  25.26 FPS (120 completed/presented updates in 4,749.9 ms). Both retain the
  2400-by-1594 canvas, zero geometry builds/document captures, stable rows/shapes
  and passing Undo/Redo/cancel evidence. These improve on the latest 20.40/23.30
  development/production controls but do not close performance acceptance.
- Evidence is under main-repo tmp/bim-drag-session/: batch-traversal-red.log,
  batch-traversal-green.log, batch-traversal-operations/, ui-mixed-red.log,
  ui-mixed-green.log, ui-mixed-operations/, ui-mixed-editing/,
  ui-mixed-presentation/, traversal-ui-fps/, traversal-ui-production-fps/.
  The new build-performance.mjs is a permanent production control, not a release
  change. No dependencies, Core, 2D or new shared Render mutations in this slice.
  No push, merge or CI monitoring. The overall goal remains active.

Next retained-field handoff slice (same approved owners): Scene target resolution
partitions values even when every requested key belongs to one property owner.
For that case, validate key-to-owner routing and pass the original values record
to Props; partition only when multiple owners actually require separate records.
No admitted values, metadata binding validation or Core API are bypassed. The
current multi-owner, shared-owner and records behavior stays unchanged. RenderMesh
also redefines an already-owned writable data property on every field update;
assign its value instead, defining descriptors only for newly introduced keys.
Its private storage is initialized by object spread, so existing keys are owned
writable data properties. Symbol/enumerability/prototype semantics stay intact.
Scope: Scene resolveElementPropertyTargets, RenderMesh.update, their direct tests
and owner docs. No Core, 2D runtime behavior or other shared Render changes.
Regressions must first prove the unnecessary value-record materialization and
repeated descriptors, then check exact owner partitions, failure atomicity,
ordered A-to-B-to-A delivery, introduced symbol/__proto__ fields, and retained
unrelated values. Rebuild these owners and run relevant App handoff/operation
cases plus the unchanged complete 4,512-member performance gate. These bounded
savings do not by themselves establish the final 60 FPS requirement.

Retained-field handoff results: 16 Scene and six Render cases pass, as do seven
unchanged Core consumer cases and seven actual App owner/computed/handoff cases.
For 1, 211 and 4,512 members, the values record now retains identity from the App
command through Scene resolution. The full development gate measures 25.56 FPS
(120 inputs, 121 presented frames, 4,733.1 ms); history and affected-only work pass,
60 FPS still fails. Evidence: retained-fields-operations/, retained-fields-fps/,
target-values-green.log, mesh-values-green.log, retained-fields-core-consumers.log.

Next bounded Props preparation slice: the ordinary field path repeats constructor,
schema and registration-version lookup for every property, although a prepared
batch uses the same type contracts. The general structural path already builds
one field index per type; its snapshot-based creation artifact is not the right
owner for ordinary values. Reuse the existing registries and validators inside
one ordinary batch lifetime: resolve each type contract and field index once,
validate every supplied value, then validate each type's registration revision
once before applying any member. Keep per-instance identity and before-value
checks and every accepted event. No persistent cache, copies, freezes, Core/API
changes or relaxation of invalid/stale-batch rejection. Scope is the existing
property-value-changes owner, formal tests and docs. First prove 128 repeated
schema reads, then prove one per batch plus redefinition invalidation, malformed
later values, publication failure and ordered history. Rebuild Props; run the
same operation consumers and whole-App performance gate before any push.

Props batch-contract results: all nine focused cases pass, including one schema
read for 128 members with all 128 supplied values validated, stale registration
rejection and ordered changes. Eight actual App operation cases pass. The full
4,512-member gate measures 25.35 FPS (120 presented updates in 4,733.1 ms), so
this slice has no demonstrated whole-App frame-rate gain over 25.56 FPS. The
60 FPS gate remains open. Evidence: property-contract-green.log,
property-contract-validation.log, property-contract-operations/ and
property-contract-fps/ under main-repo tmp/bim-drag-session/.

Drag history clarification: inspect Design and BIM session/common-API ownership
and the existing Framework commit boundary. Drag updates must publish their
ordered detail changes without committing Undo history; session end commits
once, and BIM cancellation rolls back without a commit. Current Design uses
immediate delivery with replace-latest history staging, not per-update commits;
its undoable:false option applies to selecting the dragged member. Strengthen
the actual BIM drag regression to observe commit notifications and history depth
after every distinct update, repeated update, release and cancellation. This
bounded slice changes only the App test and this plan unless it demonstrates an
App integration failure. Keep Core, Factory/session semantics and 2D unchanged;
do not disable rollback evidence or drop accepted changes as an optimization.

The strengthened actual-App session regression passes on the existing runtime:
zero commits and unchanged history depth at session start, after each of three
distinct position updates (including returning to a previous position), and
after eight repeated samples; one commit and one history item after release;
no new commit/history item on cancellation. All three accepted updates reach
computed projection. Undo/Redo/cancellation restore the expected positions.
No production history changes were necessary or made. Evidence:
drag-history-boundary/ and drag-history-boundary.log. This proves the commit
boundary, not zero transaction-processing cost or the outstanding 60 FPS gate.

Next bounded native screen projection slice: the standard spatial adapter keeps
an empty graphics wrapper per logical member. The world batch traversal test
does not exercise these screen-space wrappers. Add a regression with 128 wrapped
meshes and count both native scenes; empty screen branches must not participate
in every frame traversal. Preserve the complete logical tree, spatial picking,
visibility and edits. Screen graphics appearing/disappearing must update only
their native ancestor branch, retaining draw order and transforms; clearing and
redrawing an overlay must not readmit every world batch. Scope: the existing 3D
Preset engine, its native traversal regression and docs. No Core, shared Render,
2D engine, public API, geometry or detail removal. Prove the failing traversal
count before implementation, then check drawing/clearing, nested transforms,
reordering, visibility and destruction. Rebuild Preset and measure the same
full-App area drag; do not infer 60 FPS from the native fixture.

Native screen results: 47 focused Preset cases pass; the empty screen fixture
falls from 130 native nodes to one while logical picking remains available.
The actual full-App gate improves from 25.35 to 26.47 FPS (120 presented updates
in 4,533.1 ms), still below 60. All five raster/edit/selection cases finish their
assertions, but their combined runner exceeds its 300-second teardown guard;
record this as a failed job, not an all-green run. The scene raster differences
remain 0.0067963 (Taipei) and 0.0052336 (bridge). Full-selection Undo/Redo/cancel
pass independently in the completed performance job. Source evidence lives in
screen-traversal-{red,green,build,lint,naming-after}.log,
screen-traversal-operations/ and screen-traversal-fps/.

The phase-instrumented run completes but is diagnostic only (24.33 FPS): average
canonical write is 33.09 ms, including downstream computed/render work; direct
render fields account for 6.95 ms and overlay update for 4.02 ms. These timings
overlap and must not be summed. Add optional Chrome allocation sampling to the
same permanent performance scenario to identify allocation owners rather than
continue speculative arithmetic tweaks. This changes only test instrumentation,
retains the unchanged scene/input oracle and 60 FPS threshold, and records the
allocation profile separately from acceptance evidence. No runtime scope added.

Bounded review found that native detachment must not change screen coordinate
conversion for an empty logical child. A regression with a translated parent
first returned (12,23) instead of (42,63). Screen conversion now composes the
existing logical screen matrices, independently of native output attachment;
spatial ancestors remain excluded under the existing screen bridge contract.
All 47 focused Preset cases pass, including both conversion directions before
any drawing. The isolated App editing/selection command exits successfully with
three cases passed; the previous combined raster runner teardown failure remains
recorded. Evidence: screen-transform-red.log, screen-traversal-green.log and
screen-traversal-editing/.

Optional allocation sampling estimates 4,956.65 MiB of cumulative allocations
during pointer-down and 128 movement samples (including the eight warmup samples),
not retained heap. Large exclusive sites include lodash equalArrays (317 MiB),
Factory inverse preparation (278 MiB), journal construction (243 MiB), retained
Render field processing (234 MiB) and Render mesh field enumeration (148 MiB).
Inlining and sampling affect attribution; these measurements locate candidates,
not justify dropping transactions, changing drag semantics or bypassing the
standard computed/render path. Factory currently prepares canonical and shared
inverse payloads at journal admission; shared delivery exposes inverse evidence,
so deferring it requires checking that existing contract rather than merely
moving it to pointer-up. Source: screen-traversal-allocations/allocations.json
(inside its test-result subdirectory). The next memory slice must first prove
unnecessary allocation/work at the selected owner and preserve that evidence
contract, failure atomicity, ordered changes, Undo and cancellation.

Final current-source performance check after the screen conversion correction:
120 completed inputs, 121 compositor frames in 4,333.2 ms, approximately 27.9 FPS
(27.7 completed input updates per second). Do not count the additional frame as
an extra completed input or claim the exact 120-frame/60 FPS criterion passes.
The unchanged 4,512-of-9,125 selection, 2400-by-1594 canvas, zero builds/captures,
stable rows/shapes and Undo/Redo/cancellation checks remain intact. Evidence:
screen-projection-final-fps/. Naming, scoped lint, Preset compilation and the
47 focused unit cases pass. No push, merge, Core or 2D changes in this slice.

Next bounded Factory allocation slice: one canonical batch repeatedly projects
identical event options into separate shared payload option objects, then copies
the already-normalized options again for each inverse. Reuse that normalized
result only within one updateBatch admission and retain it in its forward and
inverse evidence. Keep each journal entry's mutable effective options separate:
the immediate delivery frontier can promote an individual deferred entry. Do
not defer inverse generation, change shared evidence shape, combine/drop events,
alter acceptance or compress the rollback journal. Preserve payload option
precedence, removal of unset/private controls, remote overrides, mixed delivery
and owner value references. A reused caller option object must be re-read on the
next batch; there is no persistent identity cache. Scope: Factory normalization
and direct tests/docs only. First prove 128 duplicate normalized option objects
and separate forward/inverse copies, then exercise replay, remote, rejection and
deferred/immediate delivery. Existing frozen-payload test expectations contradict
the user's accepted no-copy/no-freeze contract; update only directly affected
oracles, retaining ordered delivery and owner-value identity assertions.

Factory option reuse results: the 128-member regression initially produces 128
option projections; it now produces one per admission, retained by forward and
inverse evidence. A later batch observes changed caller options independently.
All 30 focused handoff/delivery cases, scoped lint, naming and compilation pass.
Directly related obsolete frozen-copy assertions now check retained value
identity and delivery/history ordering. Cumulative sampled allocation decreases
from 4,956.7 to 4,789.1 MiB, not retained heap. Full-App throughput remains below
60 FPS: the latest uninstrumented sample completed 120 updates in 5,049.8 ms,
about 23.8 updates/s. This does not establish an improvement over prior samples.
Evidence: shared-options-focused.log, shared-options-fps/,
shared-options-phases/ and shared-options-allocations/.

Revised retained-field handoff slice: the already authorized Render connection
still defines property descriptors for every existing field and allocates two
pending dictionaries for a single supplied change. Retained storage already owns
those enumerable writable fields. Preserve the same precondition, effective raw/
computed precedence and identity checks, but assign existing fields directly and
handle a single field without constructing multi-field staging dictionaries.
Keep the existing multi-field atomic validation and every ordered A-to-B-to-A
change; preserve own __proto__/symbol safety and failure-triggered resynchronizing.
Do not modify Render scheduling, adapters, Core, or 2D behavior. Scope:
computed-field-changes.ts, its directly relevant retained/mirror tests and docs.
The formal regression first proves repeated descriptor definitions for known
fields, then requires zero with retained bag/value identity. Existing mirror
failure/precedence tests and actual BIM computed/session cases protect behavior.
The unchanged full-App 4,512-member 60 FPS gate remains required. Self-review:
this changes the previously approved retained-field implementation, not its
public contract; no optional data validation is removed and no accepted change
is suppressed. It replaces further option-allocation tuning as the next slice.

Retained Render field regression: two single-field updates formerly created four
staging dictionaries and redefined four existing properties. Both counts are now
zero, with the same retained records and ordered value identities. All 81 focused
Render cases and six actual BIM computed/session/edit/history/reopen cases pass.
Naming, scoped lint and compilation pass. Evidence: field-assignment-red.log,
field-staging-red.log, field-assignment-green.log and field-assignment-operations/.
The six actual App cases also passed after the Factory option slice.

The user's cache question confirms current responsibility rather than adding an
App-side document cache: Design's Preset retains Vector fill projection and
bounds; shared Render retains presentation containers/objects; 3D Preset retains
native batches, matrix slots and draw commands; BIM retains domain shape results.
The full movement test already verifies zero geometry rebuilds. The next bounded
native slice addresses repeated transform derivation within those existing owners:
position-only updates still compose an unchanged quaternion/scale into the native
local matrix and recompute the unchanged linear part of placement bounds. Retain
those completed results until rotation, scale or shape actually changes, applying
only the new translation. No geometry, public event/API, Core, common Render or
2D edits. Scope: mesh-pose.ts, three-engine.ts, bounds.ts and their formal tests.
First prove 128 repeated native compositions and repeated linear-extents work;
then require zero for translation with exact placement, picking and bounds oracles,
rotation/scale/shape invalidation, rejected-input atomicity and disposal. Keep
custom descriptor admission active. Existing renderer area-drag/native operation
criteria and the same whole-App 60 FPS gate remain authoritative. Self-review:
new positions are applied from original linear results, not accumulated offsets;
all accepted native field changes remain visible in order, and every real input
validation still runs. This changes a derived-result lifetime inside the 3D owner,
not the authored/computed flow or drag/history semantics.

Native transform reuse results: the red work oracle observes 256 matrix
compositions and 1,152 linear-extent absolute-value operations for 128 pure
translations. Both are zero after repair. The extra native compositions came
from unchanged mesh-local identity transforms. Real quaternion changes still
perform Three's Euler synchronization plus one owned placement composition;
unchanged supplied quaternion values avoid that synchronization. Tests distinguish
that legitimate library work from the placement matrix owner. All 64 focused
Preset cases pass on the final source; both landmark App instance/edit/history
cases and selection rendering pass (three cases), with selection-hover.png
inspected. Compilation, scoped lint and naming pass. Evidence: linear-pose-red.log,
linear-pose-trace.log, linear-pose-final.log and linear-pose-operations/.

Latest full unchanged App: 120 completed and presented updates in 5,049.8 ms,
23.76 FPS; 4,512 of 9,125 selected, 2400-by-1594 canvas, zero geometry builds and
document captures, stable rows/shapes, Undo/Redo/cancellation all pass. This is
within the observed roughly 24-28 FPS range and does not demonstrate a whole-App
improvement or close the 60 FPS gate. The previous retained-field run was 28.25
compositor FPS with 121 frames for 120 inputs; do not claim these noisy individual
samples establish a speedup. Inspector sources and focused observations are
updated; area-drag remains failed, other unverified criteria remain stale.
No commit, push, CI monitoring or merge. The next performance iteration must use
current exclusive CPU/allocation measurements of the accepted data path; geometric
caching is already exercised and must not be treated as the missing overall fix.

Next bounded value-comparison slice, based on linear-pose-phases/: Props field
preparation, Scene Tree projection acceptance and Computed.set independently
invoke lodash's generic deep comparator for numeric tuples. Together the sampled
isEqual stack costs about 2.4 ms per input, excluding some GC. Preserve required
comparisons at these distinct authored/presentation owners, but remove generic
object traversal state for primitive numeric arrays. The semantic owner is
Utils property-value comparison: introduce arePropertyValuesEqual in its
propsManager utilities, use it only in the existing ordinary Props value path,
Scene Tree property-to-computed acceptance, and Computed setter. Existing arrEqual
is shallow and has different NaN semantics, so it is not a correct replacement.
Keep lodash behavior for every other value (including cyclic objects, mixed and
sparse arrays); preserve SameValueZero number semantics, array identity, ordered
changes and authored/computed separation. This adds no persisted/event identity,
Core change, Render change, 2D adapter change or dependency. Numeric arrays are
not tied to a 3D field name or tuple length. First strengthen the real Props
handoff regression to show generic deep-comparison work for admitted numeric
updates, then verify zero such work with output/event identity preserved. Test
utility parity against the existing comparator, plus directly affected Props
and Scene Tree contracts and full-App history/60 FPS. Self-review excludes broad
replacement of structural equality or Render's stricter own-property comparator;
only the three measured value handoffs consume the new helper. Numeric fast
comparison is a work reduction, not an assertion that 60 FPS will follow.

Numeric comparison results: the strengthened real Props handoff fails with eight
generic comparisons before the fix and passes with zero afterwards, retaining
both accepted writes and their exact value references. Utility parity tests
cover numeric tuples, SameValueZero, compound/sparse/cyclic values and generic
collections. Two Utils, ten Props and fifteen Scene Tree cases pass. Compilation,
scoped lint and naming pass. All six full-App computed presentation and drag
session cases pass; per-drag history semantics remain unchanged. Evidence:
value-comparison-red.log, value-comparison-utils.log, value-comparison-props.log,
value-comparison-scene.log and value-comparison-operations/.

The unchanged 4,512-of-9,125-member App test completes 120 updates in 4,699.7 ms:
25.53 updates/s, 121 compositor frames (25.75 FPS). Geometry builds and document
captures remain zero; unaffected rows and shapes retain identity; Undo, Redo and
cancel pass. The 60 FPS and exact presentation-count criteria remain failed.
This is not a completion claim or proof of a stable speedup. No commit or push.

Bounded target-resolution iteration: current CPU sampling still attributes
material work to per-element property target resolution. The shared component
registry already retains the property input index, but a single-owner update
also creates a fresh lookup Map for every element. Remove that redundant
per-element index: retain the first resolved owner directly and create a Map
only when the request actually addresses multiple owners. Keep source values
by reference and preserve all existing admission, ordering and ownership checks.
Scope is SceneTree.resolveElementPropertyTargets and its formal target-resolution
tests; no binding API, Core, Render, 2D adapter, persistence or event contract
changes. First prove repeated single-owner batches allocate a Map per request,
then require no per-element Map with exact output/reference oracles. Existing
multi-owner aliases, shared-source conflicts, invalid roots and records cases
must pass. Reuse current commands/projection Inspector criteria and the full-App
operations/FPS gate. Self-review: no retained state crosses calls, redefinition
still uses the registry's current index, multiple aliases for one owner reuse
the same resolved object, and a second owner promotes the local index without
changing target order. This removes intermediate lookup work; it does not claim
that this owner alone explains the outstanding 60 FPS failure.

Target-resolution results: the new work oracle observes 128 temporary Maps
before the fix and zero afterwards for 128 single-owner requests; original
values records, ordering and shared owner identities are preserved. All 22
target/binding cases, compilation, scoped lint and naming pass. All six full-App
computed/session cases pass again. The unchanged full-area test completes 120
updates in 4,649.8 ms (25.81 updates/s), with 121 compositor frames (26.02 FPS).
Zero geometry builds/document captures, stable unaffected rows/shapes, Undo,
Redo and cancellation pass. The 60 FPS gate remains failed; these timings are
within recent sample variation, not evidence of a stable overall speedup.
Evidence: target-index-red.log, target-index-green.log,
target-index-operations/ and target-index-fps/. No Core/2D runtime changes,
commit, push, CI monitoring or merge.

Bounded native pose admission iteration: current CPU evidence identifies
applyMeshPose and SpatialBoundsOwner.updatePlacement as recurring costs. Both
rebuild field/rule Sets and mapped descriptor records to validate a supplied
position even though position, rotation and scale have independent existing
validators. Extract those existing checks into shared, private Preset pose
assertions, consumed by full descriptor admission and these two detail owners.
Validate every supplied value before applying any change; retain exact admitted
value references. Do not add unchecked writes or trust caller freezing. Native
pose detail reads only supplied values, retains the existing matrix invalidation
rules, and preserves the custom readDescriptor route. Bounds retain linear
results until rotation/scale/shape changes and add current translation directly.
Scope: descriptor-validation.ts, mesh-pose.ts, bounds.ts and their existing
formal tests; no Core, shared Render, 2D or event/API changes. Before runtime
edits, demonstrate repeated validation-container allocations in native pose and
placement-bound operations. Require zero temporary Sets in those operations,
unchanged validation/rejection atomicity, geometry/material work and exact
bounds/picking results, then verify the existing App operations and unchanged
4,512-member 60 FPS gate. Names belong to private spatial admission and carry
no persisted identity. Self-review: complete/partial admission share one rule
implementation; absent scale still means identity; invalid later fields cannot
partially update pose; no scratch global state or value cloning is introduced.

Native pose admission results: each of the two formal owner tests observes
256 temporary Sets for 128 position changes before the repair and zero after.
All 66 selected Preset cases pass, including mixed-patch rejection, custom
descriptor admission, pose invalidation and bounds. Compilation, scoped lint
and naming pass. The two landmark instance/edit/history cases and selection
rendering pass; selection-hover.png was inspected. The unchanged complete-App
area drag completes 120 updates in 4,333.2 ms (27.69 updates/s), with 121
compositor frames (27.92 FPS). Zero geometry builds/captures and stable unrelated
rows/shapes remain intact; Undo/Redo/cancel pass. Evidence: pose-admission-red.log,
pose-admission-green.log, pose-admission-operations/ and pose-admission-fps/.
The 60 FPS criterion is still failed. No push or merge.

Bounded App field-mask iteration: the retained ModelProjection still constructs
a Set for each member's supplied field names, even when every member receives
the same single field. Reuse private read-only singleton field sets from the
existing member field registry; form a private mutable union only when more
than one distinct field is actually present. The UI can consume its existing
dependency Set directly for a single changed field, avoiding reconstruction of
that identical dependency union for every member. Scope: derived-state/model.ts,
derived-state/ui.ts and their publication/UI tests. This changes metadata
preparation, not accepted values, computed event ordering, subscriptions or
authored state. Verify no per-member field Set allocations for a 128-member
position batch, exact values and field notifications, mixed-field/duplicate-ID
union isolation, UI mixed-value convergence and field observer removal. Run
the directly affected App computed/session and full-area FPS cases. Self-review:
shared singleton sets are read-only consumer input, never mutated during a union;
observer registries own dependency-set lifetime, and UI state remains published
only through UI Context. No Framework, Core, Render or 2D edits in this slice.

App field-mask results: the new regressions observe 128 per-member field Set
allocations and 128 repeated UI dependency insertions before the fix; both are
zero afterwards. Nineteen projection/UI/connection cases pass, including
ordered reversal, mixed-field union isolation, selection changes, mixed-value
convergence and observer replacement. Eight actual App computed/session/Inspector
cases pass. Typechecking, scoped lint and naming pass. Latest full-area drag:
120 completed and presented updates in 4,216.5 ms, 28.46 FPS; 4,512 of 9,125
members and 2400-by-1594 canvas unchanged. Geometry builds/document captures are
zero; unaffected rows/shapes retain identity; Undo, Redo and cancellation pass.
Evidence: projection-fields-red.log, projection-fields-green.log,
projection-fields-ui-final.log, projection-fields-operations/ and
projection-fields-fps/. The 60 FPS criterion remains failed. No push or merge.

Bounded publication preparation iteration: current CPU and allocation sampling
identify repeated Factory publication-window keys for immediate batches, even
when batchPublications is false. That configuration always flushes the complete
batch, so the window-size index has no consumer. Skip only that unused preparation,
preserving the existing record order and flush/acknowledgement path. Single-ID
canonical evidence also allocates a duplicate-detection Set despite having no
second ID; validate its required ID directly and retain full checks for multiple
IDs or explicit shared-record evidence. Scope is these two Factory preparation
steps, detail-change-handoff.test.ts and current package documentation. No journal
collapse, deferred inverses, option sharing, delivery-policy change, Core, shared
Render or 2D changes. First prove repeated window construction and singleton Set
allocations through public batch delivery; assert exact forward values, Undo,
Redo, cancellation and unchanged grouped-window behavior. Reuse commands canonical
value/drag criteria and the unchanged complete-App 60 FPS case. Self-review:
existing pending records still flush together, empty batches retain current
behavior, malformed singleton IDs still reject before acceptance, and the general
evidence path remains authoritative for duplicates and shared coverage. Allocation
attribution to RenderLayer.updateElement includes inlined callees and is not by
itself proof that the layer constructs full snapshots; do not expand its scope.

Direct-consumer baseline review: all four failures in shared-publication.test.ts
also fail with this iteration's runtime changes removed. They still require the
previously removed owner-batch clone span, frozen delivery containers, or mutate
accepted nested evidence in place. Align those four oracles with the already
approved reference-preserving flow: exact value identity, ordered delivery and
inverse values, read-only observers and no clone span. Keep their real publication,
subtree restore and Undo assertions. This updates directly affected tests, not
runtime scope or the accepted history contract.

Publication preparation results: 128 singleton validations allocate zero Sets
(previously 128); immediate ungrouped publication performs zero window-index
builds (previously one per batch). Seventy focused Factory cases and six real-App
computed/session cases pass, as do compilation, lint and naming. The complete
unchanged App completes and presents 120 updates in 4,116.6 ms, 29.15 FPS;
geometry builds/captures remain zero and Undo/Redo/cancel pass. The 60 FPS gate
remains failed. Evidence: publication-work-red.log, publication-work-baseline.log,
publication-work-green.log, publication-work-operations/ and publication-work-fps/.

Next bounded mesh-field transport slice: current allocation sampling attributes
substantial transient allocation to the retained RenderMesh.update and Preset
adapter route. RenderMesh explicitly materializes a JavaScript key array and
reflects each field descriptor on every update. Initialize its private retained
field dictionary with a null prototype, allowing native Object.assign to apply
only supplied enumerable own properties safely (including __proto__ and symbols).
Keep public getEngineProperties plain-object output and pass the original patch
to the engine. This is the already approved RenderMesh handoff, not another Render
path. Preset updateSpatialMesh can map supplied keys directly to engine keys,
without filter/map field arrays or entry-pair materialization. Preserve its
current non-enumerable own spatial-field admission and unknown/symbol exclusion.
Scope: RenderMesh constructor/update, Preset components.ts and formal direct
tests/docs. First demonstrate the explicit key-array and intermediate mapped-array
work, then require zero such work with exact value identity, ordered A-B-A,
enumerability, prototype safety and complete field routing preserved. No Core,
2D, render-layer, scheduling, geometry, quality, history or public API changes.
Use current renderer handoff/spatial-detail criteria, focused App instance and
computed tests, then the full unchanged 4,512-member performance gate. Self-review:
native assignment cannot invoke an inherited setter on the private null-prototype
dictionary; existing getters on unrelated fields are never read; the native
engine still receives the original patch, and no field value is cloned or frozen.

Mesh-field transport results: the red oracles observe 128 explicit RenderMesh
own-key arrays and 128 filtered/mapped spatial field arrays; the repaired path
performs zero of those preparations. Three Render handoff cases, 33 direct
Render adapter/mesh consumers and 58 Preset cases pass. Special own fields,
non-enumerable spatial inputs, ignored unknown inputs, ordered updates and sparse
native placement behavior are preserved. Compilation, scoped lint and naming
pass. Six actual App cases cover both landmarks' identity/edit/history and
computed-only/authored separation. The complete 4,512-of-9,125-member test still
fails performance: 120 completed/presented inputs in 4,083.2 ms, 29.39 FPS.
Geometry builds/captures are zero, unrelated rows/shapes remain stable, and
Undo/Redo/cancel pass. Evidence: mesh-transport-red.log, mesh-transport-green.log,
mesh-transport-consumers.log, spatial-transport-red.log,
spatial-transport-green.log, mesh-transport-operations/ and mesh-transport-fps/.

These allocation reductions do not demonstrate a material whole-App speedup.
The next iteration must re-audit the complete accepted-value handoffs rather
than continue isolated array micro-optimizations. Current CPU-only evidence in
mesh-transport-cpu/ attributes about 24 ms/input to the synchronous gesture path,
including roughly 13 ms to property-to-computed publication and its consumers;
native frame flush adds about 7 ms. Those are nested costs, not additive owner
totals. Preserve current scope and every ordered event; no batching policy,
computed-only preview, geometry/quality reduction or Core/2D change is authorized.
The 60 FPS criterion remains failed; no commit, push, CI monitoring or merge.

Bounded whole-batch measurement iteration: repeated isolated allocation reductions
have not materially changed complete-App throughput. Recheck the actual owner
boundaries with per-batch timings without activating per-member phase callbacks.
The existing diagnostic mode activates those callbacks hundreds of thousands of
times and therefore cannot isolate uninstrumented owner costs precisely. Add an
owners diagnostic mode and a browser-only E2E helper that times public batch
operations, local computed publication, model projection and native frame flush.
Record call counts and duration samples, preserve this/arguments/return/errors,
and restore every instrumented method after the run. Scope is the existing App
performance test, its helper and plan; runtime, API, input samples, scene size,
output quality and the uninstrumented 60 FPS gate stay unchanged. Diagnostic
mode retains correctness/history checks but is never performance acceptance.
Use the real area-selection case to choose the next implementation owner; do
not infer that all inclusive timings are additive or reopen already-fixed work.
Current source confirms only one property-to-computed path is installed and
Design also uses the same authored position transaction path during movement.

Whole-batch results: about 23.9 ms/input is synchronous command work; computed
projection and its consumers account for 14.0 ms of that, including 10.8 ms in
computed application/publication. Model projection accounts for 2.8 ms; native
frame flush is another 7.8 ms. These timings are nested and diagnostic only.
The unchanged acceptance result remains 29.39 FPS, below the required 60 FPS.

Bounded binding-resolution repair: target resolution already builds and retains
the component registry's property-input index, but the immediately following
binding resolution rescans registration.properties for each member. Use that
existing index at the second handoff; do not add another cache or a new API.
Scope is Scene Tree root binding resolution, permanent owner tests, this plan and
the current Scene Tree contract. Keep active element/root checks, expected-root
rejection, property component type checks, canonical relations and shared-owner
classification. First prove repeated definition reads on the normal target then
binding path, and cover unregister/redefine, root replacement and stale targets.
No Core, shared Render, 2D runtime, event ordering, history or value changes.
Run focused Scene Tree tests, compilation/lint/naming and the actual App operation
and unchanged area-drag gates. Self-review: registry invalidation already owns
definition lifetime; property names must still match exactly, so an alias is not
silently accepted as a root slot. This removes repeated definition discovery,
not validation of new values or current root identity.

Related App intent repair: the move gesture currently recomputes the same plane
delta per member, materializes Map entry arrays, constructs a second Map, then
the command expands it again into root update records. Build the public Core
update records once from the gesture's retained authored positions, computing
the common displacement once per pointer input. The move command validates the
whole supplied batch and passes that same array to core.updateElementProperties.
Scope is the existing modeling gesture, member move command and their formal
tests; no Framework API or history/delivery changes. Preserve every position
value reference, validation before any write, locked/unavailable rejection,
no-op gesture filtering, authored baseline, session completion and cancellation.
Prove exact update-array identity first, then verify complete App drag/history
and unchanged 4,512-member FPS. This removes App-owned repackaging, not canonical
validation or required per-member position values.

Binding and movement-intent results: the binding regression observed 256 repeated
definition reads across 128 target/binding handoffs before the change, and zero
after reuse of the existing registry index. All 34 focused Scene Tree cases pass,
including redefinition, shared roots and stale/removed targets. The App command
now passes the exact supplied update array and position values to Core; focused
movement/admission cases pass, including invalid, locked, unavailable and empty
batches. Six actual App computed/session cases pass on the combined source, as
do TypeScript, scoped lint and naming.

The unchanged complete-App case still fails the performance criterion: 9,125
members, 4,512 selected, 2400 by 1594 canvas; 120 updates complete and 118 frames
are presented over 4,016.5 ms, approximately 29.38 FPS. Geometry builds and
captures remain zero, unrelated rows/shapes are stable and Undo/Redo/cancel pass.
These repairs have not demonstrated a material complete-App FPS improvement.
Do not claim 60 FPS or push. Evidence is under the main repository's
tmp/bim-drag-session/: binding-index-red.log, binding-index-green.log,
movement-intent-red.log, movement-intent-green.log,
movement-intent-operations/ and movement-intent-fps/.

Bounded native translation synchronization: current matrix synchronization still
multiplies complete child world matrices after a position-only update. The native
owner already distinguishes translation from rotation/scale and retains unchanged
linear matrices. Extend that distinction through world synchronization: update
only world translation coordinates using the current local translation and parent
world matrix, preserving the linear coefficients. Recalculate from current inputs,
not accumulated deltas. Full matrix synchronization remains authoritative for
rotation, scale, content replacement, attachment and initial placement. A pending
full update supersedes translation work; queries synchronize before observation.
Scope is 3D Preset native pose synchronization, its focused tests and package docs.
Core, common Render, 2D runtime, geometry, quality, event order and GPU submission
policy are unchanged. First prove repeated child matrix multiplication in the
existing 128-member fixture, then cover nontrivial linear transforms, large/small
positions, mixed update order, replacement/removal and picking. Verify work counts
and exact placement equivalence before the full unchanged App/history/60 FPS gate.
Self-review: the existing native matrix owner controls both paths; clear pending
translation state on retirement and let full owner updates handle invalidation.
This is derived matrix work only; every accepted field still reaches the engine.

Native translation results: all 27 focused Preset cases pass, including exact
matrix equivalence at large/sub-millimeter coordinates and 128 position-only
updates without child world-matrix multiplication (previously 128). Six actual
App computed/session cases pass. The unchanged complete-App acceptance records
120 presentations over 3,866.5 ms, 31.04 FPS; Undo/Redo/cancel pass, builds and
captures remain zero. Naming, scoped lint and Preset compilation pass. Evidence:
main tmp/bim-drag-session/world-translation-{red,green,build,lint}.log,
world-translation-operations/ and world-translation-fps/. This is not 60 FPS
acceptance and does not authorize pushing.

Bounded iteration after repeated complete-App failures: current owner timings
remain about 22.3 ms in commands and 7.4 ms in frame flushing (nested timings,
not independent totals). Keep the existing affected-field, authored/computed,
history and unchanged scene/presentation contracts. The next App owner is
HierarchyProjection's inherited lock/visibility evaluation: current movement,
picking and selection-bound consumers repeatedly walk unchanged ancestors.
Canonical hierarchy/flag changes already identify affected branches. Retain
their effective flags in that projection and update only descendants of changed
flags, inserted members or reparented roots; reset/disposal retires the output.
No position update invalidates these results. Unknown IDs retain current query
defaults. This does not retain or duplicate authored member data.

Scope: hierarchy projection, formal hierarchy work/invalidation tests, direct
movement and selection consumers, current App specification/Inspector evidence.
Prove repeated queries read no source flag fields, then prove ancestor/local
changes in either order, reparenting, add/remove/recreate, reset and disposal.
Preserve existing notification membership and unrelated row identities. Run
focused App tests, TypeScript/lint/naming, actual drag/session/selection cases
and the same complete-App 4,512-member gate. Self-review: sort affected roots by
current depth before deriving values, so a child never observes a stale parent
when both change in one batch; structural changes refresh only affected subtrees.
Core, shared Render, 2D, schema, document format and output quality remain fixed.

Direct-consumer verification exposed a handoff defect: the actual canvas flag
test passes visibility but still picks a locked descendant. ModelProjection
receives structural/metadata changes from committed batches, whereas the standard
Render consumer runs during applied batches. Its lock strategy can therefore
observe old hierarchy flags. Repair the App subscription boundary, not Render:
consume owner-scoped scene changes on the same applied route as computed changes,
before the already-registered Render projection. Use one lifecycle subscription
for this presentation owner and preserve original change references. Extend the
connection regression to require hierarchy delivery before committed observation,
foreign-owner exclusion, single delivery and retirement; then rerun actual group
flags, group history, computed-only presentation and drag-session tests. This
direct handoff repair is required to close the existing flag/selection contract.

Hierarchy results: the 128-member repeated-query regression drops source flag
reads from 4,096 to zero. Eleven focused hierarchy/movement/feedback cases pass;
the applied handoff and publication slice passes 16 cases. Ten actual App cases
pass (computed presentation, sessions, group operations, metadata/flag history
and inherited canvas picking). TypeScript, scoped lint and naming pass. Complete
App acceptance remains failed: 9,125 members, 4,512 selected, unchanged 2400 by
1594 output, 121 presentations over 3,866.6 ms (31.29 FPS). Geometry builds and
captures remain zero; Undo/Redo/cancel pass. No push. Evidence is in main
tmp/bim-drag-session/hierarchy-flags-*, hierarchy-handoff-*.

### User-directed App ownership audit - 2026-12-11

Replace further local acceleration with an ownership audit: identify everything
BIM does beyond registering/using Framework capabilities, rendering UI values
and forwarding user intent. Remove duplicate control at its App boundary before
optimizing that control. Retain domain schemas, semantic geometry conversion and
the required 3D interpretation of input. The user explicitly selected this
direction after the 31 FPS result; it supersedes further isolated App-cache work.

Fixed discovery scope: BIM runtime composition, navigation/Features, common APIs,
model/hierarchy/UI projections and selection feedback; their actual public Core,
UI Context, selection/session and 3D Preset facilities; the corresponding Design
composition and move/selection/inspector integrations. Do not reopen unrelated
owners or infer missing capabilities from different schema names. Core and 2D
remain unchanged. Preserve all validated authored/computed, event order, history,
cancel, hierarchy and precision contracts. The complete-App 60 FPS gate remains.

Initial evidence and removal candidates:

- `ui/navigation.ts` keeps pointer/gesture admission, movement threshold, pending
  start and cancellation state while `features/modeling-gesture.ts` also keeps
  closure gesture state and manually dispatches SessionManager snapshots. Design
  binds its Feature directly to `INPUT_DRAG` and uses the supplied session state.
  Trace the existing input registration before replacing this duplicated control;
  keep the App's tool/modifier choices and 3D construction-plane math.
- `derived-state/model.ts` maintains complete presentation members and per-member
  placement bounds in addition to Scene Tree computed values and native 3D state.
  Its geometry preparation is domain work; position/rotation presentation and
  repeated bounds calculation require separate justification. Core already
  exposes `getSpatialBounds`, but its current 3D implementation recomputes bounds
  from native geometry/matrices per query. Do not replace one duplicate with a
  more expensive full-scene query; verify the native retained bounds owner first.
- `derived-state/ui.ts` implements selection membership, per-field aggregation,
  mixed-state counting/witnesses, dependency dispatch and its own row map, then
  publishes finished values through UI Context. UI Context already owns registered
  `aggregate`, `aggregateKey`, `compute` and `triggers`; Design registers these
  definitions. Merely calling `setUIProperty` does not use that aggregation path.
  The existing default selection-context builder reads complete computed values
  and includes 2D group bounds, so do not blindly enable it for BIM or change 2D.
  Prove the 3D composition's narrow source handoff before retiring App machinery.
- `init/runtime.ts` independently defines selection/channel plumbing, listens to
  both selection-channel and selection-event delivery, materializes selected-member
  sets and filtered changed-ID arrays on model publications, and explicitly
  invalidates overlays. Compare actual default installation and supported
  selection/render observation lifetimes before retaining any of these routes.
- `derived-state/hierarchy.ts` retains canonical hierarchy metadata and inherited
  flags. This turn repaired its timing and repeated ancestor work, but that does
  not establish this second hierarchy projection as the final architecture.
  Inspect the existing UI hierarchy projection and public metadata/selection
  owners before choosing what remains necessary for BIM's organizational groups.

Confirmed reuse, not removal targets: movement already uses Framework sessions
and Factory transactions (no App Undo stack), main meshes use standard computed
Render projection/strategies, and camera orbit/pan use 3D Preset math. A wrapper
around a public API alone is not evidence of wrong ownership. No claim is made
that every App file or every domain calculation should disappear.

Next gate is an end-to-end ownership/removal design, not another matrix or lookup
micro-optimization. For each removed route, establish a permanent test against
the supported Framework route that proves the same UI behavior with no parallel
member-data processing. Use existing session/selection/UI/geometry cases as
preservation oracles, and measure actual affected-field work and complete-App FPS.
Do not retain an App workaround merely because its isolated benchmark passes.

### Canvas session ownership removal - 2026-12-11

Bounded slice: BIM canvas input registration, modeling Feature and runtime
composition, their direct tests and contract. Replace UI-owned drag admission,
pending-start promises and lifecycle with the existing InputSystem session-event
binding. Framework owns the queue, transaction, state and rollback. The Feature
interprets the App's tool/modifier intent, screen-plane movement, resize and
selection; its handlers use the supplied session state. Domain operation helpers
receive that state rather than keeping a second mutable closure. Programmatic
commands enter the same Feature for tests and semantic placement.

UI retains only native pointer capture/focus, hover transport, keyboard mapping
and presentation. Native capture targets the renderer canvas, so compatibility
mouse events reach Core's existing InputSystem. Cancellation uses the public
session cancellation entry point; no Core, InputSystem, 2D or shared Render edits.
Do not enable the 2D selection projection or introduce another data store.

Preserve click defaults, immediate 0.1-cube creation, drag resize, modifier
selection, empty-canvas marquee, selected-member movement, pan/orbit, final input,
release, blur/lost-capture cancellation and tool changes. No history during drag;
one release commit and rollback without a commit. Authored baselines are read
only at movement admission and accepted samples retain order.

Test-first: actual browser mouse input must enter handleSessionInput directly,
keep one active session and zero commits while held, then commit or cancel with
the original behavior. Existing drag/creation/navigation cases are preservation
oracles. The performance input fixture will dispatch MouseEvent to the actual
canvas instead of synthetic PointerEvent to its parent, matching the public
InputSystem transport; scene, selection, sample count, dimensions and 60 FPS
oracle remain unchanged. Run focused tests, typecheck, scoped lint and naming,
then full-App performance. This slice does not by itself close the remaining
model/UI projection ownership audit or authorize a push below 60 FPS.

User clarification: definitions use the Framework's automatic bindings. Features
and UI user actions communicate through common APIs; do not move a UI controller
into a Feature and call that completion. Include the directly affected common-API
boundary: modeling/camera operations and session command entry points belong to
common APIs, Feature files define handlers, and UI reads/subscriptions/input
registration use a narrow common-API facade. Preserve the existing Framework
lifetime guard for exported command APIs. Add a permanent boundary regression
alongside behavioral oracles. Native input transport is permitted only for a
verified missing InputSystem contract: right-button move, pointer capture/cancel,
and wheel deltaMode metadata. Normal hover, wheel actions, drag and keyboard use
registered InputSystem combinations. Do not change Framework to fill those gaps
in this slice.

Canvas ownership implementation result:

- Native mouse combinations now enter the registered Feature through
  InputSystem; Framework retains one session state. Removed UI drag admission,
  pending-start promises and the modeling closure state. Geometry interpretation,
  camera operations and programmatic session commands belong to common APIs.
  The command Feature binds common APIs with the existing lifetime guard. UI
  Framework reads and registration use a narrow common-API surface without a
  data store. Boundary regressions reject direct Core runtime access in Features
  and UI; behavioral regressions remain necessary beyond those static checks.
- The precision regression demonstrated that compatibility MouseEvent rounds
  subpixel coordinates: 120 distinct 0.2-pixel samples became 24 value changes,
  and the recorded marquee selected 4,520 instead of 4,512 members. The native
  metadata adapter now supplies only the matching PointerEvent coordinates and
  wheel units. The formal fixture emits the same pointer-then-mouse pair as a
  browser. It retains the original scene, rectangle, samples and acceptance.
- Seven canvas-session cases pass, including exact fractional coordinates and
  A-to-B-to-A input order, creation release/cancel and four navigation mappings.
  Eleven direct-operation cases pass, including final release coordinates,
  selected-bounds movement, glass selection, multi-member Undo/Redo/reopen,
  canonical source work and preview retirement. Fifteen earlier targeted cases
  also passed before the fixture transport correction, including oblique resize
  and six interruptions. Five unit cases, typecheck, scoped lint and naming pass.
- Full unchanged App: 9,125 members, 4,512 selected, 2,400 by 1,594 canvas,
  120 completed/presented frames over 4,049.8 ms: **29.63 FPS**, below 60.
  Geometry builds/captures remain zero; untouched rows/shapes and history remain
  correct. No performance improvement is claimed from this ownership repair.
  Do not push. Evidence: tmp/bim-drag-session/input-precision-*,
  common-boundary-operations, common-boundary-green.log. The intermediate
  common-boundary-fps result is invalid for comparison because it dropped
  fractional input samples and changed selected membership.
- Public composition guidance and the maintained Skill now explain definitions,
  common-API access and the narrow native-input exception. The offline bundle is
  regenerated and checked; no installed Skill, package version or Framework
  runtime was modified. Continue the existing model/UI projection ownership
  audit; this slice does not close its outstanding duplicate data processing.

### Properties definition and projection review - 2026-12-11

Next bounded owner: BIM Inspector registration, ModelUIProjection, their common
API and UI consumers, and permanent tests. First prove that a mounted position
control has a registered UI Context computation and dependency, and trace its
actual dispatch through the existing Preset subscription before replacing App
field counts, pending sets and mixed-value witnesses. Define property behavior;
do not move that machinery into a renamed common API.

Preserve mixed/common convergence, computed presentation, authored edits,
per-field invalidation, numeric formatting, selection replacement, group/lock
state, disposal, Undo and cancel. Existing UI work-count tests are evidence:
do not silently replace changed-field work with a full selected-data read or
lower their contract to accommodate another owner. Required checks are the
focused derived-state UI cases, Inspector controls/resize/computed browser cases,
new registration/handoff evidence and unchanged 4,512-member App performance.

Read-only discovery identified UI Context compute/aggregate registrations and
the Preset UI Context default. Its current context builder calls
getAllComputedData for selected elements and contains 2D group bounds handling;
its triggers support one key and its delivery subscribes to event batches.
These are questions to prove at the active handoff, not authorization to change
shared runtime or substitute a second App controller. Before runtime edits,
review selection-channel ownership, data identity, multi-input field dependencies
and the actual in-session publication timing. Keep Core, shared Render and 2D
unchanged. If the existing public path cannot satisfy the required contract,
record the precise gap and proposed seam before requesting additional scope.

Formal admission evidence for the Properties slice:

- `properties-registration.spec.ts` fails with zero mounted position
  computations registered in UI Context. This is the App integration defect.
- `spatial-ui-context-work.test.ts` invokes the existing Preset UI subscription
  and real UI Context with 128 selected spatial members. One position update
  produces the correct UI value but calls getAllComputedData 128 times. The
  actual Scene Tree implementation spreads computed.data in that method.
  Replacing the App aggregation with this path alone retains the forbidden
  complete-record work. No production Framework changes were made for this proof.
- Current UI Context triggers express one input key. BIM's dimension controls
  depend on geometry and scale; using an unkeyed trigger would recompute them for
  unrelated position/fill changes. Keep dependency dispatch at its existing
  registry owner rather than another App dependency map.

Proposed additional scope for user review: an optional retained selection-context
provider at the existing Preset UI projection seam, implemented for the 3D path,
plus multi-key triggers in the existing UI Context registry. Keep one existing
event-to-UI computation pipeline. The 3D provider retains canonical computed
references and selected membership for their valid lifetime, receives existing
detail changes, and invalidates on selection, removal/replacement, load and
disposal. It does not create editable records or a second queue. The existing
2D default context path and behavior remain unchanged; Core and shared Render
are excluded. Selection-context output must stay current through computed-only
changes, rollback and Undo, and no callback may merge A-to-B-to-A updates away.

Before admission, prove selection context reference identity, no complete-record
reads on a position update, exact multi-key trigger matching and deduplication,
unrelated-field silence and lifetime cleanup. Then remove the App aggregate
controller and connect registered Inspector definitions. Re-run actual App
Inspector/selection/history cases and the unchanged 4,512-member 60-FPS gate.
Do not change runtime under this additional scope without user direction.

Independent App slice while that decision is pending: move Inspector write
interpretation to the common-API command definition. UI sends selected IDs,
field identity and entered text; it must not merge full presented/authored
members or deep-clone geometry. Resolve the authored owners needed by that
intent once, construct only their changed values, and use the existing member
command/Framework transaction path. Remove the second source read and JSON
comparison in member edit preparation; Framework owns unchanged-value handling.
Geometry admission validates the supplied value without copying its unchanged
branches. Preserve input validation, authored/computed separation, exact
unmodified axes, mixed editing, scale/extent semantics and one completed Undo.

Formal admission: property-intent-work proves a position input currently reads
memberPosition twice instead of once. Its geometry case checks unchanged
opening references and source preservation. Existing computed-presentation,
resize-inspector and inspector-controls cases cover user-visible behavior.
No Framework runtime edits, new dependencies or presentation changes belong to
this independent slice. Field identities remain local runtime definitions;
persisted names and schema are unchanged. Self-review: this removes UI-owned
data construction, not merely relocation of a second model or history store.

App slice results and remaining admission gaps:

- Inspector and picker writes now call the registered common-API field/Fill
  commands. Position input resolves its authored owner once instead of twice;
  member command preparation no longer reads and JSON-compares the source again.
  No full Member reconstruction remains in UI writes. Geometry field changes
  preserve branches from the source read instead of deep-cloning them again.
- Geometry preparation uses the existing public readSpatialShape contract and
  accepts geometry/scale without requiring unrelated pose/material fields.
  A direct extent-command regression exposed the previous Inspector anchor
  calculation ignoring the rotated object frame (about 0.469 m error in its
  fixture). All three axis cases now preserve the fixed world corner.
- Thirty-three affected unit cases plus the three new rotated-extent cases
  pass. Nine actual App cases pass: one-owner read/write, mixed/atomic edits,
  mounted controls, authored axes under computed presentation, degree inputs,
  dimension reuse, extent history/reopen and continuous picker history/reopen.
- The end-to-end geometry reference case remains failing. Its bounded probes
  now prove the App retains the source read's unchanged openings, while that
  read has already copied them. A separate public read-only case confirms two
  unchanged readElementPropertyTargets calls return different geometry values
  by reference. In PropsManager, readPropertyTargets uses createDraft, whose
  read/fields routines clone saved owners and values. No runtime modification
  was made to that Framework owner in this slice. Do not weaken this oracle or
  substitute a computed baseline/App source cache to pass it.
- Proposed additional owner for approval: separate readPropertyTargets from
  mutation drafts, preserve its existing target/path/inheritance/shared-source
  resolution, and return admitted field references for read-only consumption.
  Core API, mutation/history and 2D behavior must remain unchanged. Admission
  requires the public read/Inspector tests plus focused existing inheritance
  read consumers; the UI Context seam approval is a separate decision.
- Full unchanged App remains below target: 9,125 members, 4,512 selected,
  2,400 by 1,594 canvas, 120 completed updates, 118 presented frames over
  4,066.5 ms: **29.02 FPS**. Zero geometry builds/captures; untouched shapes,
  positions, Undo, Redo and cancel pass. This slice does not repair the pending
  UI computation route or close the 60-FPS gate. Evidence: main-repository
  tmp/bim-drag-session/property-intent-*, property-source-red,
  authored-read-red and property-extent-*. No push and no Framework runtime
  edits in this slice. Public composition guidance and Skill explain intent
  writes and real-public-API evidence; the bundle is regenerated and checked.

Current-source profiling after the user requested an explanation, not approval:

- Replayed the identical full App through the permanent owner-timing and CPU
  capture modes. The owner diagnostic passes its correctness/work assertions;
  it deliberately does not serve as a 60-FPS acceptance result. No Framework
  runtime was changed while the three proposed seams await direction.
- Across 128 measured updates including warm-up, mean canonical command time
  is 23.28 ms; nested computed projection is 13.53 ms and nested computed apply
  is 10.28 ms. App model processing totals 2.72 ms per update across its two
  batch callbacks, including its UI consumers. Mean Render frame time is
  7.33 ms, including 3.88 ms in layers. These are nested measurements, not
  additive independent stages. Sources: tmp/bim-drag-session/property-intent-owners
  and property-intent-cpu; the uninstrumented acceptance stays 29.02 FPS.
- This evidence does not support promising 60 FPS from the UI Context seam
  alone. The CPU sample includes App adapters, Scene Tree/Props/Factory and the
  3D engine; sample self-time is not an independent-frame budget. The inspected
  engine already has a position fast path through applyMeshPose, so the general
  updateSpatialDescriptor spread is not evidence of full-descriptor copying
  during this position workload. Do not change the general path on that guess.
- A remaining App feedback listener rebuilds selected-member membership and
  filters changed IDs per update even though Framework owns selection. Keep
  this within the pending App ownership audit; do not substitute isolated
  micro-adjustments for the reviewed UI projection replacement or claim the
  source-read repair fixes sustained drag throughput. Await user direction on
  the explained Framework seams, then measure the remaining hot owners again.

### User-directed UI Context replacement (2026-12-12)

The user rejects retaining App UI controllers or treating the three proposed
Framework changes as prerequisites. Replace ModelUIProjection completely with
existing UI Context definitions and the Preset UI_CONTEXT default. Use the
standard element selection channel, canonical elementDataMap/flattenedElementIds
and field-level subscriptions, following Design. UI must not read ModelProjection
or construct/aggregate Member records. App compute definitions express BIM field
semantics; Framework owns dispatch, aggregation lifetime and notification.

Scope: BIM init, declarative UI definitions, common-API observation, direct UI
consumers and tests. No Framework runtime edits. Delete the custom counts, mixed
witnesses, pending sets, tree mirror and UI model listeners. Preserve selection,
groups, mixed values, effective dimensions, computed presentation, authored edits,
locks, tree operations, Undo/cancel and reload. UI-only draft/focus/collapse state
remains local. Geometry-dependent input schemas are UI definitions, not canonical
model copies; controls subscribe to their own selected parameter.

Validation precedes implementation: actual registration and canonical tree route,
static UI ownership, mixed/field invalidation, mounted controls, resize, computed
presentation, group selection and history. Measure the unchanged full App after
replacement; do not claim 60 FPS from registering UI Context. Prior proposed
Preset/UI Context/Props extensions remain unapproved and are not implemented.

The user approved only the 3D Preset installation seam after the actual App
failed at profile admission. The permanent request-resolution case reproduces
that rejection. Extend admission for existing SELECTION/UI_CONTEXT defaults and
pass the selected profile to existing installers so 3D omits the 2D selection
overlay. Reuse current computations/subscriptions. No UI Context, PropsManager,
Core or shared Render runtime changes. Preserve 2D installation, cleanup and
profile rejection for unsupported 2D shape/viewport defaults. Remove redundant
App selection/channel installation now owned by Preset. Add actual installation
lifecycle evidence, then resume App UI cases. Top tools are explicitly included
by the user: System Context owns the tool; its UI Context source drives buttons.

The user clarified that BIM is the first App completing the unfinished 3D
installation path and authorized all necessary existing facilities at that
entry. Complete the spatial composition, reusing Input, Selection, UI Context,
canonical projection and Render installation, with profile-owned 3D differences.
Keep Core, shared Render and existing 2D behavior unchanged. This is completion
of an unfinished entry, not proof that shared UI Context needs replacement.

Actual App evidence: 3 registration/toolbar cases, 9 editing/presentation cases
and 14 tree/group cases passed. The group lock failure traced to installing
Render before the App geometry/hierarchy producer; register the domain producer
before its consumers. A stronger creation case now verifies the visible extent
while the pointer remains down, not only after release. UI Context follows
committed batches by default, so its displayed extent stays at the initial value
until gesture completion. The permanent profile-delivery case proves the same
missing applied handoff. Select the existing applied batch source for spatial
presentation; reuse the same UI Context handlers and leave 2D committed delivery
unchanged. Do not create an App recompute queue.

Design drag comparison and spatial UI completion (2026-12-12):

- Reviewed Design's move-elements session, setElementPositions, shared delivery,
  Preset UI projection, per-property providers and session finalization. BIM uses
  the same Framework session and replace-latest position journal; its explicit
  rollback policy is product behavior, not another history implementation.
- After UI replacement the unchanged full-App acceptance is 25.14 presented FPS
  (119 frames / 4733.1 ms); Undo, Redo and cancel pass. Owner profiling shows
  registered UI calculations take 0.024 ms per update. Do not blame aggregation
  or promise 60 FPS from the UI wiring alone.
- Complete the user-authorized 3D Preset entry by selecting the existing Scene
  Tree computed references as UI Context input. Keep the 2D selection-context
  construction and committed delivery unchanged. Spatial presentation observes
  applied changes. No external provider API, App data mirror, UI Context engine
  change, PropsManager read change, Core change or shared Render change.
- Formal tests must first fail for full-record reads/reference loss, then prove
  selection, sequential changes including return to the original value,
  replacement/removal and teardown. Preserve the actual App's mid-drag controls,
  authored/computed separation and history. Profile the normal full App after
  these handoffs pass; do not substitute the instrumented diagnostic for FPS.

### User-directed 3D Preset reconstruction

The user rejects rebuilding a selection compute input after receiving detail
changes, including replacing copied records with a freshly gathered reference
array. That candidate is not an accepted architecture or a completion claim.
The user now authorizes reconstruction of all 3D-related Preset facilities,
using the corresponding 2D definitions, installation, ownership and execution
concepts. Keep Core, shared Render and existing 2D behavior unchanged. Read-only
comparison may include Design, Pixi, Sim and FieldScope; Sim/FieldScope lineage
is not correctness evidence. The active BIM goal continues under this expanded
scope. Do not push below acceptance or merge the PR.

Bounded discovery: inventory Preset spatial exports and direct importers, compare
each responsibility with its 2D counterpart, trace the actual public edit and
query paths, and use existing formal cases and current-source work/CPU evidence.
Mutation scope is 3D Preset owners, their profile-specific installation branches,
direct consumers required by changed contracts, permanent tests and owner docs.
No new dependencies, unrelated App redesign, lighting redesign or Core/shared
Render changes. Do not mechanically reproduce a demonstrated defect from a
shared/2D source merely because Design currently uses it.

| Responsibility | 2D reference | 3D owner and reconstruction obligation |
| --- | --- | --- |
| Installation and retirement | defaults/install, private prerequisites, owned-state, profile provider | Complete the same installation graph; install each canonical projection once; no separate App installer competing with defaults. |
| Component and property definitions | components/rectangle, props/components, registration relations | spatial/components and registration: separate independently edited properties, carry field detail, let Core own registration/removal. |
| Computed projection | Scene Tree applied property projection and Preset subscriptions | Consume the existing applied result once; do not resolve the same property again through a second PROPS observer. |
| UI and system values | ui/register-properties, Design providers and UI Context | Declarative field dependencies, narrow consumers, standard selection/tree; no full selected-record preparation per movement. Resolve any missing UI Context owner contract explicitly rather than hide a 3D controller in Preset. |
| Selection and interaction | selection defaults, Feature sessions, InputSystem | Reuse channels and session lifetime; isolate spatial bounds/hit math from UI and canonical writes; preserve cancel and one completed Undo. |
| Render adapter | ordinary component strategies and shared Render field updates | Use the same adapter flow; engine-specific values reach Three through the abstract engine contract, not a parallel main-model layer. |
| Camera and transient output | viewport/system properties and registered layers | spatial-layer/camera helpers: state-driven camera output; normal model rendering remains canonical. Preserve supported simulation presentation consumers without treating them as editor architecture. |
| Engine execution and resources | Pixi retained objects/resources/frame ownership | Three retains objects and resources, updates only dirty fields/placements, and uses Render frame ownership. Geometry, material and instance identity survive pose edits. |
| Spatial queries and editing math | 2D query/bounds and pure geometry helpers | Keep 3D math in its owner, invalidate only its dependencies, and avoid scene synchronization for unaffected queries. |
| Asset and appearance inputs | engine resource admission and owner cleanup | Preserve explicit decode/admission and resource retirement; do not bring asset decoding or unchanged material setup into dragging. |

Validation is established before each changed owner: registration/lifecycle
conformance; one canonical projection per edit; owner/field/reference identity;
zero unaffected shape/material work; selection, mixed UI, continuous creation,
editing, computed-only presentation, Undo/Redo/cancel and reopen; affected Sim
and FieldScope consumers where their shared contract changes; ordinary 2D
installation/behavior preservation. The unchanged 9,125-member BIM with 4,512
selected members remains the final 60-FPS gate. Instrumented profiles are
attribution evidence only. Current uninstrumented result after the rejected
reference-only candidate is 25.04 FPS, not acceptance.

Self-review: this is not a full rewrite for naming or directory consistency.
Retain correct owners and algorithms, remove duplicated orchestration and data
preparation, and repair actual gaps at the authorized owner. The first concrete
composition defect is a second canonical PROPS observer installed by the new
3D UI default even though Scene Tree already projects applied property detail;
the earlier spatial-scene-projection entry explicitly avoided that duplicate.
A permanent installation/public-edit regression must detect it before repair.

The user additionally approved the shared UI Context incremental entry, enabled
only by 3D while preserving the existing 2D route. UI Context owns selection
input lifetime, declared dependency dispatch and recomputation. Preset installs
that owner once and forwards existing detail; it must not rebuild selected
records or gather a replacement reference array per movement.

Reviewed API design: UI Context creates a disposable computed projection from
an element-reference resolver and optional child-identity resolver. Selection
changes resolve the needed references once; computed detail updates reuse that
input and invoke only matching declared UI properties. Membership/load/rebinding
refresh the affected input lifetime, and disposal rejects late work. Descendant
resolution is optional source policy so BIM group aggregation retains its
semantics without a separate App selection/data mirror. Raw tree projections
continue through their existing owner. The existing UI Context recompute API and
2D consumers remain unchanged. Add exact multiple-field dependency declarations
where a displayed dimension depends on geometry and scale; do not recompute it
for a position change. No canonical data is copied, frozen or rewritten here.

Before production, permanent UI Context cases must detect: repeated source reads
on ordinary movement, unrelated computation, lost A-to-B-to-A delivery, stale
selection/descendant membership, replacement, and work after disposal. Actual
BIM cases must prove the same registration path, mid-gesture updates, history
and sparse work. The 3D generic mesh owner split is a separate admitted slice;
its current failing test is preserved until that slice is implemented.

#### Reconstruction evidence and next bounded segment

The UI Context incremental owner is now installed only for 3D. Selection input
is retained by UI Context; applied movement does not reread members or rebuild
input arrays. BIM definitions no longer expand groups from their own model.
Geometry/scale dependencies are explicit, preserving live Inspector output.
Twelve UI Context tests, sixteen Preset installation/UI tests and fifteen actual
BIM interaction cases passed. The 3D installation projects each property once.

The generic mesh now has six independent semantic owners. Standard public
registration, canonical position detail, retained mesh identity, Undo and Redo
passed in the actual browser for both generic spatial meshes and BIM members.
No legacy descriptor property or automatic migration is introduced.

The next engine-boundary regression found two whole-scene query passes and an
unconditional instance-detail pass. A ray rejected 127 of 128 members in the
spatial index but still read all 127 descriptors; screen picking enumerated every
logical object; flushing an ordinary scene enumerated objects for absent LoD.
The engine now retains spatial/screen candidates and actual detail consumers at
their native lifetime. Regressions prove zero unrelated descriptor reads and
zero full-object enumeration, preserving visibility, batch transitions, screen
clearing, attachment, destruction and existing instance-detail invalidation.

The measured full App after UI/installation repair was 28.80 FPS (120 frames in
4166.5 ms), not the 60-FPS acceptance gate. Instrumentation attributed 23.00 ms
to the complete public property command and 7.05 ms to frame work per update
(nested timings must not be summed). UI calculations were 0.002 ms. The latest
query/LoD changes require a rebuilt full-App measurement. Do not repeat isolated
optimizations without this evidence, and do not change Core, shared Render or
2D to make the gate pass. Public exports, owner docs and the maintained Skill
must reflect the new incremental contract. No push or completion is authorized
until the required current gates pass.

#### Current owner review and Skill correction

The rebuilt full App after the query/detail indexes presented all 120 updates
with 4,512 selected members at 2400 by 1594, measuring 32.88 FPS (3649.9 ms).
This is progress, not acceptance. No push has occurred. A separate native
appearance regression exposed reconstruction of the descriptor for a color-only
edit. The sparse appearance owner now preserves descriptor identity and admits
only supplied fields; four appearance/optics/batch cases passed. This correction
is not expected to improve a position-only workload and is not an FPS claim.

The next performance decision will use the rebuilt full-App owner/CPU evidence,
limited to the current 3D and direct-consumer boundaries. Preserve the existing
60-FPS oracle; do not compensate in App code for an out-of-scope owner defect.

The user clarified the Skill policy: prefer existing Framework capabilities,
not a blanket prohibition on custom implementation. Inspect public APIs, Preset
installation and extension points first. Missing wiring must be repaired as
wiring; an actual unsupported responsibility may be implemented at its semantic
owner using the existing change and lifetime contracts. The maintained Skill now
states that decision directly and no longer prescribes an App controller layer.
The public executable projection example retained a row-copy pattern despite its
incremental intent. A new permanent identity assertion failed first; retaining
the owned row and assigning only the changed field passes the same oracle,
including deliberate copying/freezing/full-row negative controls. This verifies
the example's behavior, not independent-agent compliance or a universal guarantee.

The rebuilt source passed eighteen actual-App operation cases: standard generic
and BIM registration, selection/editing, computed presentation, continuous
creation, cancel, Undo/Redo and reopen. The latest uninstrumented area-drag gate
remains failed at 30.90 FPS (120 presented updates in 3883.2 ms). Timing variation
from the earlier 32.88 result is not evidence of a material improvement or
regression. Source-owner profiling remains attribution only.

The retained public handoff probe now counts element and property resolution.
For 1, 211 and 4,512 selected members, `resolveElementPropertyTargets` performs
exactly N element and N property lookups, followed by the same N plus N lookups
in `resolveElementPropertyBindings` within one synchronous Core call. Supplied
value/field identities, zero whole-property rereads and zero snapshot loads still
pass. The added single-lookup oracle was incorrect: target routing and canonical
binding/shared-root admission have distinct responsibilities. Counts alone did
not establish redundant work. Withdraw the proposed Core change and the failing
lookup-count criterion; preserve the probe as diagnostic attribution. Core stays
unchanged. Required prepare/apply stale checks, all-or-nothing failure, journal
acceptance, ordered changes and shared/inherited intent semantics remain intact.

During the earlier review, complete the authorized UI Context lifetime
boundary. Current `ComputedProjection.apply` renews all selected input for every
hierarchy change, including a move/add/remove outside the selected dependency
branch. Add a permanent work-count regression for unrelated structural changes,
then classify supplied hierarchy identities against the existing selected and
ancestor dependencies. Renew input only when selection membership or ancestry
is affected. Keep the source references and existing 2D route unchanged; do not
add a second hierarchy model. Positive cases must prove additions/removals in a
selected group and moved ancestors still refresh, and later field updates use
the new membership. Run the affected UI Context/3D subscription cases and the
actual Properties/tree/toolbar registration cases. This does not change the
unchanged Core boundary or substitute for the full-App FPS gate.

This input-lifetime regression is repaired. The unit oracle first observed six
unrelated source resolutions; the actual App oracle first observed one selection
input renewal for reordering an unselected sibling. Both now pass. Fifteen focused
UI Context cases, three profile-specific Preset cases and nine BIM definition/
boundary cases pass. Four actual Properties/tree/toolbar cases pass, including
the new structural-work case. The UI Context package builds and the Skill/public
guidance now distinguishes affected ancestry/membership from unrelated edits.
No Core or Scene Tree runtime was changed. The previously recorded 30.90-FPS
result remains the last full-App measurement; this structural fix does not claim
an improvement to position-only dragging. The lookup-count failure is withdrawn after the ACID audit; rerun the corrected
public handoff test before updating its current observation.


#### ACID-preserving performance iteration

The user requires correcting the single-lookup test and Skill, then continuing
actual App and 3D Preset performance implementation. Associate this iteration
with the existing commands/position-handoff and renderer/area-drag criteria.
Core, shared Render and 2D runtime are excluded. Preserve the existing dirty
changes from prior authorized work. The 4,512-member/120-presented-update,
2400-by-1594, 60-FPS acceptance is unchanged.

First remove only the unjustified lookup-count assertion. Preserve position-only
handoff, value identity and zero snapshot-load assertions; retain phase counts
for diagnosis. Explain transaction phase responsibilities and semantic work
oracles in the Skill and its public composition guide. Existing binding,
prepared-batch/stale-write and journal-rejection tests are the ACID authority,
not a universal query-count rule.

Then use the existing full-App CPU and owner probes to identify expensive work
inside BIM and 3D Preset. Read only the profiled callers/helpers and their direct
contracts. Before production changes, establish a failing formal test proving
unnecessary computation at that owner while preserving correct updates,
invalidation, history and cancellation. Rebuild affected packages, run focused
owner and actual-App regressions, and measure the same full-App gate without
instrumentation or concurrent builds. No reduced scene, resolution, geometry,
required frames or transaction guarantees may satisfy this gate.

Alternative binding-resolution reuse is design-only here: any approach needs
canonical binding/shared-source evidence, a bounded valid lifetime and current
prepare/apply admission. Reusing an element ID alone cannot replace those checks.
Measure the potentially removable work separately; do not claim it will close
the FPS gap. No App-local transaction or binding cache may bypass Core.

Self-review: removing the mistaken count gate does not relax the FPS or ACID
gates. The current binding tests cover actual admission semantics. Timing and
work counts are complementary; only semantically redundant work is eligible.
The next runtime slice must name its concrete owner and failing regression in
this section before editing, without expanding the authorized packages.


The first concrete Preset defect is now identified: the 3D UI subscription sends
position-only changes into the element-list projector, which reads every changed
list row before checking whether the field belongs to that list. This is not
transaction admission: the list owns name/type/visibility/lock and hierarchy,
not position. Add a Preset regression counting elementDataMap accesses for scalar,
batch and patch position changes while proving inspector updates, and positive
metadata updates. Filter the 3D list projection by its existing field ownership;
forward all original changes to computed UI dependencies. The 2D path stays
unchanged. No transaction phase is removed. This is a bounded optimization,
not sufficient evidence for 60 FPS by itself.


The list-dependency regression now passes for scalar/batch/patch positions and
positive name changes. The rebuilt full App still fails at 32.14 FPS (120 frames,
3733.2 ms). Continue within 3D Preset's applied-event normalization: canonical
computed payloads already include Scene Tree action/event fields, but both
presentation subscribers reconstruct envelopes and per-event singleton arrays.
Preserve admitted payload identity and order, retaining necessary owner filtering
and normalization for the public computed-event shapes. This is a presentation
handoff, not target/binding or prepare/apply admission. The 2D normalization stays
on its existing route. Prove this through the actual UI installer before changing
runtime, then verify scalar/batch/record patch, mixed events, owner filtering and
current actual-App behavior. No cross-delivery cache is introduced.


A no-Core alternative exists in the public API: `updateElementPropertyTargets`
accepts the App's already-known property slot and still performs canonical
binding/shared-root admission and the normal prepare/apply journal. It avoids
alias routing but selects the more general override-intent path. Add an actual
BIM comparison fixture using the same gesture, 4,512 members and cancellation;
record timings and binding/target phase calls without a universal lookup-count
assertion. This is a test-only candidate until it preserves behavior and shows a
material benefit. Do not use the lower-level raw-property update API or cache
property IDs across gesture samples: those do not establish current binding and
shared-target isolation semantics.


The public-target alternative passed actual 4,512-member movement, unchanged
shapes, cancellation and unchanged history. It performed zero alias-routing
calls, but took 62.0-68.0 ms per sampled update, versus 32.5-47.7 ms for the
existing value route in this diagnostic. These short instrumented samples are
not FPS measurements. The more general override-intent path is not adopted.
This is executable evidence that fewer resolver calls do not establish a faster
or better transaction path. The comparison remains a permanent App test.

The remaining safe reuse design is owner-held registration/binding evidence,
with explicit validity across registration/rebinding/shared-source changes and
fresh apply-time checks. Current registration input indexes already provide
some of this reuse. Do not add an App cache, assume element-ID identity proves
binding validity, or remove distinct semantic checks. A new cross-phase evidence
contract would require a separate design/scope decision; it is not implemented
and is not assumed to solve the FPS deficit.


A remaining App duplicate is the move command's `assertPosition` call: the same
function is already the registered member-position schema validator invoked by
Core's atomic batch prepare. Keep lock and member-availability checks (App
policy), but delegate coordinate admission to that registered owner. First prove
that the transport currently reads coordinates before entering Core, and that an
invalid final member in an actual 4,512-member Core batch rejects every write
without a history entry. Then remove the App-only validation. This does not
remove any routing, binding, prepare/apply or commit check, and does not assume
that every repeated validation elsewhere is redundant.


Current iteration evidence: the corrected 1/211/4,512-member public handoff,
eight focused 3D Preset cases, two move-command cases, nine actual App
computed/Properties/tree/toolbar cases, and the actual session/routing/atomic
rejection cases pass. Type checking, scoped lint, the affected Preset build,
Skill example tests and generated bundle validation pass. The latest bundle
hash is c2c2824125db. Core, shared Render and 2D runtime were not modified in this
iteration; previous authorized dirty changes remain untouched.

The unchanged full-App gate still fails: 9,125 members, 4,512 selected, 120
completed movement updates at 2400 by 1594 took 3733.1 ms (about 32 FPS).
All-member Undo, Redo and cancellation pass, shapes remain identical, and the
gesture performs zero geometry builds and zero document captures. This is not
60-FPS acceptance and does not authorize push or completion. The compositor
record includes 121 frames in this run; that is retained as measured, not
normalized into the required 120-frame result.

Evidence under the main repository's tmp/bim-drag-session directory:
acid-final-fps/ (drag.json, history.json and trace.json), acid-current-cpu/
(cpu.json), acid-admission-final.log, acid-app-regressions.log,
acid-envelope-green.log, acid-move-owner-green.log and acid-skill-check.log.
The CPU diagnostic attributes approximately 23.4 ms per update to the public
property command including downstream projection, 7.2 ms to Render handoff
inside it, 2.4 ms to the App model inside it, and 7.1 ms to frame flush. These
are nested sampled timings, not additive independent budgets. UI projection
is about 0.2 ms per update. The correct next investigation remains the measured
handoffs and their actual dependencies; no universal lookup limit or claim that
removing one transaction phase achieves 60 FPS is supported.

The audited 3D backend already retains draw commands during matrix-only changes
and linear bounds during translations. Do not reintroduce those as hypothetical
missing optimizations. Existing registration indexes and canonical relation
lookup also already retain their outputs. Further cross-phase resolution reuse
must preserve current registration, binding and shared-source validity plus
apply-time stale checks; there is no approved new Core change here. The tested
exact-target alternative remains test-only because it was slower. Keep the
remaining performance criterion failed until the unchanged whole-App gate
actually passes.

#### Task 36 - Retire the App position projection

The user requested the removal of the duplicate BIM computed subscriber.
Limit this step to BIM, its tests and its modeling contract. Render already
receives position detail and the spatial preset accepts a single position.
The prior test counts showed a second row write and a bounds placement for
every moved member. The strengthened delivery test fails on both.

- Keep authored positions at gesture start, the existing Framework session,
  property transaction, computed event and direct Render strategy.
- Retire the App member mirror. Use retained Framework fields for reads,
  registered shape admission for geometry and the existing hierarchy for
  structure. Derive translated extents only when used by feedback or fit.
- Verify 1/211/4512 deliveries with zero duplicate row or placement writes,
  actual mesh identity, bounds, ordered changes, patches, groups, shape budget,
  UI, storage, cancel and history. Measure the unchanged 60 Hz full-App gate.

Self-review: no Core, Render, Preset, 2D, schema, ACID or timing contract
changes. Avoid per-member public world queries because visual ID resolution
visits the entire tree. Never use a previous frame as an authored edit base.

#### Task 36 - Measure ordered translation through transaction settlement

The user authorizes the seven owner changes below. Retain all ordered authored
and computed changes, local ACID, existing 2D behavior, System Context and
nested transactions. No release, deployment, public format, raster or input
policy changes. Use the current modeling flow (commands/drag-work and
renderer/area-drag, multi-drag). Scope evidence to direct source, tests and
existing drag diagnostics. Do not close the flow with stale or red criteria.

1. Route canonical targets through the existing Scene Tree binding index.
   Reuse active components only during admission. Reject stale bindings,
   registration, identity or prior values at the existing write boundary.
2. Project independent owner changes directly when the relationship graph
   permits it. Preserve ordering, aliases, inheritance and sparse updates.
3. Retain translation intent in the spatial engine up to the instance slot.
   Test linear transform invalidation, visibility and bounds before timing.
4. Share one spatial event adaptation across projections in the same owner
   lifetime. Preserve subscriber order, independent teardown and filtering.
5. Reuse bounds for rigid world translations only if proven by applied data.
   Invalidate on membership, shape, transform, hierarchy or partial changes.
6. Avoid repeated journal scans at settlement. Preserve all status counts,
   sparse history, failures and replay ordering.
7. Remove redundant inverse and delivery preparation for canonical changes,
   keeping immediate delivery and exact reverse compensation on failure.

Review every handoff against its formal regression before implementation.
After each stage build changed owners and replay the full 9,125-member Taipei
scene, 4,512 selected, with 120 distinct pointer movements, 541,440 updates,
no geometry builds, one commit, Undo/Redo and cancellation. Measure 120
presentations within 2,000.2 ms separately from instrumentation. Compare with
the same unmodified baseline. Run direct 2D controls, admission, projection,
rollback, and durable production checks. Revisit failing stages within this
scope. Never replace a failed full-App gate with a synthetic benchmark.

##### Follow-up within the same seven handoffs

The full gate measured 34.12 and 33.96 updates/s before changes and 38.92
after the first pass. Production took 2916.6 ms for 120 movements. The owner
trace attributes 18.0 ms to commands including 9.7 ms to computed delivery.
Frame work is 5.6 ms. These inclusive times must not be added together.

- For commands/drag-work, preserve independent checks at admission, apply and
  projection. Reuse the active component inside PropsManager admission and
  combine the direct computed projection lookup with the independent-owner
  check. Exercise stale ownership, records, aliases, ordered repeated writes
  and partial changes through the property and Scene Tree regressions.
- For renderer/area-drag and multi-drag, inspect the remaining pure translation
  handoff inside the 3D Preset. Eliminate redundant traversal of the instance
  hierarchy only where the batch owns a detached mesh. Preserve changes,
  per-object native state, query results, mixed poses and sparse uploads.
- Revisit Factory immediate grouping only where the admitted group already
  proves a common delivery slice. Preserve all inverse, delivery and rollback
  evidence and exercise the progressive and mixed-channel controls.

Each follow-up requires a red owner regression before implementation, focused
owner tests, build, and the same full-App timed gate. Recheck production,
ordered work and 2D controls after integration. The acceptance criterion stays
120 movements in 2000.2 ms with 120 presentations. Review confirmed these
steps stay within the existing handoffs, with no edits to shared Render, input,
System Context, UI Context, nested transactions, or the measurement window.

##### December 13 measurement record

The 60 Hz gate remains open. Measurements used the full Taipei scene with
both panels, Apple Metal hardware, a 2400 x 1594 backing surface and the
recorded perspective selection. The baseline includes the in-progress BIM
gesture changes at task entry. Values below are cumulative and reflect
individual runs unless a range is shown. Small differences can be noise.

| Step | Updates per second | Presented FPS |
| --- | ---: | ---: |
| Baseline | 33.96–34.12 | 33.96–34.12 |
| 1. Binding and admission | 34.12 | 34.41 |
| 2. Independent projection | 34.62 | 34.33 |
| 3. 3D translation | 36.55 | 36.85 |
| 4. Spatial event adaptation | 35.65 | 35.65 |
| 5. Selection bounds | 36.74 | 37.04 |
| 6. Journal settlement | 38.92 | 39.24 |
| 7. Inverse and shared delivery | 38.92 | 38.92 |
| Owner admission and projection follow-up | 37.31 | 37.31 |
| Detached instance follow-up | 37.90 | 38.21 |
| Immediate slice follow-up | 38.71–38.92 | 38.71–39.24 |
| Recheck after restoring the standard preflight entry | 37.70 | 37.70 |
| Final development build | 37.90–38.10 | 37.58–38.41 |
| Final production preview | 38.71–39.35 | 39.03–39.67 |

Every uninstrumented development area gate recorded 541,440 Render updates,
120 completions, zero geometry builds and zero captures during movement.
One and 211 selected members both completed 120 presentations within budget.
Three production runs verified the saved 4,512 changes and Undo/Redo, then
failed the time budget at 3049.9–3099.8 ms. The separate ordered diagnostic
verified all 582,048 published changes from 129 samples including warmup
and release. It observed zero Undo depth growth before release, one commit,
and one rollback from the separate cancel gesture.

Single-movement browser coverage measured 4,512 position updates, 4,512
single-element batch calls, 9,024 direct-property checks, 4,512 flush
scheduling checks and 4,513 render requests. The engine requested one
frame and Render flushed once. Counts alone do not establish scheduling
cost. No cross-element Render contract was introduced. The latest code keeps
the public PropsManager preflight entry, the apply-time identity and prior
value checks, and independent projection admission. No nested transaction
or System Context policy changed. The focused 2D controls passed. The
Inspector flow remains open.

##### Task 36 continuation - Scalar coordinate changes

The user requested Design-style scalar movement. Keep one position owner with
x, y and z as separate numeric keys. The task covers BIM member definitions,
commands, computed consumers, UI Context triggers, selection bounds, the file
boundary, the 3D Preset mesh adapter and native pose handling, direct tests,
this plan, the modeling spec and the affected Inspector contract. Keep Core,
shared Render, existing 2D paths, history policy and the stored format unchanged.
The earlier tuple handoff is superseded. No cross-element Render API is authorized.

For commands/position-handoff and drag-work, first prove independent axis
validation and ordered delivery of only changed keys, including reversals and
invalid final targets. Verify the unchanged shape and position owner identity
through partial Inspector edits, resize, history, cancellation and file reload.
For renderer/area-drag and multi-drag, verify native scalar pose updates,
retained placement, bounds and selection. Count every changed axis and every
affected member separately. Preserve 120 movements, 4,512 members per movement,
the 2000.2 ms presentation budget and the 2D controls. No diagnostic substitutes
for a full gate. Review confirmed geometry and persistence retain tuple inputs
at their own boundaries while no translation detail carries a position tuple.

Scalar coordinate results (2026-12-13, local working tree, gate open)

- Design already uses one plural Core call with per-element values. BIM now
  registers numeric x, y and z on one position owner. The movement session
  omits unchanged axes. An X-Y-X front-view session delivers those three
  writes in order and commits once. Editing X during computed presentation
  leaves computed Y and Z intact, including through Undo. Reprojection
  restores authored values. Stored position tuples and IDs round-trip.
- The new tests first rejected tuple transport and missing scalar support.
  The native ownership test also detected an array replacement on each axis.
  The engine now retains its own coordinates across field updates without
  mutating the supplied descriptor. No Core, shared Render, 2D or transaction
  policy changes were made in this continuation.
- Focused checks passed for 52 BIM unit cases, 48 spatial cases, 56 Preset
  controls, 12 Design cases, both landmark instance edit/reopen cases,
  14 gesture controls, type checking, lint and builds. The 39-case browser
  selection had 36 passes on the first run. One projection probe interrupted
  by a Vite reload passed in isolation. Two previously documented geometry
  reference cases in property-intent-work remain red. The numeric input
  fixture now waits for the wall editor before entering a height. The App
  preserves the openings received from the read, but the read already returns
  different references. The read-only PropsManager path remains out of scope.
- One perspective movement caused one Core request, 4,512 computed mirror
  applications, 13,536 scalar calls, 27,072 direct-property checks and 4,512
  native placement writes. The 120-movement gate kept all 541,440 member
  applications and 1,624,320 fields without geometry builds or save captures.
  A separate ordered diagnostic including warmup and release verified all
  1,746,144 fields over 129 samples, zero history growth during the drag,
  one commit and correct Undo, Redo and cancellation.
- Both 1 and 211 members passed at 60 Hz in front and perspective views.
  Two complete 4,512-member development runs took 7,016.5 and 6,633.1 ms.
  Three production runs took 6,433.1, 6,383.1 and 6,366.5 ms for 120 updates,
  about 18.8 updates/s and 18.8-19.0 compositor FPS. All 4,512 saved positions
  and history checks passed before the timing assertion failed. The previous
  production rate was about 39.3 updates/s. Keep the 2,000.2 ms gate open.
- Separate instrumented development runs show median command time rising
  from 18.0 to 40.5 ms, including computed application from 7.9 to 20.4 ms
  and transaction work from 2.5 to 8.5 ms. Render frame flush stayed at
  5.6 ms. These timings overlap. They do not isolate any one lookup as the
  cause or justify changing the shared Render entry point.

Local evidence lives under
`tmp/bim-drag-session/coordinate-fields-20261213/` in `production`, `final`,
`finaldelivery`, `finalowners`, `allaxis`, `retest`, `instances`, `gestures`
and `checkaxes`. The earlier comparison is under
`tmp/bim-drag-session/acid-routing-20261212/` in `profile7` and `production7`.

##### Task 36 continuation - Ordered coordinate batches

Asa authorized necessary Framework work for these three steps. Preserve every
ordered detail, rollback evidence, cancellation, one Undo entry, saved data and
all existing 2D behavior. Computed-only writes must leave authored data intact.
Keep the movement action's authored and immediate shared delivery contract.
Use current Render, Props, Scene, Factory and Preset consumers and their direct
tests as the discovery boundary. No new dependencies, remote operations,
transaction policy changes, render scheduling bypasses or other product work.

1. Prove computed isolation and reject scalar fan-out in a full perspective
   movement before implementing optional direct field groups in Render. The
   registered strategy must receive the same ordered detail, send one native
   pose update per group and preserve bounds, query timing and diagnostics.
   Nonparticipating strategies, structural fields and reversals retain their
   existing path.
2. Prove retained-field admission preserves before checks, order and atomic
   rejection. Reuse already computed field evidence when the complete input
   qualifies. Keep the general path for overlaps, raw shadows and reversals.
3. Measure and reduce Factory journal and immediate-delivery work with formal
   admission and replay tests. Preserve every ordered event and its inverse,
   including sparse and repeated keys, handoff failures and rollback.

Review each owner against existing public APIs, Handlers, session and active
Inspector commands/position-handoff and renderer/area-drag criteria. Keep
the full 9,125-member App, 4,512 selected members, 120 movements, 1,624,320
fields, both panels, production presentation and 2,000.2 ms gate at each
stage. Report timings separately from coverage. Focus on the affected render,
preset, factory, app, 2D controls, type and naming checks. No completion if
the frame gate fails. Review confirms the existing ordered field batch is
available before Render dispatch and no change to canonical data is required.

###### Task 36 iteration - Multi-field admission and projection

The three ordered stages improved mean presented FPS from 18.9 to 25.4.
The frame gate is still open. The current commands/position-handoff and
renderer/area-drag contracts, ordered projection and mutation tests retain
every before/after pair, field order, independent computed values, ownership
revalidation and one durable gesture. The full App profile still shows
repeated work inside field admission and projection. Reuse applies within a
single property of a batch, never across preparation, application or samples.

- First establish work-count and stale-field tests in property-value-changes
  and computed-detail-projection. Keep all field-level checks before mutation.
- In PropsManager value application, revalidate one binding for consecutive
  fields of the same admitted component. In Scene Tree projectPropertyValues,
  resolve the sole target once for a multi-field change. Preserve ordering
  for repeated keys, shared owners and private fields. No new options or
  changes to the transaction, notification, 2D or render scheduling contracts.
- Verify these direct suites, the same App controls, ordered delivery and the
  full production and instrumented 4,512-member drag. Reject a throughput
  regression. No additional candidate class or delivery-policy changes.

Review confirmed the next reuse boundary ends with the current property.
The initial resolution and independent application check remain mandatory.
The last field can invalidate the whole operation before the first write.
The Inspector performance criterion stays open until the original gate passes.

###### Task 36 measurements - Ordered coordinate batches (open)

The same 1,728 by 882 viewport, 2,400 by 1,594 canvas, both panels,
9,125 Taipei members, recorded 4,512-member selection and 120 movements
were used throughout. Each production run recorded 120 native updates,
4,512 changed saved positions and matching Undo/Redo documents. The
production means include all repetitions, including the interleaved reruns.

| Implementation | Production runs | Mean compositor FPS | Mean span (ms) |
| --- | ---: | ---: | ---: |
| Previous independent coordinate build | 3 | 18.92 | 6394.23 |
| Ordered strategy and native coordinate groups | 2 | 19.89 | 6058.05 |
| Retained computed field admission | 2 | 20.96 | 5749.80 |
| Journal membership and policy reuse | 5 | 24.77 | 4873.08 |
| Per-target binding and projection resolution | 5 | 24.33 | 4966.54 |

The last comparison is inconclusive for FPS. The first three measurements
averaged 25.36 and 24.37 respectively. Replaying the same builds in the
order 3, 4, 4, 3 averaged 23.90 and 24.27. The final pass retains the
measured reduction in redundant binding checks and target lookups. All
large-selection timing gates still fail the unmodified 2,000.2 ms limit.

- Each instrumented build applied 541,440 member updates and 1,624,320
  changed fields in 120 completed frames, without geometry builds or
  document captures during the measurement. Siblings and shapes stayed
  stable. All four history probes passed commit, Undo, Redo and cancel.
- The final ordered publication diagnostic verified 1,746,144 deliveries
  across 129 immediate publications including warmup and the final sample.
  History depth did not change during drag. Release added one entry and
  cancellation rolled back. The one-member and 211-member controls both
  passed at 60 FPS.
- Local computed presentation changed the rendered X value three times
  without changing the Property Component, history or shared publications.
  A separate immediate authored write with Undo disabled changed both the
  Property Component and presentation and published once.
- Evidence is under the main checkout's
  `tmp/bim-drag-session/axis-batches-20261213/`. Production runs use
  `s1p` through `s4p` and `s3pair0p`, `s4pair1p`, `s4pair2p`, `s3pair3p`.
  Functional traces use `s1d` through `s4d`, `sequence4`, `controls4`,
  `finalapp`, `positionEnd` and `gestures`. The prior production evidence is
  under `tmp/bim-drag-session/coordinate-fields-20261213/production/`.
  The previous Inspector results remain stale. No performance acceptance,
  release, commit or remote action is implied.

The separate `owners4` diagnostic measured median command time of 30.0 ms.
Its nested work includes transaction admission and delivery at 7.9 ms and
computed projection at 14.9 ms, of which application and downstream
observers used 11.8 ms. Frame flush was 5.5 ms and UI property computation
0.2 ms. These intervals overlap. A direct computed-only control
(`isolated4.log`) in the selected scene processed the same field count
at 48.3 updates/s with no publication or history. It omits authored intent,
pointer transport, shared delivery and rollback, so it cannot establish
whole-App performance or replace the gesture. Further improvements need
to reduce the per-field work on both sides of that boundary.

###### Task 36 iteration - Pose delivery and journal admission

The user approved the measured next steps in this order. The scope is the
3D Preset pose, field and instance owners, Render's corresponding direct
field and mesh handoff, Factory admission and immediate delivery, and their
direct tests and contract notes. Use existing data-driven publication,
registered strategy, retained mesh and native object commands. No alternative
gesture, engine scheduler, 2D change, reduced field count, skipped validation,
dependencies, remote operations or changes to authored/computed semantics.

Current evidence from the full Taipei drag puts writes and event preparation
near 0.7 ms, with about 11.4 ms spent in the synchronous Render subscriber.
The scheduler already combines requests. Removing a check without measuring
its cost is insufficient. Use the existing Task 36 commands/position-handoff,
canonical-value-work, renderer/spatial-detail-work and area-drag criteria.
The modeling specification still requires one native pose per distinct-key
group, ordered reversals, retained sibling geometry, pre-flush queries, full
replay, save/reopen and every immediate delivery.

1. Prove coordinate admission reads each scalar once and rejects a bad final
   field before changing a pose. Reuse the admitted native position and keep
   screen state separate in the 3D Preset. Check partial groups, orientation,
   material, transform changes, query-before-frame and retirement.
2. Verify the Render handoff retains independent keys and correct reattachment.
   Avoid repeat patch processing for an already admitted coordinate group.
   Keep the ordinary Render entry, capability checks, graphics ownership,
   scheduling and per-key diagnostics. Exercise opt-out and 2D regressions.
3. Prove the journal avoids redundant per-field projection work while keeping
   ordered immediate publications, every inverse, mixed policies, history and
   cancellation. Test failure, replay and compensation before measuring.

Self-review: ownership ends at the current synchronous change, graphic,
native record or transaction as appropriate. No retained pointer sample,
unvalidated external input or new App controller. Validate each stage with
a failing formal regression before production changes, focused work counts,
type checks, and the complete 9,125-member App with 4,512 selected and 120
movements. Verify production presentation separately from diagnostics.
The 2,000.2 ms budget and Inspector completion requirements remain unchanged.

**Measured results - 2026-12-13**

The formal regressions first exposed nine scalar reads for three axes,
repeated strategy eligibility and mesh field enumeration, and a second
collection of journal record references. The Preset now consumes each
validated coordinate once per group. Render resolves strategy membership
at registration and passes attached mesh fields through without building
another entry list. Factory shares the ordered record collection for
immediate delivery and publication. Repeated keys, reversals, inverse
records and rollback remain observable.

Production preview used the full Taipei App with both panels, 9,125
members, 4,512 selected by area and 120 movements. Rechecks ran on the
same builds in interleaved order. Values are arithmetic means per build.
The small differences between adjacent stages include run-to-run noise.

| Cumulative change | Runs | Mean span (ms) | Mean FPS |
| --- | ---: | ---: | ---: |
| Before this iteration | 2 | 5,049.8 | 23.92 |
| Preset pose admission | 2 | 4,766.5 | 25.42 |
| Render direct fields | 2 | 4,616.6 | 26.14 |
| Factory journal | 3 | 4,405.4 | 27.39 |

All nine production runs delivered 120 movements and updates. All missed
the 2,000.2 ms limit. The final build ranged from 26.99 to 27.69 FPS.
Each instrumented stage recorded 541,440 member updates, 1,624,320
field changes and zero geometry builds or captures in the measured window.
The first development run measured 13.51 FPS and is retained separately
from the production series. The final ordered delivery diagnostic included
129 input samples and verified all 1,746,144 fields in order. History depth
stayed constant during movement and increased by one on release. Undo,
Redo and cancellation passed. The 1- and 211-member controls met 60 FPS.

The instrumented median command took 29.1 ms against a 16.67 ms frame
budget. Transaction work measured 7.8 ms and computed projection including
downstream consumers measured 14.9 ms. Nested timings overlap. The
computed figure includes synchronous delivery to Render and cannot be
attributed to computed arithmetic alone. Focused checks passed for 603
unit cases and 33 browser cases, including existing 2D controls among the
unit cases. The area drag performance criterion remains open. Inspector
revision 713 is stale. No completion claim is made.

Local evidence under the main checkout at
`tmp/bim-drag-session/pose-delivery-20261213/` includes production
`baselinep`, `step1p`, `step2p`, `step3p` and their `recheckp` runs,
instrumented `step1d`, `step2d`, `step3d`, `ordered`, `small`, `owners`,
and the browser logs `appfinal.log` and `gestures.log`.

###### Task 36 iteration - Transaction allocation and native delivery

The user approved four measured steps. Scope is Factory journal admission
and delivery, the 3D Preset native adapter, retained computed fields in
Render, Property preparation and resolution, directly affected tests and
this plan. Keep shared 2D behavior, Core, schema, transaction boundaries,
ordered changes, visibility, save, cancellation, replay and 60 Hz. Use
Three.js public methods only for new object updates. No direct buffer or
matrix element writes, reduced change count, alternate gesture, new
dependency or remote operations.

The previous profile attributed 10.26 ms to the synchronous Render observer
and 2.87 ms to driver calls. Factory journal work dominated allocation.
Use the current modeling contract for position-handoff, canonical-value-work,
spatial-detail-work and area-drag. The goal remains 120 presented movements
within 2,000.2 ms. Extend the production browser oracle with a separate
heap sampling run on the same 120 moves after warmup. Sampled allocation
includes reclaimed objects and is independent of the unprofiled timing run.

1. Prove and remove unnecessary per-record construction in canonical
   admission. Preserve inverse validation, evidence, shared ordering,
   compensation, deferred publication and transaction-end history.
2. Prove reuse of the existing Three.js instance object and API-based
   placement without redundant pose work. Include pre-flush picking,
   bounds, visibility, partial axes and mixed updates.
3. Reduce repeated admission work on directly applied computed fields.
   Preserve raw shadows, repeated keys, fallback, ordering and replay.
4. Measure redundant Property preparation and target work. Reuse only
   within a proven lifetime. Verify invalidation, inheritance and rejection.

Self-review limits each optimization to its owning existing path. A
successful call is insufficient without work counts. Run a failing
regression before each change, focused controls, then full Taipei BIM
with 9,125 members, both panels and 4,512 selected at each stage.
Do not claim Inspector closure or meeting 60 Hz from a diagnostic.

**Task 36 results - Transaction allocation and native delivery - 2026-12-13**

The first formal checks reproduced expansion of 768 intermediate inverse
records, five upload ranges for two contiguous runs, 256 mirror lookups
for 128 elements, 256 input lookups for a two-key signature, and six
independent evidence objects for two three-field owners.

- Factory now keeps the admitted before and after values for staged
  immediate built-in fields. Ordered publications retain all deliveries.
  Full inverse evidence is materialized once on access or rollback.
  Ordinary history, custom inverters, explicit record mappings and
  structural changes retain eager admission. A rejected validator restores
  both directions of an edit and its reversal and compensates both deliveries.
- The 3D Preset uses Three.js Vector3.set, Matrix4.setPosition,
  Box3.translate, InstancedMesh.setMatrixAt and BufferAttribute range
  methods. Per-instance writes stay observable. Only contiguous GPU
  transfer ranges share an API call. There are no new raw array writes.
- Render resolves the mirror once and reuses the strategy's distinct key
  check for the same dispatch. Repeated keys and changes to the effective
  group still take their ordered paths. Re-registration is observable.
- Scene Tree uses the same registration and ordered input keys within
  one resolution call. PropsManager shares target evidence within each
  operation. Live bindings, intervening values and every supplied field
  remain checked, including unchanged history candidates.

Each row uses the same production App, full Taipei selection, viewport,
120 movements after eight warmups, and both panels. FPS is the mean of
two unprofiled compositor runs. A separate production run measures the
same moves with CDP heap sampling at a 32 KiB interval, including reclaimed
objects. Allocation is summed sampled self size in MiB. It is neither
resident memory nor peak heap. All runs retained 120 updates and 22,920
matrix upload ranges. Preview checks verify 4,512 changed saved positions,
Undo and Redo before asserting the frame budget.

| Cumulative source | Run 1 FPS | Run 2 FPS | Mean FPS | Mean span (ms) | Allocation (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 25.93 | 26.57 | 26.25 | 4,591.6 | 4,191.5 |
| Factory | 28.13 | 27.19 | 27.66 | 4,358.2 | 3,147.2 |
| Three.js adapter | 26.79 | 28.11 | 27.45 | 4,374.9 | 3,095.7 |
| Render mirror | 27.17 | 26.77 | 26.97 | 4,449.9 | 3,111.4 |
| Property preparation | 26.77 | 27.40 | 27.08 | 4,449.8 | 3,088.5 |
| Final recheck | 28.93 | 29.51 | 29.22 | 4,141.5 | 3,026.4 |

The final recheck includes the settlement correction. Small differences
between individual stages are within the observed variability. The
60 Hz gate failed in every large selection timing run. Both the single
and 211-member recorded perspective controls passed at 60 Hz.

A second regression reproduced eager expansion at release when atomic
delivery disabled publication batching. Collecting history delivery IDs
now uses the ordered forward fields. Two instrumented commits before
that correction took 918.3 and 880.4 ms. The recheck took 229.9 ms.
That run also measured 1,807.5 ms for Undo, 1,417.8 ms for Redo and
1,065.6 ms for cancellation. These are individual diagnostic observations.
All 1,746,144 fields across 129 samples were verified in order, with 129
publications before release, no increase in history during movement, one
commit and successful cancellation. In the 120-movement interval, the
App delivered 541,440 member updates and 1,624,320 field changes with no
geometry builds or captures.

CPU samples within the movement marks on the development build attributed
28.34 ms per movement to the command, including 3.63 ms to Factory
admission and 16.27 ms to computed projection with downstream consumers.
The latter includes 10.72 ms in the Render subscriber. Frame flush was
6.16 ms including 3.11 ms of CPU driver work. GC was about 2.09 ms.
The profile precedes the settlement correction and excludes pointer release.
Nested costs cannot be added. The synchronous command alone exceeds
the 16.67 ms budget.

Focused checks passed for 752 unit cases, including 2D Preset and Design
controls, 42 browser interaction cases and the ordered delivery diagnostic.
The settlement recheck also exercised the six relevant history and editing
cases. Naming, scoped lint, formatting and affected TypeScript builds passed.
Inspector modeling revision 713 remains stale and area-drag remains open.
No CI, remote or release action was performed.

Evidence under the main checkout at
`tmp/bim-drag-session/transaction-three-20261213/` uses prefixes
`s0` through `s4` and `finish` with suffix `t` for timing or `a`
for allocation. `clean` is the pre-settlement recheck. Additional evidence
is in `finalcpu`, `ordered`, `orderfinal`, `ordercommit`, `small`,
`latestapp.log`, `latestgesture.log` and `historycommit.log`.

**Task 36 review checkpoint - Ordered drag delivery**

The requested PR covers the scalar coordinate updates and allocation
improvements measured above. Retain the independent x, y and z fields.
This stage stops at review after the focused functional, history, 2D
preservation and static checks pass and the full App measurements are
recorded. The 4,512-member 60 Hz target remains open for further
optimization. This checkpoint leaves the timing budget unchanged and
does not close Task 36 or certify Inspector evidence.

#### Task 36 iteration - Full production drag delivery

The 2026-12-13 request resumes the existing 60 Hz target on the PR 431
source (9237495c8). The full production control took 3916.5 and 3983.2 ms
for 120 movements. Both reported 121 compositor frames. Neither passes.
The previous CPU trace identifies target admission, projection and Render
as separate contributors to a missed frame. Optimizing only one cannot
pay the full cost.

Use the current modeling commands route and position-handoff,
canonical-value-work, spatial-detail-work and area-drag cases. Preserve
all existing Inspector thresholds and the 2D route. Work is bounded to the
existing immediate ordered field delivery from BIM intent through property
admission, journal, Scene Tree, Render, 3D pose and feedback, their
direct tests and this plan. No new gesture path, preview-only writes,
skipped detail, synthetic frame credit, resolution change or publication.
Use the existing production test, native counters, ordered diagnostic and
direct unit and browser consumers. Keep one authored gesture, computed
overrides, cancellation, rollback on rejection, save/reopen and Undo/Redo.

1. Prove the repeated grouping work for independent properties and redundant
   frame requests in registered field dispatch. Reuse only within the current
   projection or pending flush. Check shared roots, interleaved changes,
   reversals, invalidation, observers and existing 2D controls.
2. Measure again. Bound repeat work on validated field admission and native
   translation using focused regression cases before each change. Retain
   all ACID checks at different transaction stages and all shared deliveries.
3. Rerun the full production gate with both panels and the recorded marquee,
   confirm ordered work counts and gesture controls, and report measured
   runs. A gate failure remains open. No push, merge or unrelated checks.

Review: no durable binding cache is safe across registration, hierarchy or
history changes. Admission must finish before writes. Use the original
authoritative path for general graph projections and structural edits.

##### Experiment - Ordered cross-element dispatch

The first two timing iterations took 4416.5/4383.1 and 4449.9/4399.8 ms.
The run-index candidate was removed. No stage meets the timing gate.
A separate isolated production probe (runtime access for measurement only)
measured 27.8 updates/s for the current route, 47.37 for computed updates
alone with rendering, and 60 for the strategy and native drawing alone.
These are attribution controls, not product acceptance. The current production
CPU trace attributes 9.36 ms to Render including 6.53 ms to per-element
dispatch and its descendants. The user authorized cross-element batch
experiments including Framework changes, with no commit or remote action.

Keep the existing route and selection. First verify ordered, all-or-nothing
mesh row admission, one multi-object dispatch and independent query results.
Accept only homogeneous direct fields in a single 3D computed publication.
Use Render's retained mirrors, registered strategy, object runtime and the
Three.js adapter. Verify every identity, effective before, field signature,
native handle and diagnostic. Structural, mixed, repeated and instrumented
cases keep ordinary delivery. A native refusal must not partially apply.
Remeasure full delivery before trying further owner changes. No change to
2D, ACID, undo/cancel, existing targets or source evidence requirements.

The first cross-element benchmark produced 34.62 and 33.77 presented FPS.
A production-only isolation used computed fields during the gesture and
committed on release. Both presentations reached 120 frames in 2 seconds.
This changes immediate shared publication and must remain a separate
experiment. Test the immediate journal owner next. Keep validation of each
payload, each ordered occurrence, the immediate frontier, history staging
and rollback. Resolve an identical built-in field contract once per batch
and retain general admission for other cases. Verify a malformed final row,
the rollback path and per-update delivery before interpreting timings.

#### Task 36 local experiments - December 13

The 60 Hz gate remains open. The uncommitted implementation keeps immediate
delivery. The alternate builds are measurement controls only. All timed runs
used the production drag-preview case with both panels, hardware WebGPU,
a 1728 by 882 viewport, a 2400 by 1594 render surface and 120 movements
after eight warmups. Results are mean compositor FPS for the same 4,512
members selected by marquee in the 9,125 member Taipei document.

| Build | Runs | Mean FPS | Timing passes |
| --- | ---: | ---: | ---: |
| Base 9237495c8 | 2 | 30.64 | 0 |
| Cross-element Render and 3D dispatch | 2 | 34.19 | 0 |
| Immediate homogeneous field journal | 2 | 36.80 | 0 |
| Final immediate build including planar groups | 3 | 35.99 | 0 |
| Pre-resolved property IDs, fixed owners only | 2 | 40.34 | 0 |
| Computed presentation with release-time publication | 3 | 60.00 | 3 |

The fixed-owner probe used a public component write after resolving the
selection once. It did not establish correct routing after ownership changes.
The release-time probe kept all 541,440 member updates and 1,624,320
computed field changes, but sent zero shared publications while held and
one on release. It cannot substitute for the immediate contract. The
immediate build sent all 129 ordered publications before pointer release,
including warmup and the final move. All 1,746,144 deliveries matched the
command values. During the timed window it sent 120 coordinate groups.
Both lifecycle probes committed once, undid, redid, cancelled a second
move and matched all 9,125 live positions after reload.

Separate heap sampling estimated 25.35, 22.93 and 9.58 MiB allocated per
movement on the base, immediate journal and first release-only controls.
These are cumulative allocations, not resident sizes. A single separate
pointer-up probe to the next animation callback measured 631 ms immediate
and 320 ms release-only. Storage completed at 631 and 319 ms respectively.
These observations do not attribute that latency to a particular owner.

Local evidence under `tmp/bim-drag-session/ordered-delivery-60hz-20261213/`
includes `results.json`, the scoped production variants in `compare.zsh`,
`orderedFinal` for publication and history, `immediateFinal` and
`settledFinal` for timing and separate lifecycle and storage records.
This iteration does not approve either alternative, close Inspector, or
authorize a commit or publication.

#### Task 36 - Adopt computed movement previews

The user selected the release-time publication experiment on December 13.
This replaces the earlier per-sample authored delivery requirement for BIM
member translation only. Keep the tested cross-member Render path and existing
Framework mechanisms. Limit edits to the BIM movement Feature, its common
APIs, directly affected tests, modeling specification and this plan. Leave
creation, explicit edits, rendering quality, 2D, Framework source and Git
publication unchanged in this iteration.

1. The input Feature uses its existing exclusive rollback session. Capture the
   fixed plane, authoritative start coordinates and any distinct evaluated
   coordinates once. Admit selection and locks before the first preview.
2. Common APIs submit changed axes to Core local computed updates. Existing
   Scene Tree projection feeds both Render and UI Context. Check live panel
   values and mesh motion, ordered reversals, repeated-input zero work,
   zero authored writes, zero storage and zero publications while held.
3. End consumes the release point and writes only net axes from the authored
   baseline once via the plural element API. Keep Factory validation,
   publication and history at the normal transaction boundary. A neutral
   gesture has no document effect. Cancel or rejected end restores displaced
   presentation values through Core, including pre-existing computed overrides.
4. Verify drag-work, position-handoff, canonical-value-work, input-session,
   computed-presentation-commands, multi-drag and area-drag on the existing
   modeling flow. Test refusal, selection, save/reopen, replay and live HUD.
   Measure 120 updates in the full App with existing 211 and recorded 4,512
   cases and the unmodified production timing gate. Report any failed or
   unexecuted gates. No full suite or Inspector closeout in this increment.

Review. The same session covers direct actions and pointer gestures. There is
no second input queue, renderer, change journal or history implementation.
The final point determines all net axes, even when the last sample changes just
one. A computed-only gesture needs explicit cleanup since the transaction
contains no property journal to undo during preview.

Local verification on the adopted release-time route is recorded in
`tmp/bim-drag-session/computed-move-20261213/results.json`. The unchanged
production gate measured 120 frames in 1999.8, 1999.9 and 2000.0 ms. The
two 211-member views and the 4,512-member development gate passed.
The separate value audit verified 1,624,320 timed computed fields and
one ordered publication of 13,536 final fields. It recorded zero held
writes or publications and a single history entry. All 9,125 live positions
matched after reload. The six relevant Inspector observations are current
at revision 719. Whole-flow status remains stale.

A separate heap sample estimated 9.57 MiB allocated per movement and
took 2016.6 ms for 120 frames, outside the uninstrumented timing budget.
In a separate production probe the next animation callback after release
took 314.9 ms and storage returned at 314.5 ms. Sustained drag timing does
not measure release latency. This task retains normal storage and history
settlement. No change to Framework source in the adoption step.

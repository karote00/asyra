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

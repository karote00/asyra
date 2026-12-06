# Building and Bridge Modeling Plan

Status: active roadmap; Task 7 interactive perspective delivery is complete.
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

Task 1 fixes a reproducible timing budget before implementation. Proposed initial
benchmarks are p95 input-to-preview within 100 ms and p95 navigation frame time
within 33 ms for the declared 10,000-component fixture on a recorded reference
machine. These are planning targets, not measured guarantees. Cold load, save,
reopen, dependency-heavy edits and memory receive their own measured budgets.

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

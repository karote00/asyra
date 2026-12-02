# Unreleased decisions

## 2026-12-03 - Arrow route retracing after segment drags

Standalone regression follow-up to `c6b492805`. Reproduce a top-bound rectangle
to an upper-left ellipse port, then move a vertical segment across the target.
The shared routing producer must remove redundant collinear excursions introduced
where independently routed preference legs join. Bound endpoints, collision-free
clearance, meaningful bends, free authored polylines, local waypoint persistence,
Feature preview/cancellation and one-drag history remain unchanged.

Scope is the Whiteboard route producer and its direct unit, controller and browser
cases, Product and Project Flow contracts. Discovery is limited to segment
intent, routed geometry, its projection/presentation consumers and Design
interaction references. No new schema, Framework API, dependencies, unrelated UI,
release or remote operation. Validate formal red/green geometry cases, existing
route/interaction/work-count cases, App units/browser/build/lint, SDK build and
installed consumers, naming/docs/security and live microscope screenshots. Close
with a local validated commit and retain port 5198 for manual testing.

Project step review: inputs are bound border endpoints, local waypoints projected
to world space and indexed obstacles. The existing route producer owns leg
composition and simplification before cost, midpoint and downstream geometry.
Remove zero-length/retraced collinear legs there, preserving endpoint identity
and only removing traversed geometry; do not shortcut across bodies or repair
render/export individually. Use a linear stack pass, with each vertex pushed
once and removed at most once; keep the existing per-arrow invalidation and
unchanged-pointer/camera/style/text reuse gates. No retained cache is added.


Formal regressions reproduced the vertical and transposed horizontal failure:
a routed leg reached the old preference below the obstacle detour, then retraced
the same line back to the obstacle's top clearance. A third case caught cascading
collinear returns and duplicate vertices. Existing six focused cases passed
before the fix. The route simplifier now reconsiders newly adjacent vertices
until each collinear run is reduced. Every retained segment is a subset of the
already traversed collision-free route; no new diagonal shortcut is introduced.
The circle collision oracle checks the actual circular body rather than rejecting
the valid perimeter port for lying inside its conservative bounding rectangle.

Native browser regression imports a retained pre-drag route, moves its vertical
segment back and forth across the ellipse five times, checks the live segment
extent, retained port, Undo/Redo and reload, and exports through the normal PNG
path. Reviewed live 100% and 200% corner crops and the export at APP_URL
http://127.0.0.1:5198/, viewport 1440x1000, DPR 1; no retraced tail remains.
Evidence is retained under tmp/whiteboard-route-retrace/.

Validation: 236 App units, 84 App browser cases and 20 installed SDK consumer
cases pass on the corrected source. App/SDK builds, App lint, naming, public-doc
freshness and task-context checks pass. Security audit passes with existing
transitive findings and no direct findings. Consumer tests use the installed
Chrome channel. After artifact builds, the preview was restarted to retire stale
dev-module instances; PID 31916 remains on port 5198. No runtime workaround or
dependency change was needed for test-environment startup failures.

## 2026-12-03 - Draggable arrow segments

Standalone follow-up to `b9d8a1b4a`. A sole selected arrow exposes each visible
segment as a drag target. Move a segment perpendicular to itself while retaining
bound endpoints; terminal segments add an interior bend instead of detaching.
Save authored intermediate waypoints in arrow-local coordinates. Bound routes
continue through those preferences with normal border leads and obstacle
avoidance; when an obstacle covers a preference, the routing owner resolves it
to the nearest clear boundary of the obstacle union. Authored data is unchanged
by that derived adjustment. Free arrows remain authored polylines. Moving or
rotating a parent transforms the stored points, while moving a bound target
recalculates its connection to them. Labels follow the resulting route.

Scope: Whiteboard schema, route producer/projection, existing Input/Feature
interaction, segment controls, direct copy/group/load/SDK consumers, permanent
tests and App/Flow contracts. Discovery is limited to these paths and Design's
movement/transient-preview owners. No new Framework API, dependency, curve tool,
SDK release, website work or remote operation. Reuse the clean task worktree.
Close with focused geometry/history/work-count cases, App units/browser and
App/SDK builds, installed consumers, lint/naming/docs/security, live visual
review and a local validated commit; retain the preview.

Reviewed owner cards before implementation:
- Write/Apply owns `waypoints`: at most 256 finite local points within existing
  coordinate bounds, defaulting to an independent empty array through the current
  schema. This is a new App property, not a renamed persisted identity. Copy,
  group scaling, load, publication and history use the same canonical property.
- Project owns route resolution from endpoints, local waypoints transformed to
  world space, and indexed obstacles. Resolve covered preferences in this owner,
  then route each leg through the existing orthogonal search. Render, picking,
  selection, fit, labels and export consume that single retained route. Changed
  waypoints invalidate only that arrow; camera/style/text changes do not reroute.
- Intent owns the segment index, initial retained route, pointer origin and
  transient local waypoint preview inside the existing rollback Feature session.
  Click/no movement creates no edit; release commits once; Escape, permission,
  tool/history interruption and teardown restore canonical presentation.
- Present owns constant-screen-size segment hit targets and small midpoint
  markers, without new outlines or a second painted arrow. Endpoint and label
  controls retain priority. Native Core input, pan and double-click text editing
  remain available; controls are absent for read-only and text-editing states.

Formal cases must cover horizontal/vertical/terminal/free segments, obstacles
covering authored preferences, transformed parents, target movement, cancel,
one-step Undo/Redo, unchanged preview work, invalid schema, copy, reload, labels
and export. Browser cases exercise actual line dragging at normal/enlarged zoom.

Formal tests first rejected missing waypoint admission, ignored route preferences
and missing segment input. The terminal-segment case caught an insertion-index
error before UI integration. Covered-preference review added a crossing-obstacle
union oracle: nearest exposed edge intervals are prepared once per route rather
than choosing distant rectangle corners or rereading obstacles for each point.
The repeated-input test proves one route rebuild for one changed drag position,
no additional reads/routes for repeated positions, and no text remeasurement.

Browser tests caught native button focus clearing the held Space state before
pointer admission. Segment targets now use stable canvas capture across route
topology changes and suppress native button focus; active pan preserves focus.
The same regression verifies both held-state retention and actual pan distance.
Reload tests wait for the existing board-readiness announcement before clicking;
pinch assertions allow one CSS pixel for native pointer rounding, with the actual
segment drag distance checked independently. No production timing workaround was
introduced for those test corrections.

Validation: all 233 App unit cases, all 83 App browser cases and all 20 installed
SDK consumer cases pass. App and SDK
builds, scoped lint, naming, public-doc freshness and task-context preflight pass.
The dependency audit passes with existing transitive findings and no direct
findings; no dependencies changed. Live review used `http://127.0.0.1:5198/`,
1440x1000 at DPR 1, with segment manipulation at 100% and 200%. Reviewed the live
drag, reloaded label and PNG export: endpoints remain on borders, the route is
painted once, and label gaps remain transparent. Evidence is retained under
`tmp/whiteboard-segments/`; preview PID 91902 remains on port 5198.

## 2026-12-02 - In-place element text editing

Standalone follow-up after `6f8b0300a`. Replace the text popup for shapes, notes,
text objects and arrows with a transparent native textarea at the actual label.
Double-click, Enter and Edit text retain their existing Core input admission;
creation and multi-selection narrowing stay unchanged. Enter inserts a newline;
Cmd/Ctrl+Enter or a click outside finishes, Escape cancels. IME composition and
native text shortcuts stay local. No Apply/Cancel popup, rich text, new dependency,
Framework API, remote operation or publication.

Bounded discovery: Design text-canvas editor/Feature/common APIs, Whiteboard text
controller, projection, rendering, selection and direct App/SDK consumers. Use
Design's affine textarea, native composition guards, outside-pointer completion
before the next action and one finite command on finish. Do not suspend an entire
shape to hide its text: backgrounds and connector paths must remain visible.

Reviewed owner cards before implementation:
- Project owns transient label layouts and arrow gaps, keyed by edited identity,
  draft text and current typography/geometry. Canonical node text stays unchanged.
  Prepare once per changed draft; camera changes reuse the result, with no scene
  reads, outline preparation or obstacle routing. Clear/rebuild on completion or
  cancellation and delete transient state at runtime disposal.
- Intent/Write keeps one native editing draft outside transactions. Finish checks
  current target text and write permission, then uses existing command Features
  for one history entry. Rejected/conflicting drafts remain available for copying;
  cancel restores presentation without a document edit. Pointer interruption must
  not discard a text draft. Focus changes during composition cannot commit it.
- Present positions the native textarea from the retained world transform and
  label layout, follows pan/zoom/rotation, and suppresses only the engine-painted
  text. Shape fill/stroke, arrow gap and selection remain coherent. Pointer handles
  are hidden during text entry. Accessible input names remain; old modal UI is
  removed rather than retained as a fallback.

Formal gates: source-space layout/render/work-count tests, draft/Undo/cancel/stale
and read-only tests, and browser cases for shapes/arrows, IME, native shortcuts,
outside clicks, multiline text, camera transforms, persistence and export. Update
old modal tests to the new contract, run App units/browser and builds, SDK build
and installed consumers, lint/naming/docs/security, then inspect live screenshots.
Close with a validated local commit and keep the preview available.

The new controller and browser oracles first failed against the modal behavior.
The browser case also caught a focus-before-cancel ordering defect: moving focus
caused blur to commit the draft before Escape cancellation. Cancel now settles
before canvas focus. Six controller cases cover transient work counts, one Undo,
no-op/cancel and stale/deleted/read-only draft retention. Render tests verify
that editing suppresses only engine text while preserving shape fill and stroke.

Validation: all 226 App unit cases, all 81 App browser cases and all 20 installed
SDK consumer cases pass, including
composition, outside-click completion, multiline input, rotation, pinch anchoring,
multi-selection narrowing, persistence, export and existing performance scenarios.
App and SDK builds, scoped lint, naming, documentation freshness and task-context
preflight pass. The dependency audit passes with existing transitive findings and
no direct findings; dependencies are unchanged.

Reviewed live screenshots at `http://127.0.0.1:5198/`: rectangle and arrow editing
at 1440x1000, DPR 1, 100%; a 30-degree rectangle at 200%; and a 390x360 viewport
at 100%. The native text follows the label, the arrow gap updates without double
text, and the short viewport keeps editing on the element. Logs and screenshots
are retained under `tmp/whiteboard-inline-text/`. Preview PID 91902 remains on
port 5198; the user's saved board was not changed by the isolated browser tests.

## 2026-12-02 - Remove redundant property section headings

Standalone presentation refinement after `cc72a17d2`. Audit only the inspector
sections and their field labels: Position, Appearance, Stroke and Text repeat
information supplied by their inputs. Remove the four visible headings, retain
accessible section names, and preserve all distinct controls. Object opacity and
fill opacity have different effects; color swatches and hex fields are alternative
entry methods, so neither is removed. No property schema, capability, selection,
command, runtime or architecture-flow semantics change.

Scope is the inspector section presentation, its existing editor-chrome regression
and current App product/decision documentation. Strengthen the formal browser
oracle before implementation, verify the existing property editing/Undo, validation,
mixed-selection and compact layout cases, and inspect live screenshots. Run App
lint/type/build, SDK build/installed consumers, naming and documentation checks.
Reuse this task's clean feature worktree and leave the preview running. Close with
a validated local commit; no publication or remote operation.

The strengthened browser test first failed with four visible headings. After the
presentation change, all 20 editor-chrome/interaction-review cases and 20 installed
SDK consumer cases pass. App and SDK builds, scoped lint, naming and public-doc
freshness pass. The dependency audit passes with existing transitive findings and
no direct findings. No dependencies changed.

Reviewed live screenshots at `http://127.0.0.1:5198/`, 100% zoom: a selected
rectangle at 1440x1000 and the compact inspector at 390x720 retain named fields,
section separators and reachable actions without redundant headings. Test logs
and screenshots are under `tmp/whiteboard-property-labels/`. Field editing,
validation, Undo, mixed selections and responsive controls remain covered by the
existing browser cases. This is a local presentation closeout; the preview stays
available for manual testing.

## 2026-12-02 - Selection bounds and editable connection labels

User-expanded scope: audit the existing Whiteboard keyboard action vocabulary
against visible controls and Design input registrations. Discovery is limited to
those mappings, controller actions, input admission and keyboard tests. Fill basic
selection/edit/history/clipboard/group/navigation gaps in this same task; preserve
native text/modal behavior, read-only and intercepted-key recovery. Space pan must
use Core held-input lifecycle rather than a parallel window listener. Add Shift+2
through the existing fit producer and Core subtree traversal. Serialize clipboard
requests outside transactions with captured selected identities and owning-runtime
admission; Cut must recheck copied content before removing it. Browser tests exposed
active-Escape pre-cancellation and overlapping copy/paste; fix those first incorrect
intent/task handoffs, without changing Framework execution semantics.

Standalone follow-up to `f1e1f0ce1`. Freeze scope to Whiteboard selection overlays,
Escape admission, bound endpoint geometry and arrow label placement/rendering,
their direct tests, SDK consumers and product/Flow docs. Reuse Design/Preset
transformed selection bounds and idle Escape deselection; retain true contours,
collective selection feedback and Feature-owned cancellation. No unrelated
Framework refactor, package upgrade, remote operation or publication.

Final-gate correction plan after the shortcut audit: preserve Core's immediate
execution exclusion contract. Register Space held lifecycle separately as a queued
Feature; cancel/reset events must never occupy the immediate tool-command slot.
The existing intercepted-chord E2E is the failing oracle. Extend it with omitted
Space release and reuse existing input/Feature owners, without changing Framework
queue semantics. Core selection already normalizes selected descendants to their
selected parent; preserve that admission in the group Cut/Undo regression. The
initial test expecting simultaneous group/child selection had an invalid oracle
and does not justify a production workaround.
Verify these focused regressions before final App/browser/SDK gates. No additional
audit or mutation scope is introduced by this correction.

Microscope correction within the bound-endpoint contract: the App requests a
round stroke join, but RenderGraphics and the Pixi command adapter drop it.
Present owns this broken handoff. Preserve the engine-neutral join on stroke
operations and forward supplied values to Pixi; omitted values retain engine
defaults and invalid supplied values reject. Scope additionally includes those
three Framework files, their formal tests and package docs. Do not move arrow
tips, add visual patch geometry or change the CUSTOM one-pixel screen bridge.
Prove producer/adapter failures and the 400% endpoint pixel regression before
implementation, then rebuild dependencies and rerun the final consumer gates.

The user additionally requested a single bottom row in compact viewports.
Present scope includes the existing footer/toolbar layout and responsive browser
cases. Keep drawing tools left and zoom right; only the tool strip scrolls when
space runs out. Preserve named, usable targets, all tools, keyboard selection,
tooltips, fixed zoom access and desktop centering. The active tool must remain
visible after a keyboard switch. Strengthen 320/390/640px and breakpoint cases
before changing CSS; review live captures and rerun the affected consumer gates.

Owner cards and complete flow reviewed before implementation:
- Present: render a transformed local bounds box for every sole selected
  non-arrow object, alongside its true contour. Arrows retain only their path;
  collective bounds remain. Camera-only updates must not rebuild geometry.
- Intent: Escape cancels an active gesture/draft first; when idle it clears local
  selection without history, including read-only. Pointer cancellation and blur
  keep their existing semantics. Arrow-label dragging uses Core input and the
  existing Feature session, previews one normalized route position, cancels back
  to canonical state and commits one update through App commands.
- Project: resolve binding anchors onto the actual rectangle/rounded-rectangle
  or ellipse perimeter in target-local space, then transform to world space.
  Outward leads use the resolved boundary direction. One projection owns the
  route, prepared text placement and stroke subpaths outside the padded label
  rectangle, including the arrowhead when text reaches a tip. Render, selection,
  picking and export consume this shared output;
  label movement must not remeasure text, reroute obstacles or scan the document.
- Write/Persist: `labelPosition` is an App-owned finite normalized arc-length
  value in [0,1], default 0.5 in the existing property schema. Existing absent
  fields use the schema default; supplied invalid fields reject. No storage
  identity rename or separate persisted presentation geometry.

Discovery is bounded to these owners, direct consumers and existing Design
selection/Feature references. Prove the reported failures in formal tests before
production changes; cover rotated shapes, rounded corners, route elbows,
transparent gaps, label drag/Undo/cancel/read-only, save/reload, export and work
counts. Run focused owner tests, App unit/browser suites, App/SDK builds and SDK
installed-consumer cases, naming/lint/docs checks and live screenshot review.
Finish with a validated local commit and leave the existing preview running.

Validation: 219 App unit cases, 291 Render cases, 32 Pixi adapter cases and 11
engine-contract cases pass. All 78 App browser cases and 20 installed SDK consumer
cases pass on the completed implementation. App/SDK and affected Framework builds,
scoped lint, naming, public-doc freshness and task-context checks pass. The security
audit passes with existing transitive findings and no direct findings; dependencies
are unchanged. The existing 10,000-object gate passes (import 4,712ms, edit 138ms,
recovery 4,157ms on this machine); its budgets were not weakened.

Formal tests first reproduced missing selection bounds, idle Escape, interior
bindings, label gaps/placement, clipboard ordering and shortcut admission. The
final microscope check exposed dropped stroke joins: producer and adapter tests
failed, and a real 400% screenshot oracle counted four dark pixels beyond the
border. All now pass through the shared engine-neutral handoff. Compact layout
assertions first failed with controls 48px apart vertically; all six tested widths
now preserve one row, reachable tools, fixed zoom and keyboard-tool visibility.

Reviewed live captures from `http://127.0.0.1:5198/`: selected ellipse bounds and
contour, transparent labels over a colored object, label-at-tip clipping, exported
PNG, the 400% border tip, and compact/desktop controls at 320/390/640/767/768/1024px.
Artifacts and the reviewed source inventory remain under `tmp/whiteboard-labels/`.
The preview was rebuilt against the corrected Framework and remains running.
Browser recovery tests simulate omitted key releases; they do not automate macOS
system screenshot UI. This closes the bounded local task without publication.

## 2026-12-02 - Interrupted input, connector clearance and selection intent

Standalone follow-up to `5161313b8`, bounded to three reported failures. Reuse
Design's physical input, Feature gesture settlement and text-edit admission
patterns. Discovery is limited to Core InputSystem normalization/lifecycle,
Whiteboard endpoint routing/selection interaction, their direct consumers and
existing Design selection/text references. Preserve real obstacle avoidance,
explicit text editing, multi-object dragging, Undo, persistence and read-only mode.

Owner steps, reviewed before production changes:

1. Intent - InputSystem must clear ordinary and held keyboard state/timers when
   the host loses focus, becomes hidden or detaches. Native modifier flags repair
   missed modifier releases before later dispatch. Preserve held alternatives,
   pointer ownership, editable fields and event-local trackpad pinch. Add optional
   native click-count metadata to the typed pointer contract so the App can
   distinguish a multi-selection narrowing click sequence from text editing.
2. Project - routeConnection owns endpoint escape from obstacle clearance zones.
   A free endpoint outside a body must not be blocked solely by routing clearance;
   retain avoidance of the actual body and genuine enclosed-bound-port failures.
   Consume the existing local obstacle query; no scene scan or fallback line.
3. Intent - retain a multi-selection while dragging, but settle an unmodified
   click on one member to that member. Native click-sequence admission suppresses
   the double-click text popup when the sequence began as multi-selection
   narrowing. Explicit Edit text remains available, and a later double-click on
   an already selected object edits normally. Feature sessions own gestures;
   session-scoped interaction operations retain admission across the native click
   sequence.

Scope: InputSystem/typed pointer metadata, App routing/interaction/pointer
adapters, direct formal tests and current package/App/flow docs. No new dependency,
new selection transform feature, unrelated App cleanup, publication or remote
operation. Prove all three failures in formal regressions before implementation.
Run each owner slice's tests, then InputSystem/Core input contracts, App units/E2E,
Design selection/text tests and type/build checks, Whiteboard SDK build/installed
consumers, naming/lint/docs and live visual review. Finish with a clean local commit
and leave the existing preview available.

The new formal regressions failed first: nine interrupted-input cases, one stale
wheel-modifier case, eleven clearance-routing cases, and three selection-click
cases. InputSystem now clears keyboard state/timers and reconciles native flags;
wheel modifiers remain event-local. The shared route producer considers cardinal
escape leads through padding while rejecting segments through actual bodies.
Path search is split into `routing-search.ts`; consumers still share one route.
Selection narrows at gesture settlement and click-count admission prevents the
same native double-click sequence from unexpectedly opening the label editor.

Validation: 52 InputSystem, 14 Core lifecycle, 175 Whiteboard and 23 focused Design
selection/text/movement unit cases pass. All 72 Whiteboard browser cases pass,
including interrupted shortcuts, three multi-selection methods, endpoint preview,
Undo, cancellation, read-only, DPR 1/2 and mixed 100/1,000/10,000-object scenarios.
App/Design type and production builds and 20 installed Whiteboard SDK consumer
cases pass. Scoped lint, naming and public-doc freshness checks pass. The dependency
audit passes with existing transitive findings and no direct dependency findings.
The Design package-wide entry was broader than this fix and initially lacked
built dependencies; validation uses its four directly affected Vitest files and
rebuilt declared dependencies for types/build, without changing unrelated owners.

Visual review used the live `APP_URL` at `http://127.0.0.1:5198/`, 1440x1000,
100% zoom, with actual selected arrow/shape overlays. Inspected preview/settled
arrow and narrowed-selection screenshots from `interaction-recovery.spec.ts`;
the route remains visible outside both bodies and selection does not open a
text popup. Logs, source inventory and screenshots are retained under
`tmp/whiteboard-input-routing/`. This proves browser-event recovery with omitted
keyup events; it does not claim automation of the macOS screenshot interface.

## 2026-12-02 - Persistent multi-selection feedback

Standalone bug fix after `633db9803`. Baseline marquee and select-all tests pass,
but only prove thin per-object paint; multi-selection has no collective feedback
and removes all single-object handles. Match Design's registered overlay contract:
retain each real contour and add a 2 CSS-pixel collective range for multiple
renderable selections. This supersedes the prior prohibition on aggregate boxes,
not the prohibition on substituting bounds for individual shape contours.

Present step execution card: canonical selection plus retained world nodes,
shape paths, routes and camera feed the existing Core overlay. The App selection
layer owns collective world bounds until selected membership/geometry changes;
camera changes project those bounds without rebuilding them. Unchanged frames do
no drawing, geometry preparation or canonical reads. Missing geometry must not
invent an individual contour. Preserve selection commands, pointer/keyboard
Features, transactions, read-only navigation and exports. No multi-resize behavior,
Framework API, dependency, release, website or remote changes.

Bounded scope: selection render layer and its direct unit/browser consumers,
App product docs and the matching Present flow condition/evidence. Discovery is
limited to existing Whiteboard selection/projection/input paths and Design/Preset
selection presentation. Prove old behavior fails exact source-space collective
bounds/stroke and work-count assertions before implementation. Verify marquee,
Shift-click and select-all after pointer release, pan/zoom, deselection and Undo;
run App units/E2E, App/SDK builds and installed consumers, lint/naming/docs, live
screenshots and final diff/Flow review. Stop after a local commit with preview live.

The full browser gate caught one stale editor assertion left by the preceding
header-removal task. It now identifies the accessible properties region rather
than requiring the deliberately removed Properties heading. The actual property
editing and Undo assertions remain unchanged.

The user confirmed all three selection inputs work; the missing feedback is
specifically the collective bounds selection box. Verification passed: 158 App
unit tests, all 67 browser cases (15 retained passes plus 52 after correcting the
stale header assertion), 20 installed SDK cases, App/SDK builds, lint, naming and
public-doc checks. The browser suite includes mixed 100/1,000/10,000-node boards.
Reviewed live DPR 1/2 captures at 100% and 150%: the collective range remains
visible after release/pan/zoom with real per-object contours and no DOM duplicate.
Exact bounds/stroke assertions cover rotated freehand and routed connectors;
1,000 unchanged frames and camera-only changes reuse the retained world bounds.

## 2026-12-02 - Remove redundant panel headings

Standalone presentation follow-up to `6975740fc`: remove the Whiteboard inspector
Properties header and the text dialog Edit text header. Preserve accessible
region/control names, field/section labels, status and error messages, dialog
focus/cancellation and narrow-screen dismissal through the existing inspector
toggle. Inspect the existing App panel/dialog sources and the Design properties
entry/header components only. Design has no generic Properties header; its
selection-type headings are outside this change. Scope is the two Whiteboard
components, their existing browser regressions and App product/release docs.
No runtime, geometry, Framework/SDK API, active plan/Inspector owner, dependency,
publication or remote changes. Run failing browser assertions first, then focused
chrome/dialog/save cases, App units/lint/build, SDK build/installed consumers,
naming/docs checks and screenshot review. Finish with a local commit and preserve
the live preview.

Validation passed: App units (158), browser chrome/dialog/save/fit cases (29),
installed SDK consumers (20), App/SDK builds, lint, naming and public-doc checks.
Live desktop, 320px inspector and 390x360 text-dialog captures were reviewed;
no purpose title or empty title row remains. Accessible names, cancel/focus
behavior, narrow inspector dismissal and meaningful status/error content remain.

## 2026-12-02 - Merge history into the document toolbar

Standalone presentation follow-up to `d77c0d5f6`: put Undo and Redo first in one
upper-left toolbar with the existing document actions. Keep their controller
commands, read-only state and independent availability when a host hides document
actions. Preserve hidden-UI behavior, file busy state, popup anchors and status
feedback. At narrow widths, place the properties toggle in the vacated upper-right
header position and reserve its space beside the title. Scope is the existing
workspace/document-menu/inspector layout, direct tests and product documentation;
no active plan or Inspector execution-owner contract changes. Exclude runtime,
geometry, shortcuts, SDK APIs, dependencies, publication and remote operations.
Strengthen existing responsive and host-presentation tests, then run App units,
focused chrome/popup/save/fit browser cases, App/SDK builds, installed consumers,
scoped lint/types/naming and docs checks. Inspect live desktop and narrow captures,
review this diff and finish with a local commit and the existing preview.

Gate follow-up: update the existing save-header non-overlap assertion for history
below the title, and assert that the narrow properties toggle stays beside it.
The build also caught incomplete render fixtures from the preceding geometry
slice. Supply their required element identity/visibility and computed fill/stroke
fields; remove the corresponding type assertions without changing render behavior.

Validation passed: App units (158), focused browser cases (29), installed SDK
consumers (20), App/SDK builds, scoped lint, naming and public-doc checks. The
corrected render fixtures also passed their five focused cases. Live desktop,
320px controls and long-title screenshots show one action row without overlap;
the existing preview remains available on port 5198.

## 2026-12-02 - Geometry contours and proportional camera navigation

Standalone follow-up to `2edb42df9`, bounded to selected shape contours, smooth
rounded borders, proportional trackpad pinch and canvas-centered fit. Reference
Design viewport common APIs, Preset shape strategies and selection overlay, and
Core engine-neutral curve/overlay APIs before implementation. No parallel input,
render engine, scene graph, camera, history or geometry authority is introduced.

Owner sequence and execution cards:

1. Intent: Core wheel admission supplies pointer and delta to the existing
   navigation Feature. Invert Chromium pinch encoding with exp(-deltaY / 100),
   then reuse Design's calculateZoomToCenter utility and Core camera properties.
   Fit uses calculateZoomFit with a symmetrically inset viewport centered on the
   entire canvas; visible floating chrome constrains scale, never center. Preserve
   ordinary pan, exclusions, read-only navigation, finite scale guard and history.
2. Project: prepare one shape path per kind/size/radius revision. Retain sampled
   points for existing hit testing and patterned strokes using Core's adaptive
   curve sampler, with a 0.35 CSS-pixel error bound at the supported 800% maximum.
   Reuse prepared output on style, position and camera changes. No per-frame
   canonical scan, rerouting or text measurement.
3. Present: replay Core-adaptively sampled geometry through Core RenderGraphics
   for fill/solid stroke/export. Replace the existing selection overlay for the
   App's custom node schema and draw every selected contour through OverlayCanvas;
   retain geometry for arrows/freehand and use bounds only for text/groups. Remove
   duplicate DOM selection boxes and aggregate bounds; preserve DOM handle targets,
   focus, capture, resizing and endpoint behavior. Preview uses the same prepared
   path contract. Cache only selected geometry and camera revisions; cancellation,
   replay and disposal invalidate through existing Core lifecycle.

Formal regressions must fail before production changes: asymmetric fit center,
pinch scale/anchor, corner chord error, shared render geometry and selected contour
paint. Preserve style/dash/dot/fill/export, rotation, nested frames, live preview,
Undo, read-only and installed SDK behavior. Scope includes direct App tests/docs,
matching Flow conditions and SDK consumer tests. The bounded Render selection
invalidation correction below is included; exclude other Framework/API changes,
new features/dependencies, website, release and remote delivery. Final gates: App
units/E2E, App/SDK builds, installed consumers, scoped lint/types/naming/docs, audit,
Flow evidence, and live screenshot microscopy at multiple zooms. Review only this
diff and direct consumers, then create a local commit and leave port 5198 ready.

Bounded iteration for selection presentation: browser pixel evidence shows that
selection changes update canonical state and HTML properties but do not schedule
a Render frame. Reading canonical selection or viewport state cannot fix a
missing frame. The first incorrect owner is Render's selection projection, whose
updateSelection currently replaces its mirror without invalidation. Extend this
follow-up only to `packages/render/src/stores/selection.ts`, a permanent focused
regression and the Render package contract. The mirror requests one coalesced
frame only when membership changes, for all registered selection channels;
missing channels and no-ops remain silent. No App forced render or dummy system
property is allowed. Test the owner first, then repeat the same browser case and
all Render package gates. Selection registration explicitly unregisters Preset's
bounds layer before installing the App contour layer through public Core APIs;
the current registry does not implement the legacy override option.

Microscope correction within the same shape owner: native engine cubic replay
passes endpoint tests but still facets at 800%; the strengthened browser oracle
measures 1.8 CSS pixels of outer-edge error. Reuse Core's adaptive sampler output
for fill, solid/patterned stroke and export as well as hit geometry. Keep native
curves as the canonical retained contour for the registered screen-space overlay.
This removes dependence on the engine's fixed world-space cubic tessellation
without engine-specific options or alternate geometry. Four-corner microscopy
at 100%, 400% and 800%, DPR 1/2, now requires less than 1.25 CSS pixels including
raster quantization; the geometric chord bound remains 0.35 pixels at 800%.

Validation: final source passes 158 App units, 284 Render units, 427 Preset units,
61 Chrome App browser cases and 20 clean installed SDK consumer cases across the
five existing user roles. App/SDK and Render builds, scoped lint/types/naming,
generated docs checks and task preflight pass. The dependency audit passes with
transitive-only findings; dependencies are unchanged. The 10,000-object browser
case records 4,612ms import, 104ms edit and 3,785ms recovery on this machine.
These are local gate measurements, not a new 40,000-object qualification.

Agent review inspected full desktop/narrow layouts, individual selected contours,
and 800% corner crops at DPR 1/2. The source-space chord oracle and six zoom/DPR
browser configurations pass. Formal regressions also prove no rectangular
fallback when a shape's prepared contour is absent. Shift+1 centers the complete
rendered bounds on the canvas; browser pinch events preserve proportional scale
and the pointer anchor without page zoom. Physical trackpad feel was not manually
qualified. Evidence is retained under `tmp/whiteboard-interaction-polish`; the
live preview remains on port 5198. No SDK publication or remote delivery occurs.

## 2026-12-02 - Shift+1 zoom to fit

Standalone user-requested follow-up to `a353b4219`. Add physical Shift+Digit1
through existing Core Input System admission and the immediate shortcut Feature.
Fit all rendered objects inside the current unobstructed canvas with the shared
Design `calculateZoomFit` utility and default padding. Preserve selection, tool,
document, history and save state; permit read-only camera navigation. Ignore
editable/modal targets, composition, repeats and extra Ctrl/Meta/Alt modifiers.
An empty board or unavailable viewport is a no-op. Cap enlargement at 800%; allow
finite positive camera scales and readable sub-percent zoom for large boards.

Bounded owner slices: first share the existing renderer's content bounds and
label placement in the App geometry domain, without changing rendered output.
Then the intent owner aggregates retained world poses and prepared geometry once
per explicit fit command, and writes only Core camera system properties. Reuse
prepared labels/routes; no canonical scene scan, rerouting, text measurement,
document capture or per-frame aggregate. No new cache or Framework API is needed.
The presentation adapter measures marked visible edge controls on demand and
passes a canvas-local viewport from the mounted workspace, including embedded
offsets and hidden UI. Existing lifetime owns input registration and disposal.
All new names are internal App identities; persisted and SDK contracts stay fixed.

Scope: these App owners, direct formal tests, installed SDK consumers, product
docs and matching Flow conditions. Exclude new navigation controls, automatic
fit on load, selection-only fit, Framework changes, dependencies and publication.
Prove the missing shortcut in a formal browser case first. Test rotated/nested
objects, routed connectors, prepared labels, empty/large boards, repeated fits,
read-only input, cancellation, excluded targets and canvas layout at desktop and
narrow widths. Run App units/E2E, App/SDK builds, installed consumers, scoped
lint/types/naming/docs, dependency audit and source-bound Flow evidence. Inspect
live App screenshots, then close with a reviewed local commit and preview.

Direct-consumer review: fit can produce a valid sub-percent camera. The prior
integer label would show 0%, and the manual 10% floor would turn zoom-out into
zoom-in. Add formal regressions before correcting these same camera/UI owners:
manual zoom accepts finite positive scales up to 800%, and sub-percent labels
retain two significant digits. No separate minimum or fit-only state is kept.

Validation: the original missing-shortcut case fails with the distant object at
4180px instead of inside the viewport. The two direct-consumer regressions also
fail first (0% display and a zoom-out jump to 10%). Final source passes 154 App
unit tests, 59 Chrome browser cases and 20 installed SDK consumer cases, including
native Shift+Digit1 in both packaged development and production examples.
App/SDK builds, types, scoped lint, naming and generated docs checks pass. The
dependency audit passes with recorded transitive-only findings. Live screenshots
at 1440x1000 and 320x720 were inspected. Scope includes synthetic non-English
keyboard values and wheel events, not a new physical-device qualification.
The same Core registration and Feature arbitration as existing Whiteboard
shortcuts own the action; no window keyboard listener was added. Evidence is
retained in `tmp/whiteboard-fit-zoom`; the preview remains on port 5198.

## 2026-12-02 - Remove object navigation

User-directed standalone follow-up to local commit `1a5556b43`: remove the
lower-left object navigation entry, dialog and unused controller action. Retain
fill visibility and existing canvas selection, zoom, pan and tools. Keep only
the nonvisual accessible object-count announcement, subscribed to retained IDs.
No scene tree, minimap or new navigation feature is introduced.

Bounded scope: the App presentation owner and directly unused controller/icon/
dialog code, their tests, installed SDK UI consumers and current documentation.
Discovery is limited to those references. Present step: input is the retained
projection ID list; output is an accessible count with no interactive controls,
node reads or selected-node subscription. The existing intent owner loses only
the unused navigation action; no input or Feature contract is replaced. Review
these owner boundaries and preserve the existing fill/render flow before edits.

Verify removal with a failing formal test first. Run App units and Chrome E2E,
App/SDK builds, installed consumers, types, scoped lint, naming, docs and Flow
checks. Inspect desktop and narrow screenshots from the live App. Finish with a
reviewed local commit and working preview; no remote operation or publication.

Validation: the removal regression fails on the preceding implementation, then
146 App unit tests, 54 Chrome App E2E cases and 20 installed SDK consumer cases
pass. App/SDK builds, App types, scoped lint, naming and generated docs checks
pass. The dependency audit passes with recorded transitive-only findings. Agent
review of live 320x720, 1024x720 and 1440x1000 screenshots confirms no lower-left
entry, nonoverlapping controls and retained fill visibility. Tests select routed
connections directly on the canvas, including after history and reload. The
unchanged Framework scheduling correction retains its preceding qualification;
this follow-up does not claim a new Render package qualification. Local evidence
is retained under `tmp/whiteboard-navigation-fill/removal-*` and App test-results.
The next section records the preceding version, not the current navigation UI.

## 2026-12-02 - Object navigation and fill visibility

Standalone follow-up to merged PR #400, based on
52c2f8c90efee2d0b41e0759a23df6def6dd735a. The user requests a new worktree to
clarify the lower-left object controls and replace No fill with a visibility
icon while retaining fill opacity.

Bounded contract: collapse navigation into a named icon opening an anchored,
dismissible dialog. Preserve previous/next selection, off-screen reveal, empty
and read-only behavior, keyboard focus and the object-count live announcement.
Observe the retained ID list while closed; subscribe to the selected node only
inside the open dialog. Do not render or scan a full object list.

The App owns canonical `fillVisible`, defaulting to true through existing schema
defaults. Hide preserves color/opacity across selection, reload and replay. Show
restores them; explicitly showing a current `fill: 'none'` value initializes the
node kind's default color. Mixed selections offer Show fill and retain individual
colors/opacity. One toggle is one Undo entry. Render/export share visibility.
No UI color cache, document-version change or compatibility adapter is needed.

Owner order: write/admit (schema, command and session/render regressions), then
present (eye controls, navigation and dialog placement). Reuse existing Feature,
projection and render owners; update product/Flow conditions and direct SDK style
documentation. Exclude unrelated Framework changes, routing, collaboration policy, website,
Skill packaging, dependencies and releases.

Prove formal regressions fail first. Run App units, browser navigation/fill/mixed
style/Undo/reload/focus/narrow-layout cases and affected chrome/connector cases,
App/SDK builds and installed consumers, lint/types/naming/docs and applicable Flow
evidence. Inspect screenshots from the actual configured App. Finish with a
reviewed local change and manual-test preview; this request does not itself
include a new remote delivery operation.

Bounded iteration: the strengthened browser paint oracle fails after reload even
though the canonical fill values and explicit export are correct. Render counters
show the next edit coalescing into a stale scheduled-flush marker after loaded
projection work was consumed by a complete resync. The user's standing instruction
to fix test failures applies to this direct blocker. Limit the necessary Framework
correction to `packages/render/src/stores/scene-tree.ts`, a focused scheduling
regression and its existing package contract; no other Framework owner is changed.

Revised owner slice: the Render pending layer must consume a scheduled marker even
when a complete resync/remove already consumed the queued element updates. That
empty consumption clears scheduling state without rendering or rereading a node;
the next genuine edit schedules one frame, and repeated edits still coalesce.
Prove the store regression red before implementation, then run Render package
units, App pixel/Undo/reload checks, full App/installed SDK gates and final visuals.
The App must not force a frame, change a canonical value twice, or repair Render
state. Review the existing write/present flow and direct handoff before advancing.

Validation completed: 146 App unit tests, 55 Chrome App E2E cases, 281 Render
unit tests and 20 clean installed SDK consumer cases pass. App/SDK/Render builds,
App types, scoped lint, naming and generated documentation checks pass. Security
audit passes with recorded transitive findings and no direct-dependency findings.
Visual review uses live `APP_URL=http://127.0.0.1:5198` on this worktree at
1440x1000 and 320x568, including hidden/visible/mixed fill and open/closed navigation.
The formal paint oracle verifies actual canvas pixels before export, then checks
PNG color. Read-only navigation, off-screen reveal, focus, history, recovery and
100/1,000/10,000-object browser cases pass. No new physical-trackpad or 40,000-object
qualification is claimed. Local evidence lives in `tmp/whiteboard-navigation-fill`
and `apps/asyra-whiteboard/test-results`; no publication or remote operation occurs.

## 2026-12-01 - Free Whiteboard v0.1.0 qualification

Context: the App, SDK extraction, physical shortcuts and quiet save feedback are
integrated on main. Asa requested completion of the free version.

Decision: qualify the combined source against the existing App and five-role SDK
contracts. Preserve version 0.1.0, MIT, desktop Chrome support and Design-equivalent
ordered synchronization. Registry publication and website updates are deferred.

Consequences: the complete App and installed-consumer gates pass. Plan archival
records the engineering outcome separately from publication and commercial work.

## 2026-12-01 - Whiteboard App plan completed

Context: the final combined App/SDK qualification passes on reviewed source
`6ec7fdbb090e8e5831bf95f4e53a6ff1cd96e31f`.

Decision: archive [the App implementation plan](/docs/ai/apps/asyra-whiteboard/plans/completed/whiteboard-app-plan.md)
with the accepted result and current evidence.

Consequences: no free App acceptance item remains open under the existing
desktop Chrome contract. The separately owned SDK closeout follows; registry
publication, website updates and commercial expansion are deferred.

## 2026-12-01 - Compact automatic-save header

Context: Asa reported that the saved check looked like a confirmation action and
that fixed title/status widths left excessive empty space. This is a standalone
post-closeout correction at the existing presentation owner; persistence and SDK
string contracts remain unchanged.

Decision: acknowledge successful autosave passively, show only delayed activity
or failure/temporary information, and size the idle title to its committed text.
Editing expands within the existing header limit and stays stable while typing.
Use the existing title/save observables and CSS sizing, without document reads.

Bounded iteration review: the new recovery test exposed focus leaving an open
modal when its focused Retry button disappeared after acknowledgement. Moving
focus only during close cannot fix that earlier handoff. Retain the same primary
button as Done after success, use aria-disabled plus an action guard during
the pending retry to preserve keyboard focus, then let Dialog return focus to
the canvas. The browser trace also confirmed native disabled removed focus
before the acknowledgement; retaining the DOM node alone was insufficient. The
formal test checks focus inside the recovered dialog before Escape and on the
canvas afterward. Title layout checks allow one CSS pixel of font rounding;
they still reject the original 157px trailing space. A short-name editing case
requires useful input width before typing, with bounded long-name behavior.

Scope and gates: title/save/dialog presentation, direct browser and installed-SDK
consumers, current specification/Flow references and generated guides. Verify
save-state/timer/queue and workspace work-count tests, affected browser files,
packed example and host-retry cases, types/builds, scoped lint and naming. No
storage, publication, schema, geometry, license or website change is authorized.

Validation: 21 focused App tests, 35 affected Chrome browser cases and three
packed SDK consumer cases pass. App/SDK builds, scoped lint, naming, generated
guide verification and task preflight pass. Agent screenshot review covers idle
and editing headers at 320/1440px, failure/retry details and shared-dialog focus.
The dependency audit passes with its existing transitive cross-spawn finding.

## 2026-12-01 - Direct connectors and in-place endpoint previews

Task contract: add direct connector handles to selected bindable objects and
remove the duplicate arrow during endpoint dragging. This standalone correction
starts at main 21b9a5025273e7e2c13edfc87eb6e3e40799bec8. Discovery is limited to
Whiteboard controller, common API, projection and transform/drawing views, their
direct tests/SDK consumer, and Design movement as an ownership reference.

Reviewed flow: UI pointer capture enters the existing controller and registered
Board Feature API. The write owner validates transient point/binding previews;
the existing projection resolves one arrow for render, hit testing and export.
Endpoint completion restores the preview then commits once; cancellation restores
without history/publication. New connections retain only a transient gesture
until creation commits. Preserve the App rollback-on-Escape policy; Design's
commit-current interruption policy is intentionally not copied.

Implementation slices: write owns preview admission and the shared domain binding
predicate; intent owns endpoint restoration and connector gestures; present owns
four constant-screen-size handles outside resize edges. Existing project and
render owners consume their normal data, with no engine change or extra layer.
Internal ConnectionSide/CONNECTION_ANCHORS identities belong to the binding
domain; persisted schema, SDK API/version and wire names remain unchanged.

Formal gates: first demonstrate the endpoint geometry/preview regression (the
existing 19 gesture/transform/projection tests pass without detecting it). Add
source-space cases for both endpoints, bind/detach, cancellation, one Undo/Redo,
rotated parents and zoom; assert one affected geometry rebuild per move and no
unrelated label/row work or publication. Add direct-creation, no-op, read-only,
custom-node and pointer UI cases, then run affected App/packed SDK tests, builds,
naming/lint and visual review of in-progress gestures at multiple zooms.

Exclusions: routing/curved arrows, new schemas, collaboration policy, Framework
redesign, unrelated UI, publication and website work. Close when these fixed
cases pass, reviewed Flow evidence is current and CI passes for the task PR.

Bounded review refinement: the packed SDK regression exposed pointer capture
without focus transfer after the host programmatically selected an object.
Escape stayed in the host document. The existing handle pointer-down owner now
focuses its button without scrolling before capture; Core still owns keyboard
admission and cancellation. The unchanged installed-consumer case proves the
iframe handoff, in-place movement, cancellation and reload.

Validation: 51 focused unit/integration tests pass. The affected 31-case browser
run passed 30 cases; the 10,000-object recovery case missed its selection click
after reload. Its unchanged isolated rerun passed (import 4014ms, edit 78ms,
recovery 3128ms). After the iframe focus correction, all 22 connector/chrome/
interaction cases and four packed SDK cases pass. App/SDK builds, scoped lint,
naming, task preflight and generated guide verification pass. The dependency
audit passes with the existing transitive cross-spawn finding. Visual review
covers the four connection handles and both moving endpoints at 100%/144%, plus
the installed editor. This is scoped correction evidence, not a new full release
or 40,000-object qualification; unchanged owner evidence remains in place.

## 2026-12-01 - Live smart connections and canvas navigation

Task contract: standalone follow-up to completed App/SDK plans, based on main
14655bf4315d6d59c079af8095c02e96954e0030. Correct control-point focus styling and
trackpad navigation; add obstacle-aware bound connections with immediate rerouting
while moving, resizing or rotating either endpoint target or another obstacle.
Discovery and mutations are limited to Whiteboard input composition, controller,
connection domain/projection and direct UI/render/export consumers, formal tests,
App/SDK guides and the affected existing Flow. Design wheel Features and public
Core Input System contracts are references. No package installation, Framework
redesign, persisted schema/API changes, publishing or website work is authorized.

Reviewed flow and feasibility: Core watches the actual interaction surface and
normalizes non-passive wheel input. A registered navigation Feature invokes local
camera commands: Ctrl/Meta-wheel pinches zoom around the pointer, ordinary wheel
pans, and panel scrolling remains native. Transform handles retain keyboard focus
for Escape but use a one-pixel inset border emphasis, without an external ring.
The projection owns endpoint resolution plus obstacle-aware polyline routes;
render/export, picking and selection consume that completed route. Bound ports
leave/approach their target outward before the orthogonal route, preserving exact
normalized anchors (an explicitly interior anchor must first exit its own target).
Free arrows remain freely placed lines. Container frames/groups do not block
connections inside their contents. Overlapping obstacles that enclose a bound
port report a blocked route rather than substituting a line through the obstacle.

Work ownership: retained world bounds and route influence bounds belong to the
projection lifetime, indexed by identity and current world pose. Update only
changed objects/descendants; query old/new obstacle regions for affected routes.
Reroute affected arrows once per preview update, reusing the result in consumers.
Color/text/camera changes do not reroute. Cancellation, undo, reload, deletion and
remote application use the same invalidation path. Formal work counters and a
large unrelated scene verify bounded updates together with fresh-output equality.
No renderer scan or separate UI geometry is allowed.

Execution cards:

- Present - PRODUCT editing/navigation; Flow present conditions and App boundary.
  Input is focus on an existing handle; output is a visible 1px border emphasis
  without outline/shadow. Keep pointer capture and Escape. Test first in the real
  App, then inspect endpoint/resize/connection controls at two zooms. Stop on any
  control that loses keyboard operation or gains an external ring.
- Intent - PRODUCT navigation; Flow intent, compose and present handoffs.
  Register wheel input/Feature before startup, attach Core to the canvas hit
  surface after mounting, retire registration on teardown. Core normalizes input;
  controller owns camera changes. No DOM wheel listener or React wheel mutation.
  Test pinch default cancellation, pointer anchoring, pan, modifier release,
  read-only/embedded use and independent panel scrolling before advancement.
- Project - PRODUCT connections; Flow project domain/projection boundary.
  Inputs are admitted nodes, bindings and canonical/preview deltas; output is one
  resolved route or an explicit blocked result. Domain routing may inspect only
  projected obstacle bounds; no private renderer APIs or downstream re-solving.
  Test the reported top-edge image connection, third-party obstacles, rotated
  targets, live movement/resize, cancellation, deletion and load/replay before
  wiring route consumers. Stop on stale or intersecting paths and unbounded work.
- Present - consume the completed route for rendering, hit tests and selection;
  existing export uses the same graphics. Test route segments and terminal arrow
  direction, retained endpoint handles, export and real App/packed SDK gestures.
  No local fallback geometry. Review normal and magnified screenshots.

DoD: formal red-before-green regressions, affected unit/integration/E2E and packed
SDK gates, bounded performance proof, App/SDK builds, naming/lint, synchronized
Flow evidence, live visual review and all applicable PR CI passing. Stop after
these reported behaviors and their direct regressions are corrected.

Focus oracle refinement: Chrome retains the declared outline width when its
computed style is none. The formal assertion therefore checks the absence of
outline paint (`outline-style: none`) plus no shadow and bounded border width,
rather than incorrectly requiring the unused width to become zero. The baseline
solid outline fails the corrected oracle; keyboard focus remains present.

Accepted work-count update: in the existing mixed-scene fixture, moving the first
object enters the next row connection's influence region. The old endpoint-only
expectation of one rebuilt arrow is superseded by exactly two affected routes;
the test now checks their identities as well as the count. The dedicated 2,000-
object proof still requires one local route update, zero unrelated row/label work
and fewer than 30 spatial candidate checks. A separate 40,000-entry index case
checks exact membership and bounded lookup; this does not claim 40,000-object FPS.

Browser-fixture iteration: the existing target-follow test clicked the old
straight chord, which is no longer a routed segment. Object navigation selects
the known arrow but also centers the camera. The revised test uses that supported
selection path and asserts the exact endpoint vector in screen space, preserving
its movement/reload obligation independently of camera translation. The separate
elbow case verifies direct path picking. No runtime correction or tolerance
relaxation is needed for this fixture mismatch.

Presentation review refinement: a routed label correctly followed the shared
midpoint but the line crossed its glyphs. Give the prepared arrow label an opaque
backing, with matching render/export bounds, through public RenderGraphics. This
is label presentation; the canonical route and its hit testing remain unchanged.
A formal renderer assertion first reproduced the missing backing.

Label-owner iteration after export inspection: the backing exposed that prepared
arrow label width was still the generic node wrapping box, leaving an excessive
gap despite correct route geometry. Replace that presentation-only assumption:
project owns an arrow label's fitted measured width, and present consumes it
unchanged for text, backing and export bounds. The next bounded slice touches
only domain/text-layout and its existing formal test, then reruns label work-
count, rendering and installed-image export cases. Notes retain their box width;
routing never remeasures text. Public-API review confirms a constrained
measurement reports the wrapping box.
After wrapping/fitting, project performs one unconstrained measurement of the
final text to obtain its width. Both measurements occur only on label changes;
no renderer measurement or extra cache is needed.

Validation: 117 App unit/integration cases pass, including remote obstacle
application and exact route/measurement work counts. All 50 App Chrome cases
passed before the final label-width correction; the 8 affected connection/asset
cases and 5 packed SDK consumer cases passed again after that correction. App/SDK
builds, TypeScript, scoped lint, naming, task-context preflight and Skill bundle
synchronization pass. Dependency audit passes with one existing transitive
finding and no direct findings. Inspected actual image routes, live obstacle
movement, endpoint controls at 100%/144%, blocked-route presentation and PNG
export; the fitted label now leaves only its intended text padding. Browser
gesture evidence uses desktop Chrome wheel/pinch automation, not physical
trackpad or Safari qualification. The 40,000-entry index proof establishes
bounded spatial lookup, not a new 40,000-object rendering/FPS claim. Unchanged
owner evidence remains retained; this is a bounded correction, not SDK release
qualification or publication.

## 2026-12-02 - Framework alignment follow-up

Standalone task at main 4739175aaafcb9ab95a5caef62dde2fc8add86b5. The completed
App/SDK plans remain release history; this follow-up corrects the App ownership
gaps requested by Asa, including previews and marquee selection.

Frozen discovery: trace Whiteboard composition, input/Features, controller and
common APIs, state observations, render/projection work, persistence/assets and
teardown against the corresponding Design implementation and public Framework
contracts. Review their direct App and installed SDK consumers and formal tests.
The pass found independent React pointer dispatch and gesture state, copied
selection/camera state, an SVG preview outside render registration, full-scene
marquee scans (and Shift-marquee moving old selection), clipboard I/O inside a
Feature transaction, unowned asynchronous image work, provider teardown before
Feature quiescence, and overlapping default-runtime mounts. Canonical schemas,
transactions, ordered collaboration and scoped connection routing are retained.

Scope: Whiteboard owners above, their formal tests, direct SDK consumers, current
App specification and existing SDK Flow. Framework/Design are references unless
a direct public-contract defect is proved. No new dependencies, persisted schema
or SDK API/version change, UI redesign, publication, website or new platform
qualification. After this discovery, review only this diff, its direct consumers
and regressions, plus the fixed gates below.

Reviewed architecture and execution cards:

1. Project - Core owns selection and viewport. The controller observes public
   selection/publication channels and system-property observables, retaining only
   stable read snapshots. Commands write Core; external writes, undo, remote
   removal and reset follow the same projection. Prove notifications and no
   unrelated geometry work before advancing.
2. Intent/write - Input System normalizes canvas and handle mouse input; DOM
   adapters only describe targets, focus and capture. A registered Feature
   session owns gesture state and the transaction lifetime; common operations
   calculate previews and final edits. Escape, tool/permission interruption and
   history cancel the transient gesture before the next action, preserving the
   App's rollback policy. Exceptions restore previews and roll back. Synchronous
   SDK writes reject an active gesture instead of joining its transaction.
   Marquee queries Core's index, filters full containment and adds the initial
   selection for Shift; read-only selection and camera remain available.
3. Present - register the transient drawing/marquee overlay through Core's public
   render layer API. Retain prepared geometry per preview revision; unchanged
   frames do no drawing work, camera changes only project it. Keep accessible
   DOM handles and blocked-route feedback. Existing endpoint previews still
   update the one canonical object's computed projection.
4. Compose/dispose/assets - detached Feature tasks own clipboard/image I/O, with
   abort admission checks before finite canonical writes and no open transaction
   across I/O. Close input, let Core abort/drain Features, then clean App resources
   through runtime cleanup. Cleanup failure blocks a successor runtime. Reject
   concurrent mounts sharing a runtime before opening providers; isolated SDK
   iframe runtimes remain independent. Retired commands reject further work.

Each segment uses its matching existing Flow owner and PRODUCT contract; inputs,
outputs, bypasses, failure owners and implementation boundaries are reviewed
before edits and after its focused gate. Baseline: 117 existing App tests and
naming pass without detecting the reported ownership gaps. Add permanent failing
regressions first, then implement the owner correction and review before advancing.

DoD: new behavior/work-count regressions; all App unit and Chrome E2E tests; packed
SDK consumer qualification; App/SDK builds/types, scoped lint, naming, dependency
audit, generated guide and task-context checks; same-source Flow observations;
real local-App visual review at normal/magnified and narrow sizes; diff review;
rebase main, push/PR, all applicable CI passing and merge. Existing performance
gates and bounded indexed-selection/preview counters cover performance claims.

Bounded direct-consumer refinement: native mouse tests found that the Framework
normalizer generated middle-button keys but filtered them out because PointerKey
omitted those phases. The permanent Input System regression fails on the base.
Add the three phases at the existing utils registry owner and consume those
constants in Whiteboard. This preserves its existing middle-button pan behavior
through Input System; no parallel DOM business listener or new input API is added.
Include utils/Input System gates and Design input consumers in final validation.

The same native test caught selection observation registration before startup:
read the admitted selection change's after value at channel delivery, since a
consumer must not rely on other observers having run first. Publication/replay
observation still reads final Core selection. The test checks native dispatch,
Feature ownership, visible preview and one Undo, beyond direct controller calls.

Bounded integration iteration: 46/50 Chrome cases pass. The remaining owner
correction is edit-result selection: immediate Core observation exposes that
copy/create selection was not recorded with the edit, and controller Undo tried
to repair selection afterward. The write owner will wrap the edit and its result
selection in one transaction; ordinary selection stays non-undoable. A permanent
duplicate/Undo/Redo regression fails first. Preserve the existing selected-object
behavior through history rather than maintaining a UI history cache.

Browser endpoint assertions will compare at sub-pixel rendering tolerance (less
than one CSS pixel), since native MouseEvent coordinates are integral in Chrome;
source-space geometry tests retain exact expected values. Import qualification
will await the enabled file control after export before starting its timer. The
asset-owner regression also proves that admitted exports must drain before close;
track whole provider operations, including identity work and FileReader, rather
than only decoder promises. No new discovery class or product scope is added.

Bounded replay correction (apply owner): the selection transaction exposes
coalesced property deliveries for multiple scene insertions. The old adapter
attached every pending property to the first element, violating exact ownership.
Follow Design's canonical property-component path: preserve property creations
as ordered Props-owned operations before scene insertions, inside the same remote
transaction. Keep subtree restore snapshots intact. Admission stays pure on the
server; no browser registration table is available there. Both the grouped
create/move/duplicate/ungroup replay and a Node-only admission regression failed
before the correction. Verify full persisted geometry, zero replay history,
ordered acknowledgements and the existing concurrent-client browser case.

Packed-consumer refinement at dispose: host errors can originate in another
iframe realm. Preserve their structural message when reporting Core cleanup
failure; a local `instanceof Error` must not erase the provider cause. The
foreign-realm permanent regression fails before the correction. SDK replacement
still uses a separately admitted iframe runtime, while failed same-runtime
retirement remains blocked. No public lifecycle contract is changed.

Visual-review correction at present/project: the source-space marquee endpoint
stopped at the last selection-changing input because private preview state did
not request a Render frame. Like Design area selection, register a transient Core
system property and observe it in the controller. Every preview change/clear now
uses Core's render invalidation; the layer still retains unchanged geometry.
The permanent Core-state regression and live screenshot boundary oracle fail
first. Prove the final pointer corner and cleared corner, no document publication
or Undo, retained-layer work counts, and the full App/SDK consumer gates.

Validation on the final follow-up source: 137 App unit tests, 52 Chrome E2E
cases and all 20 packed SDK consumer cases pass. Direct Framework evidence is
105 utils, 42 Input System and 21 Design consumer tests. App/SDK builds, types,
scoped lint, naming, generated public docs and task preflight pass. The dependency
audit passes with its recorded transitive cross-spawn advisory. Live App and
installed SDK screenshots were inspected separately at normal/magnified and
narrow widths; the exact marquee endpoint and clearing are browser assertions.
The 100/1000/10000-object gates and retained/indexed work-count proofs pass.
Evidence is under tmp/framework-alignment and the current Flow observations.
No registry publication, version change or website feature update is included.

CI follow-up at present/compose: the installed connector case missed selection
after reload. All 20 cases pass locally in Chrome, so a retry alone does not
establish the cause. Review found the interactive DOM surface only transfers
input ownership in a passive React effect, after layout can already expose it.
Core/Design establishes input before readiness. The bounded present-owner slice
adds a native first-layout connection selection regression, proves it fails,
then binds the actual surface before paint through Core's existing public API.
Keep Feature arbitration, geometry, persistence and test time limits unchanged.
Verify App units, Chrome E2E, packed SDK consumers, builds/types and scoped
quality gates; refresh same-source Flow evidence before pushing the correction.

The first-layout native-input regression fails before the change and passes
afterward. Final follow-up evidence is 138 App unit tests, 52 Chrome E2E cases
and 20 installed Chrome SDK consumer cases, all passing. App/SDK builds, types,
lint, naming, public docs, offline bundle and task preflight pass. Reviewed the
live marquee and installed connection screenshots on this source. Evidence:
tmp/framework-alignment/*-readiness.log and input-readiness-{red,green}.log.

User-authorized CI correction: PR #400 repeatedly times out in FieldScope's
existing full open-gripper approach case at its 10-second deadline, while the
same test passes locally and in earlier CI runs. The bounded extension covers
FieldScope ordinary-test scheduling, its workflow documentation and validation.
Use one Vitest worker to avoid CPU contention between geometry-heavy files;
preserve all cases, assertions, time limits and supervisor cleanup. No FieldScope
runtime, geometry, product/Inspector contract or Whiteboard behavior changes.
The existing failing CI case is the regression oracle. Verify the same affected
selection and full ordinary suite, config lint/types, naming and current-head CI
before merging; then send the user-authorized documentation handoff.

The pre-push dependency gate also reports a direct Design `ws` advisory
(GHSA-37g9-w4hg-h9qr) for the locked 8.21.3 release. Update the existing dependency
within its 8.x major to 8.23.1 and its lockfile resolution, then verify the direct
WebSocket provider/server tests, server build and security gate. No dependency
is added, and no environment tool, transport API or product policy changes.

Local blocker validation passes: 121 affected and 541 full ordinary FieldScope
cases, 54 WebSocket provider cases, 31 server cases including its build, config
lint/types, naming, task preflight and immutable installation. The security gate
passes with retained transitive-only advisories. Whiteboard qualification inputs
are unchanged; its existing App/SDK evidence remains applicable. Current-head CI
and merge remain the delivery gate.

The full repository-script gate exposes two stale test assumptions: Whiteboard's
dedicated Playwright directory is absent from the placement allowlist, and
artifact selection assumes exactly one browser case per App after Sim added a
second case. Both formal tests fail before correction. Add the existing
Whiteboard E2E owner while retaining a negative misplaced-source fixture, and
check every browser case's selection plus complete owner coverage without
requiring one case per owner. Restrict this correction to these two formal tests;
artifact target registration and production verification behavior stay unchanged.

Both corrected formal files pass all 14 cases. The full repository-script gate
passes 661 cases with one existing installer qualification skip, followed by all
four workspace-build checks. Scoped lint and naming pass. The original
failure evidence and current results are retained in
tmp/framework-alignment/shared-{regression-red,regression-green,scripts-full}.log.

User-requested repository rule: existing guidance covers scenario partitioning
and machine-dependent timings, but not the complete timeout decision. Add the
shared file/test maintainability rule and route AGENTS, coding standards and
verification to it. It distinguishes necessary coverage, incorrect oracles,
local/CI differences and actual failure ownership before selecting a remedy.
This documentation slice does not change test assertions or budgets.

The expanded FieldScope browser gate finds a separate return-navigation oracle
issue after all 541 ordinary cases pass. The arm-bench round trip is necessary
coverage; CI's captured page already contains the correct greenhouse link after
the default five-second assertion expires. No product contract requires that
extra deadline. As in the existing responsive-panel case, give return readiness
the remaining opportunity within the existing 30-second case deadline, retaining
visibility, tool/pose/asset checks and the 15-minute suite guard. The formal CI
failure precedes this test-only correction. Verify the exact case with SwiftShader
and Metal launch configurations, then current-head CI; no product route or renderer change.

The exact arm-bench case passes with both configurations (23.6 seconds for the
software run and 7.1 seconds for the Metal run, including runner startup). Scoped
lint/naming pass and the owned temporary server closes. CI evidence and local
logs remain under the main repository's tmp/whiteboard-framework-alignment/.

Bounded browser-test replan after repeated CI iterations: inspect the failing
robot-workspace assertions, their captured pages and their direct readiness
owners before another correction. The greenhouse-ready label precedes the
driver's first chassis draw; the recovery notice follows the first asynchronous
clearance result. Both failures impose Playwright's default five-second wait on
work covered by existing 45/90-second case guards. The captured recovery page
shows the original arm busy and the other-arm selector available, not a terminal
result. These are functional sequencing tests, not five-second product SLAs.

Restrict this slice to the robot-layout helper, recovery test and their workflow
documentation. Wait for the actual rendered robot and recovery owner within the
existing case deadlines. Preserve the recovery-in-progress phase assertion,
prove the other wrist is enabled before changing it, and retain the same-fruit,
preserved-wrist and 30-second resumed-result assertions. Keep all case/suite
deadlines, renderer settings, samples and retries unchanged. The three failed
current-head CI cases are the red evidence. Validate all four layout variants
and recovery with SwiftShader and Metal, then the complete robot-workspace
group with SwiftShader and current-head CI. No product/Inspector, Whiteboard UI,
rendering or clearance behavior is changed by this correction.

All five affected cases pass with SwiftShader (54.8 seconds) and Metal (19.8
seconds); the complete 16-case robot-workspace group passes with SwiftShader
(3.7 minutes). Scoped lint, types, naming, public-doc freshness, task preflight,
group-assignment contracts and the dependency audit pass. The audit retains its
transitive-only findings. The temporary server is released and the user's
Whiteboard preview remains available. Current-head CI is still required.


## 2026-12-03 - Connection routing completed

PR #409 merged after the independently implemented direction-aware router and
authored segment intent passed source-space oracles, repeated-drag/history
checks, App visual review, scoped performance evidence and all selected CI jobs.
The merged tree matches the reviewed and tested PR head. The current Flow
evaluation remains done; archival changes do not alter its architecture or
runtime source.

Accept hard body clearance, preferred spacing, border ports and one prepared
route for interaction/render/export. Conservative world obstacle bounds and
the exclusion of global connector crossing/lane optimization remain deliberate.
No dependency, SDK publication or website deployment is introduced by closeout.

Completed plan: [docs/ai/apps/asyra-whiteboard/plans/completed/connection-routing-plan.md](../../plans/completed/connection-routing-plan.md).
Reviewed source: `1ba95d7799f8854349552e6157679719f3fd45f0`.
Implementation and CI evidence are linked from the completed plan.

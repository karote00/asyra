# Unreleased decisions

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

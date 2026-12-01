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

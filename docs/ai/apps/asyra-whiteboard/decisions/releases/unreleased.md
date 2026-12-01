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

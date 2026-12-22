# Configurable input and gestures

The Input System and App maintainers own this plan and its integration review.
The baseline is `4c57f1b87`. The initial delivery covers the generic input proof
and the gesture work together. Speech recognition and an SDK settings UI remain
outside this scope.

## Decisions

Input System owns recognition, admission and delivery on the selected surface.
Features own the response, including execution order, transaction boundaries and
cancellation. Preset can supply optional bindings. Apps decide which events to
expose, how to interpret measurements and what a user can change. A user setting
contains a known action ID, never executable code.

Use the existing `InputEventCombo`, `InputSystemRegistry`, Core registration
cleanup, Feature sessions and Preset event names. There is one input owner per
instance. Each stage below identifies the evidence needed to keep this division.

## Stage 1 - Prove an external source can use a registered mapping

The Design integration fixture adds two alternatives to the existing history
event before registration. A caller submits only `voice.command` and an ordered
token list. The App mapping assigns `historyDirection` and checks replay state.
Verify actual geometry and history depth through Undo and Redo. Reject unknown
tokens and repeat after unregister. No keyboard event, direct history call,
microphone or Feature change is needed.

A spoken request such as “undo the last three edits” requires interpreting
intent, selecting tools and handling permission and failure. An App or Agent
owns that work. If speech becomes useful across Apps, first evaluate an
opt-in adapter for final transcripts, locale, consent, duplicate results, abort
and provider availability. A client can choose a tool directly. Forwarding a
recognized token makes sense only when the user wants input bindings. Keep
speech services and command vocabulary outside Input System.

## Stage 2 - Reuse registration and customization

Audit keyboard registration, override, suppression, removal and reset in
`shortcuts.api` and SDK `setShortcut`. These APIs already manage physical
chords. Preserve their behavior and their keyboard inventory. Extend the
existing event registry to replace just the gesture alternatives of a known
event. Verify removal, restore, stable order, invalid batches, active contact
cleanup, independent instances and retained keyboard rules.

## Stage 3 - Recognize contacts on the owning surface

Reuse the watched element's Pointer Event listeners. Enable contact
recognition only for registered gesture mappings. Keep recognition
independent of DOM attachment. Measure
device, contact count, phase, per-contact positions and deltas, duration,
ratio and angle. Capture modifiers on entry for matching. Apply callback
veto, priority and exclusivity in combination dispatch. Release tracking on
lost capture, pointer cancellation, blocking, blur, visibility loss,
teardown or runtime reset. Prove listener, timer
and touch-action cleanup. Keep controls and adjacent editors independent.

## Stage 4 - Deliver tap, drag, pan and pinch

Hold a press until the gesture is distinguishable. A tap delivers both session
edges. A drag starts at the press and includes the threshold-crossing sample.
Preserve positions at admission even if several phases arrive in one turn.
Allow two contacts to translate and scale together. A second contact during
a drag supplies a new group while the first retains its own origin. Check
both streams when mappings are added, declined or removed during motion.

## Stage 5 - Integrate the same Preset in three Apps

Use `withCanvasGestures` for primary session alternatives. Keep callbacks for
coordinate conversion and eligibility in their Apps. Check Design selection,
movement, one undo step, cancellation and viewport anchoring. Check Whiteboard
selection and anchored zoom with pan. Check BIM camera motion without model
edits. The existing immediate Whiteboard wheel handler rejects overlapping
calls, so gesture bindings use the controller for simultaneous pan and zoom.
BIM uses its navigation APIs. Design uses the viewport operations to preserve
the measured ratio. Existing Feature modules stay unchanged.

## Stage 6 - Let a user change a running App

Expose assignments for left and right three-finger swipes and long press in
standalone Design. Select Undo, Redo, Zoom to fit or Off. Restore defaults.
Validate stored action IDs before use and fall back to session settings if
storage is unavailable. Verify a reload and an actual command after rebinding.
Keep the embedded toolbar and host shortcut storage independent.

## Stage 7 - Exercise competing and continuous gestures

Use the pointer move and wheel handlers as the reference for transient keys.
In Input System, add each measured key to the active set, read that set for
combination dispatch and release transient keys even on exceptions. Keep
one binding per registration, including after a source setting changes.
Define directional swipe keys alongside the public GestureKey constants in
Utils. Preserve the published swipe filters and the Preset drag phases.
No stored action IDs or Feature implementations change.

Test the active set during callbacks, its cleanup after reentrant input, and
the registration count across touch, wheel and external motion. Require the
same active key reader and ordered key comparison for browser combinations.
Custom tokens and held-key observations retain their own state. Exercise
simultaneous pan, pinch and rotation, a swipe on release, veto, modifier
isolation and removing a binding during dispatch. Check session settlement
in Preset separately from contact cancellation. Run the source and browser
checks for affected Apps and packed consumers, then verify the delivery head.

## Stage 8 - Check extension without coupling

Use an unrelated controller button chord with no browser, no preset and no new
Framework rule. Prove exact token order, isolation, veto and rejection of
reserved input types. This is a reproducible extension check. A future
independent author can repeat it with an undisclosed device and a frozen
Framework revision. A recognition algorithm requiring new data needs a separate
contract review.

## Verification and handoff

- Input System tests cover custom input, keyboard recovery, held keys, shortcuts,
  scope, timing, conflict resolution and lifecycle. Preset tests cover session
  mapping and incomplete registration. Feature System tests cover cancellation
  and Core tests cover the public facade.
- Design's `voice-command.integration.test.ts` verifies the first stage.
  Browser checks live in Design's `primary-pointer.spec.ts` and `gestures.spec.ts`,
  Whiteboard's `navigation.spec.ts` and BIM's `canvas-session.spec.ts`.
- Exercise touch and pen through Chromium input injection. Track physical
  device testing, OS interception and browser differences separately. Never
  run two competing primary contact transports on the same surface.
- Gate delivery on scoped builds and source tests, documentation consistency,
  affected local E2E and routing evidence. Record results on the candidate PR.
  The plan itself does not authorize a merge or package release.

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
ratio and angle. Use the ordinary modifier and callback rules.
Feature System owns priority and exclusivity. Release tracking on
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

### Restore exact combinations

The reference for registration, state and matching is the parent of #475,
`0797ab187`. Review the changes in #475 and #481 against that path. Limit
the correction to Input System, Utils input keys, Preset mappings, the
direct Design, Whiteboard and BIM input configurations, their tests and
the corresponding documentation and generated references. Keep existing Core
methods, Feature implementations, session ownership, saved settings and
other input sources intact. This is development work with no release.

1. Write failing cases for a left swipe and every other gesture. Observe
   the complete active set, the arguments to the exact matcher and the
   keys seen by the callback. Reject partial and reordered matches.
2. Keep a single directional key per swipe. Use the mouse move lifecycle
   for transient keys. Submit the whole ordered set of measured transform
   changes at once. Do not translate registrations, split active keys,
   select matching subsets or choose measurements based on bindings.
3. Restore the original key and modifier comparison and callback veto.
   Remove gesture priority, exclusivity and measurement matching from
   combinations. Preserve original source data, custom inputs and held
   keyboard notifications. Keep device recognition and browser ownership
   local to the surface.
4. Use Utils for the shared gesture keys. Replace the unreleased generic
   swipe and per-binding GestureRule API. Put contact count and source
   opt-in on the instance. Use the callback for application-specific
   conditions. A tap and long press each have a single key. Drag, pan,
   pinch and rotate have explicit start, update and end keys. Use drag
   only for the primary contact and pan for the two-contact center.
   Keep scale and angle on the same sample. Preserve delta, position,
   duration, contact details, signal and original event.
5. Preset registers tap start before end and maps the three drag keys.
   Provide explicit camera alternatives for all seven non-empty ordered
   subsets of pan, pinch and rotate. A camera receives one whole sample,
   applies translation before scale, then rotation where supported.
   Keep guards and math in each App. Register directional history keys
   and configure three-contact recognition in Design and Whiteboard.
   Preserve preferences and the same Feature names. BIM retains precise
   client coordinates, wheel conversion and orbit.
6. Check registration order, modifier behavior, release, nested input,
   change during dispatch, browser capture, device isolation and recovery.
   Run the owner suites, integration and browser cases below, source
   validation and packed SDK checks. Stop if a partial match still fires,
   a consumer loses an operation or a required check fails.

### Review of the execution path

A multi-contact move can change three measurements at once. Single-key
camera bindings would lose a combined update under the original matcher.
Explicit Preset choices keep the three Apps usable and let other consumers
choose a smaller set. The test must exercise a real move and a mismatched
single key, including a reversed key order. A matching callback alone
cannot prove the absence of key splitting.

A second review identified four more cases to check before delivery.

- Read keys by their input family only. Use the same active set and
  original ordered equality for all chords. Additional keys of that
  family, including during a nested call, participate in the comparison.
  Preserve outer keys on return. Keep ordinary registration order,
  callback rejection and same-name listener replacement. Retain the
  shared type index only as an ordered view of unchanged registrations.
- Emit a single group snapshot per phase. Compare the start and end
  chords too. Stable order is pan, pinch, rotate, including when rotation
  begins before scaling. Keep measurement data in raw.gesture and the
  complete key identity in raw.keys. Check the press, release, late
  registration, exceptions and loss of the last relevant binding.
- Separate browser ownership from delivery. Preserve touch action cleanup,
  the normal mouse path and wheel opt-in. Reserve only mapped wheel travel
  before the threshold without publishing keys. Protect browser zoom and
  continuous wheel delivery. Recheck capture, veto and repeated strokes.
- Exercise all four directions through touch, wheel and completed motion.
  Cover combined navigation and a second contact during a drag with
  Preset and App tests. Test both orders of tap registration. Compare
  the matcher with the reference and inspect all callers for alternate
  filtering, expansion, dispatch and private rule fields.

### Review after the App boundary check

The Design runtime boundary test rejected direct access to Core dependencies.
The public registration method accepts bindings, and the rebinding method
changes a single event. Neither configures a surface. Keep that distinction.

1. Add a failing case to Core's App facade suite for independent instance
   options and resetting defaults. Keep the Design boundary check intact.
2. Expose `configureInputGestures(options?)` beside `setInputGestureBindings`
   in Core and its public type. Forward to the owning Input System after the
   same lifetime check. Leave defaults, recognition and key matching there.
3. Use this method only at Design and Whiteboard startup. Retain the
   three-contact setting and existing preferences. Update the public Core
   and Input references, the API surface and generated references.
4. Check independent Core instances, rejected access after disposal,
   Design dependency boundaries, exact input matches, saved assignments
   and desktop navigation on the same candidate. Rebuild the consumers
   and verify the complete source and browser selections again.

A direct singleton import would configure the wrong instance in an isolated
App. Duplicating gesture settings in registration would tie independent
sources to event names. Keep both out of the App and leave Feature code,
dependency manifests and boundary assertions unchanged.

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

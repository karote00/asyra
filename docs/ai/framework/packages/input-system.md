# Package: @asyra/input-system

## Instance ownership

Core routes watched-element changes synchronously to the requested Input
System. The request expires after dispatch. An optional keyboard target can
cover a larger editor surface. With a scoped Render the watched element is
the default target. Keyboard ownership follows the closest registered surface
in the composed event path. Capture follows the Render interaction owner.
Detaching removes these associations and restores temporary focusability.

## Responsibility

Normalize raw keyboard/mouse/pointer input into framework input events.

## Owns

- key-combination mapping
- pointer event normalization (client/workspace conversion hooks if configured)
- event dispatch to runtime consumers
- explicit, instance-owned browser keyboard and pointer listener lifecycle

## Must Not Own

- feature decision policy
- scene-tree mutation logic
- render-layer business behavior
- app context-menu semantics, command eligibility, or menu session state
- unconditional browser context-menu suppression outside a handled app surface

## Rules

- Input-system publishes normalized events; it does not choose business outcomes.
- Key maps should be configurable by app domain.
- Left, middle and right down/move/up use the same PointerKey registry.
  Bind a pressed button and its move key to a drag update. A combination may
  set a nonnegative finite `dragThreshold` in CSS pixels (default 3). At or
  beyond the threshold, every subsequent sample including the origin remains
  eligible until release, lost capture, pointer cancellation or detach. Measure
  from the press in client space independently of zoom. Hover stays independent.
  Route supported phases through Input System before considering native glue.
- Wheel events use their own current modifier flags, without stale key state, for that
  event's matching and normalized payload. Trackpad pinch can supply `ctrlKey`
  without a keyboard event. These flags never mutate held-key state or survive
  into later events. Consumers retain ownership of 2D/3D pan and zoom policy.
- A combination callback may return `false` to suppress dispatch synchronously,
  before downstream queues or sessions receive the event. Void callbacks proceed
  normally. Admission policy remains App-owned; InputSystem stores no busy state.
- Both combination callbacks and `on` listeners can read the
  [original sample](../../../public/reference/packages/input-system.md#read-the-original-sample)
  through optional `raw.source`. Keep it local to input handling. Use the
  original pointer for subpixel distances when available and emit the
  compatibility mouse mapping once. Keep wheel scaling in the consumer.
  External token and motion sources can carry opaque `data`. The registered
  combination owns its action, admission and detail.
- Event contracts must stay stable and typed.
- Pointer input can be temporarily blocked when render interaction capture is active.
- App-owned surfaces decide whether a native `contextmenu` event is handled and
  call `preventDefault()` only for that accepted invocation.
- Runtime consumers register listeners with `on(event, callback)` and release
  the same callback with `off(event, callback)`. `off` removes only the requested
  listener, returns `false` when it was not registered, and removes an empty
  event bucket.
- Import and construction must not read `window`/`document` or attach browser
  listeners.
- `attachBrowserHost(host, pointerTarget?)` is the explicit browser activation
  boundary. Keyboard listeners belong to `host`; pointer/wheel listeners belong
  to `pointerTarget`, defaulting to `host`. Repeating the same pair is
  idempotent.
- Ordinary keyboard combinations match exact chords on keydown in the bubble
  phase. A release cannot replay the remaining chord. Release bookkeeping
  clears the released key and timer in capture
  phase, even when an editor stops propagation.
- Keyboard combinations may opt into `keyboardMode: 'held'`. Their `keys` are
  observed alternatives, not an exact chord. Snapshots contain all held
  non-modifier keys plus live modifier flags and `keyboard` metadata: `phase`
  (`down`, `up`, `cancel`), `changedKey`, `target`, `repeat`, and `isComposing`.
  Held state does not expire with the ordinary key-repeat timer. Modifier
  changes while an observed key is held also publish snapshots. Unrelated key
  changes do not. Cancellation reaches combinations with tracked keys. The `modifiers`
  chord filter is not applied in held mode; callback admission owns modifier,
  editable-target and IME policy. Do not use held mode for pointer combinations.
- Held keydown dispatch runs in bubble phase; accepted callbacks prevent the
  native keydown default. Returning `false` suppresses dispatch and preserves
  that default. Held release dispatch runs in capture phase without preventing
  native editing; it must reach consumers even when an editor stops propagation.
  Blur, focus changes, composition start, hidden documents and host detach cancel
  ordinary and held state plus ordinary chord timers. Window focus recovery also
  resets keyboard state. Native keyboard and mouse modifier flags repair missed
  releases before matching; a released Command chord clears swallowed keyups.
  Native mouse click counts are available as optional `pointer.clickCount` for
  semantic click-sequence admission. Scene consumers must unregister and stop their own scheduled work
  on disposal. Runtime reset attempts all cleanup even if cancellation throws.
- `switchWatchedElement(element)` derives the element's owning `Window`. A
  target/document switch removes exact prior listeners before attaching the new
  host/target pair.
- `detachBrowserHost()` removes all browser listeners owned by the instance.
  `reset()` preserves the active attachment while clearing transient state;
  `dispose()` detaches and clears transient state.
- Core visual startup retains the typed watched-element event route. DOM-neutral
  import/construction is not a public Headless Core or Core Kernel guarantee.

## Gestures and external input

Use the [public mapping guide](../../../public/reference/packages/input-system.md#map-gestures-to-existing-events)
for keys, defaults, phases and user overrides. Gesture recognition belongs to
Input System. Surface attachment, cancellation and timers belong to the same
instance as the registry. Use `configureGestures` for thresholds and
`registry.setGestureBindings` for replacement, disable and restore. Preserve
native controls, keyboard state and independent runtime ownership.
A pointer group records contact positions, deltas, duration and changed keys.
Starting a second group during a drag preserves the original measurements.
Use `raw.gesture.points` for individual contacts and `raw.pointer` for the
center. Registration keeps one original combination per binding. A source
setting change leaves the key arrays and registration count unchanged.
Mouse moves, wheel events and gestures add transient keys to `activeKeys`
and remove them after checking the combinations. A nested callback preserves
the outer operation. Keyboard chords and mouse button combinations retain
their ordering. A directional swipe has a single key. Pan,
pinch and rotation can change together. Each phase uses one full ordered
chord. A subset or a reordered list cannot match. Use the ordinary modifier
check and callback for admission. Held keyboard observation reports individual key
changes. A veto skips one combination. Feature System settles the active
session when another Feature runs. Unmapped input leaves it alone.
The contact signal reflects loss of pointer tracking, including
capture loss, blur, a hidden document, input blocking, removal of the last
applicable continuous binding and teardown. Keep wheel travel and external
source subscription lifetimes separate from that signal.

Register a direction such as `GestureKey.SWIPE_LEFT` once. Configure the instance's
contact count, scroll conversion and browser ownership separately via
`configureGestures`. The [wheel mapping guide](../../../public/reference/packages/input-system.md#map-a-wheel-stream-to-a-swipe)
defines travel, allowed wheel modifiers and momentum. Default wheel capture includes
unmatched and declined events. An embedded surface can explicitly release
unclaimed input. Continuous pan and zoom keep their original deltas.
Use `pointerDevices: []` for a wheel-only surface. Keep device-specific
admission in the callback when needed.
WheelSwipe retains bounded per-instance state. Reported inertia contributes
no distance and the next direct sample starts a new stroke. Without a
release signal the boundary is estimated. No cursor movement is required.

`connectMotionSource` accepts completed motion data from an adapter. The
[connection contract](../../../public/reference/packages/input-system.md#connect-a-motion-source)
shares recognition with contact swipes and dispatch with every gesture.
Connect and disconnect sources independently of the Feature registry.
Keep device lifetimes on the supplied signal and actions on the mapping.

`dispatchInput` accepts a custom type and ordered tokens without a DOM host.
The registry decides which callbacks and named events may run. Keep speech,
tool execution and business semantics in the App or adapter. The
[eight-stage plan](../plans/input-system-extensions-plan.md) identifies the
three App examples and verification paths.

## Editor shortcut registrations

`InputSystem.shortcuts.api` manages editor-owned physical chords above the
App's keyboard mappings. Both SDKs expose its register, override, unregister,
query, listener and reset operations. A host handler consumes one keydown and
the matching release. A suppression leaves the browser action available.
Independent removal handles can be disposed out of order. Modifier matching
is exact. Mod expands to Ctrl and Meta. A batch validates before any write.

`InputSystemRegistry.getKeyboardBindings()` returns detached App registration
metadata without callbacks. It does not infer commands from held key lists.
The SDK keeps the host registry for the logical editor lifetime. New document
generations attach their own input mappings. Teardown removes their mappings
and the final editor disposal releases all host commands and listeners.

## Extension Points

- key-combination registration
- input event mapping per app/runtime mode
- optional app-level adapters for host environment differences
- explicit browser host and pointer-target selection

## Facade Note

- `keyMap` is also re-exported by `@asyra/core` for app-level convenience.

## Explicit Runtime Reset

`InputSystem.resetRuntime(): void` is the complete lifecycle handoff after
Feature work is quiescent. It invalidates old browser callbacks, attempts every
owned listener removal, clears timers/transient state and removes input mapping
registrations. Cleanup failure is reported to Core, preventing successful
reconstruction. Other instances are unaffected. Ordinary reset/dispose retain
their attachment semantics; the App must not enumerate private listeners.

## Workspace tool input

The instance binding supplies the existing chord normalizer for semantic
command conflicts and a scoped primary pointer gesture binding. Only the
active tool claims gestures beginning on its surface. Capture loss, blur,
tool changes and teardown cancel a pending gesture once. The workspace
maps surface coordinates through its viewport and owns tool callbacks.

## Validation Checklist

- Keyboard shortcuts resolve consistently across supported platforms.
- Pointer down/move/up sequence remains ordered and complete.
- Input event payloads match typed contracts.
- Listener cleanup does not remove other consumers of the same normalized event.
- Node import/construction succeeds with no browser globals.
- Identical attachment is idempotent; same-document and cross-document switches
  remove the exact previous listeners.
- Reset preserves attachment and dispose removes it.

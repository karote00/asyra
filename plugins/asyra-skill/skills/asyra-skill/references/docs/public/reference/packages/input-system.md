<!-- Generated from docs/public/reference/packages/input-system.md; edit the source and regenerate. External links may describe a newer revision. -->

# `@asyra/input-system`

Environment-neutral semantic input registration and explicit browser host
attachment.

## Owns

- normalized keyboard, pointer, wheel, and mapped input event routing
- key-combination and app/runtime input mapping registration
- instance-owned browser listener attachment, switching, detach, reset, and
  disposal
- pointer blocking while render interaction capture is active

## Does not own

Feature decisions, scene mutations, render-layer behavior, app context-menu
policy, or unconditional native-menu suppression.

## Compose when

Compose it when a runtime needs normalized user input or Core visual startup.
Import/construction is safe without browser globals, but browser behavior begins
only after explicit host attachment. Do not compose it for a machine-only
adapter that has no input events.

## Public entrypoints and prerequisites

Use `@asyra/input-system`. Important surfaces include `InputSystem`, the default
instance, `on(...)`, `off(...)`, key-map/mapping APIs,
`attachBrowserHost(host, pointerTarget?)`, `switchWatchedElement(...)`,
`detachBrowserHost()`, `reset()`, and `dispose()`. Core re-exports `keyMap` for
app convenience.

## Lifecycle, inputs, outputs, and failure

Construction allocates instance state only. Attachment adds keyboard listeners
to the host and pointer/wheel listeners to the selected target. Repeating the
same pair is idempotent; switching removes exact previous listeners first.
`reset()` clears transient state but preserves attachment. `dispose()` detaches
and clears. `off(...)` removes only the requested callback and returns `false`
when absent.

`InputSystem.resetRuntime()` retires browser callback generations, detaches
listeners and clears transient state, timers and input mappings. Every listener
removal is attempted before cleanup failure is reported. Core uses this explicit
boundary for complete runtime replacement; ordinary reset/dispose are unchanged.

## Read the original sample

Use the same `callback(raw)` or `input.on(name, listener)` as before. Read
`raw.pointer`, `raw.keys` and `raw.gesture` for the mapped operation. When you
need device information, narrow the optional `raw.source` by `kind`.

```ts
input.on('zoom', (raw) => {
  if (raw.source?.kind === 'wheel') {
    const { deltaMode, deltaY } = raw.source.event
    // Choose a scale for this viewport.
    const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? canvas.clientHeight : 1
    zoomBy(deltaY * unit)
  }
})
```

- `keyboard`, `mouse`, `pointer` and `wheel` expose the original browser
  `event`. A mouse binding can receive a matching `pointer` sample with
  fractional coordinates and its compatibility `mouseEvent`. It fires once.
  Without a match it receives the mouse event alone.
- Gesture start and long press expose the original press. Updates, release
  and swipe expose the sample that triggered that phase. For a wheel swipe,
  `raw.pointer` carries accumulated travel and `raw.source.event` carries
  the final contributing sample. For multi-touch, use the mapped centroid
  for the gesture and the original event for the individual contact.
- `custom` and `motion` expose the submitted `input`, including optional
  `data`. For example, `input.dispatchInput({ type: 'controller.button',
  keys: ['north'], data: { pressure: 0.7 } })` matches the same combination
  at any pressure. The listener can validate `raw.source.input.data`
  after checking `kind`. The registered mapping still supplies `raw.detail`.

Synthetic held-key cancellation has no source. Treat the sample as borrowed.
Copy the fields you need during the callback, especially before asynchronous
work. Spreading or serializing `raw` omits `source`.

## Map gestures to existing events

Register on the same Input System instance as the Feature. For example, a
Design-style history Feature reads the direction from the registered mapping.
This example configures the default Core instance during composition.

```ts
import core from '@asyra/core'
import input from '@asyra/input-system'
import { InputSystemEvents } from '@asyra/preset'
import { GestureKey, InputType } from '@asyra/utils'

const event = InputSystemEvents.INPUT_SHORTCUT_UNDOREDO
const undo = {
  type: InputType.GESTURE,
  keys: [GestureKey.SWIPE_LEFT],
  detail: { historyDirection: 'undo' },
  callback: () => !core.isInUndoRedo()
}

const release = core.registerInputKeyCombinations({ [event]: [undo] })

// Configure recognition once for the surface, independently of the event.
input.configureGestures({
  swipeContacts: 2,
  wheelSwipe: 'normal',
  wheelDefault: 'handled'
})

// Change the action's gesture without reconfiguring the surface.
core.setInputGestureBindings(event, [
  { ...undo, keys: [GestureKey.LONG_PRESS], gesture: { contacts: 1 } }
])
core.setInputGestureBindings(event, []) // Disable gesture alternatives.
core.setInputGestureBindings(event) // Restore the initial bindings.
release() // On teardown, remove the event and all its bindings.
```

In an App that already owns the event, include defaults in its original array
or call `setInputGestureBindings` after registration. Duplicate event names
fail. The lower-level equivalent is `input.registry.setGestureBindings`.
Only the gesture alternatives change. The physical shortcut layer and other
input types remain installed. The App can save action IDs and reconstruct
trusted bindings on startup. Invalid rules are rejected before replacement.

Gestures reuse the watched element's Pointer Event listeners. A touch binding
temporarily sets inline `touch-action: none`. Use a dedicated editor surface.
Window, body and the document root are excluded. Mouse input follows the
native pointer path unless explicitly assigned a mouse gesture.
Default gesture rules accept touch and pen. The first contact must be primary.
A device or modifier filter applies at the press.

| Key | Default contacts | Default phase | Data |
| --- | --- | --- | --- |
| `TAP` | 1 | trigger | Press position at release |
| `DRAG` | 1 | update | Pointer delta in CSS pixels |
| `PAN` | 2 | update | Centroid delta in CSS pixels |
| `PINCH` | 2 | update | Incremental distance ratio |
| `ROTATE` | 2 | update | Signed clockwise radians per change |
| `SWIPE` | 1 (configurable) | trigger | Total delta and left, right, up or down |
| `SWIPE_LEFT`, `SWIPE_RIGHT`, `SWIPE_UP`, `SWIPE_DOWN` | 1 (configurable) | trigger | One direction, with the same displacement data |
| `LONG_PRESS` | 1 | trigger | One trigger while held |

Use one `GestureKey` in `keys`. Set `gesture.phase` to start, update or end
for continuous input. Read `raw.gesture` and `raw.pointer` in callbacks. For
example, `raw.gesture.scale` is relative to the previous sample, and
`raw.pointer.clientX` and `clientY` give the current center. Rules accept
one through five contacts. Pinch and rotation require two. Mouse and pen use
one. Use a directional key for a single direction. Use `SWIPE` to observe
all directions or narrow it with `gesture.direction`. Each stroke reports
both the general swipe and the direction. Register one of these alternatives
for a given action to avoid calling it twice. Pass `gesture.direction` only
with `SWIPE`. Larger `gesture.priority` runs
first across keys measured in the same phase. Ties use registration order.
Returning `false` skips that combination. An accepted `exclusive` rule skips
later matches for the same key. For example, an exclusive pan can still
run alongside a pinch.

For contacts, `raw.gesture.points` is a read-only snapshot in press order.
Each point has `pointerId`, `clientX`, `clientY`, `deltaX` and `deltaY` in
client CSS pixels. Updates give incremental movement. A swipe gives total
travel. Read `raw.gesture.durationMs` for elapsed time and `raw.source` for
the original input. Wheel and external motion report zero known contacts
and omit points.

Use `input.configureGestures({ threshold: 4, longPressMs: 600 })` to change
recognition for one instance. Omitted values use defaults of 3 CSS pixels,
500 ms hold, 48 CSS pixels swipe travel and 350 ms maximum swipe time.
A fast drag can match both a drag and a swipe on release. A long press
does not become a tap when its callback declines. Neither measurement
depends on which combinations ran.

A second finger before motion changes the contact group. During a drag,
the first finger continues to supply its own movement. The pair can also
supply pan, pinch, rotation or swipe. Lifting a participant ends the
continuous measurements for its group. Start a new swipe by lifting all
fingers first.

An unmapped key or a declined combination leaves a running Feature alone.
Accepted events reach the current listeners for the name. Feature System
applies session policy when another Feature runs. Losing pointer capture
or removing the last applicable continuous binding aborts its tracking
signal. Other groups keep their measurements. Changing wheel bindings,
distance, direction convention or the idle interval resets wheel travel.

To reuse existing left-button session rules, call
`withCanvasGestures(mappings, sessionName)` from `@asyra/preset` before
registration. It adds tap and drag without changing the original map.
Existing start, update and end callbacks still own App-specific translation.

## Map a wheel stream to a swipe

Register the operation once with `keys: [GestureKey.SWIPE_LEFT]`. In the
example above, two contacts or a horizontal scroll on the watched element
can produce that operation. The mapping supplies the callback and history
direction for either source. The Input System instance owns recognition.

- `swipeContacts` selects one through five contacts for an unfiltered
  swipe. The default is one. Use two to leave one contact for drawing.
- `wheelSwipe` defaults to `'off'`, so adding a directional shortcut to a
  camera does not silently take over continuous wheel pan or zoom.
  Choose `'normal'` to recognize scroll as swipe, or `'reverse'` to invert
  the scroll displacement on both axes before recognition.
- `wheelDefault` defaults to `'capture'`. Existing surfaces prevent the
  browser default even for an unmatched input or a callback veto. Embedded
  surfaces can choose `'handled'` to let unclaimed events scroll the page.
  An inner input owner and prior cancellation take precedence.
- Each call to `configureGestures` replaces the instance settings. Omitted
  options return to their defaults. An explicit `contacts` or `device`
  limits that rule to its source. A three-contact shortcut stays independent
  of the two-contact preference. For a wheel-only rule, specify
  `gesture: { device: 'wheel', direction: 'left' }` even when automatic
  wheel recognition is off.

Each binding receives at most one trigger per recognized wheel stroke.
A trackpad and a mouse can send the same stream. Omit `contacts` in this
rule. The resulting `raw.gesture` reports `device: 'wheel'` and `contacts: 0`
for unknown contact count. Positive scroll X moves content left and positive
scroll Y moves it up. The pointer deltas are total content movement in CSS
pixels. Reversing scroll leaves contact and external input unchanged.

- The dominant axis must exceed the other by a factor of 1.5. Only the
  exact configured modifiers qualify, so an unmodified rule ignores Ctrl
  wheel zoom. Line and page units stay on the continuous path.
- A matching stream claims scrolling from the first qualifying sample.
  Reversing before the threshold restarts travel. The next stroke must
  cover the full distance again. The cursor can stay in place.
- When `WheelEvent.momentum` is true, those samples never start or finish
  a swipe. The next direct sample starts fresh immediately, even if the
  previous stroke was too short. Contact input tracks actual pointers.
  A new contact swipe requires all previous pointers to lift.
- Wheel events do not report finger lift. Without a momentum transition,
  Input System estimates the boundary from gaps and renewed movement
  after deceleration. A pause within one motion or two overlapping motions
  can be ambiguous. Use
  `input.configureGestures({ wheelSwipe: 'normal', swipeDistance: 48, wheelIdleMs: 200 })`
  to tune the distance and maximum idle interval. A shorter pause alone
  does not restart travel. The distance and swipe time limit apply to
  contact and external motion.
  Only the distance applies to wheel motion.
- A matching swipe takes precedence over continuous `InputType.WHEEL`.
  If all gesture callbacks decline, the trigger sample and its tail fall
  through. Earlier reserved samples cannot be replayed. Unmatched input
  also falls through. Continuous mappings receive the original wheel deltas
  and modifiers. In `'handled'` mode the browser keeps its default behavior
  when neither path claims the sample.
- Wheel-only bindings preserve native touch handling. Browser or OS navigation
  can intercept a gesture before it reaches the watched element.

## Connect a motion source

An adapter can connect after the App starts. Send one completed displacement
in CSS pixels (positive right and down) and its duration in milliseconds.
For example, a controller can report the start and end of a stroke.

```ts
import input from '@asyra/input-system'

const disconnect = input.connectMotionSource((submit, signal) => {
  // Subscribe to the device here and stop listening when signal aborts.
  // A sample stroke moves 80 pixels to the left in 120 ms.
  submit({ deltaX: -80, deltaY: 0, durationMs: 120 })
})

// Disconnect this source on removal.
disconnect()
```

Use the instance that owns the bindings. The source needs no event names,
keys, direction labels or Feature references. The Input System uses the
same travel and duration thresholds and dominant-axis direction as a
contact swipe. It checks the current general and directional swipe bindings
in priority order. Admission, exclusivity, detail, disable and
restore still apply. The source has no modifiers, contacts or pointer
position. It reports `device: 'external'`, zero contacts, zero client
coordinates and the submitted deltas. A true return from `submit` means
a mapping admitted the motion. It does not promise Feature completion.

Each connection has its own abort signal. Disconnect, host removal, target
replacement, disposal and runtime reset invalidate its submit function.
No DOM host is required. A blocked pointer, a hidden document or invalid
measurements prevent an external swipe. Each submission describes a complete
stroke. Wheel and external strokes can arrive during a drag. They carry no
`pointer.signal`. Disconnecting a source stops future submissions.

## Deliver an external token

`input.dispatchInput({ type: 'controller.button', keys: ['north'] })` matches
an existing custom combination by exact type and ordered tokens. It works
without a browser. The mapping owns the event name, detail and admission.
A true result means at least one mapping accepted the input. Observe the
owning operation to verify completion. Blank tokens and reserved keyboard,
pointer, wheel and gesture types return false. This API does not record audio,
parse speech, invoke a tool or synthesize a keyboard event.

## Continuous keyboard controls

Use Core's `registerInputKeyCombinations` and retain its unregister callback for
scene disposal. For continuous controls, opt into `keyboardMode: 'held'` on a
keyboard combination. Its `keys` list observes alternatives, such as W and arrow
keys, rather than requiring every listed key at once.

The callback receives `RawInputEvent.keys` containing all held non-modifier keys,
live `modifiers`, and `keyboard` metadata (`phase`, `changedKey`, `target`,
`repeat`, `isComposing`). Phases are `down`, `up`, and `cancel`. Modifier changes
also notify while a tracked key is held. Pressing or releasing unrelated
keys does not repeat a tracked action. Releasing a key does not replay a
shorter chord. Held keys do not expire when native
repeat is absent. The ordinary `modifiers` chord filter is not used in this mode:
the callback must apply its modifier, editable-target and composition policy.
Return `false` to reject an event before semantic dispatch; rejected held
keydown leaves the native default intact.

Release is delivered in capture phase even if an editor stops bubbling, without
preventing editing. Blur, focus changes, composition start, hidden documents and
host detach cancel held state. Keep animation timing and business policy in the
consumer, and stop scheduled work when unregistering. Ordinary exact chords and
pointer mappings keep their existing matching behavior.

## Relationships

Reactive Events carries typed routes. Core visual startup attaches Input to the
engine surface. Feature System decides the accepted business response. Render
interaction capture may temporarily block pointer input. The app owns key maps
and native context-menu acceptance.

## Maintained use path

The [information-model guide](../../learn/information-models.md) explains how Input can be part of the current
Core artifact without an engine provider. For browser behavior, use the
generated Asyra Design app and its formal input/viewport tests.

## Replacement and disabled behavior

Apps may select another host/target or supply an environment adapter through
public mappings. Without attachment, no browser listeners exist. Omitting Input
from a future custom runtime must be proven by that runtime; current Core still
imports the existing graph.

## Support, migration, and deprecation

Node-safe import/construction is current. It proves environment safety only,
not Headless Core startup, no-Render dependencies, or multi-runtime isolation.
Migrate eager listener assumptions to explicit attachment and preserve reset
versus dispose semantics.

## Canonical sources and release inventory

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/input-system.md" target="_blank" rel="noopener noreferrer">Package contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/packages/input-system/package.json" target="_blank" rel="noopener noreferrer">Package manifest</a>
- [Runtime boundary roadmap](../../learn/runtime-boundaries-roadmap.md)

The root entrypoint, version, and dependencies are manifest-generated and
release-checked.

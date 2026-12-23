<!-- Generated from docs/public/start/custom-composition.md; edit the source and regenerate. External links may describe a newer revision. -->

# Compose only the infrastructure you need

Use a custom composition when your product needs Framework infrastructure but
does not want the complete official design-tool baseline. Start from Core,
define your app-owned information, and compose only the capabilities your
runtime actually uses.

This is the general Asyra path for whiteboards, BIM, simulations, and other
domain products. The Framework supplies owner boundaries and coordination; it
does not know the domain rules that make your product correct.

Use this guide as the App implementation baseline, including when Preset
supplies your initial composition. Asyra Design is the best-practice reference for composing these capabilities into
a complete App. This guide explains its reusable decisions; the
<a href="https://github.com/karote00/asyra/blob/main/docs/ai/apps/asyra-design/ARCHITECTURE.md#complete-app-architecture-walkthrough" target="_blank" rel="noopener noreferrer">Design walkthrough</a>
connects them to current source and tests. Follow the relevant actual paths when
working in the contributor checkout. Consumer projects can use this portable guide
and installed public APIs without importing Design's private implementation.

Best practice is guidance to adapt, not a fixed product template. Start with the
user's workflows and choose only the capabilities they need. For each one, explain
its problem, owner, handoff, tradeoff and proof. Design's socket protocol, drawing
tools and server topology are product choices; a small local-only App need not
adopt them. Starter offers an accessible starting point for the complete, flexible
Framework, not an exhaustive account of App architecture or quality.

For feasibility, existing-project adoption or optimization, start with the
[problem-to-capability guide](assess-an-existing-product.md#find-capabilities-from-a-product-problem)
to decide whether and where this composition is appropriate.

## Find an API by task

Search the first column with words from your task. Check the exact package
version and declaration in your app. In the [API index](../generated/api-index.json),
`default` is the default import and other names are named exports. Parentheses
mark an instance or return value. Check arguments in the installed types.
`calls` follows callable exports, instances and one factory result through
up to three property levels. `symbols` lists all exports, including the
`typeOnly` subset. A type-visible member alone does not establish support
for your workflow. Prefer the documented owner over its dependencies.

| Task and search terms                                  | Import from                      | Public path                                  | When to use it and what to release                                                                                                                                     |
| ------------------------------------------------------ | -------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enable after start, disable a tool, toggle interaction | `@asyra/core`                    | `getFeatureRegistry().setInteractionEnabled` | Define once before startup. Gate subsequent interaction on the owning registry. Release app listeners separately. Captured functions stay live.                        |
| Undo a drag, group edits, one history entry            | `@asyra/core`                    | `default.startHistoryGroup`                  | Start once, use `updateHistoryGroup` per write, then `endHistoryGroup` on completion or cancellation. Ending preserves completed writes.                               |
| Future hits only, new events, avoid replay             | `@asyra/core`                    | `subscribeToEventBatches`                    | Filter committed batches by event type. Unsubscribe on removal. A buffered direct subscription can repeat a previous hit.                                              |
| Keyboard shortcut, hotkey, key binding                 | `@asyra/input-system`            | `default.shortcuts.api.registerShortcuts`    | Attach input to the correct host. Keep the returned disposer. The internal tool binding hook has no public import.                                                     |
| Runtime cleanup, dispose commands, teardown            | `@asyra/core`                    | `default.registerRuntimeCleanup`             | Use a unique key during the active lifetime. Removing a registered cleanup early leaves disposal with you.                                                             |
| Custom profile, minimal input, choose defaults         | `@asyra/preset`                  | `applyPreset`                                | Inspect `PresetCatalog` before startup. The result distinguishes selected and applied defaults.                                                                        |
| Render overlay, skip a layer update, avoid redraw      | `@asyra/core`                    | `default.registerRenderLayer`                | Supply `shouldUpdate` on the registration when dependencies are known. Use `unregisterRenderLayer` on teardown.                                                          |
| Drag update, mapped mouse events                       | `@asyra/preset`                  | `InputSystemEvents`                          | Use the installed input event names. Host capture, touch identity and release remain app concerns.                                                                     |
| Save and reopen, browser storage                       | `@asyra/persistence`             | `new LocalStoragePersistence().load`         | Choose a storage key, save Core data, await teardown and reacquire the runtime. Handle unavailable storage.                                                            |
| Register actions, tool registry                        | `@asyra/ai-agent-runtime`        | `createAiActionRegistry`                     | Register the owner's schemas and execution. Dispose the registry with the app.                                                                                         |
| Search tools, synonyms, discover capabilities          | `@asyra/ai-agent-runtime`        | `readCapabilityMetadata`                     | Supply purpose and terms with `x-design-discovery`. Without a purpose the first description sentence controls the summary. Rebuild the corpus when definitions change. |
| Invoke an owner, validate arguments, cancel            | `@asyra/ai-agent-runtime/schema` | `invokeAiToolOwner`                          | Pass the owner contract, input, signal, execution and result inspection. Respect admission failure.                                                                    |
| Run a batch, ordered commands                          | `@asyra/preset/batch-actions`    | `batchActions`                               | Resolve actions first. Execution is ordered and a later failure can leave earlier effects.                                                                             |

### Use the receiving instance

The following functions use the shared runtime. For an isolated editor, use
its own matching Core, input, registry and event bindings. Wire commands to
existing Features. A direct import from an internal source file couples the
app to implementation details.

```ts
import core, { getFeatureRegistry, subscribeToEventBatches } from '@asyra/core'
import input from '@asyra/input-system'

export function mountCommands(name: string, onSave: () => void) {
  const registry = getFeatureRegistry()
  registry.setInteractionEnabled(name, true)
  const release = input.shortcuts.api.registerShortcuts({ 'Mod+KeyS': onSave })
  return () => {
    release()
    registry.setInteractionEnabled(name, false)
  }
}

export function beginDrag() {
  const group = core.startHistoryGroup()
  return {
    move: (write: () => void) => core.updateHistoryGroup(group, write),
    finish: () => core.endHistoryGroup(group)
  }
}

export function countNewHits(eventName: string, hit: () => void) {
  const subscription = subscribeToEventBatches((batch) => {
    for (const event of batch) {
      if (event.type === eventName) hit()
    }
  })
  return () => subscription.unsubscribe()
}
```

Pair `beginDrag` with exactly one `finish` on pointer release, lost capture,
cancel or teardown. Use the [Feature session guide](../build/feature-session.md)
when a session already owns the gesture. Do not start a competing group.

### Check what a Preset installs

```ts
import core from '@asyra/core'
import {
  applyPreset,
  PresetCatalog,
  PresetDefaults,
  PresetProfiles
} from '@asyra/preset'

const input = PresetCatalog.defaults.find(
  (entry) => entry.id === PresetDefaults.INPUT
)
if (input?.available && input.profiles.includes(PresetProfiles.CUSTOM)) {
  const result = applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [input.id]
  })
  console.log(input.provides, result.appliedDefaults)
}
```

The catalog additions require a version declaring `profiles` and `provides`.
Check installed declarations before using this example. With `CUSTOM` and
`INPUT`, Preset registers input events and properties. It leaves renderer
choice, scene and property channels, feature commands and host attachment to
the app. Omitting `defaults` selects all available entries before checking
their eligibility. Dependencies expand in catalog order even if you supply the
reverse order. For example, UI Context adds Selection. For [3D](../reference/packages/preset.md#support-migration-and-deprecation),
pass `defaults: []` or select only Input, Selection and UI Context. Omitting
the list includes incompatible entries. Official providers reject a
conflicting engine. App layer order remains a separate choice.

## Build one complete data path

Prefer the installed Framework capability before adding custom implementation.
Check its public API, Preset installation and extension points against the actual
outcome. Missing App wiring is different from a missing capability. When an
extension point suffices, supply the domain definition there. When Framework
cannot meet the requirement, implement the smallest missing responsibility at
its semantic owner and use the same data, event and lifetime contracts. Record
the concrete limitation and prove that normal path; custom code is permitted,
but it must not repeat mechanics already provided by Framework.

```text
Product intent -> Feature -> App API -> canonical owner transaction
                                      |-> Scene property resolution
                                          -> local computed values
                                             -> computed detail -> presentation
                                      |-> document SharedPublication
                                          -> App persistence / transport queue
                                          -> acknowledgement / recovery

Optional animation/presentation module -> local computed values
Raw metadata / hierarchy changes -> their own dependent projections
Load / accepted remote change -> validation / canonical apply -> the same paths
Undo / Redo -> owner replay -> ordinary projection and publication paths
```

Assign each boundary before writing UI:

| Concern               | Owner and implementation decision                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| Product action        | Registered Feature; reuse the same App API for UI and automation.                                             |
| Editable document     | Canonical Scene Tree and Props values; never a React document copy.                                           |
| Action grouping       | Existing transaction/session boundary; one completed action owns its intended Undo entry.                     |
| Changed document data | Factory publication exposed through Core; do not inspect private History or diff snapshots.                   |
| Storage and network   | One App document-session owner; ordered delivery, acknowledgement, retry and recovery.                        |
| UI and rendering      | Computed detail for presented values; raw metadata/hierarchy and authored-value controls retain their source. |
| Expensive computation | One producer with explicit semantic inputs, output lifetime and invalidation.                                 |
| Replacement           | App lifecycle coordinates public Core teardown and a fresh runtime; old work cannot write into the successor. |

Choose property registrations and observation boundaries together. Structured
object properties are supported; consumers can project individual UI values
without splitting the canonical object. First use the component/property
registration and projection contracts, then measure actual owner work and
publication evidence. A whole-object argument alone does not prove an
architecture defect. Value replacement and record collection patch APIs have
different semantics; do not assume automatic recursive JSON diffing. Change
schema granularity only for a demonstrated need, preserving persisted identities
through explicit migration where required.

For bulk actions, use the supported plural canonical operations where they fit,
such as `core.updateElementProperties(...)`. One transaction around thousands
of singular calls groups Undo but does not automatically share their validation,
reads or preparation. Consume owner-issued prepared artifacts through their
declared apply boundary instead of rebuilding them per element or consumer.
Keep all-or-nothing admission and real rollback; bulk performance cannot justify
applying an invalid prefix.

## Compose property owners before adding App fields

With the 2D Preset, start from the closest registered component definition.
Asyra Design composes existing property declarations. Whiteboard uses the
same geometry and adds its own text, binding and appearance fields. After
applying the Preset with basic shapes, a component with different paint
semantics can reuse just the existing geometry slots:

```ts
import { RECTANGLE_COMPONENT_DEFINITION } from '@asyra/preset'
import { PropertyTypes } from '@asyra/utils'

const geometry = RECTANGLE_COMPONENT_DEFINITION.properties.filter(
  ({ type }) =>
    type === PropertyTypes.POSITION || type === PropertyTypes.DIMENSION
)

core.defineComponent({
  type: 'app:card',
  idPrefix: 'card',
  namePrefix: 'Card',
  properties: [...geometry, { name: 'review', type: 'app:review-state' }]
})
```

Register the [review property](../build/custom-schema.md) first. Reuse the
whole property list when all of it applies. Keep the declared aliases. A
flat edit such as `{ x: 30, width: 180 }` in an element update reaches
`position` and `dimension` through those relations. Core and Scene resolve
the bindings and Props Manager validates the owning components. Do not
persist these fields in the review component, maintain a second lookup
table, split live writes by property ID or subscribe to Props to copy
values into computed data. Custom render strategies and domain validation
remain App responsibilities. Test the saved slots, computed detail, Undo,
Redo and restore from a checkpoint whenever the declarations change.

## Keep authored data separate from computed presentation

Canonical Props are the values authored by editor tools. Local computed data is
the effective state presented now. Scene Tree normally resolves property values
and relations into computed values. Animation or another optional presentation
module can change computed data alone, leaving the authored base intact. The
base may still change through ordinary editor commands; it is not a frozen copy
of the initially loaded file.

This is why computed changes are a required observation boundary for presented
element values. A Props-only observer misses an animation frame with no source
edit. Reconstructing element values from raw property changes repeats Scene's
relation/effective-value work and creates a second ordering dependency. Keep
that resolution in Framework and consume its computed field/record detail.
Computed detail is still incremental; consuming it does not require a full
element read, full-scene snapshot or unconditional geometry rebuild.

Render and presentation-dependent geometry, bounds, picking and selection
feedback must agree on the current computed state. Otherwise an object can move
on screen while its hit target or selection box stays at the authored location.
Raw names, hierarchy and non-computed state keep their own observation route.
An Inspector that edits authored values may intentionally display the base;
declare that meaning rather than silently mixing it with evaluated values.

Use the selected Preset's computed projection bindings and the installed Core
public APIs. Current source exposes `updateLocalComputedData(...)`,
`patchLocalComputedData(...)` and
`projectLocalComputedDataFromPropertyIds(...)`; check installed exports before
using them. Computed writes stay local and produce no canonical property write,
document history entry or shared document publication. Persist authored data,
not the transient presented frame.
Ordinary authored edits already carry field changes through Scene's applied
projection. Do not call the property-ID restoration API after an edit or rebuild
an element snapshot in an observer. A retained presentation owner assigns only
the reported fields; it does not need a new full record on every movement.
Authoring animation tracks or module settings may use their own canonical
owners and normal history; evaluating a frame is a separate local operation.

When a module is removed, retire its updates and restore affected computed
fields from the current canonical base through the supported projection owner.
Do not copy the last frame into Props or restore an obsolete startup value.
Multiple modules require an explicit ordering and retirement policy at their
composition owner. These are integration requirements, not a claim that a
complete animation scheduler or generic modifier stack is already available.
The same boundary applies to 2D and 3D. A plain editor needs no animation UI or
timer, but its presentation consumers must preserve this extension boundary.

### Drag from a stable base

Read the effective authored position once per gesture with
`core.readElementPropertyTargets` using `propertyName: PropertyTypes.POSITION`
and `path: []`. Capture the presented axes separately from computed data
or an up-to-date applied projection. They may differ during animation.
Convert the total pointer displacement since press to parent space. For
each changed axis, send the resulting absolute coordinate through
`updateLocalComputedData`. A repeated sample should do no work. Returning
an axis to its starting point restores its initial presentation. On
release commit authored values through `updateElementProperties` inside
the Feature transaction. Preserve unrelated axes. On interruption follow
the [session policy](../build/feature-session.md#choose-the-cancellation-policy).
By default, finalize the current sample. If an approved discard policy
requests rollback, restore the displaced presentation and account for
intervening canonical edits.

For example, an authored X of 100 with a presented X of 160 moves to
110 for a displacement of 10. Replaying the sample still gives 110.
With no intervening edits, the default interruption commits the authored
target of 110. Discarding the preview instead restores the presentation to
160 and leaves the authored 100 intact. Animation
evaluation can likewise use the base plus an offset at a given time,
independent of the previously rendered frame.

## Let transactions define completed actions

Finite changes use the existing transaction-safe App API. Long interactions use
the Feature session's outer transaction and settle at their declared completion
or cancellation boundary. Do not add a second per-control save timer, UI History
stack, or gesture classifier in the persistence layer.

For ordinary transaction-end delivery, consume each completed non-empty document
publication as it arrives. Undo and Redo already use the ordinary publication
path. A transaction status notification alone is not changed document data:
rollback, selection-only changes and other non-document work must not trigger
unconditional document capture.

One Undo entry is not a universal promise of exactly one network message.
Explicit immediate/progressive shared delivery can expose intermediate slices
and rollback compensation; preserve the declared publication order and atomic
boundaries. Choose that policy at its canonical owner, not by guessing in UI.
See [Feature sessions](../build/feature-session.md) and
[transactions and durability](../learn/transactions-and-durability.md).

## Use owner changes directly during editing

The App expresses intent through the public Core APIs. Framework owners generate
and deliver the corresponding detail changes. Do not add an App data-processing
stage that copies elements, freezes payloads, builds before/after snapshots, or
reads the document again to rediscover a reported change. A move submits position;
it does not serialize a property owner and load a replacement record.

Transactions retain the changes already produced by the owner. Undo reverses
a recorded edit. Rollback reverses provisional, rollbackable writes. A session
that commits on interruption can still produce an undoable edit.
Computed projection consumes the affected
fields, and presentation consumers use computed detail. Authored and computed
state have different write authorities; that separation does not require model
copies. Consumers observe handed-off values without mutating them. Read-only
means ownership, not a requirement to freeze objects.

Count actual work along this route in a regression before claiming optimization:
only affected fields, no repeated owner serialization or payload copying, no
unchanged geometry preparation, and correct Undo/cancel. File export, chosen
storage encoding and external transport encoding are explicit boundaries; do not
repeat their work during each pointer update.

## Persist publications, not repeated full snapshots

The public observation entry is `core.subscribeToSharedPublication(...)`.
Compose its subscription once per document lifetime and retain its cleanup.
The App adapter selects document channels while preserving publication identity,
order and atomicity. Selection, Awareness, local computed data and renderer
state do not become saved document data merely because they are observable.

For incremental automatic persistence or synchronization:

1. Accept the owner-issued document publication into the session's ordered queue.
2. Start the configured local-write or transport work without adding a debounce
   to reinterpret a completed action. If earlier work is pending, preserve order.
3. Track the acknowledgement for that exact publication. Later edits remain
   independent and must not be acknowledged by an earlier write.
4. Preserve pending evidence on failure or disconnection according to the App's
   recovery contract. Do not silently replace distinct publications with only
   the latest document or drop an unacknowledged operation.
5. Restore through the canonical load/remote-apply boundary. Received changes
   must not become new local intent, duplicate local Undo, or an outbound echo.

Asyra Design demonstrates this with a document-channel adapter, durable local
outbox, serial send and source acceptance. Its backend subsequently batches
durable materialization; this does not delay the browser's canonical commit.
Generic Collaboration alone does not retain disconnected edits for you.

Runtime commit, locally recoverable evidence, transport acceptance and backend
durability are different acknowledgements. Local transaction guarantees do not
provide distributed database isolation. The UI can edit and Undo immediately
after runtime settlement without waiting for storage, but must not claim durable
storage before its actual acknowledgement.

Core's explicit `save()` serialization is useful for portable export,
checkpoints and deliberate recovery capture. It is not an automatic incremental
save subscription. Do not put full-document serialization, geometry encoding,
or cancellation of an active Feature on every background save notification.

If your product deliberately uses complete snapshots as its storage format,
document and measure that policy; it is not equivalent to incremental delivery.
Large retained assets and analysis results also need an App resource owner:
persist required bytes before acknowledging references, retain resources needed
by Undo and recovery, and avoid resending unchanged bytes with each field edit.
Project-list metadata needs its own explicit owner; decide whether it is part
of the undoable document rather than assuming every persisted field is.

See [collaboration](../build/collaboration.md) and
[persistence and migration](../build/persistence-migration.md) for provider and
load responsibilities. These are App composition boundaries, not APIs for
embedding a particular backend in Core.

## Scope updates before they reach React

Core exposes `registerUIProperty`, `getUIProperty`, `onUIPropertyChange` and
`getUIPropertySubject` for registered derived UI values. Registration supports
compute/aggregation, triggers and source observables. The canonical change
subscription that drives recomputation belongs to Preset or App composition;
registration alone does not install that subscription. A CUSTOM composition
with no selected defaults must not assume Design's projection wiring exists.

Use `registerDataChannelObserver` for owned change/batch subscriptions and the
Core property-to-computed projection helpers before consuming relevant
`getElementComputedData` values. Publish useful UI values through the registered
UI-property owner. Standard aggregation is selection-oriented; explicitly wire
the App's selection semantics and initial-load/removal behavior. Do not replace
this with a second editable model or duplicate signal registry. See the
<a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/ui-context.md" target="_blank" rel="noopener noreferrer">UI Context contract</a>.

Subscribe at the field/entity/projection that consumes a value through the
approved owner observation facade. Keep unrelated projections stable at that
boundary. A whole-document notification followed by filtering child props still
performs upstream reads, clones and scans. Splitting components or wrapping them
in `React.memo` does not repair that work boundary.

For example, changing an experiment label should not rebuild every body's
geometry, read every retained result, or reparse an unchanged import. Camera
movement should update the viewport without querying the canonical workcell.
Changing a pose still must update every projection that depends on that pose.
Use a transient input buffer for incomplete text; it is not another editable
document. Retained callbacks must use current canonical inputs and preserve a
newer edit in another field.

Asyra Design's field-specific providers demonstrate the subscription concept.
Reuse the concept through your runtime's approved facades; do not copy a
module-global signal map or dependency singleton without proving its ownership
and teardown under your document lifecycle.

## Understand the two change routes

The complete flow has both local presentation and durable delivery. In Design,
canonical Props changes feed owning elements and local computed projections.
Preset's applied scene/computed event subscribers preserve IDs, owners, changed
fields and record patches into Render stores. UI subscribers use their own
relevant fields. Committed document publications feed persistence/transport.
These routes share authoritative state; they are not interchangeable events.
Computed-only module updates enter the local presentation route without a
canonical change or durable publication. For presented element fields, observing
small Props payloads is not a substitute for observing computed detail.

Render observes presentation state, applies meaningful deltas to retained objects,
marks the affected work dirty and owns frame scheduling. It does not need to know
whether a click, AI command, Undo or load produced that state. A state-observer
adapter can request a frame; an App action should not manually call a sequence of
geometry, tree, overlay and drawing refreshes. Preserve detail for deciding work,
even if the scheduler itself only needs to know that pending work exists.

For viewport changes, Design writes actual zoom/position state and Preset observes
it. For selection/hover, interaction owners change transient state and feedback
reads it. Do not add an artificial frame/revision property just to force rendering.
A real revision used for durability or a semantic source version is different.
Where the chosen custom profile lacks a binding, identify the missing capability
at the owning package before implementing it; do not invent an installed API or
copy a workaround from another App merely because it renders.

Distinguish dimensions of change before choosing an update boundary:

| Change | Work that normally follows | Work that needs a separate reason |
| --- | --- | --- |
| Name or Inspector field | Affected UI/property projection | Rebuilding all geometry or all rows. |
| Pose/viewport | Retained transform/camera and dependent bounds/feedback | Recreating local topology or saving camera-only changes. |
| Shape/tolerance | Affected admitted geometry and its downstream consumers | Rebuilding unrelated members. |
| Selection/hover | Owning channel/runtime state and derived feedback | Document persistence or mirrored editable selection. |
| Membership/order | Relevant hierarchy/index/visible-row projection | Replacing unrelated retained resources. |
| Load/replacement | Full admitted state projection at a lifetime boundary | Treating the load as new user intent. |

This table guides dependency analysis; the domain can have additional real
relationships. Verify those relationships rather than applying a mechanical list
of concrete types. Rendering and storage have separate completion boundaries.
The existing Core frame-completion observation can support consumers that need
rendered-state evidence; it is not a product-action dispatcher or a second loop.

## Carry change detail through the complete editor path

For an interactive editor, trace a representative edit through the actual callers:
registered input -> Feature/session -> common API -> canonical write -> changed IDs and fields -> derived
projection -> retained render objects -> engine update -> scheduled frame. Trace
hover, selection and camera changes separately: they are transient routes, not
reasons to republish or serialize the document. The same ownership principle
applies to 2D and 3D; different geometry does not justify discarding change detail.

Define input combinations, Feature/session handlers, schemas and projections;
the Framework binds their registered relationships. UI user intent and Feature
runtime access use common APIs as the shared entry to public owners. Those APIs
express domain admission and supported operations, not another queue, editable
store, event dispatcher or copy of Framework lifecycle management. Session
handlers use Framework-supplied state rather than a second UI or closure gesture.

Inspector UI sends selected IDs, a field identity and the entered value to a
common API. That API resolves only the required authored owners, interprets the
field intent and submits its changed values. Do not build and compare complete
next-element records in the UI, repeat source resolution in command wrappers,
or use computed presentation as the source of untouched authored components.
Verify work through the actual public API; a mocked reference-returning read
cannot establish that its real implementation avoids snapshots or cloning.
Repair a demonstrated limitation at its authorized owner rather than adding an
App-owned source cache.

Use InputSystem for supported mouse and keyboard behavior so its input admission,
scope and lifecycle protections stay in the path. A native adapter is appropriate
only after establishing a concrete missing operation or metadata contract. Keep
it limited to that gap, forward into the same common API and Framework route,
and verify precision, modifiers, cancellation and input order. A different tool,
3D geometry or preferred shortcut is not itself a reason to bypass InputSystem.

Before implementing the slice, identify where each route narrows its work and
which dependency changes invalidate retained results. A keyed observer followed
by full-array reconstruction or full-scene submission loses that boundary.
Likewise, a projection/picking helper that resynchronizes the whole scene for each
point repeats work even when its caller looks small. Use the installed public
incremental contract where available. If it is missing, identify the owning
Framework limitation; do not compensate with engine-private App mutations.

When using Design as the best-practice reference, inspect the matching
input controller, Feature, projection subscription, render owner and formal test.
State which concept transfers and which product semantics differ. Reading its
component layout or copying its folders does not establish equivalent behavior.
Consumer projects use these public contracts and installed API declarations;
they do not need access to the contributor checkout.

Keep large scene lists bounded to visible rows, with stable entity identity,
selection, range anchors, keyboard focus and scrolling preserved when rows unmount.
Retain interaction feedback in registered render layers. Choose single-member,
aggregate multi-selection and hover feedback deliberately; avoid creating one
expensive overlay per selected item when the product needs a group bounds box.
Use the shared selection channel rather than a separate tree selection store.
Re-evaluate feedback after camera, resize, geometry, removal and replay changes.
A queued camera update must be applied before a query or feedback frame claims
coordinates for that camera. Define the scheduler handoff instead of adding sleeps.

For a desktop editor, specify and test the supported interaction set before calling
it usable: pan/orbit/zoom/fit; hover and selection feedback in both tree and canvas;
plain selection, repeated modifier toggles, range selection, empty-space and area
selection; focus and native text editing; cancellation/pointer loss; and the
history and persistence effects of edits. Product-specific choices are legitimate,
but omissions must be explicit. Use the target's design system and icon/action
conventions, and inspect narrow, wide and resized layouts with actual content.

Validate cold setup separately from steady operations at representative document
sizes, including the user's requested scale when feasible. Count changed-record
admission, geometry preparation, scene synchronization, mounted rows, overlay work,
GPU uploads/draw calls and serialized/written bytes as applicable. One changed
member must not rebuild unrelated members; camera/selection must not save the
document. Pair these counts with correctness, invalidation, Undo/Redo and teardown.
Record browser/GPU, viewport, DPR, scene complexity and frame-time distributions;
FPS alone is not evidence of reusable computation. Do not generalize a small test
or software-rendered frame rate into a large-document performance claim. Check
storage capacity, failed writes and reopen at the same supported scale.

## Measure a multi-selection drag

Use this check when a product supports dragging many objects. Start with a real
document and the visible editor, including its panels and selection feedback.
Record the build mode, browser, hardware, viewport, pixel ratio, selected IDs
and kinds, input path and number of samples. Reuse those conditions for both
runs. Profile separately from timing. At 60 Hz the whole frame has about
16.7 ms, including JavaScript, UI updates, drawing and presentation.

1. **Press.** Prefer Input System button combinations. Bind independent
   exclusive Features to the drag session. A nonmatching start returns null.
   Set `dragThreshold` in CSS pixels when the installed version supports it.
   Crossing it once admits later reversals regardless of viewport zoom.
   Resolve unlocked targets and the input coordinate space once per
   gesture. Request metadata for flags and named computed fields for geometry.
   A call that returns four numbers can still read every vector point. Count
   underlying reads and measure time to first visible movement.
2. **Move.** Drive the existing Feature session through the input surface.
   Keep all changed identities and fields in order. For a local preview,
   present computed values to both Render and the inspector while held.
   Count submissions at both Render and the concrete engine. For N objects
   moving on both axes, one supported batch can carry N position rows and
   2N field changes. Each object still receives its own position. Use the
   registered strategy and leave engine calls to Render. A default UI Context
   aggregate can stop comparing a field at the first mismatch without
   dropping any updates. Preserve single-axis updates, repeated keys,
   mixed edits and reversals. Do not store a second copy of the selection or
   infer an operation from the active tool inside Render. Subscribe to any
   collaboration delivery transitions once for the session. Keep a selected
   group as one derived UI Context input when its children supply bounds.
3. **Draw feedback.** Inspect each overlay separately. For one enclosing box,
   project current visible bounds once and reuse their union for invalidation
   and drawing. A changed interior path with an unchanged union can still
   require drawing its own geometry. Count path reads separately for the
   overlay. An actual single-path outline or independent hover needs its path.
   Include nested transforms, hidden or suppressed presentations, zoom and
   transitions between single and multiple selection in the checks. Include
   native pointer movement and its compatibility mouse event. A mouse-only
   benchmark can miss a second full-scene hit test. When the product ignores
   hover during a drag, supported 2D installations can set
   `pointerMoveDuringDrag: false` and verify picking resumes on release.
4. **Release or interrupt.** Default every Feature to `COMMIT_CURRENT`.
   Ask for explicit approval before using `ROLLBACK` for user interruption.
   For a local preview verify zero authored writes while held. A normal release
   includes the final point without replaying the preview. An interruption
   finalizes the last valid result. Test one Undo, Redo, a neutral drag and
   restoration after rejected writes separately.
   A collaborating peer can require earlier ordered delivery.

Report input samples, changed objects, render completions, frame intervals
and actual presentation separately. An input loop or a render callback alone
cannot prove displayed FPS. Compare the final document and visible feedback
against the same gesture before accepting a faster path. A diagnostic with
panels disabled can isolate a cost. Restore the full UI for acceptance.

## Reuse admitted results at their real lifetime

Take one action and vary one input at a time. Which output must change,
which previous result remains valid and which work can the caller omit
entirely? Trace the installed public call through the defaults actually
applied, the registered callbacks and their consumers. Check the tests for
that path. If it already produces the required result, consume it. If a
callback is missing, check the extension point before adding another
producer. For a genuine gap, show the smallest supported call and the
required effect it cannot provide.

For example, a drag rectangle anchored in workspace coordinates must move
on pan and clear when the drag ends. An unrelated edit can leave both
endpoints intact.
The [Render layer example](../reference/packages/render.md#state-driven-custom-layers)
shows how to tell whether the layer skipped projection or just avoided
drawing the same result twice.

Separate invariant preparation from changing-input queries. An unchanged mesh
does not need new topology preparation for every camera or joint update. An
import parser should produce one bounded source artifact; unit/mapping
conversion produces another validated artifact that both preview and acceptance
consume. Changing any semantic dependency invalidates the affected artifact.

Own retained work at the lifetime where reuse actually happens. A cache created
inside each request repeats preparation. Sharing a helper does not share its
output. Do not repeatedly serialize a whole document to compute a cache key.
Before adding a cache, measure the owner work, identify all validity dimensions,
bound retained memory and implement disposal.

Keep real trust boundaries: imports, Worker messages and remote inputs still
require receiving-owner validation. Detached asynchronous analysis must not
hold a canonical transaction open. A completed accepted result can enter a
separate Feature transaction through an admitted receipt; progress and stale
results cannot mutate the document. Historical results retain their original
meaning even when the current method or model changes.

## Prove the integration, not just each helper

Use permanent tests along the normal caller path:

- A completed action creates the intended Undo boundary and document delivery;
  no-op, invalid and rolled-back transaction-end work creates no saved change.
- Undo/Redo follow the same persistence route; received changes do not echo.
- Two changes during a pending write preserve order and independent
  acknowledgement; failure, retry and restart preserve required evidence.
- Repeating an unchanged read/import performs no unnecessary capture, parsing,
  conversion or preparation; acceptance consumes the exact admitted result.
- An unrelated edit performs zero work in unaffected geometry/result owners;
  a real dependency edit and Undo/Redo invalidate the correct projections.
- Cancellation, teardown and document replacement settle owned work and reject
  late results. Failed startup never reports ready or opens a successor early.

Count meaningful reads, builds, bytes, conversions and writes together with
output equivalence. Helper-only mocks, render counts and green screenshots
cannot establish these integration properties. Follow with representative
browser, resource and visual tests for the product flow you actually changed.

For an AI coding agent, provide this guide and require it to name the canonical
write owner, publication consumer, projection subscriptions, artifact lifetime,
failure owner and permanent integration tests before implementing a slice.
Missing integration is not closed merely because a Feature has Undo support.

## Bind everything to the document lifetime

Register composition before startup and expose editing only after Core is
ready. Keep the runtime's Core instance in its owning closure. A callback that
reads a changing module export after replacement can accidentally target a
different document.

Ordinary load is validated canonical state application, not full runtime
replacement. For complete replacement, the App checks the target, closes old
admission, settles pending persistence according to its recovery policy, and
awaits real owned work and public teardown. `core.preflightLoad(...)` can check
a target without mutating the current document; it does not waive validation
when the successor loads it. Call `resetRuntime()` outside old Feature work,
await its fresh unstarted Core, then register and start the successor. Cleanup
failure must prevent false success or concurrent default runtimes.

Retain owned integration cleanup through `registerRuntimeCleanup(...)` where
appropriate. Dispose subscriptions, timers, Workers, prepared receipts and
renderer resources at their actual owning boundary. Aborting a signal or winning
a timeout race is not proof that work has stopped. Test that late completion
cannot publish a preview, mutate state or acknowledge persistence in a successor.
See the [Core lifecycle reference](../reference/packages/core.md).

## Current composition boundary

The current public `@asyra/core` facade coordinates browser/Core startup and
imports the present Framework graph. It can complete its existing no-canvas
compatibility branch when the default renderer lacks a provider, but that is
not a public Headless Core lifecycle or a no-Render dependency guarantee.

For non-visible and machine-facing products, read the
[runtime roadmap](../learn/runtime-boundaries-roadmap.md) before choosing an
architecture. Do not invent `createHeadlessCore()` or a Core Kernel package.

## Where this runs

Custom composition belongs to the browser application's bootstrap module. It
constructs the intended owner graph, registers app capabilities while
composition is open, and hands the resulting Core instance to the app startup.

## Implementation

This is the minimal current public composition shape without Preset. Add only
the optional provider boundaries your product uses:

```ts
import { Core } from '@asyra/core'
import { Factory } from '@asyra/factory'
import { InputSystem } from '@asyra/input-system'
import { PropsManager } from '@asyra/props-manager'
import { Render } from '@asyra/render'
import { SceneTree } from '@asyra/scene-tree'
import { SelectionManager } from '@asyra/selection'
import systemContext from '@asyra/system-context'

const factory = new Factory()
const props = new PropsManager()
const render = new Render()
const sceneTree = new SceneTree(props)
const selection = new SelectionManager()
const inputSystem = new InputSystem()

export const core = new Core({
  factory,
  inputSystem,
  props,
  render,
  sceneTree,
  selection,
  systemContext
})
```

Keep shared owners shared: `SceneTree` receives the same Props Manager instance
that Core receives. Collaboration and AI do not appear unless the app
explicitly composes their adapters.

This example shares the imported System Context; constructing some classes
does not prove complete instance isolation. The default Core singleton is also
a supported starting point. Do not rebuild every package graph just to follow
this guide; prove dependency and subscription wiring for any custom instances
you actually need.

## Flow

1. Construct one instance for each current Framework owner.
2. Pass those owners to Core through public package entrypoints.
3. Register app schemas, Features, projections, and optional providers.
4. Attach the browser host required by the chosen input and visual path.
5. Call `core.start(...)` once, then wait for readiness before product work.
6. Dispose the composition from the app lifecycle that created it.

## Expected result

The app receives one Core facade coordinating its selected owners. Uncomposed
Collaboration and AI systems perform no work. A render-engine provider exists
only when the app selected one. Duplicate registration, invalid composition,
startup failure, and post-start mutation remain explicit errors rather than
silent fallback behavior.

## Choose capabilities explicitly

- Use `@asyra/props-manager` and Core registration for app-owned property
  definitions and validation.
- Use `@asyra/scene-tree` for canonical hierarchy, not for app-specific group
  semantics.
- Use `@asyra/feature-system` and `@asyra/factory` for intent sessions and one
  transaction per intended action.
- Use `@asyra/render` plus an `@asyra/render-engine` provider when information
  needs a visual projection.
- Add `@asyra/persistence`, `@asyra/collaboration`, or
  `@asyra/ai-agent-runtime` only when the app owns their adapters and policy.
- Use `@asyra/preset` selectively when an official default helps; custom and
  Preset capabilities can coexist through their declared registration rules.

Core is the public composition facade. Do not reach into dependency containers
or package-private source, and do not make one package call another package's
owner through a relative import. Use public facades and typed communication.

## Customize transaction replay and inversion

When an app introduces a canonical event shape that Factory cannot invert or
replay through a built-in contract, register that lower-level behavior on the
composition-owned `Factory` before product work begins. Use
`Factory.registerTransactionInverter(...)` for the inverse evidence and
`Factory.registerTransactionReplayHandler(...)` for the semantic replay route.
Every inverter output must itself have a built-in or registered inverse, and a
custom inverter must never return an empty result.

This is a Customize concern because it changes how the Framework restores a
canonical event. Ordinary product intent still belongs in an Extend guide and
should use the existing transaction-safe Feature path. Do not create a second
history system, an AI-only transaction engine, or a collaboration-specific
replay path. See the
[transaction-safe Feature guide](../build/feature-session.md) for the normal
app-owned session flow and the [Factory reference](../reference/packages/factory.md)
for the exact public contract.

## Validate the boundary

Prove the exact composition you claim:

- import only public package entrypoints;
- confirm optional packages perform no work when absent;
- verify duplicate and post-start registration fail explicitly;
- verify canonical write, rollback, undo/redo, and load paths;
- test the selected host environment; and
- use clean-consumer artifacts before describing the composition as supported.

## Canonical sources

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/ARCHITECTURE.md" target="_blank" rel="noopener noreferrer">Framework architecture</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/core.md" target="_blank" rel="noopener noreferrer">Core package contract</a>
- [Core package guide](../reference/packages/core.md)
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/rules/app-optimization-and-maintainability.md" target="_blank" rel="noopener noreferrer">App optimization and maintainability</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/rules/computation-ownership-and-reuse.md" target="_blank" rel="noopener noreferrer">Computation ownership and reuse</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/apps/asyra-design/specs/socket-authoritative-document-session.md" target="_blank" rel="noopener noreferrer">Design document-session contract</a>

## Next

- [Learn information models](../learn/information-models.md)
- [Build a custom schema](../build/custom-schema.md)

## Use Design's best practice and adapt the starting point

Design combines Framework architecture with App implementation into a complete
product. It is the reference for explaining why contexts, initialization,
Features, common APIs, controllers, projections, UI and render layers exist and
how they cooperate. Adopt the relevant responsibilities, not an identical folder
tree or all of Design's capabilities.

Starter is an accessible starting point for users who want the complete,
maximally flexible Framework. Its distributed architecture guide explains its Item
example, but does not certify every concern needed by a production App. In
particular, its current artificial render-frame counter is a known alignment gap,
not a recommended state-driven pattern. Sim, FieldScope and BIM also remain
subjects of comparison with Design rather than alternative best-practice sources.

This includes UI observation and lifecycle, not only API calls. Register fixed
UI properties before Core starts; read them through `getUIProperty` and
`onUIPropertyChange` with a lifetime-owned React external-store adapter. Dynamic
entity rows use keyed projection subscriptions because Core's definition graph
closes at startup. Subscribe at the actual consuming component; keep unchanged
rows stable and test reads/notifications as well as renders.

Factory owns Undo/Redo stacks. Call one operation per user action; never derive
history from translated messages or maintain a UI redo counter. Controllers own
structured feedback and pending state; the document owner keeps canonical data.
Starter's scoped tests cover localization-independent state, per-Item updates,
lifetime cleanup, saved-data admission and field extension. Those tests do not
prove complete Design-equivalent architecture or large-document performance.

Editors retain rejected drafts. Starter registers the active editor's synchronous
commit participant with the controller; Save, navigation and other product
actions proceed only when draft admission succeeds. Enter commits; blur alone
preserves input; Cancel/Escape deliberately discards it. Do not infer success from
translated messages or DOM event order. Clear an accepted draft immediately and
render canonical projections, including after same-tick Undo. Pending async
operations block new actions and disable editing; dispose registrations with the
editor and App. See Starter's architecture guide and permanent draft-action tests
for validation failure, persistence failure, cancellation and async ordering.

## Select architecture proofs from the product need

Choose only the concerns the requested product uses. An embedded SDK with no
custom projection does not need a second UI Context, channel registry, or cache.
Different shortcuts, gestures and layouts can share the same ownership and work
boundaries. Design demonstrates successful compositions, not a compulsory UX.

### Channel, UI property, or local draft?

A shared data channel is a named delivery contract managed by Factory, not a
shared React store or a second canonical document. Scene Tree, Props and Selection
retain their own authority. Preset installs selected default channels and their
observers; inspect the chosen profile before registering anything yourself.
Use a custom channel only for an actual delivery requirement with an explicit
producer, payload, timing and retirement owner. Two controls displaying the same
value is not by itself a reason to create a channel.

Use UI Context when the App needs a registered derived/display value, including
selection aggregation, mixed/empty semantics or a value consumed by several UI
surfaces. Its definition and the subscriptions that drive recomputation are
separate responsibilities. Use the supported Core observation facade to consume
it. Define parameter-specific computations and consume one value per control.
Toolbars read a registered System Context property through its UI Context source.
When adopting this route, remove the replaced App aggregation, selection mirror,
recompute scheduling and full-record reads; wrapping those controllers in a UI
property does not transfer ownership. Verify displayed values while the pointer
is still held, then verify release, cancel and Undo separately. A local incomplete
text draft belongs in its control. A single consumer may
read a supported canonical observation directly; adding an unused projection
layer is not an optimization.

Do not equate channel delivery with every live state update. Transaction-end,
immediate publication and applied projection have different timing. Trace the
normal edit, continuous edit and replay routes of the installed version before
choosing the observation path. Registering a custom channel does not connect
canonical changes to it automatically. Verify producer and observer payloads,
ordering and timing, and prove the observer retires without unregistering a
channel owned by another installer.

### Updating a value is not replacing a definition

A changed value uses the owning value-update API. Recomputing an aggregate or
changing a selection must not repeatedly unregister its UI property. Definition
replacement concerns a changed source/compute/registration contract. Check the
specific capability's public relation and unregister semantics first; remove
required relations, retire owned subscriptions, unregister, then define and bind
new consumers only where composition permits it. Do not use duplicate registration
as an overwrite operation, mutate registries privately, or use force-removal to
hide a dependency error.

Core registration composition closes at startup. An App must not promise arbitrary
live unregister/redefine through Core after that boundary. If changing ordinary
runtime data satisfies the request, retain the definition. Otherwise use the
supported replacement lifecycle or report the unsupported boundary. A source
change does not grant permission to modify Framework.

An old subject reference does not automatically become the new definition's
subject. Prove that old-source emissions no longer reach consumers and that a
new consumer gets the new initial value exactly as its adapter promises. Cleanup
must not dispose caller-owned sources. Duplicate keys, blocked removal and partial
setup failure also need tests when the App owns registration composition.

### Narrow UI inputs before doing UI work

Separate topology/order, row display fields and selection/hover dependencies.
A field control consumes its displayed value and command, not an entire mutable
member merely because it is convenient. Where a public owner exposes a map,
select the entity/field and retain unrelated identities. This can bound consumer
notifications, but it does not prove that the map producer avoided a full scan.
Measure the upstream read/clone/compute path separately.

This portable adapter illustrates Design's selected-value observation principle.
It is App example code, not an Asyra export or a replacement UI registry. Pass
an existing Core UI-property subject, for example the value returned by
`core.getUIPropertySubject(key)`, after verifying registration. It emits the
initial selected value once, then only changed selections. Return its cleanup
from the owning view/controller. Rebind after supported definition replacement.
Selectors must be cheap and pure; object selections require retained owner-selected
identity. Missing required registration should fail explicitly, not become a
silent no-op subscription.

<!-- executable: narrow-ui-observation -->
```js
export function observeSelectedValue(subject, select, notify) {
  let active = true
  let initialized = false
  let previous
  const accept = (value) => {
    if (!active) return
    const next = select(value)
    if (initialized && Object.is(previous, next)) return
    previous = next
    initialized = true
    notify(next)
  }
  const subscription = subject.subscribe(accept)
  accept(subject.getValue())
  return () => {
    if (!active) return
    active = false
    subscription.unsubscribe()
  }
}
```

For React, adapt the selected value through the existing lifecycle-owned
`useSyncExternalStore` integration, rather than copying a process-global signal
map. Do not add React memoization to hide an expensive producer. The adapter
above is not proof of upstream efficiency or full React integration.

### Preserve detail through Render, then test the dependency boundary

Choose schema granularity with consumers. A position update carries its changed
field; a deliberate atomic object remains appropriate when its values genuinely
change together. Preserve owner IDs and patches through every adapter. Render
handles the changed projection, not the active tool. Include real dependents
such as ancestors, constraints or shared styles; "only one element changes" is
not universally correct. Full load/replacement may legitimately traverse a document.

The following second portable example operates on an already admitted App change
list; it is not the Framework event schema. Translate the installed public change
contract at its owning adapter and test that translation separately. Initialization,
structural additions/removals and domain-specific dependencies are intentionally
outside this small example. Names, position and shape are independent here.
The callback updates retained render input with a field delta, never a full row.
The example's own projection row retains identity; this does not authorize a
consumer to mutate canonical data or another owner's computed references.
Consume the supplied `after` value directly; do not reread it from a model,
copy it, freeze it or compute a second diff. This example illustrates a custom
projection only when the product needs one. Use the existing Framework projection
for ordinary editor fields instead of installing this as another App data stage.
A notification that carries only invalidation is a different contract: use its
owner's narrow selector rather than turning detail changes into invalidations.

<!-- executable: field-delta-projection -->
```js
export function applyFieldChanges(rows, changes, prepare, deliver) {
  for (const { id, field, after } of changes) {
    if (!['name', 'position', 'shape'].includes(field)) {
      throw new Error('Unsupported example field')
    }
    const previous = rows.get(id)
    if (!previous) throw new Error('Missing admitted example row')
    const projected = field === 'shape' ? prepare(after) : after
    const delta = { [field]: projected }
    previous[field] = projected
    deliver(id, delta)
  }
}
```

Test this via the App's normal edit route, not only by directly calling the
projection helper. Count reads and preparation at the original producer and
capture actual downstream deltas. Moving work into a shared helper is not reuse.
Retained topology should depend on shape inputs, not selection, translation or
camera. Include every additional domain dependency in invalidation; identity
reuse must never hide stale output. Retire cached resources with their owner.

### Select evidence without imposing product interaction

| Need | Positive evidence | Negative control that must fail |
| --- | --- | --- |
| Shared delivery | Exact selected channel, origin/order and declared delivery timing; replay and cleanup | A second document store or live preview dependent on a delayed publication |
| Derived inspector | Correct empty/mixed/selected values and relevant recomputation | Selection values copied into editable canonical state |
| Definition replacement | Allowed composition, retired old sources and new binding | Updating a normal value by redefining, or retaining the old subject |
| Large list/field UI | Stable unrelated selected values plus bounded upstream work and narrow notifications | Whole-document scan hidden behind a selector or memo wrapper |
| Incremental Render | Correct dependent output and changed-field payload/work | Full-element geometry payload for a position-only change |
| Computed presentation | Computed-only updates change output and dependent interaction while authored data/history stay unchanged; restore the current base | A consumer listens only to Props, writes presentation back to Props, or restores a stale base |
| Reused preparation | Correct results before/after relevant invalidation and release | Faster output obtained by failing to invalidate a changed shape |

Choose counts from the real dependency graph, not fixed universal numbers. State
whether a count measures initial construction, one edit or document replacement.
Use multiple representative sizes to expose scaling. Add elapsed-time budgets
with the actual device/data conditions when interactive latency matters; a source
work-count test is not an FPS guarantee.

Repeated access is not necessarily repeated responsibility. Target routing,
canonical binding/shared-source admission, batch preparation and apply-time stale
checks may inspect overlapping inputs for different guarantees. Keep these phase
counts as attribution; do not assert that an entire transaction may resolve a
value only once. A reuse optimization must preserve the current binding,
registration and shared/inherited semantics, reject invalid/stale batches without
partial writes, and preserve journal rejection, Undo and cancellation. Correct a
work-count oracle that conflicts with those guarantees before changing runtime.
Necessary admission does not justify rebuilding whole records in UI or Render.

In a consumer project, keep these assertions in its existing test runner. Bind
its own gestures/commands to the same proof; do not mandate Design's shortcuts.
Test both correct and output-correct-but-expensive implementations to establish
that the oracle detects the problem. A simple static UI may need only its normal
functional/lifecycle tests, not every family or a new diagnostic subsystem.

### Prove computed-only presentation

For an App that owns consumers of computed element values, add a permanent
integration case through the installed public API and normal subscriptions:

1. Create an admitted element and an unrelated sibling. Record authored values,
   saved document content, document publication count and available history
   state using the product's supported observations.
2. Change only a supported computed field through the local computed API. Do
   not invoke the edit Feature, change Props, manually refresh App projections
   or call the render engine. Exercise record patches when the consumer uses
   them, and verify no-op updates through the same supported route.
3. Verify visible output and the relevant bounds, picking, selection feedback
   and evaluated-value UI follow that change. Authored-value controls retain
   their declared base semantics. Unrelated rows/shapes stay unchanged; measure
   work at the producer and downstream consumers.
4. Verify authored Props and saved document values are unchanged, no document
   publication or history entry was added, and the pre-existing Undo/Redo path
   still behaves correctly. A computed update is not an editor command.
5. After a supported authored edit, retire the simulated module and reproject
   the current base. Verify restoration to the edited base, not the initial
   value, and that retired callbacks cannot overwrite it. Verify a real
   module's ordering/lifetime only when that module belongs to the product.

Use a Props-only subscription as a negative control: the same observable test
must fail when a relevant presentation consumer misses computed-only changes.
This detects the architectural error without implementing animation. Keep the
case in the consuming App's normal test entrypoint. A generic helper test or
passing canonical-edit/Undo tests cannot establish the full consumer handoff.
For an unchanged embedded SDK, use its maintained proof instead of building a
parallel App projection or adding an animation feature to satisfy this guide.
The maintained executable excerpts test consumer algorithms, not Framework APIs;
actual installed-package integration and independent agent effectiveness remain
separate evidence.

### Practice provenance

Design's <a href="https://github.com/karote00/asyra/blob/main/apps/asyra-design/src/providers/properties.ts" target="_blank" rel="noopener noreferrer">field providers</a>
and <a href="https://github.com/karote00/asyra/blob/main/apps/asyra-design/src/providers/scene-tree.ts" target="_blank" rel="noopener noreferrer">Scene Tree consumers</a>
show distinct field and row subscriptions. Its
<a href="https://github.com/karote00/asyra/blob/main/apps/asyra-design/src/common-apis/__tests__/retained-design-context.test.ts" target="_blank" rel="noopener noreferrer">retained context tests</a>
and <a href="https://github.com/karote00/asyra/blob/main/apps/asyra-design/src/common-apis/__tests__/inspection-dependencies.test.ts" target="_blank" rel="noopener noreferrer">inspection dependency tests</a>
exercise reuse and real invalidation. The
<a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/ui-context.md" target="_blank" rel="noopener noreferrer">UI Context contract</a> and
<a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/factory.md" target="_blank" rel="noopener noreferrer">Factory contract</a> own the package
semantics; the [registration guide](../learn/projection-registration-replacement.md)
owns replacement guidance. These sources support the decisions above, not a
requirement to clone Design's singleton lifetime or product UI. Consumer code
uses its installed public facades, never these source paths as imports.

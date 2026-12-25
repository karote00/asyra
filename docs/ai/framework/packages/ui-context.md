# Package: @asyra/ui-context

## Instance ownership

A new `UIContext` owns its property registry unless given an existing one.
Resolve property registration, observation and selection aggregation through
the same context. The package singleton uses the shared registry.

## Responsibility

Derived UI-property registration and aggregation runtime.

## Position in Framework

- Part of default framework runtime experience.
- Not mandatory for custom app consumers.

## Rules

- Derived-only: does not own canonical model state.
- Aggregation logic may be framework-default or app-custom.
- Mixed selections should be handled with explicit aggregate policies.
- Register UI properties only when UI needs them.
- `ui-context` does not own scene-tree/selection mirror stores.
- Recompute triggers come from preset/app subscriptions, not polling.

## App Flexibility

Apps may choose a different presentation composition. When using UI Context, declare computations and consume its properties; do not keep an App aggregation controller, selected-record mirror or recompute queue alongside it.

`PropertyComputeContext<TElementData>.elements` intersects an app-declared
element shape with canonical `ComputedAttrs`, so a UI-property compute callback
can consume custom fields without an unsafe cast. A typed
`PropertyRegistration<TValue, TElementData>` remains assignable through the
default Core UI-property facade. UI Context stays derived-only: the app
registration explicitly owns aggregate, mixed, empty, and selection behavior;
the framework creates no automatic control, formatter, or field mapping.

## Runtime Contracts

1. Registration

- app/framework registers compute functions for UI properties
- each property has one managed observable source in ui-context
- `PropertyRegistration.registration` may declare owner metadata and opaque
  dependencies for Core graph coordination; ordinary app UI properties may
  omit it
- unregister disposes the property's managed `source$` subscription and removes
  registry/filter metadata

2. Recompute

- recompute when subscribed model/system dependencies change
- push only final derived values for UI consumption
- the default aggregate skips undefined inputs, returns the first defined value
  when all defined inputs are deeply equal, and stops at the first mismatch
  with `MIXED_STRING`. No defined inputs yield the configured empty value.
  This limits reads for that property only. All changes remain available to
  other consumers and custom compute functions keep precedence.

3. Isolation

- ui-context can be removed/replaced without changing domain state ownership

## Explicit Runtime Reset

`propertyRegistry.resetRuntime(): void` retires derived registrations and
filters, unsubscribes every owned source binding and completes owned UI
observables after quiescence. It leaves caller-owned sources and canonical data
untouched. Every cleanup is attempted before failure is reported. Core owns
orchestration; ordinary clear/unregister behavior is unchanged.

## Validation Checklist

- Derived values update after selection/system/data changes.
- Multi-selection aggregation returns expected `MIX` behavior when configured.
- UI panels do not depend on raw package internals when ui-context property exists.

## Direct selection

The 2D installer calls `UIContext.observeSelection(bind)`. The Selection
owner supplies its current ID set. The binding receives the set and a
dependency registration function. It returns a property compute context.
Treat the set as read-only. Disposal releases the binding without clearing
Selection. Membership, hierarchy or property rebinding renews the input.

For a context with `getComputed(id)`, UI Context visits IDs in order and
passes each resolved component to all pending aggregates in one traversal.
An aggregate registration may supply `collect(context)` returning
`{ add(input, id), result() }`. Return `false` from `add` to finish that
field early. Other fields continue. Each result is published in registration
order. A custom `compute` keeps precedence and can still request the ordered
`elements` array. Accessing that array explicitly materializes the list.
An ID-only callback should read `selectedIds` before requesting elements.

## Expanded and custom input

A live projection initializes a newly registered selection-triggered key from
its current selection context. It reuses resolved elements and computes only
that key. Projection disposal stops this subscription. Unregister completes
the owned subject and releases the subscription to any external source.

`UIContext.createComputedProjection({ resolve, children?, parent?, project? })` creates a
disposable derived input owner. `resolve(id)` supplies the canonical computed
reference; optional hierarchy resolvers supply existing child and parent IDs.
The projection owns no authored data and never copies, freezes or saves a member.

- `select(selectedIds)` resolves selection input once. Container expansion is
  optional, deduplicates overlapping selections, and preserves the original
  selected IDs separately from the computation's leaf elements.
- `project(id, value, track)` optionally exposes a derived input. A selected
  group can supply its content bounds and register descendant IDs using
  `track(inputId, invalidate)`. Each changed computed key reaches the invalidator,
  which identifies affected aggregate keys. The selected row count is unchanged.
  Rebinding, membership updates and disposal retire old dependencies.
- `apply(detailChanges)` consumes existing Scene Tree detail after application.
  It reuses input references and dispatches only declared dependencies. An edit
  outside the selected input does not recompute its fields. Raw ancestor metadata
  remains a dependency when a parent resolver is supplied.
- `triggers.keys` declares alternative dependencies, for example geometry and
  scale for effective dimensions. It does not imply recomputation for position.
- Affected membership/ancestry, selected property rebinding and explicit `refresh()` renew the input
  lifetime. File load uses selection synchronization after the tree projection.
- `dispose()` drops references and rejects late deliveries without changing
  source data. The installer owns disposal before runtime retirement.

The owner groups dependent UI work within a delivered batch. It does not erase
changes or cancel a later change because it restores an earlier value. Separate
deliveries remain observable in order. Preset initially enables this route only
for 3D. Existing 2D selection-context recomputation and delivery remain unchanged.

Permanent validation covers zero source reads during selected movement, stable
input identity, unrelated fields and hierarchy edits, group overlap and membership, replacement,
empty selection, batch/patch input, ordered return-to-origin and retirement.

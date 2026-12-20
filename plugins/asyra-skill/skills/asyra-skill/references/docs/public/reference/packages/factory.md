<!-- Generated from docs/public/reference/packages/factory.md; edit the source and regenerate. External links may describe a newer revision. -->

# `@asyra/factory`

Canonical transaction grouping, rollback, Undo/Redo history, replay, and local
shared-publication infrastructure.

## Owns

- active transaction journal and one outer commit boundary
- rollback, undo, redo, inverse registration, replay handlers, and status
- commit validators and history stacks
- shared data-channel registration, delivery timing, and owner-issued publication
  evidence

## Does not own

Product command meaning, package-specific invariants, render/UI state,
persistence durability, collaboration transport, or app conflict policy.

## Compose when

Compose Factory whenever intended canonical actions need atomicity, rollback,
history, or shared publication. Core already coordinates its Factory instance
for common app use. Do not add a second transaction engine for AI, bulk actions,
or Collaboration.

## Public entrypoints and prerequisites

Use `@asyra/factory`. The package exports the default `factory`, `Factory`,
the `FactoryOptions` type, transaction APIs, shared channel/publication types, and
`LocalSharedDataChannel`. Custom rollback/undo events require a registered
inverter and semantic replay handler.

## Lifecycle, inputs, outputs, and failure

Default publication listeners receive ordered windows. To submit the changes
from a single outer transaction together, use
`core.subscribeToSharedPublication(listener, { scope: 'transaction' })`.
The callback receives the original ordered slices under one publication
identity after successful settlement. The return value unsubscribes it.
Document adapters filter out channels such as selection.

Each Factory retains the latest 50 local undoable actions by default. Pass a
positive safe integer such as `new Factory({ undoHistoryLimit: 20 })` to choose
the capacity for an editor. A sealed group counts once. Undo and Redo move
entries between stacks. Failed settlement restores displaced entries.
Document storage and pending publications have independent lifetimes.

Nested starts join one outer journal. Valid outer end creates at most one undo
entry and flushes eligible shared delivery. Failure or invalid commit runs
inverses in reverse order. Inverse/apply failure is aggregated and reported as
rollback failure; it is never treated as success. Undo reverses committed
evidence; Redo restores forward order without creating another ordinary
history entry.

For complete runtime reconstruction, the lifecycle owner calls
`factory.resetRuntime()` only after external work has quiesced. It releases
Factory history, registrations, owned observers and pending delivery evidence,
without replaying or clearing the canonical model. Busy transactions, replay or
settlement reject before mutation. The default transaction bridge remains
installed and other Factory instances are unaffected. Channel cleanup attempts
all owned disposers and reports failure; a successor must not start after failed
cleanup. Creator-owned channels and direct external subscriptions remain their
creator's responsibility. Ordinary load does not invoke this boundary.

## Relationships

Canonical packages contribute owner-issued changes. Feature sessions bound one
intent around Factory. Reactive Events carries typed transaction/replay routes.
Collaboration transports owner-issued `SharedPublication`; Persistence remains an
independent durability owner.

## Maintained use path

The [transaction-safe Feature guide](../../build/feature-session.md) explains
one session, one commit, rollback, Undo, and Redo with the exact owner call
sequence.

## Replacement and disabled behavior

Use the default singleton for the shared runtime or an explicit `Factory` where
the composition consistently injects that instance. A local action can opt out
of undo/shared delivery through declared options, but canonical mutation still
requires its owner boundary. Disabling history is not permission to bypass
transaction rollback.

## Support, migration, and deprecation

The current journal and history contracts preserve non-JSON data shapes and
owner-issued ordered batches. Migration must retain inverse/replay coverage,
one-action grouping, publication identity, and instance owner routing. Do not
revive old snapshot/equality/finalize-save fallback paths.

## Canonical sources and release inventory

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/factory.md" target="_blank" rel="noopener noreferrer">Package contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/packages/factory/package.json" target="_blank" rel="noopener noreferrer">Package manifest</a>
- [Transaction-safe Feature guide](../../build/feature-session.md)

Version, dependencies, and the root public entrypoint are generated from the
manifest. The documentation gate keeps this guide tied to the exact release
inventory.

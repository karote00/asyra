<!-- Generated from docs/public/learn/transactions-and-durability.md; edit the source and regenerate. External links may describe a newer revision. -->

# One user intent, one transaction

A transaction groups the canonical writes for one intended edit. A local
commit makes a coherent result available to History, collaboration and
persistence. Only the storage or transport owner can confirm delivery or
durability.

Factory owns transaction execution, rollback, history, and replay. Reactive
Events carries typed coordination and transaction-owner routes; it does not
authorize UI or transport code to open unrelated nested commits.

## Where this runs

The app opens and closes the transaction inside the Feature or common API that
owns one product decision. Pointer listeners, React effects, collaboration
providers, persistence adapters, and AI providers call that owner route; they
do not create competing transactions.

## Maintained implementation path

Product code should enter this boundary through the Feature or common API that
already owns the action. Follow
[Build a transaction-safe Feature session](../build/feature-session.md) for the
complete start, update, commit, cancellation, rollback, and replay path.

The [Factory package guide](../reference/packages/factory.md) documents the
transaction owner API for Framework composition. It is not a second product
recipe to duplicate beside every Feature. Keep event inversion and replay
registered with the canonical owner that applies the corresponding state.

## Flow

```text
Feature/session starts
→ app opens one transaction
→ canonical owners validate and apply writes
→ success commits once
→ observers project, publish, or persist the commit
```

On failure, the transaction restores prior canonical state and does not append
a history item. Undo and Redo replay the committed action through the declared
owner route. One drag, one group command, or one approved AI action should not
be split into several accidental undo steps.

## Expected result

One successful undoable edit produces one History unit. If a write throws,
rollback reverses rollbackable changes and adds no History item. Undo and
Redo replay through the registered owner handler, so visual output and remote
publication remain downstream consequences of the same decision.

For a user interruption, check the
[session policy](../build/feature-session.md#choose-the-cancellation-policy).
The default commits current work. An explicit rollback discards the transaction.
A Feature-defined policy chooses one of those outcomes. A rollback request
from any participant wins. Handler errors and timeouts always force rollback.

## Durability is broader than storage

Transaction recording uses the owner's existing detail changes. It does not
require an App-maintained journal, before/after snapshots, deep copies or frozen
payloads. Undo reverses a committed edit through its canonical owners.
An App persistence adapter consumes committed publications; it does not diff or
reconstruct an action that Framework owners already recorded. File serialization
and transport encoding are explicit delivery boundaries, not per-edit safety work.

Persistence stores a validated representation of canonical state.
Collaboration carries canonical changes between actors. Undo/redo replays one
committed intent. AI actions invoke registered app operations. These systems
share the transaction unit, but each retains its own owner:

- Factory owns commit and replay;
- the app owns command meaning and remote/history policy;
- Collaboration owns deterministic replication adapters, not network policy;
- Persistence owns its adapter boundary, not app document migration meaning;
- canonical packages own the data they validate and mutate.

## Avoid split ownership

Do not commit once per pointer move when the product defines one drag. Do not
create one local commit and a different “collaboration commit” for the same
action. Do not let a backend response bypass the owner transaction. Do not hide
partial failure by rendering the desired final output.

## Validate a transaction

- Verify one expected History entry for an undoable edit.
- Verify that rollback restores all affected rollbackable state.
- Exercise Undo and Redo against the same owner instances.
- Publish only accepted, committed changes.
- Repeat replay to check determinism.
- Close every session and release temporary owner overrides.

## Canonical sources

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/factory.md" target="_blank" rel="noopener noreferrer">Factory contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/reactive-events.md" target="_blank" rel="noopener noreferrer">Reactive Events contract</a>
- [Transaction-safe Feature guide](../build/feature-session.md)

## Next

- [Build a transaction-safe Feature](../build/feature-session.md)
- [Define migrations for your product](../build/persistence-migration.md)

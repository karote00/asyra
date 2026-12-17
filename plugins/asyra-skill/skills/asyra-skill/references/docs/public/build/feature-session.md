<!-- Generated from docs/public/build/feature-session.md; edit the source and regenerate. External links may describe a newer revision. -->

# Build a transaction-safe Feature session

Use Feature System to turn one bounded intent into an ordered session and use
Factory to commit its canonical writes as one intended undo unit.

For a keyboard shortcut, interaction gate, grouped drag or future-only event
listener, see [Find an API by task](../start/custom-composition.md#find-an-api-by-task).

## Prerequisites

- an app-owned intent and mutation API
- `@asyra/feature-system` for session lifecycle
- `@asyra/factory` for transaction, rollback, and history
- an explicit priority, exclusivity decision, and cancellation policy

## Ownership

Feature System owns session ordering and active-session arbitration. Factory
owns transaction settlement, rollback, Undo, Redo, and replay. The app owns the
meaning of the interaction and its mutation API. Default every Feature to
`COMMIT_CURRENT`. Discuss the specific loss of work and get explicit approval
before choosing a user interruption that rolls back. This rule also applies
when a `FEATURE_DEFINED` handler could request rollback.

## Public APIs

The maintained proof uses:

- `new SessionManager()`
- `registerSession(...)` and `unregisterSession(...)`
- `handleStart(...)`, `handleUpdate(...)`, and `handleEnd(...)`
- `factory.updateTransaction(...)`
- `factory.registerTransactionInverter(...)`
- `factory.registerTransactionReplayHandler(...)`
- `factory.getUndoHistoryDepth()`, `factory.undo()`, and `factory.redo()`

In an app, keep canonical mutations behind its existing common/Core APIs. The
small local value below only makes transaction evidence directly observable.

## Choose the cancellation policy

An interruption ends work already performed. Finalize the last valid sample
through `onEnd` when `detail.cancelled` is true. Never invent a click from
the interruption event or resize to a default on focus loss. Undo first
settles that same intent and then reverses it. A failed handler or rejected
transaction still requires failure cleanup and atomic rollback.

`@asyra/utils` exports `SessionCancelPolicies`, `SessionCancelPolicy` and
`SessionCancelOutcome` as a pure shared contract. Apps and Framework packages
import them directly from Utils. Feature System owns policy execution; Core
exposes runtime helpers such as `defineFeature`, not these constants or types.
Check the installed package exports before using the constant: a Skill update
does not update the product's dependencies.

| Constant | Interrupted-session behavior |
| --- | --- |
| `SessionCancelPolicies.COMMIT_CURRENT` | Default. Run `onEnd` to finalize the current valid result as one undoable transaction. |
| `SessionCancelPolicies.ROLLBACK` | Run cancellation cleanup and roll back the transaction's rollbackable writes. |
| `SessionCancelPolicies.FEATURE_DEFINED` | Require `onCancel` to return `ROLLBACK` or `COMMIT_CURRENT` from this same constant object. |

`SessionCancelPolicy` is derived from the constant values. `SessionCancelOutcome`
is derived from only `ROLLBACK` and `COMMIT_CURRENT`: `FEATURE_DEFINED` selects a
handler, but is not a final outcome. TypeScript rejects misspelled values or keys.

For example, a drag Feature can declare:

```ts
import { SessionCancelPolicies } from '@asyra/utils'

// Pass these options to the existing drag Feature definition.
const dragOptions = {
  cancelPolicy: SessionCancelPolicies.COMMIT_CURRENT
}
```

When Undo interrupts a drag, its existing session finalizer completes that drag
before Factory undoes it. Do not introduce an App history queue or a second busy
flag. A commit here is a runtime transaction, not a durable-save acknowledgement.
A handler failure or forced rollback overrides the normal interruption policy;
if one participant requests rollback, the complete transaction rolls back.
`FEATURE_DEFINED` uses `onCancel` even when its returned outcome is commit-current;
that handler owns its finalization. Do not assume it also calls `onEnd`.

## Where this runs

Register the session in the app Feature that owns the gesture or long-running
intent. Map the supported input through Input System to one session name.
Give each competing intent its own exclusive Feature. In priority order,
`onStart` returns null to decline or returns state to claim the session.
Use the common API from handlers. Use the session calls below for programmatic
input or a low-level test of the same lifecycle.

## Implementation

```ts
import factory from '@asyra/factory'
import { SessionManager } from '@asyra/feature-system'

const sessions = new SessionManager()
const state = { value: 0 }
const EVENT = 'app:set-value'
const SESSION = 'app:value-drag'
const FEATURE = 'app:value-tool'

type ValuePayload = Readonly<{
  before: number
  after: number
}>

type ValueUpdate = Readonly<{
  nextValue: number
}>

const readValuePayload = (payload: unknown): ValuePayload => {
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof (payload as ValuePayload).before !== 'number' ||
    typeof (payload as ValuePayload).after !== 'number'
  ) {
    throw new Error('Invalid app:set-value payload')
  }
  return payload as ValuePayload
}

factory.registerTransactionInverter(EVENT, (event) => {
  const payload = readValuePayload(event.payload)
  return {
    type: event.type,
    payload: { before: payload.after, after: payload.before }
  }
})
factory.registerTransactionReplayHandler(EVENT, (event) => {
  state.value = readValuePayload(event.payload).after
  return true
})

const applyValue = (after: number) => {
  factory.updateTransaction({
    type: 'updateTransaction',
    eventName: EVENT,
    payload: { before: state.value, after },
    options: { rollbackable: true, undoable: true }
  })
  state.value = after
}

sessions.registerSession(SESSION, FEATURE, 100, true, {
  onStart: () => ({ initialValue: state.value }),
  onUpdate: ({ nextValue }: ValueUpdate) => applyValue(nextValue),
  onEnd: () => undefined
})
```

For a real product, `applyValue` calls the app's canonical common API. Keep the
session open across pointer previews and close it only when the user intent is
accepted or cancelled.

## Flow

1. Register replay and inverse behavior for the app event.
2. Register one session with priority, exclusivity, and cancellation policy.
3. Enter the session through `handleStart(...)`.
4. Record updates through the active Factory transaction.
5. Finish through `handleEnd(...)` to create one commit.
6. Distinguish interruption through `onEnd` from forced rollback on failure.
7. Dispose the session and replay handler.

## Expected result

A successful session commits value `5` as one history entry. Undo restores `0`;
Redo restores `5`. A later update that throws rolls back to `5`, reports the app
error, and leaves history depth at one.

When the Feature condition does not match or the Feature is not composed, no
fallback mutation should occur. An error must not leave an active session,
transaction, or partial canonical prefix.

## Validate

Add a product test that starts the session, performs several updates, ends it,
then verifies one Undo unit. Add separate failure, cancellation, interruption,
and cleanup cases that prove no partial state or active transaction remains.

## Forbidden shortcuts

- no transaction per update when the product defines one continuous action
- no canonical mutation in raw input listeners or React effects
- no independent UI-only session state as the owner
- no swallowed handler failure or cleanup failure
- no separate “collaboration transaction” for the same local intent
- no manual history entry that bypasses Factory replay

## Canonical sources

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/feature-system.md" target="_blank" rel="noopener noreferrer">Feature System contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/factory.md" target="_blank" rel="noopener noreferrer">Factory contract</a>
- [Transactions and durability](../learn/transactions-and-durability.md)

## Next

- [Learn transactions and durability](../learn/transactions-and-durability.md)
- [Read the Feature System guide](../reference/packages/feature-system.md)

<!-- Generated from docs/public/reference/packages/feature-system.md; edit the source and regenerate. External links may describe a newer revision. -->

# `@asyra/feature-system`

Deterministic Feature registration, priority/exclusivity, interaction sessions,
commands, cancellation, and non-mutating programmatic tasks.

## Owns

- Feature definitions, trigger resolution, priority, and exclusivity
- one serialized interaction queue and active session lifecycle
- start/update/end/cancel ordering and cancellation policy
- one active non-mutating programmatic task per Feature with abort ownership

## Does not own

Raw environment listeners, app command meaning, canonical package mutation,
transaction history, model-provider orchestration, or UI presentation.

## Compose when

Compose it when several inputs or commands need deterministic arbitration, a
continuous session, or cancellable external planning work. Do not use a
programmatic task for canonical mutation and do not create an app-local session
queue beside the shared interaction runtime.

## Public entrypoints and prerequisites

Use `@asyra/feature-system`. Public surfaces include Feature definition/query,
`SessionManager`, session handlers, `invokeFeatureTask(...)`,
`cancelFeatureTask(...)`, stable Feature task errors, and Feature API exposure.
Canonical sessions require a configured transaction owner and app mutation API.

## Adjusting input order

`core.getFeatureInteraction(name)` returns the current priority and exclusivity
of a Feature with a bound input, or `undefined` if it has no such registration.
`core.updateFeatureInteraction(name, { priority: 5, exclusive: false })`
accepts either field or both and returns the updated values. Priority must be
finite and exclusivity must be boolean. A missing input binding rejects the update.

Higher priorities run first. Ties follow registration order. An exclusive
handler stops subsequent participants only when it accepts the input.
Changes apply to the next execution or session start. An existing session
keeps its participants. Use `core.setFeatureInteractionEnabled(name, enabled)`
to control input participation independently.

A command bound to `drag.start` can share the input with a session bound to
`drag` in either registration order. Set `exclusive: false` on the
higher-priority Feature to let both run. Returning `null` also lets the next
candidate try. Both use one snapshot and one transaction. If no session
starts, the transaction closes after dispatch.

## Choosing when an input runs

Commands default to `executionMode: 'queued'`. A one-shot input Feature can
request `executionMode: 'immediate'` to begin synchronously when idle. If an
ordinary handler is running, the immediate input waits for it to settle,
then runs ahead of waiting commands. It respects the current session's
cancellation policy. A second immediate input during that work is ignored.

Execution handlers on the same event must agree on mode. A session or a
renderer event cannot itself request immediate execution. A separate
enabled immediate command on `drag.start` schedules the shared start
immediately. Priority and exclusivity still decide who runs first.
When no immediate command remains eligible, the session start uses the queue.

Once a session starts, only its admitted participants receive `drag.update`
and `drag.end`, in the order they started. A command on either event can run
independently when there is no matching operation.
Updates and releases received while the start is pending follow its result.
If the start declines, an eligible command runs in its own mode and transaction.
Finishing, cancelling or failing the operation prevents its remaining inputs
from starting another command. A new start clears that restriction even
when every start handler is disabled. An independent `drag.end` command
can then handle the new release.

Removing a session Feature keeps the three input listeners attached while
another Feature uses any phase. A late release from an interrupted drag still
belongs to that drag, even after removing its Feature. The same rule applies
if reading the initial input failed. Removing the last participant releases
all three listeners and clears the previous operation. Registering a command
alone only attaches its own listener.

A matching `pointercancel` waits for earlier inputs and interrupts only the
session started by that press. Its participants receive the last successful
sample and `detail.cancelledBy === 'pointercancel'` under their existing
cancellation policies. A stationary pointer can remain pressed indefinitely.
The handler timeout applies while a handler is running.

Each input keeps the registrations, priority and exclusivity it had when
received. Removing or disabling a candidate before its turn skips it.
Registering the same name again or re-enabling it takes effect on future
inputs.

When every Feature bound to a command or session start is disabled, the input
leaves the current session running. If any Feature remains enabled, normal
priority and exclusivity rules apply. Disabling a Feature during an active
session lets it finish that session. Re-enabling it does not replay ignored inputs.

## Which values a handler receives

Use the supplied snapshot for the event being handled. Its mouse position,
drag origin, delta, button, drag flags and modifier keys keep their mapped
values from receipt, even when the queue is busy. `snapshot.inputEvent`
provides the normalized input when available. Use `snapshot.detail` for
command data such as the requested tool or Undo direction.

If reading the input or context for an update or release fails, the session
uses its last successful sample for cleanup and requests transaction rollback.

The current tool, selection and permissions come from the context after
earlier work has settled. All participants share that dispatch snapshot.
Keep operation-specific targets and starting geometry in session state.
A normal release uses its own input. If another command interrupts, the
session receives its last successful sample and the cancellation reason.

## Lifecycle, inputs, outputs, and failure

The interaction runtime serializes commands and session phases. A session
starts, updates while active, then ends or cancels before conflicting work.
Cancellation defaults to `commit-current`. Explicit policies include `rollback` and
`feature-defined`. Handler errors and timeouts enter forced cleanup. A
programmatic task receives one Feature-owned abort signal, rejects overlap, and
releases ownership on settlement.

For a complete runtime shutdown, the lifecycle owner may call
`disposeFeatureSystem(getSnapshot)`. It closes admission, rejects queued work,
aborts tasks/sessions, forces provisional session rollback, and waits for real
handler settlement, including handlers whose timeout already fired. Repeated
calls share completion. If reading the shutdown snapshot fails, cleanup uses
the last successful input and rolls back the session before reporting the
read error. Admission stays closed on failure. A handler that never settles
blocks shutdown. Shutdown preserves canonical data and history.

Only after all runtime owners finish cleanup may the lifecycle owner call
`beginFeatureSystemRuntime()` and compose new Features. Retained old session
managers and queue runners reject with `FeatureRuntimeClosedError`
(`FEATURE_RUNTIME_CLOSED`). Arbitrary Feature API closures need their own
App/Core lifetime guard; disposal is not a code sandbox. Ordinary load and
cancel do not invoke this separate lifecycle automatically.

## Relationships

Input System and UI adapters provide intent. Factory owns the transaction
opened around canonical session work. AI Runtime can run inside a Feature-owned
programmatic lifecycle before a later accepted action enters one transaction.
Core exposes public Feature registration and APIs.

## Maintained use path

Follow [Build a transaction-safe Feature](../../build/feature-session.md). The
[app retrieval/action guide](../../build/app-retrieval-action.md) shows a
registered Feature API as the only mutation path.

## Replacement and disabled behavior

Apps may define or unregister Features during open composition and replace
their own handlers through declared registration lifecycle. When a Feature is
absent or its condition does not match, the intent performs no hidden fallback
mutation. Disabling interaction skips new inputs. Participants already
admitted to a session still receive updates and finalization. Use
`cancelFeatureTask(...)` to cancel a running programmatic task.

## Support, migration, and deprecation

The legacy five-argument `registerSession(...)` form remains compatible with
default commit-current policy; the six-argument form adds explicit policy.
Migration should make cancellation explicit and keep programmatic tasks
non-mutating. Deep package internals are not supported APIs.

## Canonical sources and release inventory

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/feature-system.md" target="_blank" rel="noopener noreferrer">Package contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/packages/feature-system/package.json" target="_blank" rel="noopener noreferrer">Package manifest</a>
- [Transaction-safe Feature guide](../../build/feature-session.md)

The root entrypoint, version, and dependencies are generated from the manifest
and checked against the release inventory.

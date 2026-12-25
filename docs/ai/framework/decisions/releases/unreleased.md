## 2026-12-24 - Share command and session input dispatch

One-shot commands and session starts now share priority, exclusivity and
one transaction in either registration order. An eligible immediate command
can schedule the shared start. Disabling a participant preserves a session
it already joined. A command on an unclaimed phase keeps its execution mode.
Execution handlers sharing an event must agree on mode.

Feature System keeps mapped input values from receipt and reads the remaining
context once at dispatch. Direct System Context callers can pass a set of
keys to exclude from a snapshot.

## 2026-12-24 - Settle interrupted pointer sessions

A matching `pointercancel` now completes the drag transaction through its
existing cancellation policy, even when the start is still queued. Input
mappings can subscribe through `raw.onPointerCancel` to release their own
transient state.

## 2026-12-24 - Separate Core startup configuration from registration

`core.isCompositionOpen()` now returns true again at readiness. Apps using
that query to guard initialization should use `core.isStartupOpen()` instead.
Preset installation, renderer selection and provider binding still require
an unstarted Core. The same registration graph handles changes before startup
and on a running Core, with existing resource and relation checks.

The Core root and contracts entry points no longer forward other packages'
exports. Use `core.defineFeature`, `core.getFeature`, `core.runTransaction` and
`core.setFeatureInteractionEnabled` on the receiving instance. Declare direct
dependencies for helpers from other packages, including `keyMap` from
`@asyra/input-system`. Use `core.subscribeToRegistrationChanges` for graph updates.

Use `core.getFeatureInteraction` and `core.updateFeatureInteraction` to read
and adjust input priority and exclusivity. Changes apply to the next execution
or session start. Use `core.setRenderLayerOrder` to reorder a visual layer
without replacing its container or callbacks.

Active Features block removal during preflight. Old disposal handles cannot
remove a subsequent registration. Structural changes preserve definitions used
by live or replay-retained instances. See the [Core contract](../../packages/core.md).

## 2026-12-18 - Route CI once and verify local browser evidence before delivery

Repeated change detection and broad test commands made small PR updates repeat
unrelated work. PR #447 replaced the incremental routing strategy with one
operation plan per candidate. Workers execute the remaining work after reuse
checks, and the collector reconciles results against that plan.

The owner chose strict GitHub Actions `validate` and mandatory local E2E
verification by the person or agent delivering the change. This supersedes
Task 6's proposed independent hosted verifier. A web merge cannot verify
local browser receipts. Main records integration and checks affected artifacts.
Daily and weekly runs provide broader regression coverage.

The baseline and follow-up confirmed cross-push reuse. Manual runs
`50259099967` and `50259887605` passed on `cfcd81699`.
See the [completed CI routing plan](../../plans/completed/ci-routing-infrastructure-plan.md#closeout)
at `docs/ai/framework/plans/completed/ci-routing-infrastructure-plan.md`
for the measurements and hardware exclusion. Related commits include
`b9cd01eb7`, `d46facb77`, `c92d5f545` and `c156fe62b`.

## 2026-12-21 - Preserve source CI coverage across selective reuse

PR #482 separated passive test inputs from executable fixtures and limited
per-file reuse to reviewed independent rules. The planner selects work,
isolated workers report observations and the validator checks the original
evidence. A verified main checkpoint may supply syntax and eligible
materials. Executable parser restoration requires a matching original
installation in the same request. Runner environments remain independent.

Accept the verified implementation. Defer interrupted-history recovery,
demand-driven checkpoint reads and duplicate parser inventory work.
Local timings exclude hosted build and installation restoration. Compare
like-for-like material availability before attributing hosted savings.

See the [completed source CI plan](../../plans/completed/source-ci-validation.md#closeout)
at `docs/ai/framework/plans/completed/source-ci-validation.md` for the
reviewed revision, acceptance evidence and follow-up criteria.

## 2026-12-22 - Explain source CI in the Framework website

PR #484 adds an interactive CI Atlas at `/engineering/ci`. Visitors can
follow a cold start, a repeated push, a single-file change and a rejected
report. Each example separates worker execution from independent validation.

Keep the examples tied to a public source revision so readers can verify
the behavior without running a workflow. Fork owners configure Actions
and protections. SDK and CLI users can use the examples to design their
own CI. Website deployment remains a separate operation.

See the [CI Atlas closeout](../../plans/completed/website-ci-atlas.md#closeout)
in `docs/ai/framework/plans/completed/website-ci-atlas.md`.

## 2026-12-22 - Verify Node 24 artifact transfers across CI

The artifact actions in PR #486 now declare Node 24 independently of the
project runtime. Keep transfers archived and verify the producing commands,
caller permissions, required checks, destinations and evidence consumers
together. New action pins and executable roles require review. Independent
validation still authenticates original results before reuse.

Local source checks now reserve a private execution directory per run.
Keeping the receipt identifier out of that path lets npm report its exact
project root without weakening the deployment tests.

See the [Node 24 artifact closeout](../../plans/completed/actions-node24-artifacts.md#closeout)
in `docs/ai/framework/plans/completed/actions-node24-artifacts.md`.

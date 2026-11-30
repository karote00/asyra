# Whiteboard App Implementation Plan

Updated: 2026-11-30. Status: implementation authorized by Asa; acceptance pending.
Coordinating owner: this task. Product and manual-test owner: Asa.
Base: 26b969117f651bec77e77dd3bc66e1654b252d47. Worktree:
`.worktrees/whiteboard-sdk-plan-20261130`; branch `codex/whiteboard-sdk-plan-20261130`.

## App completion contract

Deliver `apps/asyra-whiteboard` for manual testing. Required: pan/zoom, selection,
move/resize/rotate, snapping/alignment, groups and frames, duplicate/clipboard,
rectangle/ellipse/sticky/text/freehand/image/bound arrows, shape text, borders
(color/width/solid/dashed/dotted/none), fill/opacity/radius, text alignment,
one-action history, durable local save/reopen, JSON and PNG transfer, read-only,
keyboard/IME, shared editing and ephemeral presence with reconnect recovery.
CRDT-compatible canonical publication/apply must be composed from the first
slice, following the actual Framework and Design owner contracts. Do not label
transport or full-snapshot replacement as CRDT. Keep two-client conflict and
Undo semantics explicit and tested.

Authorized mutation scope: new App and its permanent unit/integration/E2E tests,
direct root workspace/lock/build/test configuration, App and SDK docs, and this
App's Flow contract. Shared-owner work is limited to demonstrated necessary public
composition gaps and their direct tests; do not redesign Design. Existing Design
behavior, licenses and publication remain unchanged. SDK code, hosting, pricing,
AI, managed services, new third-party dependencies and remote Git actions excluded.

Discovery: current Design/Starter composition, public Core/Preset/Collaboration
owners, engine-neutral render contracts and direct test/configuration owners.
Stop an affected owner if its public API cannot support the agreed behavior;
resolve its bounded design before dependent production work. Do not silently
reduce scope or claim App completion while any required capability is missing.

## A0 - Contracts and feasibility

Split App and SDK plans. Resolve schemas, bindings, conflicts, local history,
asset acknowledgement and lifecycle using current public APIs. Preserve executable
proofs; refine Flow owners and map tests before implementation. Commit this
validated planning boundary so subsequent work has a plan-bearing base.

## A1 - Canonical board and shared changes

Owner: domain, common APIs, Features, initialization and collaboration admission.
Use canonical Scene Tree/Props and Factory transactions. Stable identity and
schema admission precede writes. Prove two clients, independent field edits,
remote no-echo/no-local-history, local Undo and save/reopen. Define conflict policy
from the supported owner contract, never from UI timing. Formal tests retain
invalid, no-op and cancellation cases.

## A2 - Whiteboard interactions and output

Owner: projection, binding geometry, renderer and UI. Add tools in bounded slices.
Bindings use one derived geometry owner across render/hit/export. Frames own
membership and move contents; groups preserve transforms. No React document copy,
root-wide property subscription or React.memo. Prove affected-only reads and
geometry work, replay, deletion/duplication remapping and IME drafts.

## A3 - Durability, assets and collaboration recovery

Owner: document session and asset/session providers. Persist committed publications,
keep acknowledgement separate from local commit, recover pending edits, validate
incoming input before apply, retain assets needed by Undo/recovery. Presence is
transient. Test interrupted writes, reconnect, duplicate delivery, conflict cases,
read-only and retired callbacks. No full snapshot per pointer event.

## A4 - App qualification and manual handoff

Run App tests, lint, typecheck, production build, workspace admission, browser
editing/reload/two-client tests and synchronized visual review. Measure mixed
100/1000/10000 object workloads, affected reads and geometry work with bounded
resource guards; establish numeric budgets from measurements before optimizing.
Run applicable shared-owner Design gates if shared owners change. Preserve all
failures and required pending criteria in Flow; never self-certify missing tests.

Use one App-owned APP_URL in `.env` and `.env.example` shared by server and browser
tests. Keep the verified server running for Asa, record PID and URL, send a host
notification only after required evidence is complete, and supply a concise manual
test guide. Do not advance to SDK implementation before this inspection checkpoint.

## SDK handoff

[SDK plan](../../../sdk/plans/whiteboard-sdk-plan.md) separately owns packaging,
custom nodes, React/JavaScript embeds, multiple instances and commercial release.
App internals must have a coherent workspace seam, but App completion does not
claim clean-consumer SDK support or commercial release readiness.

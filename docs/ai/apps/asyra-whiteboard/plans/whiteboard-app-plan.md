# Whiteboard App Implementation Plan

Updated: 2026-12-01. Status: App implemented and qualified; awaiting Asa manual testing.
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
Canonical publication/apply is composed from the first slice. Asa approved the
Design-equivalent synchronization contract on 2026-11-30: server-ordered
publications, validated remote application without echo or local history, and
ordinary local Undo. Undo may overwrite a later remote edit to the same field.
Selective Undo preserving later remote edits and general CRDT conflict merging
are deferred. Do not label this transport contract as CRDT. Test ordering,
convergence, reconnect and the stated Undo limitation explicitly.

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

## Current owner slice - canonical board

Owner: `src/init`, `src/domain`, `src/common-apis`, `src/features`.
Input: validated node fields and named commands. Output: canonical elements and
Factory publications. Preconditions: registered schema, ready lifetime, writable
policy; invalid/no-op/cancelled actions do not partially mutate. Allowed contributors:
Core public APIs and selected Preset defaults. Forbidden: renderer/UI canonical
writes, private package imports and new history stores. Failure owner: command
admission. Tests: node field/binding geometry, create/update atomicity, one-entry
history, canonical remote apply, read-only and disposal. Handoffs to projection
and persistence consume publication identity and affected IDs. Review this owner
against the current Flow before advancing; no product completion is claimed.

## Current owner slice - transform gestures

Flow routes: intent -> write -> project -> present. Owner: App controller gesture
state and common command APIs. Input: selected node and viewport pointer; output:
local computed preview followed by one canonical resize/rotation transaction, or
canonical restoration on cancellation. The top-left local origin stays fixed;
rotated resizing uses inverse coordinates. Preview cannot write Props, history
or persistence. Tests cover rotation, resize, cancellation and one-entry Undo.
UI handles consume scoped projection and camera observations. Shape style edits
and existing drag/copy behavior remain required regression cases.

## Current owner slice - hierarchy and world geometry

Flow owners: write and project; handoffs to present and persistence. Reuse Preset
Group operations and canonical Scene Tree parent membership. Frames use a
registered container component. Local fields stay canonical; the projection
owns world poses and bound endpoints for render, picking and export. A changed
ancestor invalidates only descendants and bound dependents, while style edits
must not rebuild world poses. Removal releases retained membership and geometry.
Tests: group/ungroup world-position preservation, grouped target binding motion,
frame membership and move, one-entry Undo, hierarchy publication replay and
unrelated geometry work counts. No second canonical parent graph or renderer
writes are allowed. Nested group rotation uses composed rigid transforms; scale
and skew are not exposed by the App. SDK extension semantics remain deferred.

### Necessary public owner correction - rotated ungroup

A formal App regression demonstrates that Preset ungroup preserves child position
but drops the removed Group's rotation. The authoritative owner is
`packages/preset/src/components/group.ts`; correct composition there, not in an
App geometry patch. Scope: child rotation composition during ungroup, the Preset
operation regression and direct Design hierarchy tests. Preserve existing
translation behavior and one projected geometry read per node. No scaling API or
unrelated hierarchy redesign is authorized by this correction. The shared-owner
qualification remains required before App completion.

## Current owner slice - portable document transfer

Flow owners: apply, persist and present. Export captures canonical Core data or
an engine-neutral workspace PNG snapshot after render settlement. Import first
validates a versioned envelope and persists a new board identity; it never
replaces or deletes the active document on admission/storage failure. JSON files
with image references remain gated until asset transfer is implemented. Tests:
canonical round-trip, invalid version/field rejection and browser download/reopen.

## Integrated App qualification - 2026-11-30

Implementation now includes the accepted local and shared App capabilities,
durable image assets, portable transfers, drawing/selection previews, editable
arrow endpoints, native clipboard and IME handling. SDK extraction has not begun.
Final qualification and manual acceptance remain separate. The completed
automated qualification is recorded below; user acceptance remains pending.

Measured desktop Chrome mixed workloads (100 / 1,000 / 10,000 objects): import
409 / 853 / 3920 ms; acknowledged style edit 24 / 27 / 72 ms; reload
245 / 529 / 3023 ms. The permanent browser test enforces 30-second import/recovery
and 3-second edit budgets. Owner tests additionally prove one affected property
read, no unrelated label/outline work and exactly one dependent binding rebuild.
These are local-machine measurements, not a cross-device SDK performance claim.

The first shared-Preset focused invocation needed the declared AI runtime build;
the direct Design hierarchy tests subsequently passed. The full affected gates
remain authoritative for final handoff. Nothing has been pushed.

## Active owner slice - durable image assets

Flow: assets -> persist/present -> dispose. The App validates PNG/JPEG/WebP bytes,
size and decoded dimensions, stores content-addressed bytes before creating an
image reference, and decodes each referenced asset once per session. Assets remain
retained for local journal recovery and Undo; automatic garbage collection is
excluded from this first App. Portable JSON includes the referenced asset bytes.
The Render owner exposes its existing normalized raster-fill resource preparation
through a neutral public helper; Core re-exports it. Tests cover public resource
reuse/disposal, invalid images, failed asset writes, reload, Undo and PNG/JSON.
No concrete renderer imports or per-edit byte copies are allowed.

## Active owner slice - ordered shared sessions

Flow owners: sync/apply/persist. A same-origin reference service persists the
initial document/assets and an append-only, server-ordered publication log before
acknowledgement. Capability links distinguish edit and view access. The service
uses Node built-ins; no dependency or hosted service is added. A client retains a
durable outbox until its publication appears in the ordered log, polls from its
last applied sequence and retries the same identity. Presence is transient with
expiry. Core public remote canonical application owns inbound mutations, with no
new local history or outbound echo. Globally namespaced element IDs prevent two
clients allocating the same node identity.

The App applies ordered acknowledgements to local property edits as well as
remote property edits so simultaneous same-field changes converge to server
order. Existing own creations/deletions are idempotent acknowledgements. Deleted
objects win over late field updates; dangling late bindings remain detached.
Ordinary local Undo may overwrite later peer field changes, as explicitly
accepted. Tests cover separate creates, same-field ordering, no echo/history,
read-only rejection, duplicate send, disconnect/reload recovery, presence expiry
and asset transfer. This is an ordered collaboration contract, not generic CRDT.

## Active owner slice - geometry and text projection

The project owner prepares one rounded/elliptical outline per changed local shape
geometry and one wrapped label layout per changed text/size/font/alignment. Move,
camera and unrelated style changes reuse those results. Dashes and dots consume
the same outline as solid fill/stroke; the source-space curve approximation has
0.25-unit maximum chord error. Text is clipped by whole fitted lines inside the
object's padded box; full authored text remains canonical. Render, export and
picking consume these prepared outputs. Tests assert rounded-corner geometry,
measured wrapping, overflow and work counts before visual qualification.

### Arrangement correction review

The arrangement slice exposed two distinct owner constraints: Core insertion
indexes address the final list after removal, and hierarchy publication envelope
IDs are not necessarily moved object IDs. Revised bounded correction: order uses
the final target count; projection admission explicitly reads canonical move,
entry and subtree object identities before refreshing affected parent order.
The existing arrangement/Undo regression is the oracle. Do not change Core
ordering semantics or expand this correction into unrelated event routing.

## Active owner slice - input admission and lifetime failures

Flow apply admits only the App's saved component identities, finite property
values, closed hierarchy, valid binding targets and portable image references.
Document checks precede replacement; publication checks precede ordered durable
acceptance. Malformed input must preserve the active document. Tests mutate a
real saved document and real publication envelopes, including cyclic parents,
missing properties, invalid styles and unknown channels. Apply implementation
includes the domain validators and persistence/collaboration decoders.
Dispose releases owned subscriptions and assets even when final persistence
fails, reports that failure and blocks replacement until the lifetime barrier is
resolved. Transport requests have a bounded timeout and explicit cancellation.

## Active owner slice - pointer completion and arrow handles

Intent owns endpoint drag previews and cancellation; write commits one binding or
free endpoint change on release. Project invalidates only the edited arrow and
notifies its scoped consumers when a target changes. Present uses the same
resolved endpoints for handles, picking and export. Read-only sessions admit no
transform. Tests cover detach/rebind, one Undo, cancellation and moved targets.
Marquee uses projected world bounds, including rotated descendants. Drawing
bounds use bounded iteration instead of spreading large point arrays.

### Stroke visual correction

Enlarged visual review exposed seams inside curved dashes: the present owner
started a new subpath at every outline sample. A formal render-command regression
fails on two starts for one continuous dash. The correction keeps the pen down
across vertices until the actual gap, preserving the canonical outline, dash
length and phase. Re-run the source oracle and the same normal/enlarged/export
visual case; no geometry inflation or fixture-specific output is allowed.

### Final bounded correction

The first full local validation stopped on one Whiteboard E2E formatting error;
repository script tests passed. Correct that exact file before rerunning gates.
Direct review of the accepted connected-diagram case also found arrow labels
still positioned in the original drawing box. A failing render-command test
now requires the resolved endpoint midpoint. Present positions the retained
label layout there and includes it in canonical export/culling bounds; it does
not remeasure text or solve bindings again. Re-run the focused render test and
App integration before the final affected-owner gates.

## Qualified manual handoff - 2026-12-01

A0-A4 implementation and automated qualification are complete. Asa manual
inspection is the only pending App acceptance criterion. SDK implementation has
not started. The manual entry is `http://127.0.0.1:5198`; use the App README's
manual inspection guide. The task-owned Vite listener is recorded in
`.yarn/whiteboard-server.pid`. No remote Git operation or publication is authorized.

Verified App evidence: 49 unit/integration tests in 14 files, 14 Chrome E2E tests,
lint, typecheck, production build, workspace admission, scoped work-count proofs,
and mixed 100/1,000/10,000-object browser budgets. Normal/enlarged border geometry,
wrapped text, image rendering and PNG output were visually inspected. Native
reports are `apps/asyra-whiteboard/.local/unit-results.json` and
`apps/asyra-whiteboard/.local/e2e-results.json`; the final workspace rerun is in
`tmp/local-validation/whiteboard-rest-20261201/workspaces/`.

Shared qualification retained the same implementation input identity throughout:
`45f9f26cb66847d48ef4b45d72257d56ed00e19be7f7b032664087106da608f9`.
Each resumed runner verified its source identity. Evidence directories below are
under `tmp/local-validation/`; native reports, not exit codes alone, establish
completion:

- `a82930f3-ca4a-4b95-a236-12c3fa7421de`: security audit, dependencies, build graph,
  declarations, shared lint/script/naming checks and Asyra Design checks.
- `whiteboard-consumers-20261130`: Fieldscope workspace, including browser tests.
- `whiteboard-rest-20261201`: Office, Sim, Whiteboard and Core workspace checks.
- `whiteboard-owners-20261201`: Flow Inspector, Preset, Render, Starter App,
  24 selected Fieldscope profile files and 22 Design collaboration E2E cases.
- `whiteboard-e2e-final-20261201`: Design functional E2E, 546 passed and 14
  conditionally skipped; render delta contracts, 3 passed. Skips are not claimed
  as executed evidence. Native protocol cases used the existing required
  `codex-cli 0.160.0` through `NATIVE_DELIVERY_CODEX`.
- Framework Site lint/build/unit checks passed in `whiteboard-final-20261130`;
  isolated-port browser qualification passed 168 cases with 5 conditional skips
  in `tmp/whiteboard/site-e2e-retry.json`.
- Design SDK lint/build passed in `whiteboard-shared-final-20261201`; the exact
  consumer test command passed 103 tests using supported `PLAYWRIGHT_CHANNEL=chrome`.
  Native TAP evidence: `.yarn/whiteboard-sdk-consumer-chrome.log`.
- The additional Design 7076 milestone passed with its original single-worker,
  timeout and resource guards: `tmp/whiteboard/design-7076.json`.

Failed/cancelled attempts remain preserved. Port collisions with other worktrees,
a missing default Playwright browser, an unset native test executable and one
transient supervisor-test outcome were resolved through correct service ownership,
supported environment configuration and unchanged-test reruns. No guard was
weakened. Framework Site was qualified on isolated port 5308; its generated
`next-env.d.ts` dev-path change was restored. Existing Fieldscope and Sim services
were restored/preserved. Next's existing CLI emitted an upgrade notice; this task
made no runtime or dependency upgrade and the repository security audit passed.

The production bundle still emits Vite's size warning (about 1.355 MB raw /
397 KB gzip for the main bundle). Desktop Chrome is qualified; other browsers,
mobile/pressure input, same-realm SDK mounts and commercial operations are not
claimed. The accepted ordered collaboration and ordinary local Undo contract
remain unchanged. Progress-document and Flow evidence updates after these gates
do not modify the qualified implementation.

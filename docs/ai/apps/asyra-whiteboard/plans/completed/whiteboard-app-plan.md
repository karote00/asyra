# Whiteboard App Implementation Plan

Updated: 2026-12-01. Status: App implemented and qualified; delegated A6 review completed.
Coordinating owner: this task. Product owner: Asa. A6 review delegated to the agent.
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

[SDK plan](../../../../sdk/plans/completed/whiteboard-sdk-plan.md) separately owns packaging,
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

## A5 - Manual review UI corrections - 2026-12-01

Status: implemented and qualified; awaiting Asa's next manual review. Baseline: 4470bdef8.
Scope: App UI, pointer transforms, canonical workspace naming and their permanent
unit/browser tests; App product/Flow contracts and project-local frontend-design
skill installation. No shared package, SDK, dependency or transport redesign.
Gates: naming before/after, App unit/integration, typecheck, lint, build, complete
App E2E with visual inspection at desktop and compact widths, Flow validation and
bounded diff review. Prior shared-owner evidence remains valid for unchanged code.
Stop after the revised App is ready for another manual review; no remote actions.

Design: canvas #f6f7f9, surface #ffffff, ink #24262b, muted #757b86,
border #e5e7eb, selection blue #2563eb. Use the existing local system sans family
with 12/13/14 px UI hierarchy, compact alignment and a quiet canvas-first shell.
A unified 20 px SVG line family replaces text glyphs and emoji. Icon buttons retain
accessible names and visible hover/focus tooltips. Labels remain where they help
identify input values. No decorative marketing content or animated chrome.

Review against the brief: a single top-left document strip, bottom-center drawing
tools and a narrow right inspector preserve canvas space. File operations and reset
use icons; distinguish note (folded corner), frame (extended corners), freehand
(curved pen) and arrow. The inspector has Position, Appearance, Stroke and Text
sections, compact paired fields, and icon actions without a selected-count heading.

Step cards:
- intent/present: replace the two-button transform UI with eight resize hit areas,
  small square corner markers, edge resizing and outside-corner rotation zones.
  Rotation preserves the object center; resize preserves the opposing edge/corner
  in rotated parent coordinates. Shift constrains proportions/15-degree rotation.
  Previews remain transient; release commits once, Escape cancels. Arrow endpoints
  keep their distinct editing contract. Read-only prevents changes.
- write/project/persist/apply: reuse canonical workspace `name` through the public
  Core update API, the existing Feature and publication/history/save path. Title
  editing commits on Enter/blur and cancels on Escape; non-empty names <=120 chars.
  Preserve user text exactly and wire identities; no separate browser metadata store.
  A scoped observable title reads only workspace data, never scans board nodes.
- present: share icon button primitives and extract inspector/header controls as
  scoped subscriptions. No React.memo or document-wide UI model.

Regression-first: existing tests encode only southeast resize and origin rotation,
not the requested interaction. Replace that superseded contract and add permanent
opposite-anchor/center preservation, rename history/reload/shared, icon semantics,
control placement and screenshot cases; demonstrate failure before implementation.

### A5 qualification and manual handoff

The project-local skill is `.agents/skills/frontend-design/SKILL.md`, installed
with its license from the official `anthropics/skills` repository. It informed
the compact canvas controls, consistent SVG icons, properties hierarchy and
responsive placement. No dependency or runtime tool was added or upgraded.

Completed behavior: editable canonical board title with Enter/blur/Escape,
Undo/Redo, reload and ordered shared updates; eight resize targets with fixed
opposite anchors, center rotation and Shift constraints; icon actions and
hover/focus names; compact properties without a selection-count heading.
Below 768px the canvas controls occupy two rows and properties collapse behind
an icon. Header fields, tooltips and controls stay inside the viewport.

Regression evidence first exposed missing northwest resize/center rotation,
non-editable titles, minimum proportional dimensions, stale own rename
acknowledgements, overlapping 320px controls and conflicting button dimensions.
The corresponding permanent owner/browser assertions now pass. Ordered name
admission uses the receiver's current name as canonical before-evidence, applies
the server's after-value and skips already-equal acknowledgements; it does not
change the accepted ordinary Undo or transport contract. Rename projection has
explicit no-document-scan and no-world/outline/label-rebuild assertions.

Final automated evidence: 63 unit/integration cases in 16 files; 20 Chrome E2E
cases including shared editing, clipboard/IME, image/JSON/PNG, read-only and
100/1,000/10,000-object budgets; App lint/typecheck/build and 17 naming cases.
Native reports: `apps/asyra-whiteboard/.local/ui-unit-results.json` and
`apps/asyra-whiteboard/.local/ui-e2e-results.json`. Build retains the existing
large-chunk warning (main bundle approximately 1.366 MB raw / 402 kB gzip).

Visual review:
- Base URL: `http://127.0.0.1:5198`, from `apps/asyra-whiteboard/.env`.
- Scope: all App E2E, with focused `e2e/editor-chrome.spec.ts` chrome/handles cases.
- Command, from the App: `TMPDIR="$PWD/../../tmp/whiteboard" PLAYWRIGHT_JSON_OUTPUT_NAME=.local/ui-e2e-results.json ../../node_modules/.bin/playwright test --reporter=line,json --max-failures=1`.
- State: empty and selected-rectangle boards; 100% zoom, plus constant marker size
  after zoom; desktop 1440x1000, compact 1024x768, and 320/390/640/1024x720.
  These are isolated formal fixtures on the live service, not the user's board.
- Screenshots under `apps/asyra-whiteboard/test-results/`: `editor-desktop.png`,
  `editor-compact.png`, `selection-handles.png`, `selection-corner-detail.png`,
  `controls-{320,390,640,1024}.png` and `properties-{320,390,640}.png` in their
  named test directories. Geometry is proven by source-space and browser bounds
  assertions; screenshots inspect the actual App styling and overlays.
- Agent screenshot review passed for the desktop inspector, narrow controls,
  expanded compact inspector and corner marker detail. Product acceptance remains
  Asa's manual decision. Mobile touch/stylus/browser support is not inferred from
  desktop viewport resizing.

The bounded review covers this diff, direct App consumers and the frozen gates.
The SDK plan remains a separate, unimplemented extraction milestone. Prior
shared-owner qualification remains attached to the unchanged shared code.
Keep the task-owned 5198 service available for manual review; no push or publication.

Flow evidence is validated through the supported `openProject(...).snapshot()`
API, including schema admission and policy evaluation. All ten owner steps and
integrated automated evidence pass on the recorded source; the manual product
criterion remains missing until Asa reviews the revised App.

## A6 - Complete App UI, UX and DX review - 2026-12-01

### Save feedback follow-up - 2026-12-01

Asa accepted the existing measured performance baseline and authorized a new
worktree, self-review, push, PR and merge after required CI passes for this slice.
Scope: quiet save feedback beside the document title, its persistence-status
handoff, direct App/installed-SDK consumers, permanent tests and current contracts.
Exclude transport, document formats, save scheduling, dependencies, performance
redesign and publication. Finish when the scoped gates and exact-head CI pass.

Step cards and reviewed handoffs:
- Persist: the existing ordered queue emits typed opening/saving/saved/error
  state, with temporary mode owned by session composition. UI must not parse
  display strings. Keep publication ordering, acknowledgement, retry, startup
  and teardown unchanged. Preserve the SDK's string status API through a pure
  formatting adapter. Session configuration distinguishes device and host storage.
  New SaveState/SaveLocation names are internal, neutral and non-persisted.
- Present: subscribe only inside SaveIndicator; use the existing SVG family,
  title strip, tooltip and anchored Dialog. A fixed-width status target shows a
  quiet check on success; saving animation appears after 500ms, with reduced
  motion support. Before that threshold use a neutral icon, never a false saved
  acknowledgement. Pointer hover, keyboard focus and click/tap reveal details.
  Failure adds a persistent anchored warning label without shifting controls;
  details offer retry and retain the error until a real acknowledgement. No toast.
  Temporary and host storage never claim device durability. Shared sessions keep
  their independent shared status, without a local saved check.

Feasibility review: queue acknowledgements already own pending work; no new save
timer or canonical store is needed. The 500ms timer affects presentation only,
is cleaned on state change/unmount and never delays storage. Existing Dialog owns
focus, Escape/outside dismissal and viewport bounds. Status changes perform zero
document reads/writes or title notifications; permanent tests prove that boundary.
Gates: queue/session/status tests, targeted App browser workflows and desktop/320px
screenshots, installed consumer persistence/retry cases, App/SDK builds, scoped
lint, naming, security audit and Flow admission. Review only this diff, direct
consumers and these cases. No new repository-wide audit or whole-plan closeout.

Local qualification: 20 focused unit/integration cases, 33 related App browser
cases and 3 packed SDK cases passed. Screenshot review caught a wrapped warning
label; its new height/icon-separation oracle failed before correction. The final
56px status target keeps the 10px failure label on one line, with unchanged title
bounds. Ten affected browser cases and the three installed SDK cases passed again
after that correction. App/SDK builds, scoped lint, 17 naming cases and the security
audit passed. Existing IndexedDB request errors could reject with null before the
transaction aborted; append now settles at complete/abort, and real abort/retry/
reload coverage proves a readable failure and recovery. No save schedule changed.

Visual review uses the live App at APP_URL=http://127.0.0.1:5198, with screenshots
in tmp/save-status/visual-final and prior related coverage in browser-final.
Command: from the App, Playwright test e2e/save-status.spec.ts
e2e/editor-chrome.spec.ts --reporter=line --output=../../tmp/save-status/visual-final.
States: idle, hover/focus, details, delayed acknowledgement and failed/retried save;
desktop 1440x800, 320x720/800, 390/640/1024px controls; 100% canvas zoom. The same
user-facing browser route was checked without editing its document; opening and
closing Save details preserves focus. Tests also cover reduced motion, temporary/
host storage, shared status separation and zero document reads on acknowledgement.
The task-owned 5198 server retains the previous shared-room directory and browser
origin. Logs: tmp/save-status/{unit-final,browser-final,visual-final,consumer-final}.log.
Persist/present receive current scoped Flow evidence; previous whole-product
integration remains stale and is not relabeled as a fresh full qualification.
Remote CI and merge remain the final delivery gates.

Status: completed and qualified. Baseline: 2e0dcb947. Asa delegated the remaining App review
and iteration to the agent; another user inspection is not a completion gate.

Frozen review scope: every current `apps/asyra-whiteboard/src/app` surface and
its direct controller/session/transfer consumers, App configuration/start/test
commands, App docs and the Whiteboard entry in `docs/ai/apps/README.md`.
Discovery used the current source/component inventory, existing tests/reports,
user screenshots, and the connected workflows: title, tools, properties,
selection/transform, navigation, text modal, sharing, import/export, errors,
startup, read-only and collaboration. No shared Framework redesign, new package,
SDK extraction, new collaboration semantics, other App, publication or push.
The same fixed scenarios and direct regressions bound subsequent iteration.

Confirmed findings and owner slices:
1. Present: remove the uneditable title subtitle; use one contained inline input
   focus treatment without changing header bounds. Preserve Enter/blur, Escape,
   IME, validation, history and read-only behavior.
2. Present/intent: sharing needs a compact permission/link popup without the
   redundant open-board heading, with copy/open icons, copy feedback, close,
   outside/Escape dismissal, focus return, busy/failure/retry behavior and bounded
   layout. The current reference service creates a shared copy; preserve that
   behavior and keep the edit/view open paths. Request cancellation and obsolete
   results belong to the App operation lifetime, not canonical document state.
3. Present: text editing needs a responsive modal, focus containment/return,
   Escape/cancel, explicit apply and IME-safe shortcuts. Dialog/button keystrokes
   must not delete/nudge/change the underlying board. File/startup errors need
   readable, dismissible or retryable surfaces, not clipped status fragments.
4. Present/write: number and hex fields keep local incomplete drafts, validate
   through the existing domain contract and commit once on Enter/blur. Escape
   discards; invalid input stays visible with an associated message. Transparent
   colors must render as None, never an invalid native color input value. Color
   picking and select choices retain direct complete-value updates. Mixed
   selection remains explicit; no input may imply all objects share a value.
5. Intent/present: zoom uses the real canvas center; object navigation reveals
   off-screen selections using retained world/endpoint geometry. Toolbar shortcuts
   must be discoverable, modifier-safe and inactive in editing/modal contexts.
   Existing resize/rotation geometry and local camera non-persistence stay intact.
6. Compose/DX: dev and Playwright share one App-relative APP_URL resolver with
   actionable errors and root/App cwd independence. Existing dependencies only.
   Synchronize setup, supported commands, ownership and review status in App docs.

Design keeps the A5 neutral palette and SVG family. Simplify decorative labels;
use compact 32px fields, clear inset focus, 12/13px readable text, consistent
12px panel corners, quiet borders and restrained shadows. Popovers and dialogs
share dismissal/focus behavior; native form controls are styled deliberately.
UI consumers remain scoped; no React.memo, document scans per keystroke, second
history, save timers or eager snapshots. File sharing/export serialize only on
explicit request. No cache is introduced to hide computation.

Flow review: present owns view state and draft controls; intent owns input and
camera decisions; write uses existing Feature/common APIs; persist/transfer owns
portable data; compose owns configuration and awaited lifecycle. The existing
ordered collaboration, canonical schema and asset provider stay authoritative.
Tests must first fail on each confirmed behavior before its production slice.
Gates: full App unit/integration/E2E, scoped work counts, App lint/typecheck/build,
naming, Flow schema/evidence validation and bounded diff review. Visual cases
include every popup/error/focus state at desktop, 320/390px widths and short
landscape height, alongside existing scene/transform/export/performance cases.
Finish after the fixed review cases and actual screenshot inspection pass; record
agent acceptance honestly without claiming Asa manually approved the appearance.


### A6 implementation review

The first formal regressions reproduced the original popup, title, field draft,
transparent-color and modal failures. Additional direct-consumer cases reproduced
missing tool shortcuts, clipped property tooltips and imported room credentials.
The App keyboard adapter must not discard every already-prevented event: Core
also prevents browser defaults. Explicit field/modal/IME guards retain the App's
admitted shortcuts without duplicate document writes. The new select-all mixed
value case proves this handoff. Selected-view work counters instrument its input
facade separately from canonical command reads, so the test measures its owner.

The present owner uses native dialog modality with one placement/focus lifetime;
share requests cancel on close and copy failures retain selectable links. Draft
fields commit complete values through existing validation and one command; None
and Mixed do not become invalid native color values. The project owner retains
one selected-row snapshot shared across listeners and reads only changed selected
rows. Intent uses actual viewport dimensions and existing world/endpoint geometry.
Compose resolves App-relative configuration consistently for dev, preview and E2E.
No canonical schema, shared package, dependency or synchronization semantics changed.


The final screenshot pass exposed two remaining present-owner defects inside the
fixed property/selection scenarios: validation messages stretched the adjacent
field out of alignment, and multi-selection had no App-owned selection contours.
The bounded correction keeps fields aligned at the start of their grid row and
renders non-interactive multi-selection outlines from the existing world/endpoint
projection. It does not add multi-object resize, alter canonical geometry or
change shared selection semantics. Permanent browser oracles must fail first for
field alignment and both selected object bounds; then re-run the same App gates.

Title validation also receives a formal hit-test oracle for stacking above the
document strip. Transient operation messages retain readable wrapping and a
close action; their lifetime does not create document history. The fixed visual
review is now complete; final qualification reruns only the frozen gates.


### A6 qualification and delegated acceptance

Completed the fixed current-App UI/UX/DX inventory and actual live-server screenshot
review. Sharing, text and error overlays now have deliberate styling, bounded
placement, keyboard isolation and dismissal/recovery. The single-line title has
contained focus and readable validation. Draft fields commit once; None/Mixed and
multi-selection contours are explicit. Tool hints, shortcuts, object navigation,
viewport-centered zoom/image insertion and shared-to-local import are verified.
Configuration and developer instructions now share App-relative APP_URL ownership.

Final gates: 70 unit/integration cases in 19 files; 32 Chrome E2E cases, zero
failures, skips or retries; App lint, typecheck/production build, 17 naming cases,
and dependency security audit passed. The existing build chunk-size warning
remains informational; no dependency or bundler redesign belongs to this task.
Reports: `apps/asyra-whiteboard/.local/a6-unit-results.json` and
`apps/asyra-whiteboard/.local/a6-e2e-results.json`. Screenshots under the App's
`test-results` cover desktop, 320/390px, compact properties, short dialogs,
share/loading/failure/copy, field/title errors, selection detail and retained
editing/export/read-only workflows. Failed-before logs remain under `.yarn`
with the `whiteboard-a6-` prefix; every repair has a permanent formal oracle.

Mixed 100-object measurement: import 307 ms, edit 32 ms, recovery 235 ms.
Mixed 1,000-object measurement: import 700 ms, edit 38 ms, recovery 502 ms.
Mixed 10,000-object measurement: import 3955 ms, edit 93 ms, recovery 3077 ms.

Flow evidence is rebound to the final source with the supported project store
and validated through its admission/evaluation API. Agent product acceptance
implements Asa's explicit delegation; it does not claim Asa manually approved
these screenshots. The App checkpoint is complete. SDK extraction remains a
separate plan and has not started. The verified 5198 service (PID 93319) remains
available; no remote Git operation, publication or deployment was performed.


## A7 - Main integration and App pull request - 2026-12-01

Asa explicitly authorized rebase onto current main, push, PR creation and squash
merge after all required CI passes. Scope: preserve the qualified App contract,
resolve necessary integration failures, register the installed project skill's
static documents with the existing developer-agent CI owner, and update App
qualification evidence. Runtime scripts under that skill path remain unrecognized
unless separately registered; do not broaden the exception to executable files.

Base for rebase: origin/main at 032e5414249b7e015aeb8c1f23829c280d4c44fc.
The App's four commits rebased without conflicts. Select the existing App
completion contract for this delivery task; SDK implementation is a subsequent
worktree and PR based on merged main. No registry publication, tag, pricing or
license change is authorized by this delivery stage.

Gates: permanent CI classification regression first, affected local validation
against origin/main, App unit/lint/types/build/browser checks and applicable
shared-owner gates; refresh Flow evidence and verify remote CI for the exact PR
head before merge. Preserve unrelated worktrees and local configuration.

### A7 local qualification

All selected local gates passed on input identity
`719c9b6a5b67199211a0d78aa6e1431df65722cc54f3dccceab098f3cbb55e32`,
verified unchanged after the final run. This includes the App, affected shared
packages and downstream App/SDK builds, lint and tests; Fieldscope profiles;
Design collaboration, 546 functional browser cases and separate render contracts.
The functional suite's declared performance exclusions remain covered by its
separately selected gates; excluded cases are not reported as passing cases.

Evidence is retained in `tmp/local-validation/25a69e78-8846-4206-b3b9-7dcb884134cf`
and `whiteboard-app-delivery-resume3`, `resume4`, `resume5` under the same parent.
Continuation runs execute only remaining formal commands and verify the same input
identity. Earlier environmental failures remain visible: occupied Site port,
Turbo dropping the Chrome setting, and the missing native-test-client environment.
The existing codex-cli 0.160.0 was admitted by the native fixture, with no install
or upgrade. Chrome/loose Turbo environment forwarding and the declared native
client completed the remaining checks. The original Simulation service on port
3020 was restored as PID 20706 after Site verification.

The static skill-document classification regression failed before its narrow
registry correction; its complete classification suite passed. Executable skill inputs
remain unrecognized. The App UI/UX/DX acceptance is delegated agent acceptance,
not a claim that Asa manually reviewed these screens. SDK v0.1.0 extraction is
in progress in its separate worktree/PR. This App delivery does not publish SDKs.

### A7 clean-CI configuration correction

PR #385 exposed a build-only configuration defect: the aggregate Design browser
jobs also build Whiteboard, whose Vite configuration required a development
APP_URL even when emitting portable static assets. Two permanent environment
cases first failed for missing/invalid server addresses. Build configuration now
uses the App root without reading a server address; development and preview keep
strict APP_URL validation. The environment suite, complete App units, lint,
typecheck, naming and an actual production build with empty APP_URL pass.
This changes build admission only, not a runtime Inspector owner or product flow.

The CI browser harness now owns its Vite process and an explicit test address,
refuses occupied ports and closes the process after the suite. Local visual
review continues to use the configured running server. A permanent regression
first detected the absent CI server contract. All 74 App tests, lint, types and
naming pass. The complete owned-server rehearsal passes 32 browser cases with
zero skips/retries and no remaining listener on its temporary port. One earlier
sharing-dialog assertion failed during the first rehearsal; the unchanged oracle
passes both alone and in the final stable-source full run. No retry was added.

A7 integration completed on 2026-12-01: PR #385 merged into main as
`478189c13dc4a48bf620c131aff6cc9e8c84b1b0` after all 24 required CI checks passed
on head `7e8e521d37dffc782307f11659fc507a2215adb0`. Unselected checks remain
explicitly skipped by the scope contract. SDK delivery continues in its separate
plan and pull request; no registry publication or deployment was performed.


### A6 shortcut input correction - 2026-12-01

The manual follow-up reproduces a missing Input System integration: the React
view compared keyboard characters, so Traditional Chinese layout tool and edit
keys failed while the existing English-only browser test passed.

Bounded correction: App shortcut configuration, Feature registration, workspace
lifetime, toolbar hints and their direct unit/browser/SDK consumers. Use Core's
public keyMap, registerInputKeyCombinations and defineFeature, following Design's
held-key admission and immediate history route. Input owns physical-key
normalization; App admission excludes editable/modal targets, composition,
foreign hosts and unwanted modifiers; Feature invokes the existing controller.
Workspace teardown unregisters input and Core drains its Feature. No new
Framework behavior, dependencies, saved identities or keyboard layout is added.
New runtime-only identifiers live at the App shortcut configuration owner.

Intent step: preserve current keys, field/modal isolation, read-only command
policy, gesture cancellation, one Undo per edit, clipboard activation and SDK
isolation. Compose owns registration/teardown; present consumes the same tool
key descriptors and removes its parallel DOM keyboard handler. Formal red cases
cover Chinese tool/edit keys and mounting/disposal. Required focused gates are
shortcut/workspace tests, keyboard and transform browser cases, SDK consumer
isolation, App type/lint, naming and Flow validation. Stop after these cases
pass and the live 5198 instance serves the correction; unrelated owner audits
and full repository validation are excluded.

Bounded iteration review: Core closes registration at start, so compose creates
the controller and registers its Feature before awaiting session.start; room
activation remains after startup. The real browser now passes all nine Chinese
tool keys. Remaining test corrections are evidence boundaries: dispatch into
the actual canvas rather than its foreign host, await each Feature/React turn,
and assert duplicate object count rather than an unspecified navigation order.
The first red run already proves absent duplicate behavior (one object remains).
Next gates stay on workspace lifecycle, physical edit/history keys and input
isolation; no product fallback or unrelated implementation is introduced.

The clipboard regression now verifies the exported canonical node identity after
one Undo: the original remains and the pasted copy is absent. This strengthens
the old status-text assertion, which prescribed an empty selection rather than
the document result. No selection implementation was changed to satisfy it.

Correction qualification: 10 workspace/embedded cases, 10 focused browser cases
and 3 packed-consumer cases pass. Chinese physical tool/edit keys, English
shortcuts, native clipboard identity after Undo, transform cancellation, text
composition, editable/modal controls, host/board isolation, read-only tools,
React development/production mounting and retired-controller isolation are
covered. App types, changed-file lint, naming, SDK build and Flow admission pass.
Evidence is retained at main-repository `tmp/whiteboard-input-shortcuts/`.
Compose, intent and present carry current scoped source/proof observations. This
follow-up does not requalify the prior whole-product integration claim; that
integration observation remains stale rather than relabeling the old full run.
The initial correction was qualified locally without a new PR. On 2026-12-01,
Asa authorized a dedicated worktree, push, PR and merge after required CI passes.
Delivery remains limited to this shortcut correction and its direct consumers;
registry publication and unrelated implementation remain excluded.

The dedicated delivery worktree is based on main `bd93b3462`. All ten transferred
implementation/test/contract files match the reviewed local correction; only
this plan adds delivery authorization. The same 10 workspace, 10 browser and 3
packed-consumer cases pass there, along with App/SDK builds, changed-file lint,
naming, Flow admission and dependency security audit. Delivery evidence lives
at main-repository `tmp/whiteboard-input-shortcuts/delivery/`. The temporary
5199 browser-test server is owned and closed by Playwright; 5198 stays available
from the original manual-test worktree. Required remote CI remains the merge gate.

## Free v0.1.0 final qualification - 2026-12-01

Asa requested completion of the free version, excluding SDK publication and
website updates. This continuation qualifies the already merged App and SDK on
base `6cc95a360d777870d6f0fb184896ae9f0fc39120`. The SDK remains 0.1.0 and MIT.
The separate SDK extraction is implemented and merged in PR #387; shortcuts
merged in PR #389 and quiet save feedback in PR #390. Historical progress above
records those earlier checkpoints and does not describe current open work.

Bounded scope: App/SDK documentation, current Flow evidence, separate plan
closeouts and direct generated guide consumers. Discovery is limited to the
current App product contract, SDK P3 acceptance, App and installed-consumer tests,
current guide claims and references to these two plans. No new runtime feature,
public API, dependency, browser-support promise, license or document format.
Failures in these existing free-version gates must be resolved at their owner.

Run the complete App unit/browser suite (including ordered collaboration and
100/1,000/10,000-object budgets), SDK build and all 18 installed-consumer cases,
scoped lint/types, dependency/security checks, current Flow admission, generated
guide checks and closeout/reference tests. Inspect actual Chrome screenshots
from the same 5198 review server. Review the exact qualified source before each
plan moves; App and SDK retain separate closeout PRs. Stop after these PRs pass
required CI and merge. Publication, website updates, customer research, new
commercial terms, advanced deferred features and device expansion remain excluded.

Review found only documentation/evidence drift: App indexes still describe an
unstarted SDK, the SDK quickstart names removed save text, and App integration
evidence predates the save-feedback change. The SDK's unchanged current product
and five-role contract now has a stable owner at `docs/ai/sdk/whiteboard.md`, so
archiving implementation history does not retire or alter the active contract.

Final qualification passed on the current free-version source: 93 App unit and
integration tests, 39 Chrome E2E cases (no failures, skips or retries), and all
18 installed SDK cases. Direct preservation gates passed 27 Preset group,
21 Design hierarchy and 6 Render resource tests. The first Design invocation
needed its declared AI-runtime build; after that build, both selected files pass.
App build/types, App/SDK lint, naming and dependency admission pass. Security
audit passes with retained indirect-only findings under the repository policy.
The generated Skill guide matches its source; 62 contract checks pass, with the
unrelated opt-in real installer test skipped. Both selected local delivery gates
pass in `tmp/local-validation/751abe9c-4e81-45f8-bd2d-195947eba3c6`.

Measured 100 / 1,000 / 10,000 mixed objects: import 338 / 891 / 5032 ms;
acknowledged edit 38 / 59 / 117 ms; recovery 286 / 679 / 3335 ms. All formal
budgets pass. SDK runtime is 629,471 bytes gzip. These are local measurements
and do not establish a 40,000-object or cross-device performance guarantee.

Actual screenshots inspected: desktop properties; 320px title, share and save
popovers; persistent failure/retry; enlarged shape styles and selection corners;
installed 320px example and the AI ticket before teardown. Post-disposal blank
consumer screenshots are cleanup evidence, not a UI acceptance claim. Artifacts
remain in `tmp/free-completion/browser` and `tmp/whiteboard/consumers`; commands
and full summaries remain in `tmp/free-completion`. Both current Flow evaluations
are done. Review server PID 65436 serves this worktree at
`http://127.0.0.1:5198`, preserving the existing room directory and browser origin.

## Closeout

Completed: 2026-12-01
Reviewed source: 6ec7fdbb090e8e5831bf95f4e53a6ff1cd96e31f
Outcome: the free App is implemented, integrated and qualified; 93 App tests, 39 Chrome E2E cases, 18 installed SDK cases and 54 shared-owner regressions pass. Current Flow evaluations are done. See the final qualification section for logs, screenshot review and measured budgets.
Decision: accept the existing desktop Chrome App contract and delegated UI/UX/DX review. SDK extraction is implemented and separately owned; registry publication and website updates remain deferred.
Exit criteria: canonical editing, styles, transforms, input/IME, local recovery/assets, portable transfer, ordered collaboration, responsive UI and bounded-work cases pass on the reviewed source; documentation and current evidence agree.

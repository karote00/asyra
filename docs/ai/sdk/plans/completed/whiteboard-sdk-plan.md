# Whiteboard SDK Extraction Plan

Status: SDK v0.1.0 implemented, qualified and merged in PR #387. Updated: 2026-12-01.
Final free-version qualification and plan closeout follow below. Registry
publication remains a separate operation.

The App owns canonical whiteboard behavior. This SDK owns embedding, typed host
extensions, UI composition, provider adapters, isolated instances, packaging,
clean-consumer verification and commercial distribution. It must consume the
App public workspace boundary without forking its domain behavior.

Prerequisite: [Whiteboard App completion](../../../apps/asyra-whiteboard/plans/completed/whiteboard-app-plan.md),
including collaboration, owner-tested performance and delegated App review,
followed by its qualified main integration.

## Direction and commercial hypothesis

Build `apps/asyra-whiteboard` as the first real product. It owns whiteboard
semantics and exercises storage, transactions, rendering and extension seams.
Then build `sdk/whiteboard` from the App's public embeddable workspace. The App
becomes a reference consumer of the same exported composition. Keep one source
of whiteboard behavior; extraction must not fork App and SDK implementations.

The commercial value proposition is a customizable embedded whiteboard with
host-owned data and deployable collaboration. Design remains the vector editor;
Canvas remains the lower-level binding. Differentiate through proven integration
quality, domain extensions and measured behavior, not an unverified speed claim.

Proposed packaging, subject to customer and owner review:

- Evaluation/development access with complete examples and local persistence.
- Commercial production SDK license with custom nodes, branding/UI control and
  self-hosted integration; price metric (organization, product or deployment)
  remains open. Do not assume per-seat or per-end-user charges.
- Enterprise support, maintenance commitments and deployment assistance only
  after support capacity is established. Managed hosting is a later product.

Interview 3-5 potential design partners before freezing public API and pricing.
Validate their first use case, required node types, storage/security constraints,
integration time, alternatives, willingness to pay and procurement expectations.
Measure time to first editable board, first saved custom node, successful
production pilot and support effort per integration. These are proposed research
activities, not outreach authorized by this task.

Current `sdk/design/package.json` declares MIT. This plan changes no license and
must not imply that an existing permissive distribution becomes restricted.
The new SDK's commercial differentiation and distribution boundary need explicit
owner review, including source availability, evaluation rights, notices,
transitive licenses, redistribution, offline behavior and update/support policy.
Do not implement a license server or gate access to existing user documents
before those terms are decided. Preserve read/export recovery under any proposed
entitlement failure policy.

Official comparison sources, checked 2026-11-30:
<a href="https://tldraw.dev/faq" target="_blank" rel="noopener noreferrer">tldraw FAQ</a>
and <a href="https://github.com/tldraw/tldraw" target="_blank" rel="noopener noreferrer">official SDK repository</a>.
They establish the relevant product pattern: embeddable editor, custom shapes/tools
and optional self-hosted multiplayer, with commercially licensed source availability.
They do not establish Asyra's license, feature parity or an exact pricing model.
Recheck current terms before making any competitive price comparison.

## P3 - Extract and prove the SDK

Status: implementation, qualification and main integration complete. Owner: Whiteboard task owner. Version: `0.1.0`.
Asa authorized implementation, a separate worktree/PR, and merging after all
required CI passes on 2026-12-01. App PR #385 merged as
`478189c13dc4a48bf620c131aff6cc9e8c84b1b0` after 24 required checks passed.
The SDK branch is rebased onto that main source; its implementation, fixtures,
packaging and offline guides are byte-identical to their qualified pre-rebase
source. App and SDK retain separate PRs.

### Bounded contract

Deliver `@asyra/whiteboard` with a plain JavaScript mount, optional React binding,
typed editing and observations, schema-defined custom nodes, configurable UI,
local autosave, host storage/assets and ordered publication handoffs. The App
public workspace owns the actual session, Features, rendering and UI. The SDK
only owns host embedding, lifecycle and distribution; do not fork board logic.

Allowed owners: `apps/asyra-whiteboard` public workspace and its direct App
consumers/tests and directly changed App workspace contracts/Flow references; `sdk/whiteboard`; `fixtures/whiteboard`; this plan and its flow;
SDK public documentation/indexes; direct workspace/build/CI/release declarations.
The dependency validator and its focused regression own the necessary distinction
between unpublished build inputs and shipped SDK examples/AI instructions.
The task-context owner-path validator and regression are included because the
existing SDK plan namespace must be usable in the required PR association.
No changes to Design or Framework runtime semantics, new external dependencies,
license enforcement, registry publication, managed backend, pricing, customer
outreach, arbitrary custom rendering engines, general CRDT or selective Undo.
Existing declared dependencies and their tools suffice.

Preserve existing App cases, document identities/version, ordinary Undo,
geometry, binding work counts, responsive UI, local recovery and ordered room
collaboration. The fixed discovery set is the current App session/controller,
projection, persistence/admission, UI composition and their tests; Design public
workspace/build/packed-consumer implementation; SDK release and CI registration.
After the first implementation edit, inspect only these owners, direct consumers,
formal failures and the final diff.

### Product and developer contract

- `createBoard(container, options)` returns an awaited editor; invalid detached
  or occupied containers fail explicitly. Each instance owns a same-origin iframe
  realm, as Design does, isolating framework singletons, CSS, focus and history.
  No cross-origin frame or sandbox escape contract is offered. Host CSP must allow
  the emitted same-origin script/style assets and the documented canvas styles.
- React `Board` mounts only in an effect and awaits cleanup before reuse. SSR import,
  hydration, Strict Mode, early unmount and repeated destroy must be safe. Host
  rendering never imports the bundled workspace at module evaluation time.
- App `mountWorkspace` composes one session/controller/resize observer and UI;
  standalone App supplies URL/room bootstrap. Embedded mode has host-owned
  document replacement and no App sharing/backend navigation. Default tools,
  selection, property panels, image insertion and exports reuse App components.
  UI flags and host action slots provide a supported path to custom controls.
- Public editing calls use the App Feature/common API. Selection, tool, title,
  save status, membership and individual-node observation reuse their scoped
  projections. Camera movement and unrelated field edits never serialize a full
  document or rebuild unrelated geometry. Subscribers receive cleanup functions.
- Custom nodes use stable host-defined IDs, scalar field defaults and a supported
  builtin shape/style. Persist `nodeType` and `fields` in the existing board
  property schema; no SDK-side editable model. Registration validates duplicate,
  reserved and malformed IDs/fields before startup. Fields are typed and validated
  in canonical commands, clipboard, load and remote apply. Type identity is
  immutable after creation. Unknown schemas reject startup/import before mutation;
  original input and saved data stay recoverable. Arbitrary React canvas nodes
  and custom geometry/renderers are outside v0.1.0.
- Storage consumes one initial checkpoint and ordered document publications using
  the existing App journal. Default `storageKey` uses local IndexedDB; an explicit
  host journal is mutually exclusive with that key. No key means temporary state.
  Asset repository acknowledgements precede node references. Flush/retry/destroy
  expose failures and drain actual work. Provider callbacks are owned by one mount.
- Collaboration exposes admitted publication receive and document publication
  subscription. Hosts own authentication, server ordering, durable outbox,
  acknowledgement and replay deduplication. This is an adapter seam, not a turnkey
  backend or CRDT guarantee. Received events do not echo or enter local Undo.
- Export/import use the App portable document and assets. Replacement validates
  first, waits for old teardown and rejects late callbacks; failure is observable.
  No silent clearing of local documents or destructive recovery fallback.
- Packaged declarations contain no private App paths or unresolved workspace
  dependencies. Runtime assets are bundled once per distribution, evaluated once
  per mounted frame and removed on disposal. React remains an optional peer.
  v0.1.0 retains the repository MIT license and includes third-party notices.

### Reviewed owner steps and handoffs

The architecture is recorded in [the SDK flow](../whiteboard/whiteboard.flow.json).
Review conclusion: the existing App Feature API, projection, journal and assets
supply the canonical paths. Design demonstrates supported iframe isolation and
Vite asset emission; only these concepts are reused. App URL bootstrap must move
outside reusable composition before SDK embedding. Existing admission rejects
unknown metadata, so custom schema support belongs in App commands/admission,
not a permissive SDK wrapper. The public type rollup uses the already-declared
API Extractor, keeping exact App types without publishing private dependencies.

1. **Workspace**: extract runtime mounting and shared UI; App bootstraps the same
   workspace. Inputs are attached host, opened session options and UI settings;
   output is ready session/API or startup error. Owner awaits cleanup on failure.
   Proof: existing App unit/E2E plus mount failure and teardown tests.
2. **Extensions**: admit definitions and node values before canonical changes;
   reuse scalar defaults for inference. Proof: create/edit/copy/Undo/save/load,
   invalid and unknown fields, atomic rejection and unrelated-work counts.
3. **Host adapters**: connect journal/assets/publications to the ready workspace;
   retain ordered queues and scoped observations. Proof: pending writes, retry,
   close failures, incoming non-echo, assets, two documents and replacement.
4. **Bindings**: JS and React own frame/host lifetimes, commands and UI options.
   Proof: Strict Mode/hydration, two boards, host CSS/input isolation, cleanup,
   invalid targets/options, hidden UI, actions and asynchronous cancellation.
5. **Package**: build public App entry into portable assets and standalone types;
   pack `0.1.0`, inventory contents/notices and register release/CI ownership.
   Proof: clean installed archives in dev and production, no workspace imports,
   SSR root/React import, declaration inference and runtime bundle budget.
6. **Journeys**: independently installed JS/React fixtures exercise the five roles
   below using only public package imports. Preserve source, assertions, browser
   screenshots and result summaries as formal reproducible verification.

No speculative caches are added. Existing projection/asset owners retain their
valid lifetimes. SDK observations do not create snapshot caches. Tests count
canonical saves, asset writes and per-node notifications alongside correctness.

### Five role acceptance

| Role | Public-only task | Acceptance |
| --- | --- | --- |
| Non-programmer | Follow a plain-language launch recipe and edit the ready example through labeled UI; give the packaged brief to an AI assistant | No hand-written application code required for the example; draw, rename, change fill/border, Undo and reload restore the same node; errors name the remedy |
| Beginner | Copy the documented React quickstart with a storage key | Typecheck/build succeed; visible nonzero board, editing and reload recovery in development and production; no private imports or hidden setup |
| Advanced | Add a typed ticket node, action and inspector/control using public observations | Fields infer their scalar types; invalid fields/types fail compilation/runtime; edits, clipboard, Undo and reload preserve metadata |
| Expert | Supply host journal/assets, mount two boards, receive publications and replace/dispose | Independent history/input; ordered durable writes; no inbound echo; failures surface; no callbacks or resources after awaited teardown |
| AI | Implement the packaged product brief from `llms.txt`, examples and public declarations; execute the same consumer checks | Public-only source, no invented APIs, explicit save/error/cleanup paths, typed custom node and observable UI; machine-readable commands and expected outcomes |

These are reproducible role-oriented integration tests and an agent-authored
public API exercise, not recruited human usability research or independent
cold-start model success rates. Report that limit. The AI task has no privileged
runtime APIs; tests inspect behavior and installed artifacts. Do not spawn
subagents without Asa's separate explicit request.

### Required gates and exit

App unit/integration/E2E preservation including mixed 100/1,000/10,000 workloads;
new owner tests; SDK JS/React clean-consumer development/production browser cases;
SSR/declarations; scope-sensitive local validation; naming, lint, build, dependency
and security checks; flow admission and current criterion evidence; exact-head CI.
Use one browser worker and the existing process/resource guards. Archive size
budget: 8 MiB gzip for the embedded runtime; loader and React binding each 30 KiB
uncompressed. These are v0.1.0 packaging bounds, not runtime FPS claims.

Exit only after the reviewed App-preserving SDK implementation and all five
journeys pass on the same source, documentation and release group specify 0.1.0,
the independent PR passes every required CI check and is merged. Failure in any
required case remains open. Do not substitute compile-only or workspace-linked
checks for installed consumer behavior.

## Commercial follow-up

Customer research, pricing, optional commercial terms, support commitments and
registry publication remain distinct later decisions. This engineering milestone
makes no claim that those business activities are completed or authorized.

## Collaboration extraction prerequisite

The App milestone uses Design-equivalent ordered publications, approved by Asa
on 2026-11-30. Ordinary local Undo can overwrite later remote field edits.
Evaluate selective Undo and general CRDT conflict merging separately before
making stronger SDK guarantees; transport reuse alone does not supply either.

## Current execution - Workspace owner

Inputs: attached container and opened App document session; output: one ready
workspace with the existing UI and an awaited destroy. Allowed changes are the
workspace composition, App entry/view, document action presentation and direct
mount tests. Preserve all App interactions and URL/room behavior. Extract the
existing lifecycle without changing canonical editing. Test failed startup,
resize ownership, disposal and existing App suites before advancing.

Workspace result: 73 tests, all 32 browser cases (55 seconds), production build,
types, lint and naming passed. Desktop and 320px screenshots were inspected.
A first collaboration run observed an empty local selection label during image
synchronization; the accepted App baseline, focused recheck and full 32-case run
passed without a runtime or assertion change. Retain that first failure alongside
the qualification logs; do not infer a new selection guarantee from this test.
The SDK task-context path regression failed before the validator change and the
complete task-context test suite passed afterward.

## Current execution - Extension owner

Inputs: immutable node definitions, creation values and field edits; outputs:
validated `nodeType`/`fields` in the existing board property. The session owns a
MapRegistry-backed definition registry. Common APIs admit complete field sets
before transactions; load/replay/remote admission consumes that same registry.
No new component IDs or document version are introduced. `nodeType` is immutable;
field records replace atomically while `updateFields` merges current canonical
fields. Preserve builtin shape geometry and count zero unrelated projection work.
Tests cover defaults, duplicate/unsafe schemas, invalid atomic batches, clipboard,
Undo/Redo, portable roundtrip, unknown schema rejection and inbound non-echo.

Extension result: 76 App tests pass, including one affected-node read and zero
unrelated notifications or outline rebuilds for a custom field edit. No-op field
edits add no history. Types, lint and naming pass. Clipboard, Undo/Redo, portable
reload and invalid inbound field checks use the ordinary canonical pipeline.

## Current execution - Host adapter owner

Inputs: initial portable document or journal checkpoint, registered schemas,
optional asset repository and ordered publication listeners. Output: a public
editor facade over the mounted App workspace. The App owns provider opening,
load validation, delta filtering, scoped observations, exports and live read-only
policy. Public callers never receive Core/controller or mutable projection maps.
Await journal and asset close callbacks; failures remain visible. Tests exercise
journal startup/recovery and queue work counts, subscription cleanup, assets,
read-only commands and an inbound non-echo. UI actions use the same Feature API.

Adapter result: 81 App tests, types, lint and naming pass. Provider close failures
are observable and do not poison the next mount: the permanent regression failed
before correcting the session retirement barrier, then passed. Invalid stored
checkpoints remain unchanged, callback failures do not stop durable writes or
other observers, and disposal awaits journal and asset acknowledgements.

## Current execution - Package asset prerequisite

Inputs: the admitted App public facade. Outputs: one portable runtime/style asset
set and standalone exact App declarations. The package builder owns this slice;
its output is the existing flow's prerequisite for the binding owner. Implement
and verify this bounded prerequisite before the complete installed-package gate.
Public package identity is `@asyra/whiteboard` at `0.1.0`; internal runtime identity
is `BoardWorkspaceRuntime`. Existing document and storage identities are unchanged.

The binding will provide host-owned `header`, `footer` and `sidebar` action slots
around the isolated canvas. These use separate grid tracks, so custom controls do
not overlap the App toolbar. A replacement creates and validates a candidate
instance before retiring the current instance. Replacement opens a new temporary
board unless the caller explicitly supplies a new storage destination; the prior
saved board is never overwritten. Reusing live provider objects or the current
storage key is rejected. Schema definitions and presentation remain configured.

Asset prerequisite result: the App public entry builds to two portable assets;
the runtime is 628,102 bytes gzip, below 8 MiB. The standalone declaration rollup
contains no workspace imports. The builder rejects forbidden backend/AI modules.

## Current execution - Binding owner

Inputs: attached host, typed options and the qualified runtime asset set. Outputs:
a facade whose commands resolve the current isolated instance, durable observer
registrations, host slots and awaited replacement/disposal. Allowed implementation
is `sdk/whiteboard/src` and build inputs. Keep provider admission in the App;
only enforce host/lifetime and replacement ownership here. No global host key
handlers, no editable snapshot cache and no duplicated geometry. Validate with
real browser consumers, Strict Mode/SSR and declaration inference before closure.


## Final owner review and qualification

The six SDK owner boundaries are implemented. The final App-preserving slice
rejects malformed UI flags before opening providers; its permanent regression
failed first. An old provider close error is still returned to the host, while an
already validated replacement in its independent realm stays usable. Failed
App teardown remains an error; resetting the retired Core permits an explicit
fresh mount without preserving failed session state. Update only the matching
App lifecycle/public-seam contract references for this extraction.

Final local results: 86 App unit/integration tests, 32 App browser cases with
zero failures/skips/retries, and 18 independently installed SDK consumer cases
pass. All five role journeys run; JS and React cover development and production,
SSR import/hydration, Strict Mode and early cancellation. The AI exercise is a
public-only agent-authored implementation, not an independent model benchmark.
Types, lint, release/task-context/CI-owner tests (93 cases) pass.

At 100/1,000/10,000 objects, browser import took 328/715/3915 ms, an edit took
36/46/76 ms, and recovery took 268/507/2999 ms. These are observed qualification
measurements within the formal App budgets, not a cross-product performance claim.
The bundled runtime is 628,195 bytes gzip; no backend/AI runtime enters the bundle.
Installed declarations contain no workspace imports and production module
inventories stay within the clean consumer. Bundled licenses are retained.

Inspected actual screenshots from APP_URL=http://127.0.0.1:5199 and the recorded
consumer URLs: desktop properties, sharing, 320px title focus/toolbars, transform
corner detail, installed mobile example, and the AI ticket controls. Expected
selection/overlay states, readable controls and non-overlapping layouts match.
The temporary consumer URLs and screenshots are recorded in
`tmp/whiteboard/consumers/results.json`; App images are under `test-results`.
Logs use the `.yarn/whiteboard-sdk-final-` prefix. Broad local/remote delivery gates
and the main rebase remain open; these focused results are not merge approval.


The dependency gate found that its private-build rule only admitted packages
shipping `dist` and Markdown, rejecting an SDK that also ships examples and
`llms.txt`. Formal tests reproduced this. The validator now derives private build
ownership from explicit package files; published build inputs, ambiguous globs
and ordinary source/example imports still require production dependencies. No
App dependency is added to the consumer archive and no package is exempted by name.

The shared gate also detected the SDK overview's stale offline Skill copy. Its
direct bundle consumer now includes the Whiteboard guide/version and a permanent
SDK-route assertion; generated files use the maintained generator. The source
candidate is Skill 0.1.21; no installed Skill or registry release changes.
The existing host-owned inbound durability contract is now explicit in the
public guide. The expert installed-consumer case persists a received publication,
reopens from its host journal and verifies recovery without echo or local Undo.
No runtime sync semantics or generic CRDT behavior is added by this clarification.

### Binding review - host cancellation

The final public-options review found that React replaces the host's AbortSignal
with its own unmount signal. The bindings step owns both lifetimes and must honor
either cancellation. Inputs are the initial host signal and React mount lifetime;
output is cancelled startup or a disposed editor with no stale ready callback.
Limit changes to the React binding and its installed-consumer lifecycle fixture.
First prove failure for host abort during provider startup and after readiness,
then link cancellation without changing the JS/App provider owners. Verify both
development/production and existing Strict Mode/unmount cases; rerun applicable
local delivery gates and refresh the matching flow evidence. Review confirms the
current binding contract already requires this behavior; no API expansion.

Both new cancellation cases failed against the packed old binding, then passed
after linking the host signal to the React lifetime. All 18 installed-consumer
cases pass, including prior Strict Mode, hydration and cancellation behavior.
All seven selected local delivery gates pass on the completed binding and latest
App CI integration: `tmp/local-validation/dc452108-d03b-4025-b9d0-c0a5bdd77bad`,
with source identity verified. The clean-CI consumer launch also reproduced a
missing default Chromium executable; the harness now explicitly uses installed
Chrome in CI, matching Design. All 18 cases pass without PLAYWRIGHT_CHANNEL set,
with the existing software WebGL flag and owned browser cleanup. No browser or
dependency was installed. Logs retain both the failed launch and successful suite.

## Free v0.1.0 completion - 2026-12-01

SDK PR #387 merged as `b2d664b8a5698c654cbef135c24f6046f4d489ee` after all
required checks passed. The latest integrated free version includes the App
shortcut and quiet save-feedback follow-ups from PRs #389 and #390. Historical
open-delivery notes above describe those earlier source checkpoints.

Asa requested all free-version work completed while deferring registry
publication and website updates. The unchanged product and five-role contract
is maintained in [the current SDK contract](../../whiteboard.md); this plan retains
implementation history. Version 0.1.0, MIT, desktop Chrome qualification, ordered
publication semantics and public API boundaries remain unchanged.

The final same-source run passes 93 App tests, 39 Chrome E2E cases, 18 installed
SDK cases and 54 direct shared-owner regressions. The package exercises every
role in development/production, real archive installation, declarations, SSR,
React hydration/Strict Mode, cancellation, durable providers and independent
boards. The runtime is 629,471 bytes gzip. Both App and SDK Flow evaluations are
done. Types/builds, lint, naming, dependencies, policy-based security audit,
generated guides and the two selected local delivery gates pass. Evidence is in
`tmp/free-completion`, `tmp/whiteboard/consumers/results.json` and
`tmp/local-validation/751abe9c-4e81-45f8-bd2d-195947eba3c6`. Screenshots include
the actual installed example and `ai-ticket.png` before teardown. These prove
repeatable role workflows, not recruited-human or independent-model success.

The App and SDK closeout PRs own their remaining exact-head CI and integration.
The free-version engineering milestone has no remaining feature or developer
workflow gap within this contract. Publication, website changes, commercial
research and additional browser/device qualification remain separate work.

## Closeout

Completed: 2026-12-01
Reviewed source: 466f778f2e989b0ad764caa5f249668770404d42
Outcome: the free MIT SDK v0.1.0 is implemented and integrated in PR #387; final combined qualification and App closeout merged in PR #391 after seven applicable checks passed. The reviewed tree matches the qualified source exactly.
Decision: accept the existing JS/React, typed-node, host-provider, instance-lifecycle and five-role contract. Registry publication and website updates remain deferred; no version, license, API or runtime behavior changes during closeout.
Exit criteria: all 18 installed-consumer cases, 93 App tests, 39 Chrome cases, 54 shared-owner regressions, builds/types/lint, dependency/security policy, generated guides and current Flow criteria passed. Screenshots and performance evidence are retained in the preceding final qualification record. No free-version feature or developer-workflow obligation remains open within the current desktop Chrome contract.

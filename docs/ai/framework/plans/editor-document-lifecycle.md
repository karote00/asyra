# Editor behavior and document lifecycle

## Task - align the three editors

PR 457 follow-up to [presentation and commit](presentation-lifecycle.md).
The PR owner retains closeout. Start from the reviewed local candidate on
`80f4f305c`, including its uncommitted history and presentation changes.
Framework and App development only. Keep the candidate local for review.

Scope covers Factory transaction delivery, existing collaboration and
persistence composition, the Design reference socket and document service,
Design, Whiteboard and BIM, their scenario files, direct tests, public
contracts and verification scripts. Remove remaining mandatory Flow Inspector
instructions in the identified agent guidance. Preserve optional tool sources,
historical evidence and unrelated work. Do not change SDK, CLI, releases,
websites, third-party dependencies or public transport semantics incidentally.
Run only scoped gates. No commit, push, deployment or merge.

The current workflow uses code, scenarios and executable checks. No Inspector
is required. Keep App behavior contracts with their projects and shared
contracts with the owning package. This plan records decisions and results.

### Review follow-up

Keep the current development boundary. Compare the pre-extraction Design
session with the shared session under interrupted transmission and page
loss. The approved follow-up separates ordered retention and delivery.
Preserve the source acceptance boundary and test lost replies separately.

For the approved fixes, exercise each failing path before implementation.

- Interrupt IndexedDB retention in each new socket editor. Use the actual
  retry control, require durable preparation before reopening and check the
  result from another browser context.
- Fail a Whiteboard asset upload with HTTP 503. Require an actionable error,
  ordered retry on the same session, peer visibility and preserved Undo.
- Use two BIM tabs on one browser document. Reject stale increments and
  checkpoint replacement atomically, including equal-length journals.
  Verify explicit reopen and a subsequent edit.
- Exercise conflicting public file names against the reference service and
  verify distinct storage keys, including escaped names.
- Audit scenario bindings against executable assertions. Replace unrelated
  evidence, verify negative cases and rerun the three project mappings.
  Run focused owner tests, type checks and formatting for the edited paths.

## Reviewed flow and invariants

1. User intent enters the App Feature and common API. Props and Scene Tree
   own canonical values. Computed presentation is local. Animation and preview
   never enter document storage. Keep one intended Undo action, a default
   50-action capacity per Factory, and synchronous owner settlement.
2. Only a successful outer document transaction releases ordered shared
   publications. Preserve independent history grouping, filtering, origin,
   delivery IDs and structural order. Rollback, selection and empty changes
   do not enqueue a document. Undo and Redo submit their own committed changes.
3. A logical submission may require ordered publication windows, codec chunks
   and many socket frames. Factory already groups progressive slices. Design's
   transport understands SEND_PUBLICATIONS and its server reserves consecutive
   sequences after validating the entire request. Trace the real App outbox,
   worker, source acceptance, remote application and backend before changing
   delivery. Preserve capacity, backpressure, failure and retry guarantees.
4. Each App uses the same document session contract. It opens a validated
   checkpoint, applies a contiguous accepted tail, reconciles local pending
   work, then admits live edits. Shared runtime owns ordering, acknowledgement
   and lifetime. App adapters own schema, assets, credentials, geometry and
   transport configuration. Explicit portable export is separate from autosave.
5. Preserve replaceable publication source and provider, isolated editors,
   local editing with disconnected transport, error reporting, read-only
   admission, durable reload and disposal. Never achieve better measurements
   by bypassing persistence or applying a parent transform to selected leaves.

## Implementation and acceptance

### 1. Project-local BDD

Inventory current Design features, executable registrations, Whiteboard and
BIM behavior and relevant guides. Move active Design scenarios to the owning
project, correct contradictions with accepted behavior, and bind each scenario
to a distinct runnable test. Extra tests are valid. Reject missing, duplicated
or stale mappings and prove negative collection. Keep runtime and CLI source
boundaries intact. Cover the shared editing and document scenarios in all
three Apps. No stand-in tests that only inspect labels.

### 2. Stable cross-App scenarios

Record a versioned matrix with owner, fixture, selection, operation, observable
outcome, test selector and measurement method. Cover single and multiple
selection, full 40,000 and 39,999 independent leaves with stationary siblings,
containers, move, resize, rotate, cancellation, Undo, Redo, reload and isolation
where supported. Include Whiteboard 1,000 live connections, Design vector editing and
group behavior, BIM multi-101 and grouped members. Separate unsupported
features from failures. Validate fixture and run identity before comparison.

### 3. Property ownership and identity

Trace edits, schema admission, serialization, load and publication replay in
each App. Use declared scalar fields for independent changes and child
relations for independently owned entries. Keep coupled rotation values
atomic. Preserve IDs across checkpoint, reload and subsequent update, delete
and Undo. Verify narrow updates, invalid input rejection, unchanged sibling
identity, and geometry, transform and asset round trips. A codec cannot
mint different replay targets or rebuild the whole document per edit.

### 4. Common document lifecycle

Exercise the current shared packages before adding contracts. Reuse Core
validation, load, explicit save and remote canonical application. Use one
owner for checkpoint, ordered incremental edits, pending acknowledgement,
failure state, close and recovery. Verify actual capture and replay counts,
including zero full snapshots on ordinary editing, preservation of the live
document on invalid input, no echo or new local Undo on bootstrap and correct
state after disposal, switching files and reconnect.

### 5. Transaction submission

Test an ordinary edit, nested edits, repeated-field updates, grouped physical
transactions, progressive windows, split frames, late failure, Undo and Redo.
Require one logical submission per successful document transaction in the
default App path, independent of physical frame count. Check exact ordering,
no early delivery, distinct identities, bounded transport, duplicate retries,
interrupted upload, acknowledgement loss, sequence gaps and recovery. Use
supported APIs and genuine final boundaries. No timers or inferred flushes.

### 6. Reference backend integration

Run the real service with isolated files. Verify each App with two clients,
restart, accepted tail replay, offline pending updates, acknowledgement and
failure, read-only behavior and file separation. Validate data and authority
on the server. Keep provider injection and local operation available. Check
image assets and BIM geometry independently from base field changes.

### 7. Integrated verification and review

Run focused unit, contract, Chrome, type, lint and build checks for touched
owners. Run the fixed performance scenarios on the same candidate and record
item and connection counts, persistence mode, environment, sample counts,
first movement, frame intervals and missed frames, release to commit and
next frame, Undo and Redo. Use repeated trials and compare median and tails
to the prior measured candidate where comparable. Target sustained 60 Hz.
Report shortfalls and diagnose work by owner. Functional checks use observable
completion, without machine-dependent time thresholds. Review incremental
work counts, invalidation, data loss, regression risk and scoped changes.
Keep evidence in the main checkout under `tmp/pr457-editor-lifecycle/`.
Do not mark a step complete with uncovered cases or compare unlike workloads.

## Progress

The seven development steps have local implementation and verification
evidence below. The reviewer owns acceptance. Sustained 60 Hz remains an
open performance target. Keep the measured shortfalls visible.

| Step | Owner and local result                                                                                                                                                                                                                                                                                                  |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Design owns its browser features in `apps/asyra-design/e2e` and its shared AI runtime contract in `apps/asyra-design/bdd-features`. Whiteboard and BIM own theirs in their own `e2e` directories. Factory owns the eight Undo conditions in `packages/factory/bdd-features/undo-history.feature`.                       |
| 2    | Collection links 228 Design, 20 Whiteboard and 19 BIM scenarios to distinct primary tests. Compound scenarios require 34 additional bindings. Negative cases cover missing, duplicate and orphaned targets. Factory also compares each scenario title with its executable table.                                        |
| 3    | Props owns stable property identities. BIM saves and restores the member-to-component IDs. Position axes and Fill color and opacity are independently addressable. Coupled rotation retains a single owner. Storage and public model shapes stay independent of these field names.                                      |
| 4    | All three Apps register the same optional document session on Core. The App admits its domain data. Collaboration owns ordered replay, the pending queue and source settlement. The default browser stores use checkpoints plus increments. An embedded snapshot-only storage contract still requests whole-file saves. |
| 5    | The real outer settlement is the sole trigger for transaction-scope publication. The existing window observer remains available. A grouped Undo action may contain multiple physical transactions. Acknowledged network submissions are independent of the default 50-action local history bound.                       |
| 6    | Two-browser tests, service restarts, file isolation and asset checks exercise the reference backend. The service is a public example. Origin checks and file separation do not replace user authentication.                                                                                                             |
| 7    | The scoped tests, reproducible commands and three-trial results below separate frame cadence, commit work and durable recovery.                                                                                                                                                                                         |

The working branch inherited the removal of mandatory Flow Inspector
rules. The older repository checkout still carried those rules in
`AGENTS.md` and linked workflows. The local guidance cleanup there is
separate from the runtime candidate. No optional tools or historical
reports are required to verify this plan.

### Implementation decisions

The server recognizes plural publication requests, but the interactive
provider verifies exactly one proposed identity and one accepted sequence.
Preserve this invariant. A Factory subscriber can opt into transaction
scope at the actual settlement boundary. Its publication retains the first
window identity and the ordered slice objects. Per-window observers retain
the existing behavior. The document codec still chunks bytes and the server
still batches persistence independently. No status correlation or timer.

Lift the existing Design socket client, decoder and outbox into the optional
document entry of Collaboration. Keep the server in its reference project,
its wire entry independent from browser imports, and editor runtimes and
diagnostics injected per session. Use one active controller per instance.
Test real bootstrap, ordered catch-up and source settlement with the same
service, exercising each schema through the corresponding editor.

### Review of image delivery

The original room scanner reads raw property deliveries. Socket frames carry
prepared operations. A creation embeds its components in element creation
and a restoration embeds them in the subtree snapshot. Inspect all component
sources and field updates before upload and receive, and hydrate checkpoints
before Core admission. Verify upload precedes acceptance, both new and existing
clients decode the right image, and a second file cannot read that asset.

### Review results and ordered local retention

The pre-extraction Design session at `80f4f305c` has the same lifecycle
source as the branch base `0cb171e38` and the inspected main snapshot
`b1be95f94`. The combined retention and send queue is visible as early as
`e7caee8a2`. Only the pre-extraction build and the current candidate were
run in the initial experiment blocking outbound socket traffic.

| Chrome check                                                                                                | Result                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stop the service after an accepted first edit, make an offline edit and restart                             | All three Apps recover two edits in a new browser.                                                                                                                                                                              |
| Keep the socket open, block outbound traffic for the first creation, then create another independent object | Before the fix, old Design and all three candidate Apps showed two objects and two Undo entries. Only one publication reached IndexedDB. Leaving before acceptance and reopening left one object and no pending record.         |
| Reject IndexedDB writes and retry from the editor after capacity returns                                    | Whiteboard and BIM reopen after successful local retention. An independent client sees the saved object. Design passes its prefix recovery and Reset checks.                                                                    |
| Fail two image PUTs with HTTP 503                                                                           | Whiteboard displays a retry action. A third attempt succeeds in place. The peer sees one image and then the original client's Undo.                                                                                             |
| Concurrent BIM writes, deletion in a different tab, or equal-length checkpoint replacement                  | The stale writer cannot advance the journal or replace the checkpoint. Explicit reopen permits subsequent edits. The numeric sequence at key zero is unchanged. A separate generation at key minus one advances on replacement. |
| Design opens a name matching a Whiteboard key                                                               | The reference service returns distinct documents. Design opening and Reset use the same escaped key, including already escaped input. Existing records are not migrated.                                                        |

#### Ordered retention and delivery - bounded regression

The blocked socket row describes the baseline. A second commit waited for
the first network acknowledgement before it could enter IndexedDB. Reuse
the document outbox's ordered storage operations and reserve a separate
ordered delivery slot per Factory publication. Start retention immediately.
Send only a durable prefix, keeping confirmation at the caller's boundary.
Keep the existing record format, document generations, publication identity,
transaction scope, conflict isolation, retry and teardown. No new browser
protocol, App-local queue or SDK change is in scope.

The lost acknowledgement regression also failed after the two writes were
retained. Closing the last tab retires the room, which lost the identity
of a publication already applied in the checkpoint. Reuse the reference
store's existing per-generation publication sequences when opening a room.
Only for a matching identity, ask the existing materializer to verify the
stored content and generation without applying any changes. Keep document
decoding out of the socket relay. Verify mismatched content, unknown IDs,
Reset isolation, unchanged public checkpoint responses and retry after
room retirement. The outbox's recovery view includes volatile evidence
after a failed write. Limit delivery at the session's successful append
boundary so recovery evidence remains available.

1. Cover an unfinished write, a blocked first send, a persistence request
   between edits, and subsequent delivery in order. Check local safety
   separately from network idle and server durability.
2. Bind App-local BDD in Design, Whiteboard and BIM. Interrupt delivery
   before acceptance and with the acceptance reply withheld. Create a second
   object. Read both ordered records back from IndexedDB before navigation.
3. Reopen using the same storage, drain both records and compare both IDs
   in an independent browser context. Require exactly two server sequences
   and no replay in local Undo history.
4. Review the shared session and outbox plus direct App consumers. Run the
   affected lifecycle, recovery and browser cases, scenario discovery,
   scoped type checks, naming, formatting and lint. Keep changes local.

#### Ordered retention - local verification

The six new Chromium cases failed before the fix with one retained entry
for two objects. Afterward, both the proposal interruption and lost final
reply passed in each editor. The latter waits for durable sequence one
before closing the last tab. After recovery, each editor and a clean client
had the two original IDs, no pending records and no Undo entries. The
durable sequence and the fresh client's head were both two. A separate
Chrome run blocked outbound bytes at a TCP relay and confirmed two pending
entries before leaving and two objects with zero pending after reopening.

- 69 lifecycle and outbox checks cover pending writes, confirmation order,
  interruption during an upload, and edits arriving during reconnect
  validation. 30 persistence checks and nine socket cases include room
  retirement, identity conflicts and Reset.
- The focused Design suite passed eight browser cases, Whiteboard five
  and BIM four. All three passed the service restart check. Scenario
  discovery found 273 distinct bindings across the three Apps. Discovery
  does not run every Playwright or Vitest case.
- Build the reference socket and backend together. On room creation only,
  the backend supplies the publication sequence index. Its size scales
  with the retained publication count. An index hit requires a read-only
  content check. Ordinary sends still use the existing persistence queue.
  Local protection starts at the successful IndexedDB write. Server
  acceptance remains distinct from a durable backend checkpoint.

Local evidence under `tmp/pr457-document-retention/` includes
`case-tests.log`, `backend-with-types.log`, `socket-tests-final.log`,
`design-final.log`, `whiteboard-socket-final.log`, `bim-socket-final.log`,
`recovery.log`, `held/held.log`, `bindings.log` and `lint-final.log`.

### Scenario matrix v1

App scenarios live in `e2e/*.feature`. The Design AI runtime contract is shared with source tests in CI and lives in `bdd-features`. Run
`node scripts/editor-scenarios.mjs apps/asyra-{design,whiteboard,bim}/e2e apps/asyra-design/bdd-features`.
Each scenario owns a distinct `# Test:` binding. Put required supplemental
`# Also:` bindings directly above it. The command executes named Node tests
and discovers Vitest and Playwright registrations. Run the guarded endpoint
separately for actual budget evidence. The review did not repeat the
7,076-element or maximum-detail performance runs.
Record mode, browser, resolution and exact run input with each observation.
The unit is a physical gesture. Check stationary elements and every changed
member after synchronous release, Undo and Redo before accepting a timing.

| App        | Test selector or command from App root                                                     | Contract                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Design     | selection, group-interaction, properties, undo-redo                                        | Click, marquee, move, resize, rotate, cancel, history, reload                                                                |
| Design     | pen-tool, collaboration, render-delta-performance                                          | Vector preview, geometry invariance, ordered peer history                                                                    |
| Design     | taipei-area-drag-performance with DESIGN_AREA_DRAG=1                                       | Full recorded Taipei selection with file-backed socket, count measured from source                                           |
| Whiteboard | editor, interaction-recovery, connectors, collaboration, assets                            | Multiple selections, transforms, cancel, grouping, connections, reload, credential isolation                                 |
| Whiteboard | MEASURE_HISTORY=1 node scripts/drag-performance.mjs all 40000 1000 120 1 32                | 40,000 independent nodes, direct editor without file storage                                                                 |
| Whiteboard | Same command with except-one                                                               | 39,999 active, last node stationary                                                                                          |
| Whiteboard | MEASURE_HISTORY=1 node scripts/drag-performance.mjs connections 40000 1000 600 1 16 1000   | 1,000 moving sources, 1,000 live routes, stationary destinations                                                             |
| BIM        | direct-modeling, resize-inspector, owner-lifecycle, computed-presentation, browser-storage | Independent authored transforms and shape owners, preview isolation, reload and file separation                              |
| BIM        | multi-101                                                                                  | 40,000 leaves with 5,625 stationary members, then five selected roots containing 45,625 members. Browser persistence enabled |

The current Design editor has no Boolean geometry operation to exercise.
BIM has no 2D vector editing and the
other editors do not expose the board's smart connector. Report each native
fixture separately. Never treat a group trial as a leaf trial or an
in-memory trial as a persistence measurement.

## Verification record

### From a gesture to storage

1. Core and Factory apply canonical field edits and build ordered delivery
   slices. Drag previews stay on computed data. The final field values enter
   a real transaction, including when a single Undo action spans many edits.
2. `DataTransact.publishCommittedDocument` releases its buffered windows
   after a successful outer settlement. Ordinary subscribers receive the
   original windows. With `{ scope: 'transaction' }` the subscriber gets one
   ordered publication with the first ID. Factory tests advance 1,280 edits
   in groups of 32 across microtasks. There are zero notifications before
   commit, three original windows of 512, 512 and 256 items and one document
   submission. Progressive Undo has a new ID. Rollback adds no submission.
3. `selectDocumentPublication` keeps only Scene Tree and Props and trims
   order metadata in the same step. A mixed selection/document test first
   reproduced a stale selection ID in the board journal. Raw storage and
   socket preparation now use the same filter. Filtering alone does not
   convert local records to network operations.
4. `createDocumentCollaborationPublicationSource` prepares the operations.
   The outbox preserves their order across reconnect. One interactive
   `SEND_PUBLICATION` may occupy multiple credited frames. The socket also
   accepts `SEND_PUBLICATIONS`. The backend can batch contiguous sequences
   for storage. Neither is a requirement to combine unrelated user edits.
   Protocol tests cover interleaved chunks, rejection of out-of-order chunks,
   failed acknowledgements, duplicate requests, exact batch retries, queue
   capacity and confirmation of a captured generation.
5. The source server receipt and durable persistence receipt are distinct.
   Wait for `confirmPersistence()` for the latter. Remote application does
   not add local history or echo another local publication. Checkpoints and
   incremental storage reconstruct the document independently of how much
   local Undo history remains.

### Functional checks

- Run `node scripts/editor-scenarios.mjs apps/asyra-{design,whiteboard,bim}/e2e apps/asyra-design/bdd-features`
  from the repository root. All 261 App scenarios resolve to distinct
  runnable tests. Discovery checks identities. Behavioral execution below
  is scoped to the changed paths. Extra tests and Factory's mapping have
  their own assertions.
- Vitest passed 512 cases across Factory (31), Core (13), Design (225
  protocol and data, 46 browser lifecycle and Factory adapter, 15 render App
  and Strict Mode, 89 server),
  Whiteboard (30) and BIM (63). See `factory-both.log`, `core-bridge.log`,
  `design-contract.log`, `design-dom.log`, `views-doc.log`, `design-server.log`, `wb-units.log`
  and `fill-green.log`.
- Node passed 15 socket and backend cases, eight runtime boundary checks
  and 14 bundle, scenario and contract tests. The backend dependency test
  follows the compiled protocol graph through its codecs. It excludes
  browser sessions and editor runtimes. Evidence is in `servers-final.log`,
  `boundary.log` and `contract-final.log`.
- Design passed 15 editing, vector, grouping, delta and scenario checks and
  16 distinct collaboration checks, including injected failures. The last
  six-case run repeated two earlier cases. See `design-features.log`,
  `design-socket.log`, `design-negative.log` and `design-volume.log`.
  The large actor tests wait for canonical and rendered state. There is no
  individual test deadline. The outer process guard remains in place.
- Design's 320-vector case including Undo and Redo produced 31 unique
  accepted IDs in three durable batches covering 1–29, 30 and 31. The
  1,280-vector creation rendered 86,474 points on each client, added one
  local Undo entry and left peer history unchanged. The service accepted
  59 unique IDs and stored two batches covering 1–49 and 50–59. Each
  committed ID was checked against its sequence and recorded digest.
  These are observed batch sizes, never fixed expectations for other runs.
  `volume-batches.json` records the ranges. A single cooperative user
  action can execute several transactions. Server batching does not
  redefine their order or the user's Undo grouping.
- Whiteboard passed 41 interaction, room, persistence, image, keyboard and
  connection checks in `wb-doc.log`. BIM passed 33 browser storage, owner,
  computed, modeling, camera, projection and inspector checks in
  `bim-doc2.log`. The separate spatial glass checks passed in `bim-doc.log`.
  The resize inspector exposed a missing immediate local selection update.
  Selection is now non-undoable and visible during the gesture, without a
  document submission. The repeated integrated run includes the regression.
- With the reference services running, set `E2E_REFERENCE_DOCUMENT=1` for
  each `e2e/document-session.spec.ts` in Whiteboard and BIM. Both passed.
  Tests verify peer geometry, Undo, Redo, reload, file separation and zero
  remote history. The board also checks view-only editing controls, PNG
  recovery in a clean client, rejection of a different origin (403),
  another file (404) and mismatched content (400), and unchanged bytes
  after rejection. See `whiteboard-socket.log` and `bim-socket.log`.
- After building the reference services, run
  `node scripts/editor-document-recovery.mjs`. Each editor commits one edit,
  loses both services, commits a second edit offline and closes. Restart,
  reopen and an independent browser must agree on both IDs, durable sequence
  two and an empty pending queue. All three passed in `recovery.log`.
- Factory, Core and Collaboration compiled. Whiteboard and BIM passed
  type checks and production builds. Design's configured `typecheck`,
  document backend build and collaboration server build passed. The
  immutable offline install and generated Turbo consistency check passed.
  The new Core peer resolves in all three Apps. Yarn reported an unrelated
  Storybook React peer warning (`p134ba`).
- Prettier checked 116 files. ESLint checked 99 under the current config
  with zero errors and 16 console warnings. The other 17 files matched
  ignore rules. See `files`, `style.log` and `lint.json`. Naming passed.
- The separate Design `tsconfig.json` probe includes test fixtures outside
  its configured type check. Two collaboration handle mocks now declare
  both remote-editor methods. The remaining diagnostics are in
  `design-edit-action.test.ts`, `retained-design-context.test.ts` and
  `vector-topology.test.ts`. These unrelated fixtures were left unchanged.
  See `design-tsconfig.json.log`. No full workspace suite was run.

### Performance protocol

Measurements use local Chrome on macOS. Repeat each case three times with
one worker. Do not run multiple performance jobs at once. The numbers are
local observations. No hardware-dependent timeout is added to a functional
test.

| Workload   | Reproduction details                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design     | 1,728 by 882 viewport. Development server and real reference socket. Taipei drawing with 18,287 elements, 120 measured moves. Set `DESIGN_AREA_DRAG=1`, `DESIGN_DRAG_COMPARISON=0` for the full 8,407 area or `1` for 4,512. Run `e2e/taipei-area-drag-performance.spec.ts`.                                                                                          |
| Whiteboard | 1,440 by 1,000 at DPR 1. Production editor benchmark in memory. See matrix v1. Check 80,000, 79,998 or 2,000 committed fields respectively. The excluded leaf and the connection destinations must stay fixed.                                                                                                                                                        |
| BIM        | Hardware renderer, local IndexedDB, `MODEL_HARDWARE_RENDER=1`. Use `e2e/drag-comparison.spec.ts` for 4,512 cadence and `MODEL_DRAG_DELIVERY=current` with `e2e/multi-drag-performance.spec.ts -g 'delivery diagnostic - current'` for release and history at 1,728 by 882. Use `e2e/multi-101.spec.ts` at 1,440 by 960 for both large cases. Each measures 120 moves. |

Down is the test's pointer dispatch measurement. The board reports its
synchronous dispatch separately from setup. Do not compare this directly
with browser round trips. First measures the beginning of movement through
the first moving frame. FPS measures steady dragging. Commit runs from
release through synchronous settlement. Next measures from the same release
through the following frame callback. It includes commit and does not
measure physical display scanout or durable server acknowledgement.

### Measurements and review

Values below are medians with the worst of three runs in parentheses.
FPS uses the lowest observed run as the worst. Times are milliseconds.
A p95 is the interval percentile within a run. A dash means the probe did
not record a per-frame distribution.

| Fixture                   |        Down |         First |           FPS |         p95 |        Commit |          Next |          Undo |          Redo |
| ------------------------- | ----------: | ------------: | ------------: | ----------: | ------------: | ------------: | ------------: | ------------: |
| Design 4,512              | 56.2 (57.4) |   42.0 (42.2) | 60.00 (60.00) | 16.7 (16.8) |   32.2 (39.2) |   35.9 (43.1) | 134.7 (144.2) | 107.5 (112.2) |
| Design 8,407              | 94.6 (98.6) |   75.6 (83.5) | 60.00 (60.00) | 16.7 (16.7) |   53.3 (55.2) |   59.3 (61.8) | 232.1 (235.8) | 191.2 (197.9) |
| Whiteboard 40,000         |   0.5 (0.5) | 174.4 (195.2) | 60.00 (59.51) | 16.7 (16.7) | 124.9 (125.8) | 128.0 (128.1) | 167.9 (168.8) | 137.3 (140.6) |
| Whiteboard 39,999         |   0.6 (0.7) | 175.8 (176.1) | 59.51 (59.51) | 16.8 (16.8) | 119.3 (124.8) | 121.7 (127.2) | 158.2 (169.1) | 138.5 (139.8) |
| Whiteboard 1,000 links    |   0.6 (0.6) |   82.5 (91.8) | 59.51 (59.41) | 16.7 (16.7) |   16.7 (17.7) |   16.9 (18.0) |   25.6 (28.6) |   22.5 (22.8) |
| BIM 4,512                 |   5.7 (5.8) |   29.8 (48.2) | 60.00 (60.00) |           - |   28.0 (28.0) |   28.9 (28.9) |   38.9 (39.4) |   24.7 (25.1) |
| BIM 40,000 leaves         | 29.7 (33.1) | 146.1 (151.4) | 60.00 (60.00) |           - | 144.5 (146.1) | 146.8 (148.3) | 219.0 (238.9) | 171.9 (207.6) |
| BIM 45,625 in five groups | 29.9 (32.5) | 188.2 (190.4) | 60.00 (59.51) |           - | 169.6 (175.1) | 172.2 (177.5) | 294.0 (295.2) | 232.8 (233.7) |

- The latest raw evidence is under `design-perf-final` (4,512),
  `design-repeat-full`, `wb-final-*.log`, `bim-4512` (delivery),
  `bim-final` (4,512 cadence) and `bim-repeat`. The local summary is
  `performance-latest.json`. Keep the first series in `design-perf-full`,
  `bim-final` and `performance-summary.json` visible. That series measured
  54.3 ms median Design commit and 149.6 ms BIM leaf commit. One BIM leaf
  and one group run reached only 53.73 and 54.14 FPS respectively.
- Against the previous candidate in [presentation lifecycle](presentation-lifecycle.md),
  BIM 40,000 commit went from 610.5 to 144.5 ms, next frame from 803.3 to
  146.8 ms, Undo from 881.1 to 219.0 ms and Redo from 824.1 to 171.9 ms.
  Ordinary local edits now append committed data. The 4,512 diagnostic
  recorded no full captures, no premature publications, and 27,072 verified
  deliveries across two gestures. The large cases recorded zero stale
  samples or geometry rebuilds. Model-wide snapshot work is no longer in
  the ordinary local commit. The remaining synchronous work still scales
  with the number of committed fields and history replay.
- Design 8,407 moved from 46.9 to 53.3 ms commit, 52.7 to 59.3 ms next
  frame, 220.0 to 232.1 ms Undo and 188.6 to 191.2 ms Redo. All 16,814
  fields were committed. Both series show this release regression. These
  whole-candidate measurements cannot attribute it to any one module.
  Keep owner replay, document preparation and notification timings separate
  when profiling the next change.
- Whiteboard 40,000 commit was 115.0 ms in the previous candidate. The
  latest median is 124.9 ms. Both independent selections had zero stale
  positions, incorrect final coordinates or stale routes. The full and
  partial selections had one and two intervals over 25 ms across their
  three trials. The link workload had 6, 5 and 3 such intervals. Its
  608,000 geometry builds per trial include eight warm-up moves. The
  in-memory workload already exhibits the misses, so optimizing socket
  throughput alone cannot address them. The direct measurements do not
  predict the end-to-end cost of a networked 40,000-element board.
- There is no claim of sustained 60 FPS across all workloads, a 16.67 ms
  synchronous commit, cross-browser parity or production authorization.
  Keep the metrics above as review evidence. Do not suppress the tail
  cases, bypass history or replace leaf selection with a parent transform.

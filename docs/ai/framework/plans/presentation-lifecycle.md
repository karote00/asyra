# Local presentation and committed transactions

See [the current review](#local-review-of-the-owner-boundaries) for the
latest candidate. Earlier tables and diagnostics document intermediate
builds and rejected experiments.

PR #457. Framework and App development. Base 656a5f9df964f0e0906233d58fe45cb7337fc372
includes the atomic property replay checkpoint. The PR owner owns closeout.
The [lifecycle](../ARCHITECTURE.md#required-edit-and-presentation-lifecycle)
and [mode diagrams](../ARCHITECTURE.md#edit-mode-and-animation-mode) are
normative. This replaces the checkpoint's assumption that late subscribers
receive historical computed samples.

## Task - unify presentation and commit

Scope includes Reactive Events, Factory, Scene Tree, property, selection and
UI owners, Core wiring, all Preset installation paths, directly affected
contracts, consumers and tests, Design, BIM and Whiteboard. Keep public
property entry points, reversible occurrence order, synchronous atomic
completion and independent element identity. No delivery switch for an App,
synthetic group, prewarming, deferred final writes, new animation engine,
network preview service, dependency, release or merge.

1. Trace every Preset module from exports and installation through registrations,
   input, schema, features, state, channels, rendering, UI and teardown. Record
   owner, duplicated work, lifetime and disposition for both profiles, including
   optional capabilities and injected cores. Check against public Framework
   facilities before changing ownership. Inspect active consumers and tests.
2. Separate local consumption from committed observation. A computed batch
   expires after application. Preserve canonical order and rollback with the
   Factory journal. Check nesting, no owner, replay, custom events and errors.
   A listener joining during a drag cannot receive earlier samples.
3. Install Scene Tree and UI projection per instance. Bind UI Context to applied
   data for both profiles without a live option. Verify dependent group bounds,
   hierarchy, list metadata, selection and field invalidation. Restore on
   cancel and rollback. Coalesce batch work within a dispatch or replay.
4. Separate history and shared document publication from display. Check
   ordinary, staged, progressive, grouped, failed and nested replay paths.
   Preserve shared channel payload order and identity after success. No
   pre-commit publication, including microtasks or slice completion. Review
   transport failure and retry independently from mutation failure.
5. Align App gestures. Preview locally regardless of peers. Finalize only
   actual changed edit fields through the existing owner, including an unseen
   last sample, snapping, rotated parents and group constraints. Distinguish
   creation, removal, binding and vector topology from scalar preview.
6. Review direct consumer docs, tests, generated references and the final
   diff. Run scoped checks and delivery gates on clean candidates. Stop for
   discussion on a conflicting behavioral contract or an unresolvable blocker.

### History retention and scenario coverage

PR 457 follow-up to step 4. Factory owns the local Undo depth. A successful
undoable action or non-empty sealed group occupies one slot regardless of the
number of writes. Default to 50 per Factory. The optional constructor setting
`undoHistoryLimit` is a positive safe integer and follows the Factory through
runtime staging and reset. It is never serialized. Keep the current transaction
and replay boundaries, observer ordering, document changes and publication IDs.
On late failure restore both stacks, including any displaced oldest entry.
Do not retain another copy of the journal or count open members as actions.

Keep executable scenarios with the owning package or App. Require at least
one distinct automated check per scenario and allow additional checks. Verify
retention at capacity, eviction order, grouped and nested edits, failed
settlement, a new action after Undo, independent owners and staged runtimes.
Reconcile the Design Undo scenarios with their existing browser tests.
Run focused history, replay and publication checks, type checks and lint.

Document delivery remains a separate contract from Undo retention. The target
for the default App is one logical submission per successful document
transaction, with ordered publications, deduplication on retry and custom
delivery through subscriptions. Test multi-publication transactions explicitly.
Before adopting incremental reload in BIM, preserve property identities across
load and replay. Prefer independently editable fields and child relations for
independently owned entries. Validate a quaternion as one value. Changes to
App transport, file codecs and property registration are outside this retention
change.

Retention verification on this worktree:

- Before the change, commit captures reported depths 49, 50 and 51.
  They now report 49, 50 and 50. The last 50 actions undo and redo in order.
  The late delivery failure test restores the full prior history.
- Factory passed 148 focused tests across nine files. Core passed 32 across
  four files. Whiteboard passed seven across two files. Factory build,
  type checking and focused lint passed.
- Chrome passed 11 Design Undo/Redo tests, four BIM presentation and history
  tests and four Whiteboard editing and connection tests. Adding the
  `interrupt-drag` scenario without registering its test failed Playwright
  collection. Registering it restored the complete Design run.
- This verifies the two local history feature files. Other scenario families,
  transport changes and the 40,000-element performance matrix are outside
  these results.

## Verification and evidence

- Prove the old failure with focused tests first. Inspect dispatch and retained
  work at 10, 100 and 1,000 samples. Require zero queued preview occurrences,
  zero authored writes during movement, no extra presentation on equal commit,
  and zero history or document activity on cancellation, playback or no-op.
- Count affected fields, invalidations and deliveries. Width-only edits write
  width only. Test sparse changes, repeated writes, return to origin, late
  subscription, exceptions and disposal. Compare default and injected cores,
  two simultaneous editors, no UI, 2D and 3D, load, Undo and Redo. During
  atomic replay an observer reading B from A sees the completed batch.
- Use formal browser journeys and scoped unit tests for selection, manipulation,
  resize, cancellation, history, persistence, shared documents and dependent
  rendering. Include Design vector editing, BIM geometry and Whiteboard routing.
  Verify local-only previews with and without peers and commit-only publication.
- Run production Chrome serially on the same hardware. Whiteboard moves
  40,000 independent nodes, 39,999 with a stationary control, and a subset
  updating 1,000 actual connectors. Design uses the Taipei workload and BIM
  the multi-member workload. Verify moved IDs, unmoved controls, link endpoints
  and history values. Report setup, input, release through presentation, Undo,
  Redo, FPS, frame distribution and slow intervals. Separate instrumented
  phases from hardware cadence. Compare the atomic checkpoint on matched
  workloads. Report remaining gaps to sustained 60 Hz without lowering the bar.
- Record source, commands, test counts and measurements with each result.
  Distinguish development evidence from delivery evidence. Close only after
  checking the same candidate and reviewing all handoffs.

## Delivery review - generated inputs

The first candidate exposed independent omissions before any new runtime
edits. The browser selector could not classify two new Whiteboard probe
helpers. The public example count, source digests after the architecture
edit, Turbo edge for Reactive Events and bundled developer guides were stale.
Keep both helpers on the existing four Whiteboard browser proofs. Verify
the typed example count against the actual new block. Run the Turbo graph,
public documentation and developer bundle checks together after every
contract edit. Rebuild generated outputs through their owners only. Recheck
the affected browser run, including Design backend startup, and all routing
dimensions on the clean candidate. Neither an individual green workspace nor
a failed aggregate is a delivery receipt. Do not reuse a failed run.

## Implementation review

The source inventory covers 128 production TypeScript modules under
`packages/preset/src`. Group counts refer to this candidate. Review covered
the declaration, installation, consumer, lifetime and cleanup of each group.

| Modules | Count | Decision and lifetime |
| --- | ---: | --- |
| Entry points, catalog, batch actions, runtime and registration | 15 | Keep composition and reversible registration per Core. Batch actions still express one action. They do not schedule animation or transport. Remove the second UI mode. |
| Composition and defaults | 17 | Resolve 2D and 3D to the same applied-data contract. Acquire prerequisites once per installation. Remove the live UI switch from request resolution, installation and teardown. |
| Components and property definitions | 31 | Keep shape, layout, style, vector and shared field semantics on registered components. Route property results to the matching Scene Tree by manager identity. Release the registration with Core. |
| Events and selection | 8 | Retain current event contracts, selection channels and removal reconciliation. A local sample must not enter history through a selection subscription. |
| Subscriptions | 11 | Replace the committed-scene adapter with applied batches. Scope the adapted result to a tree and dispatch. Separate hierarchy, list fields and element maps. Cache excluded field decisions only at matching column keys in one batch. Flush dependent UI once on replay, independently of unrelated transactions. |
| UI and vector | 2 | Keep UI property registration and topology definitions. Track selected inputs and dependent group bounds in UI Context. Invalidate only dependent values, including membership changes. |
| Render layers | 3 | Keep render ownership and detailed changes. A local projection already consumed by Render does not run again from committed evidence. |
| Spatial | 41 | Keep 3D registration, field ownership, editing, pose, camera, assets, material, geometry, sampling and engine resources with their current owners. Consume field batches in the scene projection. Retain bounds and mesh lifetimes. No second history queue, per-frame full scene reconstruction or App-specific transport. |

An independent transaction overlapping another editor's group replay left
the first editor showing X = 52 instead of 48. The permanent group test
now keeps an unrelated transaction open across Undo and Redo. Projection
settlement waits only for owners whose changes reached that projection.
The default installation test supplies the real projection dependencies.

The old event backlog retained local samples for the transaction lifetime.
On a 48-sample diagnostic with eight warm-up updates, 40,000 rows per
update and 80,000 final fields, the largest release batch fell from
2,360,000 events to 80,000 canonical field events. The journal now keeps canonical occurrences
for successful notification. Local sample delivery has no transaction
backlog or replay slot. Local ordering for structural edits is still
necessary. The immediate option determines when local dependencies are
available, with no permission to publish an unfinished document.

## Verification record

Scoped Vitest runs with one worker passed 615 tests across Factory (231),
Reactive Events (44), Core (68), Preset (103), Scene Tree (15), UI Context
(8), Props Manager (13), Design (53), Whiteboard (72) and BIM (8).
The suites cover publication, replay, rollback, owner isolation, component
writes, projection work, selection, hierarchy, gestures and history.
TypeScript compiled the seven affected packages and checked the three Apps.
The Design collaboration journey used two Chrome windows for four cases
covering creation and movement, pen edits, partial fill and failed edits.
BIM passed seven creation and interruption cases in editor-completion.
The collaboration inventory includes the opt-in high-detail suite on list
only. Its shell contract checks the current E2E report, exit code and
absence of Inspector writers. The source and inventory run passed 37
checks with 11 opt-in evidence scenarios skipped.

### Reproduction

Run the App probes serially with Chrome. Use the authentic development
fixture entry points for Design and BIM and the production benchmark build
for Whiteboard. Keep traced samples separate from natural frame cadence.

- Design - `DESIGN_AREA_DRAG=1 DESIGN_DRAG_WORK=0` with
  `e2e/taipei-area-drag-performance.spec.ts` and the local document backend.
- BIM - `MODEL_HARDWARE_RENDER=1 MODEL_DRAG_DELIVERY=current` with
  `e2e/multi-drag-performance.spec.ts`. Run the delivery diagnostic and
  hardware area selection separately.
- Whiteboard - `MEASURE_HISTORY=1 node scripts/drag-performance.mjs` with
  `all 40000 1000 120 1 32`, `except-one 40000 1000 120 1 32` and
  `connections 40000 1000 600 2 16`. The excluded node must stay fixed.
  The connection run moves 1,000 sources against stationary peers.
  Check actual link geometry, preview freshness, saved positions, Undo
  and Redo. Use `PROFILE_DRAG=1` and 48 measured samples for attribution.

### Local Chrome observations

All times are milliseconds. The first three rows use the prior property
checkpoint. The next three rows use the reviewed source including the
overlapping-editor correction. Setup is press through the ensuing frame.
Commit measures transaction status. RAF measures release through the next
frame. History columns include presentation. No fixed elapsed-time assertion
is inferred from this machine.

| Whiteboard | Setup | FPS | P95 | Slow samples | Commit | RAF | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prior 40,000 | 81.1 | 17.65 | 66.7 | 120/120 | 178.8 | 353.9 | 250.6 | 200.3 |
| Prior 39,999 | 108.3 | 18.14 | 66.7 | 120/120 | 177.2 | 349.4 | 242.9 | 194.6 |
| Prior 1,000 links | 15.8 | 59.61 | 16.7 | 4/600 | 18.1 | 62.2 | 29.2 | 28.1 |
| 40,000 | 111.6 | 17.96 | 66.7 | 120/120 | 187.9 | 190.3 | 230.3 | 180.6 |
| 39,999 | 112.7 | 18.00 | 66.7 | 120/120 | 186.7 | 189.4 | 228.6 | 182.0 |
| 1,000 links | 14.6 | 60.00 | 16.7 | 0/600 | 18.6 | 18.9 | 30.0 | 29.8 |

Each case produced one history entry and exactly 80,000, 79,998 or 2,000
changed fields respectively. No stale frames, wrong positions, bad previews,
stale routes or broken links were reported. Two earlier runs of this refactor
measured 275.6 and 301.5 ms to the next frame for all 40,000. The last
190.3 ms result is a sample, not a latency guarantee. All three connection
runs reached 60 FPS over 600 samples.

Design moved all 8,407 selected Taipei elements for 120 samples. The last
two runs recorded 56.25 and 60.00 FPS, P95 33.3 and 16.7 ms, eight and zero
intervals above 25 ms, commit 57.6 and 54.9 ms and next frame 63.5 and
60.6 ms. Both largest release batches contained 16,814 fields. Earlier
iterations ranged from 54.14 to 58.54 FPS against checkpoint runs at
59.51 and 60.00 FPS. Sustained 60 Hz remains unproven for Design.

BIM moved 4,512 of 9,125 members. The hardware path presented 120 frames
at approximately 60 FPS on all three runs. The final traced run reported
120 field submissions, successful commit, Undo, Redo and cancellation.
Its history oracle checks outcomes and does not time individual commands.

### Remaining work to discuss

The standalone 56-update profile attributes 79.8 ms of press time to reading
the initial targets. Each update averaged 55.1 ms including 50.8 ms in local
computed application. Board projection and render flush account for about
6.3 and 5.2 ms per sample within the measured pipeline. Release took 208.5
ms including 183.1 ms for the final property operation. These are inclusive
measurements. Summing nested phases would double count work.

The release backlog has been removed. The current API still processes
2.24 million individual row updates in that diagnostic. A follow-up should
measure field extraction, per-row dispatch and retained scene application
separately before changing any public contract. Preserve the unselected
control, individual identities, immediate local feedback, history semantics
and synchronous final writes. The large-selection drag misses the 16.7 ms
frame target. Recheck Design variance before claiming performance parity.

### Delivery review - creation replay

The packed Design container test caught a transient 0.1 by 0.1 rectangle
when saving immediately after Undo. A later read saw the removal. Creation
requested separate publications for a former stream of drag samples and
its last bounds used a different local delivery policy. Remove that opt-out
and apply final bounds with the same local timing as creation and selection.
The document still waits for successful settlement. The consumer keeps
its immediate Undo assertion and now also checks the 80 by 60 dimensions,
selection identity and Redo values. The rebuilt package passed the focused
consumer case four consecutive times. The 53 Design tests and four real
collaboration journeys passed again. Repeat the clean delivery checks.

### Delivery iteration - distinguish author and peer observations

The held-anchor journey expected the peer to move by 48 while the author
was dragging. The local creation journey expected a non-empty outbound
publication before release. Both assumptions predate commit-only transport.
Review the selected Design journeys at their observation points. Keep
immediate local selection and render assertions. Check that the author sees
the effective anchor and handle positions while the peer document stays
unchanged. Retain the capture from pointer-down through release, require zero
outbound publications while held, then verify final field payloads and peer
convergence. Preserve Undo, Redo, rollback and durable state assertions.
Repeat collaboration, functional, render and discovery checks on the same
candidate. No production change is justified by these obsolete expectations.

### Integration and gesture latency - PR 457

Continue the selected task at 80f4f305c. Limit edits to the synchronous
movement, property and replay owners, direct consumers, tests and contracts.
Keep SDK, release, network policy and other branches outside this work.

1. Load five independent instances of the Taipei landmark through normal
   BIM document admission. Each tower must have its own hierarchy, IDs and
   editable positions. Retain bounded size, expansion and triangle checks.
   Exercise the original example, the new example, reopening and editing.
2. The gesture owner prepares ordered absolute coordinates from the captured
   origin. The existing Core local update entry passes them to SceneTree.
   Reuse resolved targets only for matching live membership and order.
   Admit the full batch before writing. Cover invalid input, mixed changes,
   single axes, getters, custom setters, listeners, reentrancy and teardown.
3. Share completed validation with synchronous subscribers through a scoped
   dispatch lifetime. Keep external events durable and in source order.
   Render verifies previous values, current strategy, live bindings and
   exact native child positions. Invalidate associations on replacement.
   UI and geometry consume the same changes. No synthetic groups or skipped
   frames. Check old and new spatial coverage, hit tests and cancellation.
4. Measure preparation, commit, next frame and history separately. Remove
   repeated work at the verified owner. Preserve exact field occurrence
   order, complete synchronous reads, rollback and publication after commit.
   Use work counts in tests. No machine-specific functional timeout.
5. Run focused unit, type, import and document checks. Run the Chrome
   scenarios above twice against the installed workspace builds, without
   bundle transformations. Compare natural cadence, setup, release and
   replay to matched controls. Check real Design and BIM input plus the
   larger BIM model. Report cold samples, variance and unfinished work.
   Do not push. This task does not close the whole plan.

Review before implementation found a missing numeric admission path and
repeated object resolution. The public event format and projection owner
already exist. The experiment's global scratch state and access to private
listener collections are excluded. Live evidence belongs to its owning
instance and expires on invalidation. The new demo name is an App choice,
with no change to the persisted schema or release coordinates.

### Integrated behavior and review

A gesture owns its targets, original positions and absolute samples. Core
accepts either rows or an ordered pair of numeric columns. Scene Tree owns
admission, current-value comparison, change events and lifetime. Projection
subscribers borrow the verified batch during synchronous delivery only.
Listeners that may retain events receive a detached snapshot. Structural
changes invalidate bindings. A different order, a swapped axis or reentrant
delivery cannot reuse the prior order's proof. Property targets share the
registry result only within one read and registration revision.

Render consumes changed IDs and fields. Pixi may share an existing partition
transform only after verifying each child's absolute target, complete coverage
and an exact translation. Partial partitions and unequal movements retain
individual writes. No workspace transform or synthetic selection is used.
Whiteboard's label and routing indexes own their stationary membership.
An independent revision or a changed final pointer invalidates preview reuse.
Atomic property replay applies each change once, then delivers ordered
observer occurrences after the synchronous owner finishes. History, durable
publication and persistence retain their separate boundaries.

BIM applies the same ordered coordinate API on a two-axis plane. A complete
ordered selection can compute exact extrema from the current linear bounds
and the supplied coordinates without traversing parents again. The ordinary
coverage path handles partial, reordered and non-planar updates. The
hierarchy subscriber reads only synchronous structure and metadata. The
larger document exceeded the browser's inline storage capacity. The default
adapter now awaits an IndexedDB write before publishing a reference. Existing
document admission, queue, version, and save acknowledgement rules still apply.

### Local verification of the integrated source

The controls use the same Whiteboard scenarios on the prior source.
Setup includes the ensuing frame. Commit ends at transaction status. RAF
ends at the next frame callback after release. Undo and Redo include
presentation. All times are in milliseconds. These are observations on
one machine, with no functional wall-clock assertion.

| Whiteboard | Setup | FPS | P95 | Slow samples | Commit | RAF | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control 40,000 | 84.9 | 19.73 | 66.7 | 120/120 | 183.5 | 187.5 | 246.2 | 167.1 |
| 40,000 - 1 | 43.3 | 60.00 | 16.7 | 0/120 | 122.2 | 124.8 | 154.4 | 132.0 |
| 40,000 - 2 | 44.0 | 60.00 | 16.8 | 0/120 | 123.7 | 127.0 | 157.4 | 129.8 |
| Control 39,999 | 90.1 | 19.10 | 66.7 | 120/120 | 175.0 | 177.1 | 242.9 | 168.9 |
| 39,999 - 1 | 42.3 | 60.00 | 16.7 | 0/120 | 125.2 | 127.8 | 156.6 | 121.9 |
| 39,999 - 2 | 43.6 | 60.00 | 16.7 | 0/120 | 122.8 | 126.1 | 158.5 | 129.2 |
| Control 1,000 links | 14.5 | 59.90 | 16.8 | 1/600 | 20.0 | 20.3 | 32.8 | 30.2 |
| 1,000 links - 1 | 14.8 | 59.90 | 16.8 | 1/600 | 14.7 | 14.9 | 23.0 | 22.4 |
| 1,000 links - 2 | 15.6 | 60.00 | 16.7 | 0/600 | 16.6 | 16.9 | 23.3 | 20.2 |
| 1,000 links - 3 | 15.6 | 60.00 | 16.8 | 0/600 | 15.5 | 15.7 | 23.5 | 21.9 |

Each run had one history entry. Both selection sizes retained the exact
80,000 and 79,998 fields, with no geometry rebuilds. Moving 1,000 sources
against stationary peers rebuilt 608,000 routes including warmup per run.
All seven runs reported zero idle frames, stale frames or routes, invalid
previews, bad links and incorrect final positions. The first two full
selection warmup maxima were 83.3 ms. Steady cadence excludes setup,
warmup, commit and history.

Design and BIM use Playwright pointer input. Down measures the automation
call and does not include Whiteboard's setup frame. Only compare like
columns from the same harness. Commit and RAF start at pointer release.
The large BIM probe added these two markers for the second run.

| Browser case | Down | FPS | Commit | RAF | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Design 8,407 - 1 | 95.9 | 60.00 | 55.0 | 61.2 | 234.3 | 194.8 |
| Design 8,407 - 2 | 95.8 | 60.00 | 48.8 | 54.9 | 235.1 | 189.1 |
| BIM 4,512 - 1 | unmeasured | 60.00 | 112.9 | 159.7 | 149.9 | 135.4 |
| BIM 4,512 - 2 | 6.2 | 60.00 | 109.5 | 159.4 | 153.1 | 135.1 |
| BIM 40,000 leaves - 1 | 29.8 | 15.19 | unmeasured | unmeasured | 920.7 | 1051.5 |
| BIM 40,000 leaves - 2 | 33.5 | 15.35 | 606.8 | 844.1 | 920.6 | 913.7 |
| BIM 45,625 in five groups - 1 | 34.4 | 9.65 | unmeasured | unmeasured | 962.1 | 1077.5 |
| BIM 45,625 in five groups - 2 | 29.7 | 10.00 | 649.0 | 905.5 | 964.6 | 901.3 |

Design checked every selected position before and after history. The original
BIM scene verified all 27,072 deliveries across a release and interruption
with zero premature publications. Both large selections produced 120 frames,
no geometry builds and one history entry per gesture. The independent case
also checked all 5,625 stationary peers. Both cases verified Undo, Redo,
interruption and reopening. The separate 10,000-member storage test, quota
failure test and save ordering test passed.

Large BIM movements still miss 60 Hz. The earlier five-group profile showed
substantial bounds, coordinate and native mesh work during movement. The
release profile included snapshot cloning and member serialization.
The new timing marks isolate the remaining post-commit interval but cannot
alone assign it to any one operation. Whiteboard still pays for initial
property resolution, ordered writes, history and durable event data.
Presentation cadence does not guarantee a one-frame transaction.

Local evidence directories under `tmp/framework-transaction-plan/` contain
`column-batch/reference-*.log` for controls and `integrated/final-*.log`
for the candidate. The latter directory also contains the Design, BIM and
multi-101 results under `{design,bim,multi}-{final,again}-results/`.
These paths refer to local runs only.

### Iteration - input admission and spatial throughput

The preceding integrated source misses both large spatial cases. Completion
requires the same candidate to reach display cadence in all seven scenarios
above. Count all 120 measured updates, check visible positions and history,
report cold delivery and any missed intervals separately. Keep the original
sample count, camera, renderer, geometry, UI and input tasks. Do not change
selection, substitute groups for leaves, defer commit or publish this branch.

1. A press resolves selection intent. Only a displacement can need a gesture
   origin. Use the element's existing property binding and effective scalar
   getter at that boundary. Read presented coordinates independently. Test
   stationary clicks, first motion, release without a move event, independent
   changes, inheritance, rotated parents and cancellation. Measure press and
   first movement separately to catch shifted cost.
2. The current CPU trace in integrated/renewal-profile-results attributes
   most movement work to re-admitting and synchronizing individual mesh
   records. Render already proves stable graphic order and lifetime. Pass
   that evidence through the spatial strategy, RenderMesh and native batch
   owner. Admit only existing, visible, detached instances. Update absolute
   slots, exact bounds and upload ranges. Preserve authoritative pose for
   picking, scalar changes, rebind, visibility and disposal. Validate these
   observations against the ordinary path and count repeated lookups.
3. The group inspector re-reads complete child geometry for each coordinate.
   Compute extrema once from the same member order and current linear bounds,
   invalidating on selection, geometry, membership and partial edits. Verify
   per-root values, mixed values and the full selection box.
4. Limit mutations to these runtime owners, adjacent tests and this plan.
   Use scoped type, lint and work-count gates, then serial Chrome replays of
   all seven cases. Reject stale or coalesced frames. Re-profile the first
   remaining expensive owner if cadence misses. No SDK, CI or remote changes.

Review confirms that a hit alone cannot prove the authored origin, that
computed overrides can predate the gesture, and that partial spatial
placements cannot use a shared parent transform. All three are test gates.

### Iteration - retained coordinate ownership

The slot experiment moved the 40,000 independent members at 50.00 FPS.
Sharing ordered extrema then reached 60.00 FPS for that case and 54.96
for five groups. In the remaining group profile, RenderMesh.updateCoordinates
accounts for 18 percent of samples even after engine slot admission. The
retained object still scatters two writes per member on every frame.

Keep the engine submission synchronous. Retain the two columns in Render's
own independent memory, update them together, then read scalar values on
attachment or before an overlapping sparse edit. Invalidate the binding on
mesh or handle replacement. A refusal leaves retained fields untouched.
Test source-buffer reuse, ordinary edits, another order, retirement and
reattachment. Re-run the same seven cases. Verify actual movement on every
large-model sample and compare native bounds against member geometry outside
the measured loop. Do not move work to release or alter frame sampling.

### Verification - movement cadence and input latency

The press already identifies a selection candidate. Hover can precede a
camera or scene change and may not occur at all. A hit must still respect
the current selection, hollow interiors, groups and modifiers. None of
these decisions needs an editing relation for every selected property.
Whiteboard now samples the existing Position slot only after movement
admission, or on a displaced release without a move. The authoring origin
survives later samples. A computed override and a rotated parent still have
independent presentation semantics.

The spatial owner writes absolute instance positions, the native matrix
buffer and exact bounds together. Render retains its own two coordinate
columns. A subsequent scalar or hierarchy operation consumes the latest
values. Verified slot and member order can be reused until placement,
geometry or membership changes. The inspector reduces each group's extrema
from those samples. The independent test keeps 5,625 peers stationary.

Run three serial rounds on the same runtime. Keep every result, including
isolated missed display intervals. Count completed samples over the measured
span using the established fixtures and compare to the 60 Hz display.
Whiteboard checks actual draws, position, route and saved state. Design
checks all selected vectors. BIM verifies frame delivery and history. Each
large model also checks changing positions at three points in the selection
on every measured frame, compares logical and native bounds, then verifies
the complete model after history and reopen.

Whiteboard's first two displacements have lengths of about 1.41 and 2.83
CSS pixels. Input System admits this drag at 3 pixels. The first browser
callback alone therefore cannot prove motion. Starting in round two, record
the first Render frame with both a draw and an observed change of position.
For the large BIM models, record the first completed frame where all three
probes moved. These observations include warmup. They leave the steady
sample window unchanged. Report synchronous commit and time to the next
browser callback separately from movement cadence.

### Seven drag scenarios

Round three reached the 60 Hz display cadence in all seven cases on one
runtime. Round one missed one interval in the 39,999 selection. Round two
missed two intervals in Design (33.3 ms each). All three connection runs
had 600 measured samples without a missed interval. The other cases used
120 measured samples each. Whiteboard warmup used ten inputs and its slowest
warmup interval reached 100 ms. The measured Whiteboard P95 ranged from
16.7 to 16.8 ms. These observations describe this machine and workload.

Times are in milliseconds. Whiteboard Down includes the ensuing browser
frame. The other Down values measure Playwright's mouse down call. First
movement starts with the first movement input, independent of Down. Design
and the original BIM scene use their existing frame completion subscriptions.
Commit and Next frame both start at release. Frame callbacks measure browser
and engine timing without measuring physical display scanout.

| Scenario | Run | Down | First movement | FPS | Commit | Next frame | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Whiteboard 40,000 | 1 | 12.2 | unmeasured | 60.00 | 129.5 | 132.7 | 153.7 | 122.5 |
| Whiteboard 40,000 | 2 | 6.7 | 152.0 | 60.00 | 126.3 | 129.2 | 158.4 | 127.1 |
| Whiteboard 40,000 | 3 | 12.3 | 148.0 | 60.00 | 121.3 | 124.8 | 160.1 | 131.4 |
| Whiteboard 39,999 | 1 | 17.0 | unmeasured | 59.51 | 132.4 | 136.0 | 145.5 | 124.5 |
| Whiteboard 39,999 | 2 | 20.3 | 154.4 | 60.00 | 120.1 | 124.1 | 158.4 | 127.3 |
| Whiteboard 39,999 | 3 | 12.0 | 154.1 | 60.00 | 118.0 | 122.1 | 160.7 | 126.5 |
| Whiteboard 1,000 links | 1 | 14.9 | unmeasured | 60.00 | 14.8 | 15.2 | 24.3 | 21.4 |
| Whiteboard 1,000 links | 2 | 14.8 | 82.5 | 60.00 | 15.5 | 15.8 | 23.2 | 19.9 |
| Whiteboard 1,000 links | 3 | 14.8 | 77.1 | 60.00 | 16.0 | 16.2 | 26.7 | 21.6 |
| Design 8,407 | 1 | 88.5 | 74.1 | 60.00 | 50.3 | 56.2 | 240.0 | 182.0 |
| Design 8,407 | 2 | 97.4 | 81.6 | 59.02 | 57.5 | 63.5 | 244.0 | 195.7 |
| Design 8,407 | 3 | 92.7 | 76.0 | 60.01 | 53.2 | 59.4 | 231.5 | 183.3 |
| BIM 4,512 | 1 | 5.6 | 36.7 | 60.00 | 110.0 | 162.5 | 149.7 | 135.0 |
| BIM 4,512 | 2 | 5.6 | 36.3 | 60.00 | 101.5 | 147.5 | 138.9 | 131.8 |
| BIM 4,512 | 3 | 5.7 | 52.7 | 60.00 | 105.3 | 150.6 | 161.8 | 147.4 |
| BIM 40,000 leaves | 1 | 30.7 | unmeasured | 60.00 | 578.5 | 806.9 | 926.3 | 864.1 |
| BIM 40,000 leaves | 2 | 31.1 | 188.4 | 60.00 | 584.1 | 833.7 | 883.8 | 886.6 |
| BIM 40,000 leaves | 3 | 28.5 | 180.7 | 60.00 | 608.2 | 854.9 | 860.1 | 848.2 |
| BIM 45,625 in five groups | 1 | 32.6 | unmeasured | 60.00 | 616.3 | 860.8 | 930.6 | 924.9 |
| BIM 45,625 in five groups | 2 | 28.3 | 228.1 | 60.00 | 589.5 | 815.4 | 975.0 | 945.2 |
| BIM 45,625 in five groups | 3 | 33.5 | 248.6 | 60.00 | 633.2 | 873.1 | 981.0 | 904.6 |

Whiteboard reported zero idle draws, stale samples, stale routes, preview
errors, wrong links or incorrect saved positions. Each gesture created one
history entry. The full and partial moves committed 80,000 and 79,998 fields
respectively without a geometry rebuild. Each link run performed 608,000
route builds including warmup. The first two subthreshold inputs account
for the difference from 610,000. Design moved 8,407 of 18,287 vectors and
committed 16,814 fields. The original BIM delivery probe verified 27,072
deliveries and no premature publication per run. Both multi-101 cases
reported zero stale samples and zero geometry builds in all three runs.

The experiment resolves the sustained movement bottleneck. Cold movement,
synchronous commit and history are still expensive. The first changed
Whiteboard frame took 148.0 to 152.0 ms for 40,000 elements even though
the first browser callback returned within 17.1 ms. For the large BIM
scenes, release through the next browser frame took 806.9 to 873.1 ms.
Do not treat the measured cadence as a latency bound. Separate selection
admission, first projection, reversible writes and post-commit snapshot
work when investigating these costs. Preserve synchronous completion.

Reproduce with the Chrome probes in this plan. Add the BIM hardware run of
`e2e/multi-101.spec.ts` with one worker and both selection cases. The original
BIM delivery run reported an Apple Metal adapter with no software fallback.
Local evidence under `tmp/framework-transaction-plan/integrated/` uses
`cadence-{1,2,3}-{all,except-one,connections}.log` and
`{design,bim,multi}-cadence-{1,2,3}-results/`. The first round predates
the additional first-motion markers in Whiteboard and multi-101.

Focused checks passed for 456 cases in 59 files across ten packages and
three Apps. The changed packages built, the three App type-check commands
passed, and naming, cross-owner relative import and local document link
checks passed. The scoped linter reported three console warnings. Design
used `tsconfig.typecheck.json`. An earlier exploratory check with its broader
`tsconfig.json` reported 39 diagnostics across five unchanged test files.
Those test fixtures are outside this movement verification.

### Owner boundaries - review iteration at 80f4f305c

Continue the task above on the uncommitted PR 457 candidate. Review locally.
No push, merge, SDK, dependency, release, new backend or other worktree work.
The previous tables describe the experiment. This iteration supersedes its
component shortcuts and public data layout. Scope is the existing preview,
replay, rendering and persistence owners, direct App consumers and their
contracts and tests. Limit discovery to those paths, their registrations,
callers and named scenarios. Stop for incompatible product requirements.

#### Reviewed flow and acceptance

1. Input resolves selection and intent. Read the actual authored fields only
   on admitted motion or a displaced release. Use the existing Core and
   component readers. Whiteboard uses Render region order, the actual
   scene hierarchy and field reads. Remove the SceneNodes Map abstraction.
   Preserve nested connector geometry before draw, hit tests, frame order,
   cancellation, text layout and the stationary complement.
2. Local updates enter the existing Core API. Reuse ordered target bindings
   and storage across samples when valid. Keep identity, key, full input,
   numeric and component checks. Read through the component, including a
   custom getter and missing dynamic fields. Remove applyNumericPair and
   external access to storage. Test sparse and invalid input before mutation,
   listener overrides, membership invalidation and reentry. Keep field
   decisions with the component and batch work across elements in SceneTree.
3. Deliver applied changes through the existing event mechanism. Keep
   internal scratch data scoped to the owner and synchronous call. Ordinary
   subscribers retain durable ordered events. No App or concrete engine
   should inspect private delivery data. Verify concurrent cores, late
   subscriptions, nested delivery, options and disposal. Prefer field and
   batch names to storage-oriented terminology. Preserve public row callers.
4. Preset installs RenderSceneTree and UIContext. Renderer resolves live
   bindings, order and batches. Pass neutral handles and coordinates to
   engines. Keep native acceleration inside each engine. Verify reordered
   and replaced objects, scalar edits, refusal without partial application,
   reattachment, native and logical bounds, changed field invalidation,
   mixed selection and custom engines. Check work counts and invalidation.
5. Complete one synchronous authored transaction and replay effective
   changes once. Keep history and ordered committed publication separate
   from preview. Verify A sees B updated, rollback, last sample, cancel,
   redo and restoration. BIM uses IndexedDB for the browser document.
   Verify isolation, write failure, save and reopen with multi-101.
6. Run the focused SceneTree, events, UI, Preset, render, engine, history
   and App cases for these handoffs, workspace builds, App type checks,
   scoped lint, naming and imports. Use the established seven browser
   scenarios above on the same builds with three serial rounds. Record
   every round, frame distribution where available, actual positions,
   stationary controls, link endpoints, first change, commit, next frame,
   Undo and Redo separately. Target sustained 60 Hz, reduce input and
   replay latency and report misses. No synthetic containers, artificial
   warmup, deferred completion, skipped changes or relaxed assertions.

Review before implementation confirmed RenderSceneTree already receives
applied changes, applyComputedFields owns normal per-field dispatch and the
render-engine contract is independent of event internals. The getter-only
experiment retained Whiteboard cadence. Ordinary writes cost more, so
profile the remaining work before adding any new API. After repeated
failed attempts re-evaluate the responsible owner and record a bounded
iteration here. Keep the task open for the requested review.

#### Bounded iteration - initial movement and replay

The restored component path measured 46.75 FPS for the 40,000-element
case. A timer around admission, assignment and synchronous delivery placed
their medians at 6.4, 6.1 and 5.9 ms. Optional reads inside Computed,
lazy Setter listener allocation and reuse of validated selection membership
recovered cadence in the diagnostic run. The order, membership, workspace
and scene revision must all match. A changed selection of equal size must
invalidate the proof. The diagnostic build is excluded from acceptance.

Cold CPU sampling places the first retained field assignment in Render
and the first element reads in Whiteboard among the largest initial costs.
Compare mutable snapshot construction against initial load and first
movement together. Reject changes that move work to loading, remove mirror
validation, introduce another document copy, or yield inconsistent results.
For commit and replay, inspect target construction and independent property
admission. Keep a single property projection per field, custom components,
per-field validation, and failure before partial batch writes. Measure the
unmodified workloads after rebuilding all affected owners.

#### Bounded iteration - repeated reads during routing

The first candidate kept both large Whiteboard selections at 60 Hz, but
moving 1,000 connected sources measured 38.67 FPS. Sampling showed the
Core method guard and element lookup repeated for every coordinate,
angle, layout field and endpoint. A second mutable Render snapshot
construction test increased steady-state delivery from 4.7 to 7.8 ms.
Reject that change. Keep the current renderer evidence.

Resolve one read-only field accessor per element read with Scene Tree.
Keep Core lifetime checks, element identity and the component getter.
Never return a mutable element or a second property table. A replacement
must retire the old accessor. Test lookup count, preview visibility and
retirement. Reuse work inside the current routing operation only. Check
the same 608,000 link builds and all seven workloads on the resulting
build. The Design harness and its Playwright document server must agree
on the fixture directory before measuring selection.

#### Bounded iteration - spatial admission and document capture

The three review runs exposed two remaining issues. The Design vector point
test still expected publication before release even though the local point
already reached its destination. Assert local movement, zero premature
publications, one committed transaction with ordered progressive
publications and the existing history, position and edit-mode checks. Check the two BIM input probes against the
current field batch shape.

In a separate CPU recording of the 40,000 independent BIM members,
252 of 683 release samples were in snapshot isolation. The durable member
join and geometry table also accounted for 143 samples. Keep the required
synchronous isolated Core capture per committed revision, hook isolation,
validation and ordered acknowledgement. Do not implement a new snapshot
protocol in the App. Use the existing numeric root reader for authored
gesture inputs. Combine geometry indexing with the existing validated
document join. Check one ordered read, overrides, ownership rejection,
input isolation, equal stored output, one geometry index per member and
round trip. Rerun the affected App gates and all three BIM scenarios
three times. Preserve the other two production builds and their evidence.

### Local review of the owner boundaries

The [component and renderer flow](../ARCHITECTURE.md#component-reads-and-applied-batches)
is the implementation reference for this candidate. The two-field case
reuses admission and delivery storage across independent elements. It
does not make two fields a component contract. Setter overrides, listeners
and per-field options stay observable. The public row path remains available.
Whiteboard reads the canonical hierarchy and live component values and
retains derived board geometry. RenderSceneTree owns render state. The
renderer submits ordered native handles through the engine contract.
The App never imports delivery scratch data or owns native mesh batches.

BIM reads its registered position root once in selection order. It keeps
authored and presented origins separate. A committed revision captures
the isolated Core snapshot immediately. The document join validates all
six registered member owners and indexes geometry in the same traversal.
The reference index expires with that capture. The existing file format
and ordered acknowledgements are unchanged. The browser uses IndexedDB
for every document size. Existing local storage records are untouched
and are not imported.

#### Verification method

- The 12 affected Framework and shared packages compiled. The three App
  source type checks passed, using Design's dedicated typecheck configuration.
  This does not certify every historical test fixture in the repository.
- Naming, scoped import and link checks and Git whitespace checks passed.
  ESLint reported zero errors, 19 paths excluded by repository configuration
  and three existing console warnings. The source audit covered 117 files
  and 591 relative imports. The proof covers the specified owners only.
- 432 focused tests passed across 54 files. The two additional BIM work
  tests first failed on redundant root inspection and geometry encoding.
  Reentry, component access, property admission, durable subscriber
  ordering, replacement, cancellation, rendering and replay were checked.
- Chrome passed 19 Whiteboard interaction cases, 13 Design selection and
  history cases, 38 BIM presentation, lifetime and storage cases, and the
  separate Taipei input comparison. The vector point test observes movement
  before release, no early publication and unique publications within one
  committed transaction. A progressive transaction may deliver multiple
  batches. Escape also clears selection in its own action.
- Three serial observations per workload on the local Chrome runtime.
  The same shared packages served all three Apps. After the last BIM-only
  change, we repeated its three workloads on the new App build and kept
  the unchanged Whiteboard and Design measurements. CPU sampling ran separately.
  Frame rates are observations. All correctness assertions remain active.
- A Whiteboard run checks 80,000 or 79,998 authored field changes for
  the large selections. The link run checks 608,000 route builds including
  startup with no stale routes. Design checks all 8,407 selected elements
  and 16,814 fields. The original BIM selection checks 27,072 deliveries
  with none before release. The large independent BIM case leaves 5,625
  stationary members. The grouped case selects five roots. Both check
  sample positions, retained bounds, all final positions, one history
  entry, Undo, Redo, cancellation and reopening the durable document.

#### Local measurements

All durations are milliseconds. Down includes the next browser callback
for Whiteboard and the mouse-down call for Design and BIM. First frame
starts at the first motion input and includes gesture admission. FPS
covers 600 measured inputs for connections and 120 elsewhere. The p95
interval is available for Whiteboard and Design. BIM records the elapsed
span and completed frames. Commit and Next frame both start at release.
The latter ends at the next animation frame callback and includes
synchronous work and preceding microtasks. It does not measure display
scanout or durable storage acknowledgement. History timings include the
App's own command completion work.

| Scenario | Run | Down | First frame | FPS | p95 interval | Commit | Next frame | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Whiteboard 40,000 | 1 | 7.3 | 167.4 | 60.00 | 16.8 | 113.7 | 116.3 | 163.6 | 142.6 |
| Whiteboard 40,000 | 2 | 12.8 | 166.3 | 59.51 | 16.7 | 115.0 | 117.1 | 155.3 | 138.5 |
| Whiteboard 40,000 | 3 | 14.5 | 193.1 | 59.51 | 16.7 | 124.9 | 127.8 | 144.7 | 144.3 |
| Whiteboard 39,999 | 1 | 12.2 | 172.9 | 60.00 | 16.7 | 117.4 | 119.7 | 152.4 | 130.2 |
| Whiteboard 39,999 | 2 | 7.2 | 174.8 | 60.00 | 16.7 | 124.3 | 127.1 | 151.1 | 123.7 |
| Whiteboard 39,999 | 3 | 14.8 | 199.4 | 59.50 | 16.7 | 117.8 | 121.1 | 142.8 | 126.6 |
| Whiteboard 1,000 links | 1 | 14.6 | 89.3 | 60.00 | 16.7 | 16.5 | 16.7 | 23.0 | 21.7 |
| Whiteboard 1,000 links | 2 | 15.1 | 81.9 | 60.00 | 16.7 | 17.3 | 17.5 | 23.3 | 22.5 |
| Whiteboard 1,000 links | 3 | 14.5 | 78.3 | 60.00 | 16.7 | 17.3 | 17.6 | 25.9 | 23.7 |
| Design 8,407 | 1 | 88.7 | 74.1 | 60.00 | 16.7 | 46.9 | 52.7 | 220.0 | 188.6 |
| Design 8,407 | 2 | 95.5 | 77.1 | 60.00 | 16.7 | 57.9 | 64.2 | 236.3 | 194.6 |
| Design 8,407 | 3 | 86.6 | 74.0 | 60.00 | 16.8 | 46.6 | 52.5 | 216.8 | 180.1 |
| BIM 4,512 | 1 | 7.1 | 52.5 | 60.00 | n/a | 114.3 | 143.9 | 166.5 | 147.0 |
| BIM 4,512 | 2 | 6.2 | 48.9 | 60.00 | n/a | 109.7 | 153.3 | 139.6 | 135.8 |
| BIM 4,512 | 3 | 6.3 | 51.7 | 60.00 | n/a | 107.9 | 136.3 | 144.6 | 126.9 |
| BIM 40,000 leaves | 1 | 29.8 | 151.7 | 60.00 | n/a | 711.0 | 938.2 | 1007.8 | 812.0 |
| BIM 40,000 leaves | 2 | 32.9 | 146.0 | 60.00 | n/a | 610.5 | 800.9 | 856.6 | 824.1 |
| BIM 40,000 leaves | 3 | 31.7 | 142.6 | 60.00 | n/a | 597.1 | 803.3 | 881.1 | 864.0 |
| BIM 45,625 in five groups | 1 | 33.0 | 193.1 | 60.00 | n/a | 591.9 | 796.2 | 919.9 | 885.7 |
| BIM 45,625 in five groups | 2 | 34.6 | 185.6 | 60.00 | n/a | 590.3 | 774.3 | 950.5 | 846.3 |
| BIM 45,625 in five groups | 3 | 30.6 | 184.4 | 60.00 | n/a | 581.9 | 772.2 | 929.3 | 853.1 |

#### Comparison with the earlier integrated experiment

Each cell shows earlier and current medians in milliseconds. The earlier
Whiteboard and large BIM first-frame samples start in round two. These
runs compare whole candidates on this machine. They do not isolate the
cost of a single code change.

| Workload | First frame | Commit | Next frame | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: |
| Whiteboard 40,000 | 150.0 → 167.4 | 126.3 → 115.0 | 129.2 → 117.1 | 158.4 → 155.3 | 127.1 → 142.6 |
| Whiteboard 39,999 | 154.3 → 174.8 | 120.1 → 117.8 | 124.1 → 121.1 | 158.4 → 151.1 | 126.5 → 126.6 |
| Whiteboard 1,000 links | 79.8 → 81.9 | 15.5 → 17.3 | 15.8 → 17.5 | 24.3 → 23.3 | 21.4 → 22.5 |
| Design 8,407 | 76.0 → 74.1 | 53.2 → 46.9 | 59.4 → 52.7 | 240.0 → 220.0 | 183.3 → 188.6 |
| BIM 4,512 | 36.7 → 51.7 | 105.3 → 109.7 | 150.6 → 143.9 | 149.7 → 144.6 | 135.0 → 135.8 |
| BIM 40,000 leaves | 184.6 → 146.0 | 584.1 → 610.5 | 833.7 → 803.3 | 883.8 → 881.1 | 864.1 → 824.1 |
| BIM 45,625 in five groups | 238.4 → 185.6 | 616.3 → 590.3 | 860.8 → 774.3 | 975.0 → 929.3 | 924.9 → 853.1 |

#### Findings for review

- Eighteen of 21 observations reached the reported 60 Hz cadence.
  Whiteboard missed one interval in each of two full selections and one
  partial selection. Each affected run reported one slow frame. Its
  measured p95 stayed within 16.7 to 16.8 ms. The full-selection mouse
  dispatch itself took 0.4 to 0.5 ms. Admission and first visible motion
  still cost substantially more. The full-selection Redo and both large
  Whiteboard first frames regressed relative to the earlier experiment.
  Do not claim sustained 60 FPS across all cases.
- Design reduced release and Undo time. Its Redo median rose by 5.3 ms.
  Selection and history behavior passed on the current build. The original
  BIM scene retained cadence but showed a slower first movement.
- Before the last BIM revision, median time to first change for 40,000
  independent members was 196.8 ms. The final revision measured 146.0 ms.
  Release to the next callback fell from 966.9 to 803.3 ms in that
  comparison. The earlier integrated experiment still had a faster
  synchronous commit. The five-group case improved across all five medians.
- The separate final 40,000-member CPU sample placed 261 of 707 release
  samples in Core snapshot isolation, 89 in the member join and 48 in
  encoding. Snapshot isolation also accounted for 1,088 of 3,435 samples
  across the history recording. These are sampled self counts, not phase
  durations. The capture serves durability and protects hook and caller
  isolation. Replacing full snapshots with committed incremental storage
  would require its own recovery, failure, ordering and isolation review.
  No transaction was delayed or split to remove it from the measurements.

Local evidence is under `tmp/pr457-owner-boundaries/` at the main repository
root. Use `cadence-{1,2,3}-{all,except-one,connections}.log`,
`design-cadence-{1,2,3}-results/` and
`{bim,multi}-validated-{1,2,3}-results/` for the final observations.
The earlier BIM runs use `{bim,multi}-cadence-{1,2,3}-results/`.
The two isolated profile directories are `leaf-cpu-results/` and
`leaf-validated-cpu-results/`. See `verified2.log`, `test-*.log`,
`board-review.log`, `design-validated.log`, `bim-validated.log` and
`bim-comparison.log` for the scoped checks. The earlier integrated evidence
is under `tmp/framework-transaction-plan/integrated/`. Keep this iteration
local for review.
